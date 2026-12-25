/**
 * 「우리」 의 기간 하나 (최근 7일이나 한 달) 요약. 순수 함수
 * - lineup = 사람마다 가장 오래 한 게임. 롤과 스팀은 잰 시간, 롤토체스는 판마다 어림
 *   메이플과 로아는 시간을 안 줘서 어림: 메이플은 그날 방에서 가장 많이 번 사람이 90분, 나머지는 번 만큼의 비율. 로아는 레벨이 오른 날 60분
 *   (날 수로 고르면 날마다 조금씩 오르는 메이플이 모두의 칸을 차지함)
 * - best = 친구 사이의 큰 숫자 넷까지. 둘 사이 이야기가 먼저, 모자라면 개인 기록
 * - ranks = 게임마다 그 게임을 한 친구끼리만. 판이 적은 사람 (ranksLeast) 과 구경만 하는 사람은 등수 없이 뒤에
 * - met = 둘 이상이 같은 판에 있던 날. 자정을 넘긴 자리는 시작한 날
 */
import { addDays, kstDate } from './derive/common.ts';
import type { GameId } from './games/adapter.ts';
import type { LolGame } from './games/lol/log.ts';
import type { RecentGame } from './games/tft/recent.ts';

const GAP_MS = 90 * 60_000;
/** 시간을 안 주는 게임의 어림 (분): 롤토체스 한 판, 메이플 그날 방 최고, 로아 오른 날 */
const TFT_MIN = 33, MAPLE_MIN = 90, LOA_MIN = 60;
const BEST_MAX = 4, KILLS_LEAST = 10, RIVAL_LEAST = 5, NIGHT_LEAST_MS = 3600e3;

export interface PeriodRow {
  id: string;
  /** 그 게임을 겨루나 (그 게임 멤버가 모두 구경만이면 아님). 게임을 안 주면 하나라도 겨루나 */
  racing: (game?: GameId) => boolean;
  games: RecentGame[];
  lol: LolGame[];
  /** 날짜 -> 스팀 게임 번호 -> 분 */
  steam: Map<string, Map<string, number>>;
  /** 날짜 -> 번 경험치 (억) */
  gains: Map<string, number>;
  /** 날짜 -> 오른 아이템 레벨 */
  honed: Map<string, number>;
}
export interface Lineup {
  id: string;
  g: GameId;
  /** 경험치 (억), 판 수, 분, 레벨 */
  v: number;
  /** 롤토체스 평균 등수 */
  avg?: number;
  /** 많이 한 순 [챔피언이나 스팀 게임, 판 수나 분] */
  picks: Array<[string, number]>;
}
export type Best =
  | { k: 'duo'; ids: string[]; w: number; n: number }
  | { k: 'rival'; ids: string[]; a: number; b: number }
  | { k: 'long'; ids: string[]; ms: number; d: string; of: GameId[] }
  | { k: 'kills'; ids: string[]; v: number; q: LolGame['q'] }
  | { k: 'exp' | 'steam' | 'loa' | 'games'; ids: string[]; v: number };
export interface Rank {
  g: GameId;
  /** at = 등수. 판이 적거나 겨룰 사람이 없으면 null */
  list: Array<{ id: string; v: number; n?: number; at: number | null }>;
}
export interface Period {
  met: string[];
  best: Best[];
  ranks: Rank[];
  lineup: Lineup[];
}

const eight = (g: RecentGame) => g.k !== 'double' && g.k !== 'other';
const sum = (l: Iterable<number>) => [...l].reduce((a, b) => a + b, 0);
const round2 = (n: number) => Math.round(n * 100) / 100;
/** 등수를 매기는 최소 판 수: 날이 지날수록 3판에서 8판까지 */
export const ranksLeast = (days: number): number => Math.min(8, Math.max(3, Math.round(days / 4)));

function count(list: Iterable<[string, number]>): Array<[string, number]> {
  const out = new Map<string, number>();
  for (const [k, n] of list) out.set(k, (out.get(k) ?? 0) + n);
  return [...out].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
const minutes = (r: PeriodRow) => sum([...r.steam.values()].flatMap((x) => [...x.values()]));

/** most = 날짜 -> 그날 방에서 가장 많이 번 경험치 */
function lineupOf(r: PeriodRow, most: Map<string, number>): Lineup | null {
  const eights = r.games.filter(eight), id = r.id;
  const all: Array<{ min: number; line: Lineup }> = [
    { min: sum(r.lol.map((g) => g.s)) / 60, line: { id, g: 'lol', v: r.lol.length, picks: count(r.lol.map((g) => [String(g.c), 1])) } },
    { min: r.games.length * TFT_MIN, line: { id, g: 'tft', v: r.games.length, ...(eights.length ? { avg: sum(eights.map((g) => g.p)) / eights.length } : {}), picks: count(r.games.flatMap((g) => (g.u ?? []).map(([u]): [string, number] => [u, 1]))) } },
    { min: minutes(r), line: { id, g: 'steam', v: minutes(r), picks: count([...r.steam.values()].flatMap((x) => [...x])) } },
    { min: sum([...r.gains].map(([d, v]) => (v > 0 ? (MAPLE_MIN * v) / most.get(d)! : 0))), line: { id, g: 'maple', v: sum(r.gains.values()), picks: [] } },
    { min: r.honed.size * LOA_MIN, line: { id, g: 'loa', v: round2(sum(r.honed.values())), picks: [] } },
  ];
  return all.filter((x) => x.min > 0).sort((a, b) => b.min - a.min)[0]?.line ?? null;
}

interface Seat { id: string; at: number; ms: number; g: GameId; r: Array<{ id: string; p: number; lol?: LolGame }>; eight: boolean }
/** 둘 이상이 같이 있던 판, 오래된 순 */
function shared(rows: Array<Pick<PeriodRow, 'id' | 'games' | 'lol'>>): Seat[] {
  const out = new Map<string, Seat>();
  const put = (id: string, at: number, ms: number, g: GameId, is8: boolean, who: Seat['r'][number]) => {
    const x = out.get(`${g}${id}`) ?? { id, at, ms, g, r: [], eight: is8 };
    x.r.push(who);
    out.set(`${g}${id}`, x);
  };
  for (const r of rows) {
    for (const g of r.lol) put(g.id, g.at, g.s * 1000, 'lol', false, { id: r.id, p: 0, lol: g });
    for (const g of r.games) put(g.id, g.at, 0, 'tft', eight(g), { id: r.id, p: g.p });
  }
  return [...out.values()].filter((x) => x.r.length > 1).sort((a, b) => a.at - b.at);
}
function sittings(list: Seat[]): Seat[][] {
  const out: Seat[][] = [];
  for (const x of list) {
    const last = out.findLast((l) => x.at - x.ms - l.at(-1)!.at <= GAP_MS && l.some((y) => y.r.some((a) => x.r.some((b) => a.id === b.id))));
    if (last) last.push(x);
    else out.push([x]);
  }
  return out;
}

/** 하나뿐인 최고만. 같은 값이 둘 이상이면 이야기가 안 됨 */
function only<T>(list: T[], val: (x: T) => number, then: (x: T) => number = () => 0): T | null {
  const s = [...list].sort((a, b) => val(b) - val(a) || then(b) - then(a));
  return s[0] && (!s[1] || val(s[0]) !== val(s[1]) || then(s[0]) !== then(s[1])) ? s[0] : null;
}

function bestOf(rows: PeriodRow[], seats: Seat[], sat: Seat[][], least: number): Best[] {
  const out: Best[] = [], racing = new Set(rows.filter((r) => r.racing('tft')).map((r) => r.id));
  const pairs = new Map<string, { ids: string[]; w: number; n: number; a: number; b: number; m: number }>();
  for (const x of seats) x.r.forEach((p, i) => {
    for (const q of x.r.slice(i + 1)) {
      const [a, b] = p.id < q.id ? [p, q] : [q, p], key = `${a.id}|${b.id}`;
      const pair = pairs.get(key) ?? { ids: [a.id, b.id], w: 0, n: 0, a: 0, b: 0, m: 0 };
      pairs.set(key, pair);
      if (a.lol && b.lol && a.lol.t === b.lol.t) { pair.n += 1; pair.w += a.lol.w; }
      if (x.eight && a.p !== b.p) { pair.m += 1; if (a.p < b.p) pair.a += 1; else pair.b += 1; }
    }
  });
  const list = [...pairs.values()];
  const duo = only(list.filter((p) => p.n >= least && p.w * 2 > p.n), (p) => p.w / p.n, (p) => p.n);
  if (duo) out.push({ k: 'duo', ids: duo.ids, w: duo.w, n: duo.n });
  const rival = only(list.filter((p) => p.m >= RIVAL_LEAST && p.ids.every((id) => racing.has(id))), (p) => p.m, (p) => -Math.abs(p.a - p.b));
  if (rival) out.push(rival.a >= rival.b ? { k: 'rival', ids: rival.ids, a: rival.a, b: rival.b } : { k: 'rival', ids: [...rival.ids].reverse(), a: rival.b, b: rival.a });
  const span = (l: Seat[]) => l.at(-1)!.at - (l[0]!.at - l[0]!.ms);
  const long = only(sat.filter((l) => l.length > 1 && span(l) >= NIGHT_LEAST_MS), span);
  if (long) out.push({ k: 'long', ids: count(long.flatMap((x) => x.r.map((r): [string, number] => [r.id, 1]))).map(([id]) => id), ms: span(long), d: startOf(long), of: [...new Set(long.map((x) => x.g))] });
  const kill = only(rows.flatMap((r) => (r.racing('lol') && r.lol.length ? [{ id: r.id, g: r.lol.reduce((a, b) => (b.k > a.k ? b : a)) }] : [])), (x) => x.g.k);
  if (kill && kill.g.k >= KILLS_LEAST) out.push({ k: 'kills', ids: [kill.id], v: kill.g.k, q: kill.g.q });
  const solo = (k: 'exp' | 'steam' | 'loa' | 'games', val: (r: PeriodRow) => number, from: number) => { const r = only(rows, val); if (r && val(r) >= from) out.push({ k, ids: [r.id], v: val(r) }); };
  solo('exp', (r) => (r.racing('maple') ? sum(r.gains.values()) : 0), 1);
  solo('steam', (r) => (r.racing('steam') ? minutes(r) : 0), 60);
  solo('games', (r) => (r.racing('lol') ? r.lol.length : 0) + (r.racing('tft') ? r.games.length : 0), 5);
  solo('loa', (r) => (r.racing('loa') ? round2(sum(r.honed.values())) : 0), 1);
  return out.slice(0, BEST_MAX);
}

function ranksOf(rows: PeriodRow[], least: number): Rank[] {
  const make = (g: GameId, days: (r: PeriodRow) => number, val: (r: PeriodRow) => { v: number; n?: number; sort?: number; ok?: boolean } | null) => {
    const list = rows.flatMap((r) => { const x = val(r); return x ? [{ id: r.id, ...x, fit: r.racing(g) && x.ok !== false }] : []; });
    const by = (x: (typeof list)[number]) => x.sort ?? x.v, able = list.filter((x) => x.fit).sort((a, b) => by(b) - by(a) || (b.n ?? 0) - (a.n ?? 0));
    const rest = list.filter((x) => !x.fit).sort((a, b) => (b.n ?? b.v) - (a.n ?? a.v));
    return { g, days: sum(rows.map(days)), list: [...able, ...rest].map((x) => ({ id: x.id, v: x.v, ...(x.n === undefined ? {} : { n: x.n }), at: x.fit && able.length > 1 ? 1 + able.filter((y) => by(y) > by(x)).length : null })) };
  };
  const days = (l: Array<{ at: number }>) => new Set(l.map((g) => kstDate(g.at))).size;
  return [
    make('lol', (r) => days(r.lol), (r) => (r.lol.length ? { v: r.lol.filter((g) => g.w).length / r.lol.length, n: r.lol.length, ok: r.lol.length >= least } : null)),
    make('tft', (r) => days(r.games), (r) => { const p = r.games.filter(eight).map((g) => g.p), v = sum(p) / p.length; return p.length ? { v, sort: -v, n: p.length, ok: p.length >= least } : null; }),
    make('maple', (r) => [...r.gains.values()].filter((v) => v > 0).length, (r) => { const v = sum(r.gains.values()); return v > 0 ? { v } : null; }),
    make('steam', (r) => r.steam.size, (r) => { const v = minutes(r); return v > 0 ? { v } : null; }),
    make('loa', (r) => r.honed.size, (r) => { const v = round2(sum(r.honed.values())); return v > 0 ? { v } : null; }),
  ].filter((x) => x.list.length).sort((a, b) => b.days - a.days).map(({ g, list }) => ({ g, list }));
}

const startOf = (l: Seat[]): string => kstDate(l[0]!.at - l[0]!.ms);
/**
 * rows = 이 기간 것만 담긴 사람들 (보일 순서대로), days = 기간의 지나간 날 수
 * near = 앞뒤 하루까지 넓힌 판: 자정을 넘긴 자리가 두 기간에 다 들지 않고 시작한 날이 든 기간에만
 */
export function periodOf(rows: PeriodRow[], days: number, near?: { rows: Array<Pick<PeriodRow, 'id' | 'games' | 'lol'>>; span: Span }): Period {
  const seats = shared(rows), least = ranksLeast(days);
  const sat = near ? sittings(shared(near.rows)).filter((l) => startOf(l) >= near.span.from && startOf(l) <= near.span.to) : sittings(seats);
  const most = new Map<string, number>();
  for (const r of rows) for (const [d, v] of r.gains) most.set(d, Math.max(most.get(d) ?? 0, v));
  return {
    met: [...new Set(sat.map(startOf))].sort(),
    best: bestOf(rows, seats, sat, least), ranks: ranksOf(rows, least), lineup: rows.flatMap((r) => lineupOf(r, most) ?? []),
  };
}

export interface Span { from: string; to: string }
/** 'YYYY-MM' 의 첫날과 마지막 날. 이번 달이면 오늘까지 */
export function monthSpan(month: string, today: string): Span {
  const last = addDays(`${nextMonth(month)}-01`, -1);
  return { from: `${month}-01`, to: last < today ? last : today };
}
/** 'YYYY' 의 첫날과 마지막 날. 올해면 오늘까지 */
export const yearSpan = (year: string, today: string): Span => ({ from: `${year}-01-01`, to: `${year}-12-31` < today ? `${year}-12-31` : today });
/** 주소의 기간 (YYYY-MM 이나 YYYY). 기록이 있는 첫 달부터 이번 달까지가 아니면 null */
export function periodAsked(raw: string | null | undefined, first: string, today: string): { month: string; year?: undefined; span: Span } | { year: string; month?: undefined; span: Span } | null {
  const last = today.slice(0, 7);
  if (raw && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(raw)) return raw >= first && raw <= last ? { month: raw, span: monthSpan(raw, today) } : null;
  return raw && /^\d{4}$/.test(raw) && raw >= first.slice(0, 4) && raw <= last.slice(0, 4) ? { year: raw, span: yearSpan(raw, today) } : null;
}
const shift = (month: string, n: number): string => { const [y, m] = month.split('-').map(Number) as [number, number]; return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
export const nextMonth = (month: string): string => shift(month, 1);
export const prevMonth = (month: string): string => shift(month, -1);
