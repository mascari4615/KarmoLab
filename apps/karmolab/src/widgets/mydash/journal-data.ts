/**
 * 그림일지 자료와 셈. 화면 없음
 *
 * 읽는 곳은 memo `data/journal/` (만드는 쪽은 memo scripts/journal), 고친 것은 이벤트 브랜치
 * `journal/events/<YYYY-MM>/<epoch-ms>-<device6>-<nonce4>.json` 에 추가만. 북마크와 같은 규약
 */
import type { DashRepoRead, DashRepoWrite } from './kit';
import type { ThumbKind, ThumbSpec } from './journal-thumb';

export const DIR = 'data/journal';
export const EVENTS = 'journal/events';

export interface DayRec {
  d: string;
  k: ThumbKind;
  t: string[];
  hl?: string; c?: string; e?: string; p?: string; n?: string; g?: string; s?: number;
  /** 본인 말이 아니라 기록을 보고 적은 글 */
  a?: number;
  /** 기억할 만한 정도 1~5. 화면에 안 냄 */
  w: number;
  /** 그날 이야기 */
  x: string;
  /** 본인 말 그대로 */
  q?: string[];
  /** 이어지는 날과 까닭 */
  to?: Array<[string, string]>;
}
/** c 는 표지 캐릭터. 그 달의 큰 날과 이웃 달에 안 겹치게 만드는 쪽이 고름 */
export interface MonthRec { m: string; s?: string; x: string; best: string[]; c?: string }
export interface YearDoc { year: number; s?: string; x?: string; best?: string[]; c?: string; months: MonthRec[]; days: DayRec[] }

/** 미리 구운 작은 그림 한 장. cells 는 날마다 칸 번호, -1 은 구운 뒤에 바뀐 날. 없으면 날 순서 그대로. free 는 칸마다 글이 없는 구석 (Free 의 자리 번호) */
export interface SheetArt { file: string; w: number; h: number; cols: number; rows: number; gap: number; cells?: number[]; free?: string }
export interface CastArt { file: string; at: Record<string, [number, number, number, number, number, number, number]>; big: Record<string, string>; keep: number }
/** 모음집. 썸네일 칸은 하루와 같은 모양, count 는 그 말이 나온 날 수 */
export interface SetRec {
  id: string; name: string; x: string;
  k: ThumbKind; t: string[]; hl?: string; c?: string; e?: string; n?: string; g?: string;
  count?: number;
  items: Array<[string, string]>;
}
export interface YearIndex { y: number; s?: string; x?: string; best?: string[]; c?: string; days: string; w: string; wall?: SheetArt; months: MonthRec[] }
export interface JournalIndex {
  v: number;
  years: YearIndex[];
  cast: CastArt | null;
  covers: (SheetArt & { ids: string[] }) | null;
  /** 앞으로 정해진 날 */
  ahead: Array<[string, string]>;
  sets: SetRec[];
}

/** 그날 원문. 만드는 쪽은 memo scripts/journal/lib/store.mjs 의 rawOf */
export interface RawDay {
  titles?: string[]; diary?: string[]; url?: string;
  chat?: Array<[string, string, number?]>;
  said?: string[];
  posts?: Array<[string, string]>;
  commits?: { n: number; from: string; to: string; list: string[]; ai?: number };
  saved?: { n: number; list: Array<[string, string]> };
  watch?: { n: number; top: Array<[string, number]> };
  ai?: number;
  pics?: Array<[string, string]>;
}

/** 화면에서 고친 것 하나. set 이 null 이면 처음 것으로 */
export interface JournalEvent { type: 'journal-edit'; d: string; at: number; set: Partial<Omit<DayRec, 'd'>> | null; hide?: boolean }

/* ── 날짜 ── */

const DAY = /^(19|20)\d{2}-\d{2}-\d{2}$/;
const MS = 86400000;
export const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'] as const;
const utc = (day: string): number => Date.parse(day + 'T00:00:00Z');
export const isDay = (s: string): boolean => DAY.test(s) && Number.isFinite(utc(s)) && new Date(utc(s)).toISOString().slice(0, 10) === s;
export const plus = (day: string, n: number): string => new Date(utc(day) + n * MS).toISOString().slice(0, 10);
export const between = (a: string, b: string): number => Math.round((utc(b) - utc(a)) / MS);
export const weekday = (day: string): string => WEEKDAY[new Date(utc(day)).getUTCDay()]!;
/** 월요일부터 일요일 */
export function weekOf(day: string): [string, string] {
  const from = plus(day, -((new Date(utc(day)).getUTCDay() + 6) % 7));
  return [from, plus(from, 6)];
}
export const monthEnd = (m: string): string => plus(plus(m + '-28', 4).slice(0, 7) + '-01', -1);
const md = (day: string): string => Number(day.slice(5, 7)) + '월 ' + Number(day.slice(8)) + '일';
export const dayName = (day: string): string => day.slice(0, 4) + '년 ' + md(day) + ' ' + weekday(day) + '요일';
export const dayShort = (day: string): string => Number(day.slice(5, 7)) + '.' + Number(day.slice(8)) + ' ' + weekday(day);

/* ── 자리 (주소) ── */

export type Place =
  | { view: 'all' } | { view: 'year'; y: number } | { view: 'month'; m: string } | { view: 'span'; from: string; to: string } | { view: 'day'; d: string }
  | { view: 'sets' } | { view: 'set'; id: string } | { view: 'find'; q: string };

/** 해시에서 방 이름을 뺀 나머지 조각을 자리로. 모르는 것은 전부 보기 */
export function placeOf(parts: string[]): Place {
  const a = parts[0] || '';
  if (a === 's') return parts[1] ? { view: 'set', id: parts[1] } : { view: 'sets' };
  if (a === 'q') return { view: 'find', q: parts[1] || '' };
  if (isDay(a)) return { view: 'day', d: a };
  if (/^(19|20)\d{2}$/.test(a)) return { view: 'year', y: Number(a) };
  if (/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(a)) return { view: 'month', m: a };
  const span = a.split('~');
  if (span.length === 2 && isDay(span[0]!) && isDay(span[1]!) && span[0]! <= span[1]!) return { view: 'span', from: span[0]!, to: span[1]! };
  return { view: 'all' };
}
export function partsOf(p: Place): string[] {
  switch (p.view) {
    case 'year': return [String(p.y)];
    case 'month': return [p.m];
    case 'span': return [p.from + '~' + p.to];
    case 'day': return [p.d];
    case 'sets': return ['s'];
    case 'set': return ['s', p.id];
    case 'find': return ['q', p.q];
    default: return [];
  }
}
export const hrefOf = (p: Place): string => '#' + ['journal', ...partsOf(p)].map(encodeURIComponent).join('/');

/** 자리가 덮는 기간. 모음집과 찾기는 없음 */
export function rangeOf(p: Place, days: string[]): [string, string] | null {
  if (p.view === 'day') return [p.d, p.d];
  if (p.view === 'span') return [p.from, p.to];
  if (p.view === 'month') return [p.m + '-01', monthEnd(p.m)];
  if (p.view === 'year') return [p.y + '-01-01', p.y + '-12-31'];
  if (p.view === 'all' && days.length) return [days[0]!, days[days.length - 1]!];
  return null;
}
export function placeName(p: Place, sets: SetRec[] = []): string {
  switch (p.view) {
    case 'day': return dayName(p.d);
    case 'month': return p.m.slice(0, 4) + '년 ' + Number(p.m.slice(5)) + '월';
    case 'year': return p.y + '년';
    case 'span': return p.from.slice(0, 4) + '년 ' + md(p.from) + ' ~ ' + (p.from.slice(0, 4) === p.to.slice(0, 4) ? '' : p.to.slice(0, 4) + '년 ') + md(p.to);
    case 'sets': return '모음집';
    case 'set': return sets.find((s) => s.id === p.id)?.name || '모음집';
    case 'find': return p.q ? '"' + p.q + '"' : '찾기';
    default: return '전부';
  }
}

export type Zoom = 'day' | 'week' | 'month' | 'year' | 'all';
/** 지금 보는 날을 가운데 두고 기간을 넓히거나 좁힘 */
export function zoomTo(z: Zoom, focus: string): Place {
  if (z === 'day') return { view: 'day', d: focus };
  if (z === 'week') { const [from, to] = weekOf(focus); return { view: 'span', from, to }; }
  if (z === 'month') return { view: 'month', m: focus.slice(0, 7) };
  if (z === 'year') return { view: 'year', y: Number(focus.slice(0, 4)) };
  return { view: 'all' };
}
export function zoomOf(p: Place): Zoom | null {
  if (p.view === 'span') { const [from, to] = weekOf(p.from); return from === p.from && to === p.to ? 'week' : null; }
  return p.view === 'day' || p.view === 'month' || p.view === 'year' || p.view === 'all' ? p.view : null;
}

/** 정렬된 날들에서 day 이상인 첫 자리 */
export function seek(days: string[], day: string): number {
  let lo = 0; let hi = days.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (days[mid]! < day) lo = mid + 1; else hi = mid; }
  return lo;
}
export const within = (days: string[], from: string, to: string): string[] => days.slice(seek(days, from), seek(days, plus(to, 1)));

/** 앞이나 뒤로 한 칸. 기록이 빈 기간은 건너뜀 */
export function step(p: Place, dir: 1 | -1, days: string[]): Place | null {
  const r = rangeOf(p, days);
  if (!r || p.view === 'all') return null;
  const at = dir > 0 ? seek(days, plus(r[1], 1)) : seek(days, r[0]) - 1;
  const next = days[at];
  if (!next) return null;
  const z = zoomOf(p);
  if (z) return zoomTo(z, next);
  const size = between(r[0], r[1]) + 1;
  return dir > 0 ? { view: 'span', from: next, to: plus(next, size - 1) } : { view: 'span', from: plus(next, 1 - size), to: next };
}

/** 다른 해의 같은 날. 가까운 해부터 */
export function sameDays(day: string, days: string[]): Array<[string, number]> {
  const tail = day.slice(4);
  return days.filter((d) => d !== day && d.endsWith(tail))
    .map((d): [string, number] => [d, Number(d.slice(0, 4)) - Number(day.slice(0, 4))])
    .sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]) || a[1] - b[1]);
}
/** 지난 해들의 오늘. 그날 기록이 없는 해는 사흘 안에서 가장 가까운 날, 그래도 모자라면 같은 해의 다음으로 가까운 날 */
export function pastDays(today: string, days: string[], want: number): Array<[string, string]> {
  const by: Array<Array<[string, string]>> = [];
  const first = Number((days[0] || today).slice(0, 4)); const now = Number(today.slice(0, 4));
  for (let y = now - 1; y >= first; y--) {
    const same = y + today.slice(4); const at = isDay(same) ? same : y + '-02-28';
    by.push(within(days, plus(at, -3), plus(at, 3)).sort((a, b) => Math.abs(between(at, a)) - Math.abs(between(at, b)) || (a < b ? 1 : -1))
      .map((d): [string, string] => [d, now - y + '년 전 ' + (d === at ? '오늘' : dayShort(d))]));
  }
  const out: Array<[string, string]> = [];
  for (let turn = 0; turn < 7 && out.length < want; turn++) for (const list of by) if (list[turn] && out.length < want) out.push(list[turn]!);
  return out;
}

/* ── 고친 것 얹기 ── */

export function isEvent(v: unknown): v is JournalEvent {
  const e = v as JournalEvent;
  return !!e && e.type === 'journal-edit' && typeof e.d === 'string' && isDay(e.d) && Number.isFinite(e.at) && (e.set === null || (typeof e.set === 'object' && !Array.isArray(e.set)));
}
/** 날마다 마지막 것 하나 */
export function lastEvents(list: JournalEvent[]): Map<string, JournalEvent> {
  const out = new Map<string, JournalEvent>();
  for (const e of [...list].sort((a, b) => a.at - b.at)) out.set(e.d, e);
  return out;
}
const EDITABLE = ['k', 't', 'hl', 'c', 'e', 'p', 'n', 'g', 's', 'a'] as const;
export function applyEvent(rec: DayRec, ev: JournalEvent | undefined): DayRec {
  if (!ev || !ev.set) return rec;
  const out: Record<string, unknown> = { ...rec };
  for (const key of EDITABLE) { const v = ev.set[key]; if (v === undefined || v === '' || v === null) delete out[key]; else out[key] = v; }
  if (!Array.isArray(out.t) || !out.k) return rec;
  return out as unknown as DayRec;
}

export const specOf = (r: DayRec): ThumbSpec => ({ id: r.d, k: r.k, t: r.t, hl: r.hl, c: r.c, e: r.e, p: r.p, n: r.n, g: r.g, s: r.s });
export const specOfSet = (r: SetRec): ThumbSpec => ({ id: 'set-' + r.id, k: r.k, t: r.t, hl: r.hl, c: r.c, e: r.e, n: r.n, g: r.g });
/** 썸네일 글 한 줄로 */
export const lineOf = (r: DayRec): string => (r.k === 'num' ? [r.n, ...r.t] : r.t).filter(Boolean).join(' ');

/* ── 기간 표지 ── */

/** 기간의 대표 날. 정해 둔 것이 없으면 w 가 큰 날, 같으면 고르게 떨어진 날 */
export function bestOf(recs: DayRec[], want: number, given: string[] = []): DayRec[] {
  const by = new Map(recs.map((r) => [r.d, r]));
  const out = given.map((d) => by.get(d)).filter((r): r is DayRec => !!r);
  if (out.length < want) {
    const rest = recs.filter((r) => !out.includes(r)).map((r, i) => ({ r, i })).sort((a, b) => b.r.w - a.r.w || ((a.i * 7919) % 101) - ((b.i * 7919) % 101));
    out.push(...rest.slice(0, want - out.length).map((v) => v.r));
  }
  return out.slice(0, want);
}

/** 이보다 긴 기간의 표지는 조용한 날이 있어도 평소 모양 */
const QUIET = 40;
/** 떠나보낸 날처럼 조용하면서 가장 큰 날. 있으면 표지와 그 밑의 글이 그날 것만 씀 */
export const quietIn = (recs: DayRec[]): DayRec[] => (recs.length <= QUIET ? recs.filter((r) => r.k === 'still' && r.w === 5) : []);
/** 기간 표지 한 장. 큰 숫자, 그 기간의 한마디, 대표 날의 사진과 캐릭터 */
export function coverOf(id: string, big: string, small: string, recs: DayRec[], phrase?: string, best: string[] = [], who?: string): ThumbSpec {
  const quiet = quietIn(recs); const top = quiet.length ? quiet : bestOf(recs, 12, best);
  const cast: string[] = who ? who.split('|') : [];
  if (!who) for (const r of top) if (r.c && !cast.includes(r.c)) cast.push(r.c);
  const pics: string[] = [];
  for (const r of quiet.length ? quiet : [...top, ...recs]) if (r.p && !pics.includes(r.p)) pics.push(r.p);
  const own = top.find((r) => !r.a && r.k !== 'num' && lineOf(r).length <= 16);
  const t = phrase || (quiet.length ? quiet[0]!.t[quiet[0]!.t.length - 1]! : own ? lineOf(own) : top[0] ? lineOf(top[0]) : '');
  return { id, k: 'vol', n: big, g: small || undefined, t: t ? [t] : [], c: cast.slice(0, 3).join('|') || undefined, p: pics.slice(0, 6).join('|') || undefined, ...(quiet.length ? { q: true } : {}) };
}
/** bare 는 해 이름을 뺀 달 표지. 한 해를 펼친 화면에서 같은 해가 열두 번 나오지 않게 */
export function coverFor(p: Place, recs: DayRec[], phrase?: string, best?: string[], bare = false, who?: string): ThumbSpec | null {
  if (!recs.length) return null;
  if (p.view === 'month') return coverOf(p.m, String(Number(p.m.slice(5))), bare ? '' : p.m.slice(0, 4) + '년', recs, phrase, best, who);
  if (p.view === 'year') return coverOf(String(p.y), String(p.y), '', recs, phrase, best, who);
  if (p.view === 'span') {
    const same = p.from.slice(0, 7) === p.to.slice(0, 7);
    const long = between(p.from, p.to) > 366;
    const big = same ? Number(p.from.slice(8)) + '~' + Number(p.to.slice(8)) : long ? p.from.slice(2, 4) + '~' + p.to.slice(2, 4) : Number(p.from.slice(5, 7)) + '~' + Number(p.to.slice(5, 7));
    const small = same ? p.from.slice(0, 4) + '년 ' + Number(p.from.slice(5, 7)) + '월' : long ? '' : p.from.slice(0, 4) + '년';
    return coverOf(p.from + '~' + p.to, big, small, recs, phrase, best);
  }
  return null;
}

/* ── 배치 ── */

export interface Spot { col: number; row: number; size: 1 | 2 }
/** rest 는 마지막 띠에 남은 자리 */
export interface Plan { spots: Spot[]; rows: number; rest: { col: number; row: number; cols: number }; cols: number; cell: [number, number] }
/** 큰 칸으로 놓을 때의 값. 기억할 만한 날은 크게, 아닌 날을 크게 하는 것은 손해 */
const BIG = [0, -0.2, -0.1, -0.05, 0.06, 0.12];
type Token = 'big' | 'pair' | 'one' | 'hole';
/**
 * 두 줄짜리 띠에 날짜 차례대로 놓음. 큰 날은 2x2, 작은 날은 이어진 것끼리 윗줄 먼저, 그다음 아랫줄.
 * 뒤의 날을 앞으로 당겨 빈칸을 메우지 않음. 대신 어느 날을 크게 할지를 바꿔 띠를 채움
 * 한 화면에 꽉 차는 칸 수를 고르고, text 면 마지막 띠에 글 자리를 남김. fixed 는 늘 큰 것 (표지)
 */
export function arrange(weights: number[], box: { w: number; h: number }, o: { gap: number; text: boolean; fixed: number[] }): Plan {
  const n = weights.length; let best: { cols: number; used: number; path: Token[] } | null = null; let top = -Infinity;
  for (let cols = 2; cols <= 14; cols++) {
    const cw = (box.w - o.gap * (cols - 1)) / cols; const ch = (cw * 9) / 16;
    if (cw < 116 && cols > 2) break;
    // at[i][u] = 앞의 i 칸을 u 열에 놓은 가장 좋은 값과 그때 마지막으로 놓은 것
    const wide = 2 * n + cols;
    const at = Array.from({ length: n + 1 }, () => new Float64Array(wide + 3).fill(-Infinity)); const last = Array.from({ length: n + 1 }, () => new Array<Token | undefined>(wide + 3));
    const put = (i: number, u: number, v: number, t: Token): void => { if (u <= wide && v > at[i]![u]!) { at[i]![u] = v; last[i]![u] = t; } };
    at[0]![0] = 0;
    for (let i = 0; i < n; i++) for (let u = 0; u < wide; u++) {
      const v = at[i]![u]!; if (v === -Infinity) continue;
      const w = Math.max(1, Math.min(5, weights[i]!)); const held = o.fixed.includes(i);
      if ((u % cols) + 2 <= cols) put(i + 1, u + 2, v + (held ? 0 : BIG[w]!), 'big'); else put(i, u + 1, v - 0.9, 'hole');
      if (held) continue;
      put(i + 1, u + 1, v - 0.7, 'one');
      if (i + 1 < n && !o.fixed.includes(i + 1)) put(i + 2, u + 1, v, 'pair');
    }
    for (let u = 1; u <= wide; u++) {
      const v = at[n]![u]!; if (v === -Infinity) continue;
      const bands = Math.ceil(u / cols); const rest = bands * cols - u; const fill = (bands * 2 * ch + o.gap * (bands * 2 - 1)) / box.h; const textW = rest * cw;
      const score = v - (fill > 1.005 ? 3 + (fill - 1) * 4 : (1 - fill) * 3)
        - (o.text ? (rest < 1 || textW < 300 ? 3 : textW > 1000 ? 0.9 : Math.abs(textW - 620) / 1500) : rest * 0.9);
      if (score <= top) continue;
      const path: Token[] = [];
      for (let i = n, k = u; i || k;) { const t = last[i]![k]!; path.unshift(t); k -= t === 'big' ? 2 : 1; i -= t === 'pair' ? 2 : t === 'hole' ? 0 : 1; }
      top = score; best = { cols, used: u, path };
    }
  }
  const { cols, used, path } = best!; const spots: Spot[] = []; let i = 0; let u = 0; let run: number[] = [];
  const flush = (): void => {
    const k = Math.ceil(run.length / 2); const col = ((u - 1) % cols) - k + 1; const row = 2 * Math.floor((u - 1) / cols);
    run.forEach((v, j) => { spots[v] = { col: col + (j < k ? j : j - k), row: row + (j < k ? 0 : 1), size: 1 }; }); run = [];
  };
  for (const t of path) {
    if (run.length && (t === 'big' || t === 'hole' || u % cols === 0)) flush();
    if (t === 'big') { spots[i++] = { col: u % cols, row: 2 * Math.floor(u / cols), size: 2 }; u += 2; continue; }
    if (t !== 'hole') { run.push(i++); if (t === 'pair') run.push(i++); }
    u += 1;
  }
  if (run.length) flush();
  const cw = (box.w - o.gap * (cols - 1)) / cols; const bands = Math.ceil(used / cols); const rest = bands * cols - used;
  return { spots, rows: bands * 2, rest: { col: cols - rest, row: bands * 2 - 2, cols: rest }, cols, cell: [cw, (cw * 9) / 16] };
}

/* ── 아래 줄의 자 ── */

export interface Rail { at: number[]; ahead: number[]; size: number }
/** 기록한 날마다 한 칸. 여섯 날 넘게 빈 곳은 줄여서 벌리고, 앞으로 정해진 날은 오른쪽 끝에 고르게 */
export function railOf(days: string[], ahead: number): Rail {
  const at: number[] = [];
  let x = 0;
  days.forEach((d, i) => {
    if (i) { const gap = between(days[i - 1]!, d) - 1; x += 1 + (gap > 6 ? Math.min(7, Math.sqrt(gap / 2)) : 0); }
    at.push(x + 0.5);
  });
  const now = x + 1; const each = Math.max(6, now * 0.014);
  return { at, ahead: Array.from({ length: ahead }, (_, i) => now + each * (i + 1)), size: ahead ? now + each * (ahead + 0.6) : now };
}
/** 자 위의 자리에서 가장 가까운 칸 */
export function nearest(at: number[], x: number): number {
  let lo = 0; let hi = at.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (at[mid]! < x) lo = mid + 1; else hi = mid; }
  return lo > 0 && x - at[lo - 1]! < at[lo]! - x ? lo - 1 : lo;
}

/* ── 찾기와 원문 표시 ── */

const plain = (s: string): string => s.normalize('NFC').toLowerCase();
/** 낱말이 모두 있는 첫 줄. 없으면 null */
export function hitLine(lines: string[], words: string[]): string | null { return lines.find((l) => { const p = plain(l); return words.every((w) => p.includes(w)); }) ?? null; }
/** 띄어쓰기로 가름. 줄바꿈과 낱말 고르기용. 낱말 수를 세는 데는 안 씀 */
export const bySpace = (s: string): string[] => s.split(/\s+/).filter(Boolean);
export const wordsOf = (q: string): string[] => bySpace(plain(q));
export const linesOf = (r: DayRec): string[] => [lineOf(r), r.x, ...(r.q || [])];
/** 원문에서 본인이 쓴 줄만 */
export const ownLines = (raw: RawDay): string[] => [...(raw.titles || []), ...(raw.diary || []), ...(raw.chat || []).filter((c) => !c[2]).map((c) => c[1]), ...(raw.said || []), ...(raw.posts || []).map((p) => p[0])];

/** 글자와 숫자만 남기고 처음 자리를 함께. 띄어쓰기와 문장부호 차이는 같은 말 (memo scripts/journal/lib/rules.mjs norm 과 같은 규칙) */
function squeeze(text: string): { key: string; at: number[] } {
  let key = ''; const at: number[] = [];
  for (let i = 0; i < text.length;) {
    const ch = String.fromCodePoint(text.codePointAt(i)!);
    if (/[\p{L}\p{N}]/u.test(ch)) for (const c of ch.toLowerCase()) { key += c; for (let n = 0; n < c.length; n++) at.push(i); }
    i += ch.length;
  }
  return { key, at };
}
export const has = (text: string, pick: string): boolean => { const k = squeeze(pick).key; return k.length > 0 && squeeze(text).key.includes(k); };
/** 글을 고른 말과 나머지로 가름. true 가 고른 말 */
export function cut(text: string, picks: string[]): Array<[string, boolean]> {
  const { key, at } = squeeze(text);
  const on = new Uint8Array(text.length);
  for (const p of picks) {
    const k = squeeze(p).key; if (k.length < 2) continue;
    const i = key.indexOf(k); if (i < 0) continue;
    const last = at[i + k.length - 1]!;
    on.fill(1, at[i]!, last + String.fromCodePoint(text.codePointAt(last)!).length);
  }
  const out: Array<[string, boolean]> = [];
  for (let i = 0; i < text.length;) { let e = i + 1; while (e < text.length && on[e] === on[i]) e++; out.push([text.slice(i, e), !!on[i]]); i = e; }
  return out;
}

/** 고른 만큼 고르게 솎음. 재생 목록용 */
export function playlist(recs: DayRec[], cap: number): DayRec[] {
  if (recs.length <= cap) return recs;
  const keep = new Set(bestOf(recs, cap).map((r) => r.d));
  return recs.filter((r) => keep.has(r.d));
}

/* ── 읽기 ── */

export class Journal {
  days: string[] = [];
  private years = new Map<number, Promise<YearDoc | null>>();
  private raws = new Map<number, Promise<Record<string, RawDay>>>();
  private recs = new Map<string, DayRec>();
  private origin = new Map<string, DayRec>();
  private spots = new Map<string, [number, number]>();
  events = new Map<string, JournalEvent>();
  /** 파일 하나를 못 읽었을 때. 화면은 그 자리에 다시 시도를 띄움 */
  fail: (e: unknown) => void = () => undefined;

  private constructor(readonly repo: DashRepoRead, readonly index: JournalIndex) { this.sort(); }

  static async open(repo: DashRepoRead): Promise<Journal> {
    return new Journal(repo, await repo.readJson<JournalIndex>(DIR + '/index.json'));
  }

  private sort(): void {
    const days: string[] = [];
    for (const y of this.index.years) {
      (y.days ? y.days.split(' ') : []).forEach((v, i) => {
        const d = y.y + '-' + v.slice(0, 2) + '-' + v.slice(2);
        this.spots.set(d, [i, Number(y.w[i]) || 1]);
        if (!this.events.get(d)?.hide) days.push(d);
      });
    }
    this.days = days;
  }
  yearIndex(y: number): YearIndex | undefined { return this.index.years.find((v) => v.y === y); }
  month(m: string): MonthRec | undefined { return this.yearIndex(Number(m.slice(0, 4)))?.months.find((v) => v.m === m); }

  /** 구운 그림의 칸 번호. 없으면 -1 */
  cell(day: string): number {
    const wall = this.yearIndex(Number(day.slice(0, 4)))?.wall;
    const i = this.spots.get(day)?.[0];
    if (!wall || i === undefined || this.events.get(day)?.set) return -1;
    return wall.cells ? wall.cells[i] ?? -1 : i;
  }
  /** 기억할 만한 정도 1~5 */
  weight(day: string): number { return this.spots.get(day)?.[1] ?? 1; }

  year(y: number): Promise<YearDoc | null> {
    let p = this.years.get(y);
    if (!p) {
      p = this.repo.readJson<YearDoc>(DIR + '/' + y + '.json').then((doc) => {
        for (const r of doc.days) { this.origin.set(r.d, r); this.recs.set(r.d, applyEvent(r, this.events.get(r.d))); }
        return doc;
      }).catch((e: unknown) => { this.years.delete(y); this.fail(e); return null; });
      this.years.set(y, p);
    }
    return p;
  }
  /** 기간에 걸친 해 전부 */
  async load(from: string, to: string): Promise<void> {
    const want = this.index.years.filter((y) => y.y >= Number(from.slice(0, 4)) && y.y <= Number(to.slice(0, 4)));
    await Promise.all(want.map((y) => this.year(y.y)));
  }
  pic(id: string): string { return DIR + '/pic/' + id + '.webp'; }
  rec(day: string): DayRec | undefined { return this.recs.get(day); }
  first(day: string): DayRec | undefined { return this.origin.get(day); }
  range(from: string, to: string): DayRec[] { return within(this.days, from, to).map((d) => this.recs.get(d)).filter((r): r is DayRec => !!r); }

  async raw(day: string): Promise<RawDay | null> { return (await this.rawYear(Number(day.slice(0, 4))))[day] || null; }
  rawYear(y: number): Promise<Record<string, RawDay>> {
    let p = this.raws.get(y);
    if (!p) { p = this.repo.readJson<Record<string, RawDay>>(DIR + '/raw/' + y + '.json').catch((e: unknown) => { this.raws.delete(y); this.fail(e); return {}; }); this.raws.set(y, p); }
    return p;
  }

  hidden(day: string): boolean { return !!this.events.get(day)?.hide; }
  /** 숨긴 날. 새것부터 */
  hiddenDays(): string[] { return [...this.spots.keys()].filter((d) => this.hidden(d)).sort().reverse(); }

  /** 고친 것 읽기. 못 읽으면 처음 것으로. 아직 못 보내 이 기기에 남은 것도 얹음. 반환은 달라진 날 */
  async loadEvents(): Promise<string[]> {
    const repo = this.repo as DashRepoWrite; const ref = repo.eventsBranch;
    const left = (repo.queued?.(EVENTS + '/') || []).filter(isEvent);
    const files = ref ? (await repo.tree(ref).catch(() => [])).filter((e) => e.type === 'file' && e.path.startsWith(EVENTS + '/') && e.name.endsWith('.json')) : [];
    const got = await Promise.all(files.map((e) => repo.readJson<unknown>(e.path, { ref }).catch(() => null)));
    return this.put([...got.filter(isEvent), ...left]);
  }
  /** 이벤트 얹기. 방금 고친 것도 같은 길. 반환은 달라진 날 */
  put(list: JournalEvent[]): string[] {
    const was = this.events; this.events = lastEvents([...was.values(), ...list]);
    for (const [d, ev] of this.events) { const r = this.origin.get(d); if (r) this.recs.set(d, applyEvent(r, ev)); }
    this.sort();
    return [...this.events].filter(([d, ev]) => was.get(d) !== ev).map(([d]) => d);
  }
  /** 모르는 날이 가리키는 날들 (거꾸로 이어지는 날) */
  back(day: string): Array<[string, string]> {
    const out: Array<[string, string]> = [];
    for (const r of this.recs.values()) for (const [d] of r.to || []) if (d === day) out.push([r.d, lineOf(r)]);
    return out;
  }
}
