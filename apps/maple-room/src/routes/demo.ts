/**
 * 모의 방. GET /api/demo -> fixtures/demo-room.json (캐릭터 6명 x 60일 원본 한 벌) + fixtures/demo-spectator.json (일곱째 구경만 멤버, 2차 B15 원본 한 벌).
 * - 넥슨 호출 없음, 저장소와 분리, 추가와 갱신 없음
 * - 변형 ?v=day1 (마지막 하루, 실제 방 첫날), ?v=day2 (마지막 이틀. 오늘시작은 여전히 한 점), ?v=empty (멤버 없음).
 *   화면 주소 #demo-day1, #demo-day2, #demo-empty
 * - 모든 모의 경로 (방, derived, records, votes, recap, 캐릭터 상세) 가 demoSource 하나로 같은 원본을 같은 날짜 창으로 자름.
 *   장비 스냅샷 (demo-equipment.json), 투표 (demo-votes.json) 도 그 창 안의 것만 씀. 그래서 첫날 변형 어디에도 2일 이상 기간이 없음
 * - 시즌 시작일 = 잘린 기록의 첫 날 (전체 10/19, 첫날 12/17, 둘째 날 12/16). 실제 방이 시즌 첫날 만들어진 것과 같은 모양
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Room } from '../store.ts';
import type { RoomSettings } from '../room-settings.ts';
import { send, type Route } from '../http.ts';
import { equipmentView, replaySnapshots } from '../collect/equipment.ts';
import { attachDemoAccount } from '../collect/weekly.ts';
import type { StoredSnap } from '../derive/equipment-news.ts';
import { weekStart } from '../derive/common.ts';
import type { Ballot } from '../derive/vote.ts';
import { normalizeHexa, normalizeSymbols } from '../derive/symbols.ts';
import { demoHexa, demoSymbols, type DemoClass } from './demo-detail.ts';

export const DEMO_VARIANTS = ['', 'day1', 'day2', 'empty'] as const;
export type DemoVariant = (typeof DEMO_VARIANTS)[number];
export const demoVariantOf = (raw: string | null | undefined): DemoVariant => ((DEMO_VARIANTS as readonly string[]).includes(raw ?? '') ? (raw as DemoVariant) : '');

/** 빈 방 변형의 시즌 시작일 (실제 시즌과 같음) */
const EMPTY_SEASON_START = '2026-12-17';
const VARIANT_DAYS: Record<DemoVariant, number> = { '': 0, day1: 1, day2: 2, empty: 0 };
const VARIANT_SUFFIX: Record<DemoVariant, string> = { '': '', day1: ' 첫날', day2: ' 둘째 날', empty: ' 빈 방' };

/** 모의 방 변형. 멤버마다 마지막 n 점만 남김 (시험과 화면 확인용) */
export function demoVariant(room: Room, v: string): Room {
  const variant = demoVariantOf(v);
  // 원본 이름의 「(60일)」 은 변형에서 거짓이라 뗌
  const base = variant ? room.name.replace(/\s*\(\d+일\)\s*$/, '') : room.name;
  if (variant === 'empty') return { ...room, name: base + VARIANT_SUFFIX.empty, members: [] };
  const n = VARIANT_DAYS[variant];
  if (!n) return room;
  return { ...room, name: base + VARIANT_SUFFIX[variant], members: room.members.map((m) => ({ ...m, series: m.series.slice(-n) })) };
}

export interface DemoSource {
  variant: DemoVariant;
  room: Room;
  /** 잘린 기록의 첫 날 (전체 모의 방이면 원본 첫 날) */
  from: string;
  seasonStart: string;
  /** 창 안 투표 (주 시작이 from 의 주 이상) */
  votes: { weeks: Record<string, Ballot[]>; goalTarget: number | null };
}

const textCache = new Map<string, { mtimeMs: number; text: string }>();
function readCached(file: string): string | null {
  try {
    const mtimeMs = fs.statSync(file).mtimeMs;
    const hit = textCache.get(file);
    if (hit && hit.mtimeMs === mtimeMs) return hit.text;
    const text = fs.readFileSync(file, 'utf8');
    textCache.set(file, { mtimeMs, text });
    return text;
  } catch {
    return null;
  }
}

/** 모의 방 꾸미기와 두 배 도전 (방 설정 prefs, challenges 와 같은 모양) */
export type DemoPrefs = Pick<RoomSettings, 'prefs' | 'challenges'>;

const prefsParsed = new Map<string, { text: string; value: DemoPrefs | null }>();

/**
 * 모의 방 꾸미기 (fixtures/demo-prefs.json). 없거나 깨졌으면 빈 값. 선언은 변형 창 안 주만.
 * 파일은 수정 시각이 바뀔 때만 다시 읽고 풀어 둠 (모의 경로마다 요청 때 부름)
 */
export function demoPrefs(demoPath: string, from = ''): DemoPrefs {
  const file = path.join(path.dirname(demoPath), 'demo-prefs.json');
  const text = readCached(file);
  if (!text) return {};
  let hit = prefsParsed.get(file);
  if (!hit || hit.text !== text) {
    let value: DemoPrefs | null = null;
    try {
      value = JSON.parse(text) as DemoPrefs;
    } catch {
      value = null;
    }
    hit = { text, value };
    prefsParsed.set(file, hit);
  }
  if (!hit.value) return {};
  // 부르는 쪽이 고쳐도 캐시가 안 바뀌게 복사
  const raw = structuredClone(hit.value);
  return { prefs: raw.prefs ?? {}, challenges: (raw.challenges ?? []).filter((c) => !from || c.week >= weekStart(from)) };
}

/**
 * 창 안 장비 스냅샷. 창 첫 날에 스냅샷이 없으면 그 전 마지막 것을 창 첫 날 것으로 씀
 * (실제 방은 첫 갱신 때 장비를 받으니 첫날에도 한 장은 있음). 첫날 변형은 한 장뿐이라 소식이 없음
 */
export function windowSnaps(list: StoredSnap[], from: string, to = '9999-12-31'): StoredSnap[] {
  const sorted = [...list].sort((a, b) => a.d.localeCompare(b.d));
  const inside = sorted.filter((s) => s.d >= from && s.d <= to);
  const before = sorted.filter((s) => s.d < from).at(-1);
  return before && (!inside.length || inside[0].d > from) ? [{ ...before, d: from }, ...inside] : inside;
}

/** 장비 스냅샷을 창 안 것만 쌓아 멤버에 붙임 */
function attachEquipment(room: Room, file: string, from: string): void {
  const text = readCached(file);
  if (!text) return;
  let snaps: Record<string, StoredSnap[]>;
  try {
    snaps = JSON.parse(text);
  } catch {
    return;
  }
  for (const m of room.members) {
    const list = windowSnaps(snaps[m.id] ?? [], from);
    if (list.length) m.equipment = equipmentView(replaySnapshots(m.name, list)) as Room['members'][number]['equipment'];
  }
}

/** 멤버 하나의 창 안 마지막 장비 스냅샷 (캐릭터 상세 장비 탭이 방 장비 비교와 같은 원본을 쓰게) */
export function demoEquipSnap(demoPath: string, memberId: string, from: string, to: string): StoredSnap | null {
  const text = readCached(path.join(path.dirname(demoPath), 'demo-equipment.json'));
  if (!text) return null;
  try {
    return windowSnaps((JSON.parse(text) as Record<string, StoredSnap[]>)[memberId] ?? [], from, to).at(-1) ?? null;
  } catch {
    return null;
  }
}

/**
 * 심볼, 헥사 일일 스냅샷. 캐릭터 상세 (demo-detail.ts) 와 같은 식으로 그날 레벨에서 만듦 (따로 된 스냅샷 파일 없음).
 * 그래서 육각형, 시즌 첫날 카드, 상세 심볼 탭이 같은 원본. 문턱 아래는 넥슨처럼 빈 목록 (null 아님, 축이 0).
 * 실제 수집처럼 마지막 날 (오늘) 은 빼고 어제까지 (스냅샷 = 어제 확정값). 그래서 첫날 변형은 스냅샷 없음
 */
function attachSnapshots(room: Room, file: string): void {
  const text = readCached(file);
  if (!text) return;
  const classes = ((JSON.parse(text) as { _classes?: Record<string, DemoClass> })._classes ?? {});
  for (const m of room.members) {
    const cls = classes[m.cls ?? ''];
    if (!cls) continue;
    const list = m.series.slice(0, -1).map((p) => ({ d: p.d, symbols: normalizeSymbols(demoSymbols(m.id, p.lv, cls) ?? { symbol: [] }), hexa: normalizeHexa(demoHexa(p.lv, cls)) }));
    m.snapshots = { list };
  }
}

/**
 * 주간 모의 기록의 유니온을 일일 점에서 파생 (리뷰 4 중5: 서버 순위 9,130 과 상세 9349 가 따로 놀던 것).
 * 유니온 레벨 = 그 기록일 (없으면 그 전 마지막) 점의 union. 점에 유니온이 없으면 유니온 칸 (레벨, 순위, 전투력) 을 모두 비움.
 * 인기도는 주간 기록이 원본이고 상세 인기도 탭이 그것을 읽음 (demo-detail.ts)
 */
export function alignDemoWeekly(room: Room): void {
  for (const m of room.members) {
    if (!m.weekly) continue;
    const list = m.weekly.list.map((e) => {
      const union = m.series.filter((p) => p.d <= e.d && p.union != null).at(-1)?.union ?? null;
      return union == null ? { ...e, unionLevel: null, unionRank: null, unionPower: null } : { ...e, unionLevel: union };
    });
    m.weekly = { ...m.weekly, list };
  }
}

/** 모의 경로 공용 원본. 요청마다 새 객체 (장비 붙이기가 멤버를 고침) */
export function demoSource(demoPath: string, v: string | null | undefined): DemoSource {
  const variant = demoVariantOf(v);
  const text = readCached(demoPath);
  if (!text) throw new Error('demo fixture missing');
  const base = JSON.parse(text) as Room;
  // 일곱째 구경만 멤버 (2차 B15). 6명 원본을 읽는 derive 시험을 안 흔들게 파일을 따로 둠. 구경만 표시는 demo-prefs.json
  const extraText = readCached(path.join(path.dirname(demoPath), 'demo-spectator.json'));
  if (extraText) base.members.push((JSON.parse(extraText) as { member: Room['members'][number] }).member);
  const room = demoVariant(base, variant);
  const dates = room.members.flatMap((m) => m.series.map((p) => p.d)).sort();
  const from = dates[0] ?? EMPTY_SEASON_START;
  const dir = path.dirname(demoPath);
  attachEquipment(room, path.join(dir, 'demo-equipment.json'), from);
  // 계정 필드 (해방, 전직, 길드, 월드) 와 주간 기록. 남은 점 범위 안만 붙음
  attachDemoAccount(room.members, path.join(dir, 'demo-account.json'));
  alignDemoWeekly(room);
  attachSnapshots(room, path.join(dir, 'demo-detail.json'));
  const votesText = readCached(path.join(dir, 'demo-votes.json'));
  const raw = votesText ? (JSON.parse(votesText) as { weeks?: Record<string, Ballot[]>; goalTarget?: number | null }) : {};
  const firstWeek = weekStart(from);
  const weeks = Object.fromEntries(Object.entries(raw.weeks ?? {}).filter(([w]) => w >= firstWeek));
  return { variant, room, from, seasonStart: dates.length ? from : EMPTY_SEASON_START, votes: { weeks, goalTarget: raw.goalTarget ?? null } };
}

export function demoRoute(demoPath: string): Route {
  return (req, res, url) => {
    if (url.pathname !== '/api/demo') return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    // 고정 파일. 저장소 상태와 안 섞이게 demo 표식, 편집 불가
    const { room } = demoSource(demoPath, url.searchParams.get('v'));
    send(res, 200, { ...room, busy: false, canEdit: false, demo: true });
    return true;
  };
}
