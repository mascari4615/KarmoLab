/**
 * 카드 상세: 한 사람의 한 게임을 조건으로 잘라 셈. 순수 함수. 화면은 public/js/deep-view.js
 * - 재료 = 남긴 기록 전부 (crew-stories.ts pastOf) 를 멤버 (계정, 캐릭터) 하나씩
 * - 판이 있는 게임 (롤, 롤토체스) 은 deepPlays, 날마다 재는 게임 (메이플, 스팀, 로아) 은 deepDays
 * - 조건: t 기간, q 판 종류, f 같이 있던 친구 (날 게임은 견줄 친구), c 챔피언이나 스팀 게임, h 시간대, y 요일
 * - 나눠 본 표는 저마다 자기 조건만 빼고 셈: 고른 뒤에도 옆의 것으로 바로 옮길 수 있게
 */
import { addDays, kstDate } from './derive/common.ts';
import type { Past } from './crew-stories.ts';
import { monthSpan, yearSpan } from './crew-period.ts';
import type { LolGame } from './games/lol/log.ts';
import type { RecentGame } from './games/tft/recent.ts';

/** 롤토체스의 이번 시즌: 받은 판의 가장 새 시즌. 시즌이 안 적힌 옛 판은 시각으로. 기간 화면 (game-period.ts) 과 같이 씀 */
export function seasonNow(all: Past[]): { season: number; since: number; on: (x: Play) => boolean } {
  const g = all.flatMap((p) => p.tft), season = g.reduce((a, x) => Math.max(a, x.s ?? 0), 0), since = season ? g.reduce((a, x) => (x.s === season ? Math.min(a, x.at) : a), Infinity) : 0;
  return { season, since, on: (x) => (x.tft?.s === undefined ? x.at >= since : x.tft.s === season) };
}
/** from = 메이플의 이번 시즌 첫날 (t 가 s 일 때). 지난 시즌 (s1, s2) 이면 to 까지 */
export interface DeepAsk { from?: string; to?: string; t: string; q: string; f: string; c: string; h: number; y: number }
export const DEEP_ALL: DeepAsk = { t: 'all', q: '', f: '', c: '', h: -1, y: -1 };

/** 화면에 주는 판 수, 표의 줄 수 */
const PLAYS_MAX = 120, ROWS_MAX = 40;
/** 견줄 평균에 드는 최소 판 수 */
const LEAST = 5;
/** 이만큼 안에 이어서 한 판은 「바로 다음 판」 */
const NEXT_MS = 2 * 3600e3;
/** 롤에서 긴 판과 짧은 판을 가르는 초 */
const LONG_S = 25 * 60;

const mean = (l: number[]): number => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const sum = (l: number[]): number => l.reduce((a, b) => a + b, 0);
export const weekday = (d: string): number => new Date(`${d}T00:00:00Z`).getUTCDay();
/** 0 아침 (6시), 1 낮 (12시), 2 저녁 (18시), 3 새벽 (0시) */
export const bandOf = (at: number): number => { const h = new Date(at + 9 * 3600e3).getUTCHours(); return h < 6 ? 3 : h < 12 ? 0 : h < 18 ? 1 : 2; };
/** 기간의 첫날과 마지막 날. 전체와 시즌은 null */
export function spanOf(t: string, today: string): { from: string; to: string } | null {
  if (t === 'w' || t === 'm') return { from: addDays(today, t === 'w' ? -6 : -29), to: today };
  return /^\d{4}-\d\d$/.test(t) ? monthSpan(t, today) : /^\d{4}$/.test(t) ? yearSpan(t, today) : null;
}
function longest<T>(list: T[], ok: (x: T) => boolean): number {
  let n = 0, top = 0;
  for (const x of list) top = Math.max(top, n = ok(x) ? n + 1 : 0);
  return top;
}
function groups<T, K>(list: T[], keys: (x: T) => K[]): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const x of list) for (const k of keys(x)) { const had = out.get(k); if (had) had.push(x); else out.set(k, [x]); }
  return out;
}

// ---- 판이 있는 게임 ----

export interface Play { id: string; at: number; d: string; kind: string; good: boolean; chars: string[]; side: number; lol?: LolGame; tft?: RecentGame }
const cache = new WeakMap<Past, Map<string, { list: Play[]; by: Map<string, Play> }>>();
/** 이 사람의 판, 오래된 순 */
export function playsOf(p: Past, game: 'lol' | 'tft') {
  const had = cache.get(p) ?? new Map<string, { list: Play[]; by: Map<string, Play> }>();
  cache.set(p, had);
  let mine = had.get(game);
  if (!mine) {
    const list: Play[] = game === 'lol'
      ? p.lol.map((g) => ({ id: g.id, at: g.at, d: kstDate(g.at), kind: g.q === 'solo' || g.q === 'flex' ? 'rank' : g.q, good: g.w === 1, chars: [String(g.c)], side: g.t, lol: g }))
      : p.tft.map((g) => ({ id: g.id, at: g.at, d: kstDate(g.at), kind: g.k ?? 'rank', good: g.p <= (g.k === 'double' ? 2 : 4), chars: [...new Set((g.u ?? []).map(([id]) => id))], side: 0, tft: g }));
    had.set(game, mine = { list, by: new Map(list.map((x) => [x.id, x])) });
  }
  return mine;
}
/** 등수가 8인 등수가 아닌 판. 종류를 안 고르면 평균을 흐리므로 뺌 */
export const odd = (x: Play) => x.kind === 'double' || x.kind === 'other';

/** 숫자들. 판이 없으면 null. 롤토체스의 gold 부터는 잰 판에서만 */
export function statOf(list: Play[]): Record<string, number> | null {
  if (!list.length) return null;
  const n = list.length, runs = { up: longest(list, (x) => x.good), down: longest(list, (x) => !x.good) };
  if (list[0]!.lol) {
    const g = list.map((x) => x.lol!), k = mean(g.map((x) => x.k)), d = mean(g.map((x) => x.d)), a = mean(g.map((x) => x.a)), told = g.filter((x) => x.pg);
    return {
      n, v: mean(g.map((x) => x.w)), k, d, a, kda: (sum(g.map((x) => x.k + x.a))) / Math.max(1, sum(g.map((x) => x.d))), dm: mean(g.map((x) => x.dm)), first: mean(g.map((x) => Number(x.dr === 1))),
      dpm: sum(g.map((x) => x.dm)) / Math.max(1, sum(g.map((x) => x.s)) / 60), s: mean(g.map((x) => x.s)), ...(told.length ? { ping: mean(told.map((x) => (x.pg as [number, number])[1])) } : {}), ...runs,
    };
  }
  const g = list.map((x) => x.tft!), y = g.filter((x) => x.y?.length).map((x) => x.y!);
  const out: Record<string, number> = { n, v: mean(g.map((x) => x.p)), top4: mean(list.map((x) => Number(x.good))), first: mean(g.map((x) => Number(x.p === 1))), last: mean(g.map((x) => Number(x.p === (x.k === 'double' ? 4 : 8)))), ...runs };
  if (y.length) for (const [i, key] of ['gold', 'lv', 'out', 'dmg', 'star3'].entries()) out[key] = mean(y.map((x) => x[i] ?? 0));
  return out;
}
const brief = (list: Play[]) => ({ n: list.length, v: mean(list.map((x) => (x.lol ? x.lol.w : x.tft!.p))) });

export function deepPlays(all: Past[], id: string, game: 'lol' | 'tft', ask: DeepAsk, today: string) {
  const me = all.find((p) => p.id === id);
  if (!me) return null;
  const others = all.filter((p) => p !== me), mine = playsOf(me, game), span = spanOf(ask.t, today);
  const { season, on } = seasonNow(game === 'tft' ? all : []);
  const plain = mine.list.some((x) => !odd(x)), counts = [...groups(mine.list, (x) => [x.kind])].sort((a, b) => b[1].length - a[1].length), rift = (k: string) => k === 'rank' || k === 'normal';
  // 이 사람이 안 한 종류는 조건에서 뺌. 더블업만 하는 사람은 가장 많이 한 종류로: 등수 체계가 다른 판과 섞이지 않게
  const known = counts.some(([k]) => k === ask.q || (game === 'lol' && ask.q === 'rift' && rift(k)));
  ask = { ...ask, q: known ? ask.q : plain || !counts.length ? '' : counts[0]![0] };
  const kindOk = (x: Play) => (ask.q === 'rift' ? rift(x.kind) : ask.q ? x.kind === ask.q : !odd(x));
  const fits = (x: Play, skip = ''): boolean => (!span || (x.d >= span.from && x.d <= span.to)) && (ask.t !== 's' || on(x))
    && (skip === 'q' || kindOk(x)) && (skip === 'c' || !ask.c || x.chars.includes(ask.c)) && (skip === 'h' || ask.h < 0 || bandOf(x.at) === ask.h) && (skip === 'y' || ask.y < 0 || weekday(x.d) === ask.y);
  const withMe = (p: Past, x: Play): Play | undefined => { const y = playsOf(p, game).by.get(x.id); return y && y.side === x.side ? y : undefined; };
  const pal = others.find((p) => p.id === ask.f), near = (x: Play) => !pal || Boolean(withMe(pal, x));
  const cut = (skip: string) => mine.list.filter((x) => fits(x, skip) && (skip === 'f' || near(x)));
  const list = cut('');
  // 견줄 것: 친구를 골랐으면 그 친구가 없던 판, 아니면 친구들의 평균 (사람마다 같은 무게)
  const met = (p: Past, x: Play) => playsOf(p, game).by.has(x.id), out = ask.q ? 0 : mine.list.filter((x) => odd(x) && fits(x, 'q') && near(x)).length;
  // 상대 편으로 만난 판은 「없을 때」 도 「친구 없이」 도 아님
  const alone = pal ? mine.list.filter((x) => fits(x) && !met(pal, x)) : [];
  const rivals = pal ? [] : others.filter((p) => p.racing(game)).flatMap((p) => { const l = playsOf(p, game).list.filter((x) => fits(x)); return l.length >= LEAST ? [statOf(l)!] : []; });
  const average = (stats: Array<Record<string, number>>) => Object.fromEntries(Object.keys(stats[0]!).map((k) => [k, mean(stats.flatMap((s) => (s[k] === undefined ? [] : [s[k]])))]));
  const vs = pal ? (alone.length >= LEAST ? { k: 'without', n: alone.length, stat: statOf(alone)! } : undefined) : rivals.length ? { k: 'friends', n: rivals.length, stat: average(rivals) } : undefined;

  const forPals = cut('f');
  const pals = others.flatMap((p) => {
    const both = forPals.flatMap((x) => { const y = withMe(p, x); return y ? [[x, y] as const] : []; });
    if (!both.length) return [];
    const score = ([x, y]: readonly [Play, Play]) => (x.lol ? x.lol.dm - y.lol!.dm : y.tft!.p - x.tft!.p), s = statOf(both.map(([x]) => x))!;
    return [{ id: p.id, n: s.n!, v: s.v!, ...(s.kda === undefined ? {} : { kda: s.kda }), a: both.filter((m) => score(m) > 0).length, b: both.filter((m) => score(m) < 0).length }];
  }).sort((a, b) => b.n - a.n);
  const lonely = forPals.filter((x) => !others.some((p) => met(p, x)));
  const chars = [...groups(cut('c'), (x) => x.chars)].map(([c, l]) => { const s = statOf(l)!; return { c, n: s.n!, v: s.v!, ...(game === 'lol' ? { kda: s.kda!, dm: s.dm! } : { top4: s.top4!, first: s.first! }) }; }).sort((a, b) => b.n - a.n || a.c.localeCompare(b.c)).slice(0, ROWS_MAX);
  const before = new Map(mine.list.map((x, i) => [x.id, i && x.at - mine.list[i - 1]!.at < NEXT_MS ? mine.list[i - 1]!.good : null]));
  const mates = new Map(list.map((x) => [x.id, others.filter((p) => withMe(p, x)).length]));
  const splits = [['good', list.filter((x) => before.get(x.id) === true)], ['bad', list.filter((x) => before.get(x.id) === false)],
    ...(game === 'lol' ? [['long', list.filter((x) => x.lol!.s >= LONG_S)], ['short', list.filter((x) => x.lol!.s < LONG_S)]] as const : []),
    ...[...new Set(mates.values())].sort((a, b) => a - b).map((n) => [`with${n}`, list.filter((x) => mates.get(x.id) === n && (n > 0 || !others.some((p) => met(p, x))))] as const)] as Array<[string, Play[]]>;
  const seat = (p: string, x: Play) => (x.lol ? { id: p, t: x.lol.t, k: x.lol.k, d: x.lol.d, a: x.lol.a, c: String(x.lol.c), dm: x.lol.dm, dr: x.lol.dr, ...(x.lol.pg ? { ping: x.lol.pg[1] } : {}) } : { id: p, p: x.tft!.p, u: x.tft!.u ?? [], ...(x.tft!.y?.length ? { y: x.tft!.y } : {}) });
  return {
    game, id, ask, from: mine.list[0]?.d ?? null, ...(season ? { season } : {}), ...(out ? { out } : {}), kinds: [...new Set(mine.list.map((x) => x.kind))],
    people: all.filter((p) => playsOf(p, game).list.length).map((p) => p.id), stat: statOf(list), ...(vs ? { vs } : {}),
    plays: list.slice(-PLAYS_MAX).reverse().map((x) => ({
      ...seat(id, x), id: x.id, at: x.at, q: x.lol?.q ?? x.kind, good: x.good, ...(x.lol ? { s: x.lol.s } : {}),
      // 상대 편에 있던 친구도 그 판에는 있었으니 보임
      seats: others.flatMap((p) => { const y = playsOf(p, game).by.get(x.id); return y ? [seat(p.id, y)] : []; }),
    })),
    chars, pals, ...(lonely.length ? { alone: { ...brief(lonely), ...(game === 'lol' ? { kda: statOf(lonely)!.kda! } : {}) } } : {}),
    bands: [...groups(cut('h'), (x) => [bandOf(x.at)])].sort(([a], [b]) => a - b).map(([h, l]) => ({ h, ...brief(l) })),
    days: [...groups(cut('y'), (x) => [weekday(x.d)])].map(([y, l]) => ({ y, ...brief(l) })),
    splits: splits.filter(([, l]) => l.length).map(([k, l]) => ({ k, ...brief(l) })),
  };
}

// ---- 날마다 재는 게임 ----

/** 스팀에서 한 사람의 게임마다 총 플레이 분과 업적 [딴 수, 모든 수] */
export type Shelf = Map<string, { all: Record<string, number>; got: Record<string, [number, number]> }>;
export interface Day { d: string; v: number; lv?: number }

/** 하루마다의 값, 오래된 날부터. 메이플 = 얻은 경험치 (억), 로아 = 오른 아이템 레벨 (앞선 최고를 넘은 만큼), 스팀 = 한 시간 (분, app 만) */
export function dayValues(p: Past, game: 'maple' | 'steam' | 'loa', today: string, app = '', first = p.steam.keys().next().value): Day[] {
  if (game === 'steam') {
    if (!first) return [];
    const out: Day[] = [];
    // 안 한 날은 0. first = 방이 스팀을 받기 시작한 날. 사람마다 처음 한 날부터 재면 적게 한 사람의 평균이 높아짐
    for (let d = first; d <= today; d = addDays(d, 1)) { const on = p.steam.get(d); out.push({ d, v: !on ? 0 : app ? on.get(app) ?? 0 : sum([...on.values()]) }); }
    return out;
  }
  const levels = [...p.level[game]].sort(([a], [b]) => a.localeCompare(b));
  let top = levels[0]?.[1] ?? 0;
  return levels.flatMap(([d, lv], i) => {
    if (!i) return [];
    const before = levels[i - 1]![0];
    if (game === 'maple') return before === addDays(d, -1) ? [{ d, v: p.gains.get(d) ?? 0, lv }] : [];
    const up = Math.max(0, Math.round((lv - top) * 100) / 100);
    top = Math.max(top, lv);
    // 바로 앞 기록이 이레보다 오래됐으면 언제 올랐는지 모름
    return before < addDays(d, -7) ? [] : [{ d, v: up, lv }];
  });
}

export function dayStat(list: Day[]) {
  if (!list.length) return null;
  const values = list.map((x) => x.v), best = list.reduce((a, b) => (b.v > a.v ? b : a));
  let run = 0, most = 0, last = '';
  for (const x of list) { run = x.v > 0 ? (last === addDays(x.d, -1) ? run + 1 : 1) : 0; if (x.v > 0) last = x.d; most = Math.max(most, run); }
  return { n: list.length, sum: sum(values), avg: mean(values), best: best.v, on: values.filter((v) => v > 0).length, run: most, ...(best.v > 0 ? { bestDay: best.d } : {}) };
}

export function deepDays(all: Past[], id: string, game: 'maple' | 'steam' | 'loa', ask: DeepAsk, today: string, shelf: Shelf = new Map()) {
  const me = all.find((p) => p.id === id);
  if (!me) return null;
  const span = /^s\d*$/.test(ask.t) && ask.from ? { from: ask.from, to: ask.to ?? today } : spanOf(ask.t, today), has = (p: Past) => (game === 'steam' ? p.steam.size > 0 || shelf.has(p.id) : p.level[game].size > 0);
  const app = game === 'steam' ? ask.c : '';
  const start = all.reduce<string | undefined>((a, p) => { const d = p.steam.keys().next().value; return d && (!a || d < a) ? d : a; }, undefined);
  // 지금 레벨은 조건과 상관없이 마지막 기록
  const level = (p: string) => { const last = game === 'steam' ? undefined : [...all.find((x) => x.id === p)!.level[game]].reduce<[string, number] | undefined>((a, b) => (!a || b[0] > a[0] ? b : a), undefined); return last ? { lv: last[1] } : {}; };
  const whole = new Map(all.filter(has).map((p) => [p.id, dayValues(p, game, today, app, start)]));
  const inSpan = (x: Day) => !span || (x.d >= span.from && x.d <= span.to), fits = (x: Day) => inSpan(x) && (ask.y < 0 || weekday(x.d) === ask.y);
  const cuts = new Map([...whole].map(([k, l]) => [k, l.filter(fits)])), list = cuts.get(id) ?? [];
  const racers = all.filter((p) => p !== me && p.racing(game) && cuts.has(p.id)), on = new Map(racers.map((p) => [p.id, new Map(cuts.get(p.id)!.map((x) => [x.d, x.v]))]));
  const racing = me.racing(game) && racers.length > 0;
  // 그날 기록이 있는 친구가 나뿐이면 등수가 없음
  const raced = (d: string) => racing && racers.some((p) => on.get(p.id)!.has(d)), against = list.filter((x) => raced(x.d)).length;
  const days = list.map((x) => ({ ...x, ...(x.v > 0 && raced(x.d) ? { at: 1 + racers.filter((p) => (on.get(p.id)!.get(x.d) ?? 0) > x.v).length } : {}) }));
  const stats = new Map([...cuts].map(([k, l]) => [k, dayStat(l)])), stat = stats.get(id) ?? null;
  const pal = racers.find((p) => p.id === ask.f) ?? all.find((p) => p.id === ask.f && p !== me), rivals = (pal ? [pal] : racers).flatMap((p) => { const s = stats.get(p.id); return s ? [s] : []; });
  const vs = rivals.length ? { k: pal ? 'one' : 'friends', n: rivals.length, stat: Object.fromEntries((['sum', 'avg', 'best', 'on', 'run'] as const).map((k) => [k, mean(rivals.map((s) => s[k]))])) } : undefined;
  const totals = (p: string) => { const s = shelf.get(p); return !app || s?.all[app] === undefined ? {} : { all: s.all[app], ...(s.got[app] ? { got: s.got[app] } : {}) }; };
  const pals = [...whole.keys()].flatMap((k) => { const s = stats.get(k), extra = totals(k); return s || Object.keys(extra).length ? [{ id: k, sum: s?.sum ?? 0, avg: s?.avg ?? 0, best: s?.best ?? 0, on: s?.on ?? 0, ...level(k), ...extra }] : []; }).sort((a, b) => b.sum - a.sum || ((b as { all?: number }).all ?? 0) - ((a as { all?: number }).all ?? 0));
  const apps = game !== 'steam' ? [] : (() => {
    const got = new Map<string, { v: number; n: number }>(), own = shelf.get(id);
    for (const [d, g] of me.steam) if (fits({ d, v: 0 })) for (const [a, m] of g) { const x = got.get(a) ?? { v: 0, n: 0 }; got.set(a, { v: x.v + m, n: x.n + 1 }); }
    // 기간을 안 골랐으면 받기 전에 한 게임도 총 시간으로
    if (!span && ask.y < 0) for (const a of Object.keys(own?.all ?? {})) if (!got.has(a) && own!.all[a]! > 0) got.set(a, { v: 0, n: 0 });
    return [...got].map(([c, x]) => ({ c, ...x, ...(own?.all[c] === undefined ? {} : { all: own.all[c] }), ...(own?.got[c] ? { got: own.got[c] } : {}) })).sort((a, b) => b.v - a.v || (b.all ?? 0) - (a.all ?? 0)).slice(0, ROWS_MAX);
  })();
  const mineAll = whole.get(id) ?? [];
  return {
    game, id, from: mineAll[0]?.d ?? null, people: [...whole.keys()], stat: stat && { ...stat, ...level(id), ...(against ? { firsts: days.filter((x) => x.at === 1).length, raced: against } : {}) },
    ...(vs ? { vs } : {}), days, pals, apps, week: [...groups(mineAll.filter(inSpan), (x) => [weekday(x.d)])].map(([y, l]) => ({ y, n: l.length, v: mean(l.map((x) => x.v)) })),
  };
}
