/**
 * 주간 계정 수집 (WP8c). 멤버마다 주 1회 서버 순위, 유니온 순위, 업적, 더 시드, 인기도, 어빌리티 (6회 호출)
 * + 8c 나머지 직업 순위, 유니온 공격대, 캐시 장비, 연무장 리플레이 목록 (4회), 새 리플레이면 결과 1회 (derive/weekly-extra.ts)
 * + 2차 B6 직업 1위 (ranking/overall world_name + class, ocid 없이) 최대 1회. 같은 주 같은 월드, 같은 직업은 모든 방이 한 번만 (classTopCache).
 * - 우선순위 맨 뒤: 매일 수집 (collect/daily-run.ts) 이 모든 방을 끝낸 뒤 한 번 돎. 키 전체 남은 호출이
 *   남길 몫 + 6 아래면 그날은 멈춤. 남길 몫 = store.weeklyReserve (오늘 남은 방 몫 합 + 오늘 더 생길 방 몫 + 남은 상세 몫 + 여유).
 *   방 몫과 상세 몫이 예산을 나눈 것이라, 주간은 그 분배에서 남는 호출 (방이 적은 날) 만 씀
 * - 방 몫 (room.calls) 은 안 씀. 전역 예산만
 * - 주 = 목요일 시작 (메이플 주간 초기화). 멤버마다 주 안의 요일을 id 해시로 고정해 목요일 몰림을 막음.
 *   그 요일이 지났는데 그 주 기록이 없으면 (예산 부족으로 밀림) 다음 날 다시
 * - 같은 주 두 번 안 부름 (fetchedWeek). 순위 응답에 캐릭터가 없으면 null = 순위 밖
 * - 순위 API 는 date 를 그제로 (어제 순위는 아침에 갱신돼 02시에는 빈 응답일 수 있음, 추정). 캐릭터 API 는 어제
 * - 저장은 member.weekly (derive/ranking.ts WeeklyLog), 최근 WEEKLY_KEEP 주. 방 응답에는 안 실음 (rooms.ts 가 필드를 골라 냄)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CONFIRM_READY_HOUR_KST, kstDate, type NexonMapleClient } from './nexon.ts';
import { weekStart, dayDiff } from '../derive/common.ts';
import type { WeeklyEntry, WeeklyLog } from '../derive/ranking.ts';
import { cashNames, classTopOf, latestReplay, outfitOf, practiceSummary, raidSummary, rankingClassOf } from '../derive/weekly-extra.ts';

/** 저장소가 남길 몫을 주지 않을 때 (가짜 저장소 시험) 주간 호출을 멈추는 남은 하루 호출 수 */
export const WEEKLY_RESERVE_CALLS = 350;
/**
 * 멤버 하나의 주간 호출 수 (최대). 기본 6 + 8c 나머지 직업 순위 1, 공격대 1, 캐시 장비 1, 연무장 목록 1, 새 리플레이 결과 1
 * + 2차 B6 직업 1위 1 (같은 주 같은 월드, 같은 직업을 이미 받았으면 0).
 * 문턱 검사는 최대로 봄 (리플레이가 그대로이고 직업 1위를 이미 받았으면 실제는 10)
 */
export const WEEKLY_CALLS_PER_MEMBER = 12;

/**
 * 직업 1위 캐시 (2차 B6): '주|월드|class' -> 1위. 모든 방이 같이 씀 (프로세스 메모리, 재시작하면 그 주 안에 한 번 더 부를 수 있음).
 * 지난 주 열쇠는 새 주 첫 조회에서 지움. null (그날 빈 응답) 도 담아 같은 주에 다시 안 부름
 */
const classTopCache = new Map<string, { top: { lv: number; exp: number; rd: string } | null; rd: string }>();
/** 시험용: 캐시 비우기 */
export const clearClassTopCache = (): void => classTopCache.clear();
/** 보관 주 수 */
export const WEEKLY_KEEP = 8;

type Json = Record<string, unknown> | null;

export interface WeeklySource {
  overall(worldName: string, ocid: string, date: string): Promise<Json>;
  union(ocid: string, date: string): Promise<Json>;
  achievement(ocid: string, date: string): Promise<Json>;
  theseed(ocid: string, date: string): Promise<Json>;
  popularity(ocid: string, date: string): Promise<Json>;
  ability(ocid: string, date: string): Promise<Json>;
  /** 8c 나머지 (derive/weekly-extra.ts). 없는 가짜 원본 (옛 시험) 은 건너뜀 */
  jobRank?(worldName: string, cls: string, ocid: string, date: string): Promise<Json>;
  /** 2차 B6 직업 1위 (ocid 없이 1쪽). 없는 가짜 원본은 건너뜀 */
  classTop?(worldName: string, cls: string, date: string): Promise<Json>;
  raider?(ocid: string, date: string): Promise<Json>;
  cashitem?(ocid: string, date: string): Promise<Json>;
  replayIds?(ocid: string): Promise<Json>;
  practiceResult?(replayId: string): Promise<Json>;
  readonly callsLeft: number;
}

/**
 * 넥슨 클라이언트 어댑터. 전역 예산과 직렬 큐를 같이 씀 (방 몫 meter 없음).
 * 429 는 다시 부르지 않고 일시 오류로 (그 주 실패 수에 셈). 호출 하나 = 예산 1 이라 멤버 하나가 WEEKLY_CALLS_PER_MEMBER 를 못 넘음 (점검 7차 하4)
 */
export function nexonWeeklySource(client: NexonMapleClient): WeeklySource {
  const get = (pathname: string, params: Record<string, string>) => client.get(pathname, params, undefined, undefined, 1);
  return {
    get callsLeft() {
      return client.callsLeft;
    },
    overall: (world_name, ocid, date) => get('/ranking/overall', { date, world_name, ocid }),
    union: (ocid, date) => get('/ranking/union', { date, ocid }),
    achievement: (ocid, date) => get('/ranking/achievement', { date, ocid }),
    theseed: (ocid, date) => get('/ranking/theseed', { date, ocid }),
    popularity: (ocid, date) => get('/character/popularity', { ocid, date }),
    ability: (ocid, date) => get('/character/ability', { ocid, date }),
    jobRank: (world_name, cls, ocid, date) => get('/ranking/overall', { date, world_name, class: cls, ocid }),
    classTop: (world_name, cls, date) => get('/ranking/overall', { date, world_name, class: cls }),
    raider: (ocid, date) => get('/user/union-raider', { ocid, date }),
    cashitem: (ocid, date) => get('/character/cashitem-equipment', { ocid, date }),
    replayIds: (ocid) => get('/battle-practice/replay-id', { ocid }),
    practiceResult: (replay_id) => get('/battle-practice/result', { replay_id }),
  };
}

/**
 * 멤버의 주 안 요일 (목요일 = 0 기준 1..6, 금요일부터 수요일). 멤버 id 로 고정.
 * 목요일은 안 씀: 그날 부르면 어제 값이 지난 주 수요일이라 이번 주 기록이 아님
 */
export function weeklySlot(memberId: string): number {
  return (crypto.createHash('sha256').update(memberId).digest()[0] % 6) + 1;
}

/** 한 주에 일시 오류로 실패해도 다시 시도하는 횟수. 넘으면 그 주는 건너뜀 */
export const WEEKLY_MAX_FAILS = 2;

/** 지금 그 멤버의 주간 차례인가. KST 2시 뒤, 이번 주 기록 없음, 그 주의 자기 요일이 됐거나 지남 */
export function weeklyDue(log: WeeklyLog | undefined, memberId: string, nowMs: number): boolean {
  const hourKst = new Date(nowMs + 9 * 3600e3).getUTCHours();
  if (hourKst < CONFIRM_READY_HOUR_KST) return false;
  const today = kstDate(nowMs);
  const week = weekStart(today);
  if (log?.fetchedWeek === week) return false;
  return dayDiff(week, today) >= weeklySlot(memberId);
}

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
/** 순위 응답의 첫 줄. ocid 로 부르면 그 캐릭터 줄 하나, 순위 밖이면 빈 배열 */
const rankRow = (json: Json): Record<string, unknown> | null => (Array.isArray(json?.ranking) && json.ranking[0] && typeof json.ranking[0] === 'object' ? (json.ranking[0] as Record<string, unknown>) : null);

export type WeeklyResult = 'saved' | 'already' | 'not_yet' | 'low_budget';

/**
 * 멤버 하나의 주간 계정 정보. member.weekly 를 새 값으로 바꿈.
 * - 예산 오류와 일시 오류는 위로 던짐 (표시 안 남겨 다음 날 다시)
 * - 응답 하나가 4xx (null) 면 그 값만 null
 */
export async function collectWeeklyMember(
  member: { id: string; weekly?: WeeklyLog },
  ocid: string,
  worldName: string,
  nowMs: number,
  source: WeeklySource,
  reserve = WEEKLY_RESERVE_CALLS,
  /** basic 직업 이름 (직업 순위 class 인자 대신 찾기). 순위 줄이 있으면 그 줄을 먼저 */
  cls?: string,
): Promise<WeeklyResult> {
  const today = kstDate(nowMs);
  const week = weekStart(today);
  if (member.weekly?.fetchedWeek === week) return 'already';
  if (!weeklyDue(member.weekly, member.id, nowMs)) return 'not_yet';
  if (source.callsLeft < reserve + WEEKLY_CALLS_PER_MEMBER) return 'low_budget';
  const yesterday = kstDate(nowMs - 86400e3);
  const rankDate = kstDate(nowMs - 2 * 86400e3);
  const overall = worldName ? rankRow(await source.overall(worldName, ocid, rankDate)) : null;
  const union = rankRow(await source.union(ocid, rankDate));
  const trophy = rankRow(await source.achievement(ocid, rankDate));
  const seed = rankRow(await source.theseed(ocid, rankDate));
  const pop = await source.popularity(ocid, yesterday);
  const ability = await source.ability(ocid, yesterday);
  // 8c 나머지 (derive/weekly-extra.ts): 직업 순위 1, 공격대 1, 캐시 장비 1, 연무장 1 (+ 새 리플레이면 결과 1)
  const extra: Partial<WeeklyEntry> = {};
  const jobClass = worldName ? rankingClassOf(cls, overall) : null;
  if (source.jobRank && jobClass) {
    // 빈 배열 = 순위 밖이거나 그날 집계 전. null 로 두면 화면이 앞의 값을 「지난 기록」 으로 보임
    extra.jobRank = num(rankRow(await source.jobRank(worldName, jobClass, ocid, rankDate))?.ranking);
    extra.jobClass = jobClass;
  }
  // 2차 B6: 같은 월드, 같은 직업 1위. 같은 주에 이미 받은 직업은 넥슨 0회
  if (source.classTop && jobClass) {
    const ck = `${week}|${worldName}|${jobClass}`;
    const hit = classTopCache.get(ck);
    // 빈 응답 (그날 집계 전 등) 은 그날만 담고 다음 날 다시 (한 번의 빈 응답이 그 주 모든 방을 막지 않게)
    if (!hit || (!hit.top && hit.rd !== rankDate)) {
      for (const k of classTopCache.keys()) if (!k.startsWith(week + '|')) classTopCache.delete(k);
      const top = classTopOf(await source.classTop(worldName, jobClass, rankDate));
      classTopCache.set(ck, { top: top ? { ...top, rd: rankDate } : null, rd: rankDate });
    }
    // rd = 그 1위를 받은 순위 기준일 (같은 주 다른 요일 멤버는 앞서 받은 값을 씀)
    extra.jobTop = classTopCache.get(ck)!.top;
  }
  if (source.raider) extra.raid = raidSummary(await source.raider(ocid, yesterday));
  if (source.cashitem) {
    const cash = await source.cashitem(ocid, yesterday);
    extra.cash = cashNames(cash);
    // 2차 B22 베스트 드레서: 입은 부위와 이름 (같은 호출, 넥슨 추가 0)
    extra.outfit = outfitOf(cash);
  }
  if (source.replayIds) {
    const replay = latestReplay(await source.replayIds(ocid));
    const known = [...(member.weekly?.list ?? [])].reverse().find((e) => e.practice)?.practice ?? null;
    // 같은 리플레이면 결과를 다시 안 부름 (주간 호출 4 + 새 리플레이일 때만 1)
    extra.practice = !replay ? null : known && known.id === replay.id ? known : source.practiceResult ? practiceSummary(replay, await source.practiceResult(replay.id)) : null;
  }
  const entry: WeeklyEntry = {
    w: week,
    d: yesterday,
    rd: rankDate,
    ...(worldName ? { world: worldName } : {}),
    worldRank: num(overall?.ranking),
    unionRank: num(union?.ranking),
    unionLevel: num(union?.union_level),
    unionPower: num(union?.union_power),
    trophyRank: num(trophy?.ranking),
    trophyGrade: typeof trophy?.trophy_grade === 'string' ? trophy.trophy_grade : null,
    trophyScore: num(trophy?.trophy_score),
    seedRank: num(seed?.ranking),
    seedFloor: num(seed?.theseed_floor),
    seedTime: num(seed?.theseed_time_record),
    popularity: num(pop?.popularity),
    ability: typeof ability?.ability_grade === 'string' && ability.ability_grade ? ability.ability_grade : null,
    ...extra,
  };
  // 코디 (outfit) 는 가장 최근 주에만 남김 (멤버 x 8주 저장 크기). 이번 주 응답이 없으면 (4xx) 앞 코디를 이어 받음
  const prevOutfit = [...(member.weekly?.list ?? [])].reverse().find((e) => Array.isArray(e.outfit))?.outfit ?? null;
  if (!Array.isArray(entry.outfit) && prevOutfit && source.cashitem) entry.outfit = prevOutfit;
  const older = (member.weekly?.list ?? []).filter((e) => e.w !== week).map(({ outfit: _o, ...e }) => e as WeeklyEntry);
  const list = [...older, entry].sort((a, b) => a.w.localeCompare(b.w)).slice(-WEEKLY_KEEP);
  member.weekly = { list, fetchedWeek: week };
  return 'saved';
}

interface WeeklyRoom {
  members: Array<{ id: string; hidden?: boolean; ocid?: string; world?: string; cls?: string; series: Array<{ world?: string }>; weekly?: WeeklyLog }>;
}

/** 매일 수집이 넘겨주는 저장소 (store.ts). 시험의 가짜 저장소는 nexon, persist 가 없어 건너뜀 */
export interface WeeklyHost {
  dailyOrder(): string[];
  getRoom?(code: string): WeeklyRoom | null;
  readonly nexon?: NexonMapleClient;
  persist?(): void;
  /** 주간이 쓰지 않고 남길 전역 호출 수 (store.weeklyReserve). 없으면 WEEKLY_RESERVE_CALLS */
  weeklyReserve?(): number;
}

/**
 * 모든 방을 매일 수집 순서로 돌며 차례인 멤버의 주간 정보. 남은 호출이 문턱 아래면 멈춤.
 * 돌려주는 값 = 부른 멤버 수 (로그와 시험)
 */
export async function runWeeklyPass(host: WeeklyHost, nowMs: number, log: (line: string) => void, stopped: () => boolean, source?: WeeklySource): Promise<number> {
  if (!host.getRoom || !host.persist) return 0;
  // 키 없는 개발 서버는 부르지 않음 (멤버마다 no_key 오류 로그 방지)
  if (!source && !host.nexon?.hasKey) return 0;
  const src = source ?? (host.nexon ? nexonWeeklySource(host.nexon) : null);
  // 남길 몫은 멤버마다 다시 계산 (주간 도중 열린 방 갱신, 상세 탭이 몫을 쓰면 줄어듦)
  const reserve = () => host.weeklyReserve?.() ?? WEEKLY_RESERVE_CALLS;
  if (!src || src.callsLeft < reserve() + WEEKLY_CALLS_PER_MEMBER) return 0;
  const before = src.callsLeft;
  let done = 0;
  let stop = '';
  for (const code of host.dailyOrder()) {
    if (stopped()) break;
    const room = host.getRoom(code);
    if (!room) continue;
    let changed = false;
    for (const m of room.members) {
      if (m.hidden || !m.ocid) continue;
      // 월드는 마지막 점 (월드 리프 반영), 없으면 추가 때 받은 값
      const world = [...m.series].reverse().find((p) => p.world)?.world ?? m.world ?? '';
      try {
        const r = await collectWeeklyMember(m, m.ocid, world, nowMs, src, reserve(), m.cls);
        if (r === 'saved') {
          done += 1;
          changed = true;
        }
        if (r === 'low_budget') stop = 'budget';
      } catch (error) {
        if (error instanceof Error && error.message === 'budget') stop = 'budget';
        else {
          // 일시 오류: 그 주 실패 수를 남기고, 상한이면 그 주는 건너뜀 (같은 주 6회 묶음을 계속 다시 부르지 않게)
          const week = weekStart(kstDate(nowMs));
          const log = m.weekly ?? { list: [] };
          const fails = (log.failWeek === week ? (log.fails ?? 0) : 0) + 1;
          m.weekly = { ...log, failWeek: week, fails, ...(fails >= WEEKLY_MAX_FAILS ? { fetchedWeek: week } : {}) };
          changed = true;
        }
        if (!(error instanceof Error && error.message === 'budget')) console.error('[maple-room] 주간 계정 수집 실패:', error instanceof Error ? error.message : error);
      }
      if (stop || stopped()) break;
    }
    if (changed) host.persist();
    if (stop) break;
  }
  if (done || stop) log(`[maple-room] 주간 계정 ${kstDate(nowMs)}: 멤버 ${done}명, 넥슨 호출 ${Math.max(0, before - src.callsLeft)}회${stop ? `, 멈춤 ${stop}` : ''}`);
  return done;
}

/** 파생 캐시 열쇠에 더할 값: 주간 기록 (주간 수집은 갱신 시각을 안 바꿈) 과 마지막 점의 계정 필드 */
export function accountKey(members: Array<{ weekly?: WeeklyLog; series: Array<{ lib?: number; clv?: number; guild?: string; world?: string }> }>): string {
  return members
    .map((m) => {
      const p = m.series.at(-1);
      return `${m.weekly?.list.at(-1)?.w ?? ''}:${m.weekly?.list.length ?? 0}:${p ? `${p.lib ?? ''}/${p.clv ?? ''}/${p.guild ?? ''}/${p.world ?? ''}` : ''}`;
    })
    .join(',');
}

/** 모의 방 계정 자료: 날짜별 계정 필드 (점에 덧붙임) 와 주간 기록 */
interface DemoAccountFile {
  days?: Record<string, Record<string, { acc?: boolean; lib?: number; clv?: number; guild?: string; world?: string }>>;
  weekly?: Record<string, WeeklyEntry[]>;
}

let demoCache: { path: string; mtimeMs: number; data: DemoAccountFile } | null = null;

/**
 * 모의 방 멤버에 계정 필드와 주간 기록을 붙임 (fixtures/demo-account.json). 같은 날짜 점에만 덧붙이고 점을 새로 만들지 않음.
 * 파일이 없거나 깨졌으면 그대로 둠
 */
export function attachDemoAccount(members: Array<{ id: string; series: Array<{ d: string }>; weekly?: WeeklyLog }>, filePath: string): void {
  let data: DemoAccountFile;
  try {
    const mtimeMs = fs.statSync(filePath).mtimeMs;
    if (demoCache?.path === filePath && demoCache.mtimeMs === mtimeMs) data = demoCache.data;
    else {
      data = JSON.parse(fs.readFileSync(filePath, 'utf8')) as DemoAccountFile;
      demoCache = { path: filePath, mtimeMs, data };
    }
  } catch {
    return;
  }
  for (const m of members) {
    const days = data.days?.[m.id];
    if (days) m.series = m.series.map((p) => (days[p.d] ? { ...p, ...days[p.d] } : p));
    // 주간 기록은 남은 점 범위 안의 날짜만 (첫날 변형 같은 잘린 방에서 미래 주가 안 보이게)
    const first = m.series[0]?.d;
    const last = m.series.at(-1)?.d;
    // 8c 나머지 필드는 fixtures/demo-8c.json 의 같은 주 기록에 합침
    const extra = demoExtra(path.join(path.dirname(filePath), 'demo-8c.json'))?.[m.id] ?? {};
    const list = (data.weekly?.[m.id] ?? []).filter((e) => first && last && e.d >= first && e.d <= last).map((e) => (extra[e.w] ? { ...e, ...extra[e.w] } : e));
    if (list.length) m.weekly = { list, fetchedWeek: list.at(-1)!.w };
  }
}

let extraCache: { path: string; mtimeMs: number; data: Record<string, Record<string, Partial<WeeklyEntry>>> } | null = null;

/** 모의 방 8c 나머지 (직업 순위, 공격대, 캐시 장비, 연무장). 없거나 깨졌으면 null */
function demoExtra(filePath: string): Record<string, Record<string, Partial<WeeklyEntry>>> | null {
  try {
    const mtimeMs = fs.statSync(filePath).mtimeMs;
    if (extraCache?.path === filePath && extraCache.mtimeMs === mtimeMs) return extraCache.data;
    const data = (JSON.parse(fs.readFileSync(filePath, 'utf8')) as { weekly?: Record<string, Record<string, Partial<WeeklyEntry>>> }).weekly ?? {};
    extraCache = { path: filePath, mtimeMs, data };
    return data;
  } catch {
    return null;
  }
}
