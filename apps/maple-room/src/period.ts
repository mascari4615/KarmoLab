/**
 * 계산 기간 하나 (시즌 경과 일수와 보는 사람의 기간). 읽기 API 가 모두 이 파일의 함수로 기간을 정함.
 * - 방 기본 = 방 설정의 시즌 (room-settings.ts seasonOf). from = 시즌 시작일, to = min(가장 늦은 기록, 시즌 끝날)
 * - 일수 = 시작일을 1일째로 센 to 까지 (derive/common.ts seasonDay). D+N, 시즌 N일째, 결산 시즌 일수, 클럽 일수가 같은 값
 * - 보는 사람 기간 (?from=YYYY-MM-DD&to=YYYY-MM-DD, to 는 없으면 가장 늦은 기록): 방 설정은 안 바뀜 (쓰기 아님).
 *   from 이 방 첫 기록보다 앞, to 가 가장 늦은 기록보다 뒤, from > to, 400일 넘음, 없는 날짜면 방 기본으로
 * - 기간 끝 (to) 뒤의 기록은 계산 전에 잘라 냄 (clipRoom). 그래서 시즌 끝날이 지나면 결투, 리그, 칭호, 짝, 내기가 그날에 고정. 투표 판정은 안 자름 (끝날이 주 중간이면 그 주 마지막 날 확정값이 영영 없어 대기로 남으므로)
 * - 공유 미리보기 (/s/), 투표, 내기 판정, 쓰기 놀이는 늘 방 기본 (보는 사람 기간을 받지 않음)
 */
import { dayDiff, seasonDay } from './derive/common.ts';
import { isRealDate, seasonOf, type RoomSettings, type Season } from './room-settings.ts';

/** 보는 사람 기간 최대 일수 */
export const PERIOD_MAX_DAYS = 400;

export interface Period {
  from: string;
  to: string;
  /** from 을 1일째로 센 to 의 날 수 (from 이 to 뒤면 0) */
  days: number;
  source: 'room' | 'viewer';
}

interface SeriesHolder {
  hidden?: boolean;
  series?: Array<{ d: string }>;
}

/** 보이는 멤버 기록의 첫 날과 끝 날 (기록 없으면 null) */
export function recordSpan(members: SeriesHolder[]): { first: string | null; last: string | null } {
  let first: string | null = null;
  let last: string | null = null;
  for (const m of members) {
    if (m.hidden) continue;
    for (const p of m.series ?? []) {
      if (!first || p.d < first) first = p.d;
      if (!last || p.d > last) last = p.d;
    }
  }
  return { first, last };
}

/** 방 기본 기간. 기록이 없으면 to = 시즌 시작일 */
export function roomPeriod(season: Season, last: string | null): Period {
  let to = last ?? season.start;
  if (season.end && season.end < to) to = season.end;
  // 시즌 시작이 가장 늦은 기록보다 뒤 (오늘 시작했고 아직 수집 전) 면 시작일 하루 (1일째). 결산과 배지가 같은 1
  if (to < season.start) to = season.start;
  return { from: season.start, to, days: seasonDay(season.start, to), source: 'room' };
}

/** 보는 사람 기간 검증. 맞으면 그 기간, 아니면 null */
export function viewerPeriod(fromRaw: unknown, toRaw: unknown, first: string | null, last: string | null): Period | null {
  if (!first || !last || !isRealDate(fromRaw)) return null;
  const to = toRaw == null || toRaw === '' ? last : toRaw;
  if (!isRealDate(to)) return null;
  if (fromRaw < first || to > last || fromRaw > to || dayDiff(fromRaw, to) + 1 > PERIOD_MAX_DAYS) return null;
  return { from: fromRaw, to, days: seasonDay(fromRaw, to), source: 'viewer' };
}

/**
 * 요청 하나의 기간. query 가 없거나 (공유, 투표, 쓰기 놀이) 틀리면 방 기본.
 * season 을 주면 방 설정 대신 그것 (모의 방의 창 첫날 시즌)
 */
export function periodOf(room: { settings?: RoomSettings; members: SeriesHolder[] }, query?: URLSearchParams | null, season: Season = seasonOf(room)): Period {
  const { first, last } = recordSpan(room.members);
  const fromRaw = query?.get('from');
  if (fromRaw != null) {
    const v = viewerPeriod(fromRaw, query?.get('to'), first, last);
    if (v) return v;
  }
  return roomPeriod(season, last);
}

/** 계산에 쓰는 시즌 (보는 사람 기간이면 그 기간이 시즌 자리에) */
export const computeSeason = (p: Period, season: Season): Season => (p.source === 'viewer' ? { start: p.from, end: p.to } : season);

/** 기간 끝 뒤 기록을 잘라 낸 방 (자를 것 없으면 같은 객체). 멤버의 다른 필드는 그대로 */
export function clipRoom<R extends { members: Array<{ series: Array<{ d: string }> }> }>(room: R, p: Period): R {
  if (!room.members.some((m) => m.series.some((x) => x.d > p.to))) return room;
  return { ...room, members: room.members.map((m) => (m.series.some((x) => x.d > p.to) ? { ...m, series: m.series.filter((x) => x.d <= p.to) } : m)) };
}

/** 캐시 열쇠 조각. 방 기본이면 빈 문자열 (기존 열쇠 그대로) */
export const periodKey = (p: Period): string => (p.source === 'viewer' ? `|pv${p.from}~${p.to}` : '');

/**
 * 방 머리 시즌 배지. day = 방 기본 기간 일수, left = 끝날까지 남은 날 (가장 늦은 기록 포함, 끝날이면 1), over = 끝날 지남.
 * 보는 사람 기간과 상관없이 늘 방 시즌
 */
export function seasonBadge(season: Season, last: string | null) {
  const today = last ?? season.start;
  const end = season.end;
  return { day: roomPeriod(season, last).days, left: end && today <= end ? dayDiff(today, end) + 1 : null, over: Boolean(end && today > end) };
}

/** 응답에 싣는 모양 */
export const periodJson = (p: Period) => ({ from: p.from, to: p.to, days: p.days, source: p.source });
