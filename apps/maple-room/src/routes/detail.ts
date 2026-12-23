/**
 * 캐릭터 상세 탭 API. 탭 = equip, stat, skill, hexa, vmatrix, symbol, union, pet, cash, pop (넥슨), summary, history (저장 기록, 넥슨 안 부름, 상세 몫 안 씀).
 * - summary = 요약 지표 8칸, 공식 랭킹 4종, 이력, 요일, 유사 레벨 레이더 (derive/member-summary.ts)
 * - 응답의 icon 칸은 같은 출처 그림 대리 경로 (/img/item/<해시>) 로 바꿔 보냄 (CSP img-src 'self')
 * - GET /api/rooms/:code/members/:id/detail/:tab  보기 링크로도 열람 가능 (방 정책: 보기 = 조회). 숨긴 멤버는 편집 키가 있어야
 * - GET /api/demo/members/:id/detail/:tab          모의 방. fixtures/demo-detail.json 을 직업, 레벨에 맞게 고침 (routes/demo-detail.ts), 넥슨 안 부름. ?v= 변형
 * - 넥슨 탭은 열 때만, 1시간 저장 (collect/detail.ts). 메이플 멤버만, 다른 게임 멤버는 404 not_found (넥슨 0회)
 * - app.ts 목록에서 roomsRoute 보다 앞 (roomsRoute 가 /api/rooms/* 의 GET 을 405 로 받기 때문)
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Point } from '../collect/nexon.ts';
import { DetailCollector, isNexonTab } from '../collect/detail.ts';
import { isValidMemberId, isValidRoomCode, publicId, type MapleRoomStore, type Member, type Room } from '../store.ts';
import { send, type Route } from '../http.ts';
import { mayEdit } from '../editors.ts';
import { proxyIcons } from './img.ts';
import { demoEquipSnap, demoSource } from './demo.ts';
import { demoDetailTab } from './demo-detail.ts';
import { memberSummary } from '../derive/member-summary.ts';
import { withSnapshots } from '../collect/snapshot.ts';
import { seasonOf } from '../room-settings.ts';
import { clipRoom, periodOf } from '../period.ts';
import { forecastDate } from '../derive/common.ts';
import { memberGame } from '../room-view.ts';

export const DETAIL_TABS = ['equip', 'stat', 'skill', 'hexa', 'vmatrix', 'symbol', 'union', 'pet', 'cash', 'pop', 'summary', 'history'] as const;
const DAY_MS = 86400e3;
/** 예상 레벨업일 페이스 구간 */
export const ETA_WINDOW_DAYS = 7;

const prog = (p: Point) => p.lv + (p.rate ?? 0) / 100;
const dayNo = (d: string) => Math.round(Date.parse(d + 'T00:00:00Z') / DAY_MS);
const dateOf = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

export interface LevelEta {
  /** 하루 평균 (레벨 + 경험치%/100 단위). 레벨마다 필요 경험치가 달라 근사 */
  pace: number;
  /** 페이스를 잰 구간 (첫 날, 끝 날) */
  from: string;
  to: string;
  /** 끝 점이 오늘 실시간 값이면 true */
  live: boolean;
  /** dateText = common.ts forecastDate (올해면 「12/18」, 다른 해면 「27.12.18」) */
  next: { level: number; date: string; dateText: string; days: number };
  next5: { level: number; date: string; dateText: string; days: number };
}

/**
 * 최근 7일 페이스로 다음 레벨과 다음 5단위 레벨 도달 예상일.
 * - 기록 두 점 미만이면 'short', 구간 안에서 안 올랐으면 'flat'
 * - 다음 5단위 = 다음 레벨보다 큰 첫 5의 배수 (다음 레벨이 5의 배수면 그 다음 5단위)
 */
export function levelEta(series: Point[]): LevelEta | 'short' | 'flat' {
  if (series.length < 2) return 'short';
  const last = series[series.length - 1];
  const end = dayNo(last.d);
  const base = series.find((p) => dayNo(p.d) >= end - ETA_WINDOW_DAYS && p !== last);
  if (!base) return 'short';
  const days = end - dayNo(base.d);
  const pace = days > 0 ? (prog(last) - prog(base)) / days : 0;
  if (!(pace > 0)) return 'flat';
  const reach = (level: number) => {
    // 딱 나눠떨어지는 날이 부동소수 오차로 하루 밀리지 않게
    const need = Math.ceil((level - prog(last)) / pace - 1e-9);
    const date = dateOf(end + need);
    return { level, days: need, date, dateText: forecastDate(date, last.d) };
  };
  const nextLevel = last.lv + 1;
  const next5 = Math.floor(nextLevel / 5) * 5 + 5;
  return { pace, from: base.d, to: last.d, live: Boolean(last.live), next: reach(nextLevel), next5: reach(next5) };
}

/** 히스토리 탭 = 일별 레벨, 경험치, 전투력, 유니온과 전날 대비 증가, 예상 레벨업일 */
export function historyView(member: Member) {
  const s = member.series;
  return {
    rows: s.map((p, i) => ({ d: p.d, lv: p.lv, rate: p.rate, power: p.power, union: p.union, live: Boolean(p.live), gain: i ? prog(p) - prog(s[i - 1]) : null })),
    eta: levelEta(s),
  };
}

const memberHead = (m: Member) => ({ id: publicId(m), name: m.name, cls: m.cls, world: m.world, guild: m.guild, created: m.created });

/** 모의 상세 원본 = 모의 방 파일 옆 demo-detail.json */
export function detailRoute(store: MapleRoomStore, collector: DetailCollector, demoPath: string): Route {
  const demoDetailPath = path.join(path.dirname(demoPath), 'demo-detail.json');
  return async (req, res, url, parts) => {
    const isDemo = parts[0] === 'api' && parts[1] === 'demo' && parts[2] === 'members' && parts[4] === 'detail' && parts.length === 6;
    const isRoom = parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'members' && parts[5] === 'detail' && parts.length === 7;
    if (!isDemo && !isRoom) return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    const [id, tab] = isDemo ? [parts[3], parts[5]] : [parts[4], parts[6]];
    if (!isValidMemberId(id) || !(DETAIL_TABS as readonly string[]).includes(tab)) {
      send(res, 400, { error: 'bad_request' });
      return true;
    }
    let room: Room | null;
    let canEdit = false;
    // 모의 방은 변형 (?v=) 까지 다른 모의 경로와 같은 원본 (routes/demo.ts demoSource)
    const src = isDemo ? demoSource(demoPath, url.searchParams.get('v')) : null;
    if (src) room = src.room;
    else {
      if (!isValidRoomCode(parts[2])) {
        send(res, 404, { error: 'no_room' });
        return true;
      }
      room = store.getRoom(parts[2]);
      canEdit = mayEdit(store, parts[2], req);
    }
    if (!room) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    // 보기 링크에는 숨긴 멤버가 안 보임. 상세도 같은 규칙
    // 주소의 id = 공개 id (방 응답과 같음)
    const member = room.members.find((m) => publicId(m) === id && (canEdit || !m.hidden));
    if (!member) {
      send(res, 404, { error: 'no_member' });
      return true;
    }
    const head = memberHead(member);
    if (tab === 'summary') {
      // 보이는 멤버 + 대상 (편집 링크로 연 숨긴 멤버). 스냅샷을 붙여 육각형 심볼, 헥사 축이 읽게. id 는 공개 id
      // 방 기본 기간 안에서 (시즌 끝날 뒤 기록은 잘라 냄, 다른 탭과 같은 「시즌 누적」, 점검 7차 하8)
      const season = src ? { start: src.seasonStart, end: null } : seasonOf(room);
      const period = periodOf(room, null, season);
      const members = clipRoom({ members: withSnapshots(room.members.filter((m) => !m.hidden || m === member)).map((m) => ({ ...m, id: publicId(m) })) }, period).members;
      send(res, 200, { member: head, tab, fetchedAt: Date.now(), cached: true, data: memberSummary(members, id, { seasonStart: season.start }) });
      return true;
    }
    if (tab === 'history') {
      send(res, 200, { member: head, tab, fetchedAt: Date.now(), cached: true, data: historyView(member) });
      return true;
    }
    if (!isNexonTab(tab)) return false;
    if (isDemo) {
      const snap = demoEquipSnap(demoPath, member.id, src!.from, member.series.at(-1)?.d ?? src!.from);
      const file = JSON.parse(fs.readFileSync(demoDetailPath, 'utf8')) as Record<string, unknown>;
      send(res, 200, { member: head, tab, fetchedAt: room.refreshedAt, cached: true, demo: true, data: proxyIcons(demoDetailTab(file, member, tab, snap)) });
      return true;
    }
    // 넥슨 탭은 메이플 멤버만 (TFT 멤버는 ocid 가 없음, 라이엇 게임 이름을 닉네임으로 넥슨에 묻지 않음)
    if (memberGame(member) !== 'maple') {
      send(res, 404, { error: 'not_found' });
      return true;
    }
    if (!collector.hasKey) {
      send(res, 503, { error: 'no_key' });
      return true;
    }
    try {
      const got = await collector.get(room.code, member, tab);
      if (got === 'not_found') send(res, 404, { error: 'not_found' });
      else if (got === 'upstream') send(res, 502, { error: 'upstream' });
      else send(res, 200, { member: head, ...got, data: proxyIcons(got.data) });
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      // 몫 초과 (budget, detail_quota) 는 스택 없이 한 줄, 닉네임 없이 (보기 링크로 로그를 부풀리지 못하게)
      if (reason === 'budget' || reason === 'detail_quota') console.warn(`[maple-room] 상세 ${tab}: ${reason}`);
      else console.error('[maple-room] 상세 실패:', tab, error);
      if (reason === 'budget') send(res, 503, { error: 'budget' });
      else if (reason === 'detail_quota') send(res, 429, { error: 'detail_quota' });
      else send(res, 502, { error: 'upstream' });
    }
    return true;
  };
}
