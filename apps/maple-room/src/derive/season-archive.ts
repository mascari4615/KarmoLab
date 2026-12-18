/**
 * 시즌 보관함 (2차 B28). 방장 (편집 링크) 이 시즌을 끝내면 그 시즌의 최종 순위, 메달, 결산을 글자와 숫자로 얼려 저장.
 * - 얼린 값은 문자열과 수만 (BigInt 없음). 이후 기록이 늘거나 과거 채우기, 숨김이 있어도 보관본은 그대로
 * - 순위 = 끝날 기준 총 경험치 (첫 화면 순위와 같은 기준). 시즌 증가, 메달, 기간 칭호는 결산 (derive/recap.ts season) 그대로
 * - 새 시즌 시작일 = 끝날 다음 날. 경로가 방 설정 시즌 시작일을 그날로 바꿈
 * 순수 함수. 시각은 인자로
 */
import { addDays, formatExp, shortDate } from './common.ts';
import { lastOnOrBefore, type DerivedRoom } from './exp.ts';
import { recap } from './recap.ts';

export const SEASON_ARCHIVE_RULES = {
  /** 방마다 보관 시즌 수. 넘으면 가장 오래된 것부터 버림 */
  maxSeasons: 8,
  /** 보관본 하나의 JSON 크기 상한 (12명이면 약 4KB) */
  maxBytes: 16_000,
  /** 시즌 최소 일수 (하루짜리 시즌으로 보관함을 채우지 않게) */
  minDays: 7,
} as const;

export interface FrozenRow {
  /** 구경만 (2차 B15) 멤버는 null (순위 밖, 기록은 남김) */
  rank: number | null;
  memberId: string;
  name: string;
  cls: string;
  lv: number | null;
  rate: number | null;
  totalText: string | null;
  gainText: string;
  title: string;
  titles: string[];
  medals: { gold: number; silver: number; bronze: number };
  grade: string | null;
}

export interface FrozenSeason {
  /** 보관 번호 (방 안에서 1 부터) */
  no: number;
  start: string;
  end: string;
  rangeText: string;
  days: number;
  /** 얼린 시각 (ms) */
  frozenAt: number;
  rows: FrozenRow[];
  room: { gainText: string; levels: number; bestDay: { name: string; d: string; gainText: string } | null };
}

export type EndSeasonError = 'bad_date' | 'too_short' | 'end_future' | 'empty';

/** 끝날 검증. 시작일 + 6일 이상, 방 기록 마지막 날 이하 */
export function checkSeasonEnd(start: string, end: string, lastDay: string): EndSeasonError | null {
  if (end > lastDay) return 'end_future';
  if (end < addDays(start, SEASON_ARCHIVE_RULES.minDays - 1)) return 'too_short';
  return null;
}

/** spectators = 얼리는 때 「구경만」 멤버 (순위 번호 없이 맨 뒤) */
export function freezeSeason(room: DerivedRoom, start: string, end: string, no: number, frozenAt: number, spectators: Set<string> = new Set()): FrozenSeason {
  const r = recap(room, 'season', start, end);
  const standing = room.tracks
    .map((t) => ({ t, p: lastOnOrBefore(t, end) }))
    .filter((x) => x.p && !x.p.virtual && x.p.d >= start)
    .sort((a, b) => Number(spectators.has(a.t.id)) - Number(spectators.has(b.t.id)) || (b.p!.T > a.p!.T ? 1 : b.p!.T < a.p!.T ? -1 : a.t.name.localeCompare(b.t.name)));
  const byId = new Map(r.members.map((m) => [m.memberId, m]));
  const rows: FrozenRow[] = standing.map(({ t, p }, i) => {
    const m = byId.get(t.id);
    return {
      rank: spectators.has(t.id) ? null : i + 1,
      memberId: t.id,
      name: t.name,
      cls: t.cls,
      lv: p!.lv,
      rate: p!.rate,
      totalText: formatExp(p!.T),
      gainText: m?.gainText ?? '+0',
      title: m?.title ?? '',
      titles: m?.titles ?? [],
      medals: m?.medals ?? { gold: 0, silver: 0, bronze: 0 },
      grade: m?.grade ?? null,
    };
  });
  return {
    no,
    start: r.from,
    end: r.to,
    rangeText: `${shortDate(r.from)} ~ ${shortDate(r.to)}`,
    days: r.days,
    frozenAt,
    rows,
    room: { gainText: r.room.gainText, levels: r.room.levels, bestDay: r.room.bestDay ? { name: r.room.bestDay.name, d: r.room.bestDay.d, gainText: r.room.bestDay.gainText } : null },
  };
}

/** 보관함에 넣기: 상한을 넘으면 오래된 것부터 버림. 버린 수도 돌려줌 */
export function pushSeason(list: FrozenSeason[], s: FrozenSeason): { list: FrozenSeason[]; dropped: number } {
  const next = [...list, s];
  const dropped = Math.max(0, next.length - SEASON_ARCHIVE_RULES.maxSeasons);
  return { list: next.slice(dropped), dropped };
}

/** 보이는 모양: 보기 링크에는 지금 숨긴 멤버의 공개 id 를 빼고 이름만 (얼린 이름) */
export function publicSeasons(list: FrozenSeason[], visibleIds: Set<string> | null) {
  return [...list].reverse().map((s) => ({ ...s, rows: s.rows.map((r) => (visibleIds && !visibleIds.has(r.memberId) ? { ...r, memberId: '' } : r)) }));
}
