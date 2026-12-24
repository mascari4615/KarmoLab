/**
 * 「우리」 의 이야깃거리와 한 사람의 명장면. 남긴 기록 전체 (history.ts) 를 앞에서부터 훑음. 순수 함수
 * - 이야깃거리 = 기간 안에 일어난 일: 방 기록을 갈아치움 (처치, 하루 경험치, 하루 스팀), 맞대결 뒤집힘, 연승, 추월, 오랜만에 켠 게임
 *   흑역사 (SHAMES): 방 최다 데스, 물음표 핑, 8등 연속, 끊은 연패. 사람마다 기간에 하나, 본인이 끈 것 (quiet) 은 안 나옴
 * - 기록을 깼다고 하려면 앞선 기록이 PRIOR_DAYS 는 쌓여 있어야 함 (방을 막 만든 날 모두가 신기록이 되지 않게)
 * - key 는 처음 있던 판이나 날로 지음: 연승이 늘어도 반응과 댓글이 그대로
 */
import crypto from 'node:crypto';
import type { CrewMember } from './crew.ts';
import type { Span } from './crew-period.ts';
import { addDays, kstDate } from './derive/common.ts';
import { dailyGain } from './derive/exp.ts';
import type { GameId } from './games/adapter.ts';
import type { LolGame } from './games/lol/log.ts';
import type { RecentGame } from './games/tft/recent.ts';
import type { HistoryRows } from './history.ts';

const PRIOR_DAYS = 14, BACK_DAYS = 60, FLIP_LEAST = 7, FLIP_DEFICIT = 2, KIND_MAX = 2;
export const SHAMES = ['deaths', 'ping', 'eighths', 'lose'] as const;
export type Shame = (typeof SHAMES)[number];
export type StoryKind = Shame | 'kills' | 'flip' | 'duo' | 'win' | 'exp' | 'steam' | 'back' | 'pass';

/** 한 사람의 남은 기록 전부. 판은 오래된 순 */
export interface Past {
  id: string;
  members: string[];
  /** 그 게임을 겨루나 (그 게임 멤버가 모두 구경만이면 아님). 게임을 안 주면 하나라도 겨루나 */
  racing: (game?: GameId) => boolean;
  lol: LolGame[];
  tft: RecentGame[];
  /** 날짜 -> 스팀 게임 번호 -> 분. 비공개로 바꾼 계정은 뺌 */
  steam: Map<string, Map<string, number>>;
  gains: Map<string, number>;
  /** 날짜 -> 가장 높은 캐릭터 (레벨, 아이템 레벨) */
  level: Record<'maple' | 'loa', Map<string, number>>;
  /** 판 번호나 날짜 -> 그 기록을 낸 멤버. 열쇠는 이것으로 지어 사람을 묶거나 풀어도 댓글과 링크가 남음 */
  by: Map<string, string>;
}
export interface Story {
  key: string;
  at: number;
  d: string;
  k: 'story';
  s: StoryKind;
  g: GameId;
  ids: string[];
  v: number;
  /** 앞선 기록. id 없음 = 한 사람의 것이 아님 */
  was?: { id?: string; v: number; d?: string };
  /** 챔피언 번호나 글자 id, 스팀 게임 번호. 그림. vs = 진 쪽의 것 (flip) */
  app?: string;
  vs?: string;
  q?: LolGame['q'];
  won?: 0 | 1;
  /** flip: 진 쪽 점수, 가장 밀렸을 때 [나, 상대] */
  to?: number;
  low?: [number, number];
  /** ping: 평소, lose: 피해 1등이던 판 수 */
  n?: number;
}
export interface Scene {
  k: 'kills' | 'damage' | 'win' | 'firsts' | 'sweep' | 'exp' | 'steam' | 'loa';
  g: GameId;
  v: number;
  d: string;
  /** win: 끝난 날 */
  to?: string;
  /** 이 기간 이 방에서 가장 큼 */
  top?: true;
  app?: string;
  /** win: 가장 많이 한 챔피언의 판 수, firsts: 그날 평균 등수, damage: 팀 안 등수 */
  n?: number;
  /** sweep: 상대 */
  with?: string;
  /** 롤 한 판: 그 판과 같이 있던 친구들 */
  game?: { at: number; q: LolGame['q']; won: 0 | 1; s: number; list: Array<{ id: string; k: number; d: number; a: number; dr: number; c: string; t: number }> };
}
export interface Disgrace { s: Shame; g: GameId; v: number; d: string; app?: string }
export interface Portrait {
  scenes: Scene[];
  friends: Array<{ id: string; w: number; n: number; a: number; b: number }>;
  shames: Disgrace[];
}

/** 이야깃거리 열쇠의 앞머리. 소식과 달리 반응과 댓글이 방이 있는 동안 남음 (social.ts) */
export const STORY = 'say_';
/** 날짜까지 해시: 화면은 열쇠의 종류_해시만으로 소식을 부름 (us-view.js newsId) */
export const lineKey = (d: string, kind: string, what: string): string => `${d}|crew:${kind}_${crypto.createHash('sha256').update(`${d}|${what}`).digest('hex').slice(0, 12)}||0`;
/** KST 날짜마다 나눔 */
export function byDay<T>(list: T[], at: (x: T) => number): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of list) { const d = kstDate(at(x)), day = out.get(d); if (day) day.push(x); else out.set(d, [x]); }
  return out;
}
const eight = (g: RecentGame) => g.k !== 'double' && g.k !== 'other';
const total = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
const pings = (g: LolGame): number => (g.pg ? g.pg[1] : 0);
const inside = (d: string, span: Span | null) => !span || (d >= span.from && d <= span.to);
const noon = (d: string) => Date.parse(`${d}T12:00:00+09:00`);
const often = (list: string[]): [string, number] | undefined => { const n = new Map<string, number>(); for (const x of list) n.set(x, (n.get(x) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]; };
/** 그 판을 대표하는 챔피언: 별이 가장 많은 것 */
const star = (g?: RecentGame): string | undefined => [...(g?.u ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0];
const median = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)] ?? 0;

/** 한 게임에 계정이 둘 이상이고 일부만 구경만이면, 그 게임은 겨루는 계정으로만 셈 (부계정의 기록이 메달을 따지 않게) */
export const countedIn = (mine: CrewMember[]): CrewMember[] => mine.filter((m) => !m.watch || !mine.some((x) => x.game === m.game && !x.watch));
export const racingIn = (mine: CrewMember[]) => { const on = new Set(mine.filter((m) => !m.watch).map((m) => m.game)); return (game?: GameId): boolean => (game ? on.has(game) : on.size > 0); };

export function pastOf(unit: { id: string; mine: CrewMember[] }, rows: Map<string, HistoryRows>): Past {
  const lol = new Map<string, LolGame>(), tft = new Map<string, RecentGame>(), steam: Past['steam'] = new Map(), gains = new Map<string, number>(), by = new Map<string, string>();
  const level = { maple: new Map<string, number>(), loa: new Map<string, number>() };
  for (const m of countedIn(unit.mine)) {
    const r = rows.get(m.id);
    for (const g of r?.lol ?? []) if (!lol.has(g.id)) { lol.set(g.id, g); by.set(g.id, m.id); }
    for (const g of r?.tft ?? []) { const had = tft.get(g.id); if (!had || g.p < had.p) { tft.set(g.id, g); by.set(g.id, m.id); } }
    if (m.steam && !m.steam.hidden) for (const { d, g } of r?.steam ?? []) {
      const day = steam.get(d) ?? new Map<string, number>();
      for (const [app, min] of Object.entries(g)) { day.set(app, (day.get(app) ?? 0) + min); if (!by.has(`${d}|${app}`)) by.set(`${d}|${app}`, m.id); }
      steam.set(d, day);
    }
    if (m.game !== 'maple' && m.game !== 'loa') continue;
    const on = new Map(m.series.map((p) => [p.d, p])), top = level[m.game];
    for (const p of m.series) {
      const lv = p.lv + (p.rate ?? 0) / 100;
      if (lv > (top.get(p.d) ?? 0)) { top.set(p.d, lv); by.set(`${m.game}|${p.d}`, m.id); }
      const g = m.game === 'maple' ? dailyGain(on.get(addDays(p.d, -1)) ?? null, p) : null;
      if (g !== null && Number(g) / 1e8 > (gains.get(p.d) ?? 0)) { gains.set(p.d, Number(g) / 1e8); by.set(`exp|${p.d}`, m.id); }
    }
  }
  const old = (a: { at: number }, b: { at: number }) => a.at - b.at;
  return { id: unit.id, members: unit.mine.map((m) => m.id), racing: racingIn(unit.mine), lol: [...lol.values()].sort(old), tft: [...tft.values()].sort(old), steam: new Map([...steam].sort(([a], [b]) => a.localeCompare(b))), gains, level, by };
}

/** 이어진 줄: ok 가 이어지는 동안. 끊은 판 (next) 도 */
function runs<T>(list: T[], ok: (x: T) => boolean): Array<{ run: T[]; next?: T }> {
  const out: Array<{ run: T[]; next?: T }> = [];
  let run: T[] = [];
  for (const x of list) {
    if (ok(x)) { run.push(x); continue; }
    if (run.length) out.push({ run, next: x });
    run = [];
  }
  if (run.length) out.push({ run });
  return out;
}

interface Mark { id: string; at: number; d: string; v: number; what: string; game?: LolGame; app?: string }
/** 기간 안에서 방 기록을 갈아치운 일들 (마지막이 지금 기록) 과 기간 앞의 기록 */
function broken(list: Mark[], span: Span, least: number, grow = 1): Array<{ now: Mark; was: Mark; last: boolean }> {
  const past = list.filter((x) => x.d < span.from), was = past.reduce<Mark | null>((a, b) => (!a || b.v > a.v || (b.v === a.v && b.at < a.at) ? b : a), null);
  if (!was || past.reduce((a, b) => (b.d < a ? b.d : a), was.d) > addDays(span.from, -PRIOR_DAYS)) return [];
  const up: Mark[] = [];
  for (const x of list.filter((y) => inside(y.d, span)).sort((a, b) => a.at - b.at)) if (x.v >= least && x.v > (up.at(-1) ?? was).v * grow) up.push(x);
  return up.map((now, i) => ({ now, was: up[i - 1] ?? was, last: i === up.length - 1 }));
}
const gameMarks = (ps: Past[], val: (g: LolGame) => number): Mark[] => ps.flatMap((p) => p.lol.map((g) => ({ id: p.id, at: g.at, d: kstDate(g.at), v: val(g), what: `${p.by.get(g.id) ?? p.id}|${g.id}`, game: g, app: String(g.c) })));

/** 둘이 같은 판에 있던 롤토체스 (8인 판) 를 오래된 순으로: 앞선 쪽 */
function duels(a: Past, b: Past): Array<{ g: RecentGame; a: boolean }> {
  const on = new Map(b.tft.filter(eight).map((g) => [g.id, g]));
  return a.tft.filter(eight).flatMap((g) => { const x = on.get(g.id); return x && x.p !== g.p ? [{ g, a: g.p < x.p }] : []; });
}
const allies = (a: Past, b: Past): LolGame[] => { const on = new Map(b.lol.map((g) => [g.id, g])); return a.lol.filter((g) => on.get(g.id)?.t === g.t); };
const pairsOf = (ps: Past[]): Array<[Past, Past]> => ps.flatMap((a, i) => ps.slice(i + 1).map((b): [Past, Past] => [a, b]));

/** weight 가 큰 것이 맨 앞 큰 칸. 흑역사는 큰 칸에 안 넣음 */
export function storiesOf(all: Past[], span: Span, today: string, options: { quiet?: (id: string, s: Shame) => boolean; keep?: (key: string) => boolean; max?: number; game?: GameId } = {}): Story[] {
  // 기간 뒤의 판은 없던 것으로: 이어진 연승도 그날 보던 그대로
  const end = Date.parse(`${addDays(span.to, 1)}T00:00:00+09:00`), upTo = <T extends { at: number }>(list: T[]): T[] => ((list.at(-1)?.at ?? 0) < end ? list : list.filter((g) => g.at < end));
  // 구경만 하는 게임의 기록은 이야깃거리에 안 씀
  const none = new Map<string, never>(), ps = all.filter((p) => p.racing()).map((p): Past => ({
    ...p, lol: p.racing('lol') ? upTo(p.lol) : [], tft: p.racing('tft') ? upTo(p.tft) : [], steam: p.racing('steam') ? p.steam : none, gains: p.racing('maple') ? p.gains : none,
    level: { maple: p.racing('maple') ? p.level.maple : none, loa: p.racing('loa') ? p.level.loa : none },
  })), pairs = pairsOf(ps), out: Array<{ w: number; x: Story }> = [], kept = options.keep ?? (() => false), every = options.max === Infinity;
  // stale = 기간 안에서 다시 깨진 기록. 댓글이 달렸거나 링크로 찾을 때만
  const add = (w: number, kd: string, what: string, x: Omit<Story, 'key' | 'k'>, stale = false) => { const key = lineKey(kd, `${STORY}${x.s}`, what); if (!stale || every || kept(key)) out.push({ w, x: { key, k: 'story', ...x } }); };
  if (ps.length < 2) return [];
  const own = (p: Past, k: string) => p.by.get(k) ?? p.id;
  // 끈 흑역사는 남의 이야깃거리에 전 기록으로도 안 나옴
  const prior = (s: StoryKind, m: Mark) => (SHAMES as readonly string[]).includes(s) && options.quiet?.(m.id, s as Shame) ? { v: m.v } : { id: m.id, v: m.v, d: m.d };
  const day = (at: number) => kstDate(at);
  const byGame = (s: 'kills' | 'deaths' | 'ping', w: number, least: number, val: (g: LolGame) => number, from = ps) => {
    for (const b of broken(gameMarks(from, val), span, least)) {
      const g = b.now.game!, usual = s === 'ping' ? median(ps.find((p) => p.id === b.now.id)!.lol.filter((x) => x.pg).map(pings)) : undefined;
      add(w, b.now.d, b.now.what, { at: g.at, d: b.now.d, s, g: 'lol', ids: [b.now.id], v: b.now.v, was: prior(s, b.was), app: b.now.app!, q: g.q, won: g.w, ...(usual === undefined ? {} : { n: usual }) }, !b.last);
    }
  };
  byGame('kills', 100, 10, (g) => g.k);
  byGame('deaths', 78, 10, (g) => g.d);
  // 핑을 안 센 옛 판은 0번이 아님
  byGame('ping', 75, 10, pings, ps.map((p) => ({ ...p, lol: p.lol.filter((g) => g.pg) })));
  for (const exp of broken(ps.flatMap((p) => [...p.gains].filter(([d]) => d < today).map(([d, v]) => ({ id: p.id, at: noon(d), d, v, what: `${own(p, `exp|${d}`)}|exp` }))), span, 1, 1.1)) add(65, exp.now.d, exp.now.what, { at: exp.now.at, d: exp.now.d, s: 'exp', g: 'maple', ids: [exp.now.id], v: exp.now.v, was: { id: exp.was.id, v: exp.was.v, d: exp.was.d } }, !exp.last);
  for (const sat of broken(ps.flatMap((p) => [...p.steam].map(([d, m]) => { const app = [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''; return { id: p.id, at: noon(d), d, v: total(m), what: `${own(p, `${d}|${app}`)}|steam`, app }; })), span, 180)) add(58, sat.now.d, sat.now.what, { at: sat.now.at, d: sat.now.d, s: 'steam', g: 'steam', ids: [sat.now.id], v: sat.now.v, was: { id: sat.was.id, v: sat.was.v, d: sat.was.d }, app: sat.now.app! }, !sat.last);

  // 맞대결 뒤집힘: 짝마다 기간의 마지막 것
  for (const [a, b] of pairs) {
    let x = 0, y = 0, lead = 0, low: [number, number] = [0, 0];
    const all: Array<{ g: RecentGame; up: boolean; v: number; to: number; low: [number, number] }> = [];
    for (const m of duels(a, b)) {
      if (m.a) x += 1; else y += 1;
      const now = Math.sign(x - y);
      if (Math.abs(x - y) > Math.abs(low[0] - low[1]) && now === lead) low = [x, y];
      if (!now || now === lead) continue;
      if (lead && x + y >= FLIP_LEAST && Math.abs(low[0] - low[1]) >= FLIP_DEFICIT && inside(day(m.g.at), span)) all.push(now > 0 ? { g: m.g, up: true, v: x, to: y, low } : { g: m.g, up: false, v: y, to: x, low: [low[1], low[0]] });
      lead = now;
      low = [x, y];
    }
    for (const got of all) { const [w, l] = got.up ? [a, b] : [b, a], d = day(got.g.at); add(80 + 3 * (got.low[1] - got.low[0]), d, `${got.g.id}|${own(w, got.g.id)}|${own(l, got.g.id)}`, { at: got.g.at, d, s: 'flip', g: 'tft', ids: [w.id, l.id], v: got.v, to: got.to, low: got.low, app: star(w.tft.find((g) => g.id === got.g.id)), vs: star(l.tft.find((g) => g.id === got.g.id)) }, got !== all.at(-1)); }
  }

  // 같은 편 연승: 같은 판들이면 한 줄로 합침
  const teams = new Map<string, { run: LolGame[]; ids: Set<string> }>();
  let before = 0;
  for (const [a, b] of pairs) for (const { run } of runs(allies(a, b), (g) => g.w === 1)) {
    if (day(run.at(-1)!.at) < span.from) before = Math.max(before, run.length);
    if (run.length < 5 || !inside(day(run.at(-1)!.at), span)) continue;
    const id = `${run[0]!.id}|${run.length}`, t = teams.get(id) ?? { run, ids: new Set<string>() };
    t.ids.add(a.id).add(b.id);
    teams.set(id, t);
  }
  const best = [...teams.values()].sort((a, b) => b.run.length - a.run.length || b.ids.size - a.ids.size);
  for (const team of best) { const last = team.run.at(-1)!; add(60 + 2 * team.run.length, day(team.run[0]!.at), `${team.run[0]!.id}|duo`, { at: last.at, d: day(last.at), s: 'duo', g: 'lol', ids: [...team.ids], v: team.run.length, app: String(last.c), ...(before ? { was: { v: before } } : {}) }, team !== best[0]); }

  const team = best[0], longest = <T extends { run: unknown[] }>(list: T[]) => list.sort((a, b) => b.run.length - a.run.length);
  for (const p of ps) {
    longest(runs(p.lol, (g) => g.w === 1).filter(({ run }) => run.length >= 6 && inside(day(run.at(-1)!.at), span))).forEach(({ run: win }, i) => add(55 + 2 * win.length, day(win[0]!.at), `${own(p, win[0]!.id)}|${win[0]!.id}|win`, { at: win.at(-1)!.at, d: day(win.at(-1)!.at), s: 'win', g: 'lol', ids: [p.id], v: win.length, app: often(win.map((g) => String(g.c)))![0] }, i > 0 || Boolean(team?.ids.has(p.id) && team.run.some((g) => win.some((x) => x.id === g.id)))));
    longest(runs(p.lol, (g) => g.w === 0).filter(({ run, next }) => run.length >= 4 && next && inside(day(next.at), span))).forEach((lose, i) => add(50 + 3 * lose.run.length, day(lose.next!.at), `${own(p, lose.next!.id)}|${lose.next!.id}|lose`, { at: lose.next!.at, d: day(lose.next!.at), s: 'lose', g: 'lol', ids: [p.id], v: lose.run.length, n: lose.run.filter((g) => g.dr === 1).length, app: String(lose.next!.c) }, i > 0));
    longest(runs(p.tft.filter(eight), (g) => g.p === 8).filter(({ run }) => run.length >= 3 && inside(day(run.at(-1)!.at), span))).forEach(({ run: last }, i) => add(62 + last.length, day(last[0]!.at), `${own(p, last[0]!.id)}|${last[0]!.id}|eighths`, { at: last.at(-1)!.at, d: day(last.at(-1)!.at), s: 'eighths', g: 'tft', ids: [p.id], v: last.length, app: star(last.at(-1)) }, i > 0));
    // 오랜만에 켠 스팀 게임
    const seen = new Map<string, string>();
    const backs: Array<{ app: string; d: string; gap: number; min: number }> = [];
    for (const [d, apps] of p.steam) for (const [app, min] of apps) {
      const was = seen.get(app), gap = was ? Math.round((noon(d) - noon(was)) / 86400e3) : 0;
      seen.set(app, d);
      if (gap >= BACK_DAYS && min >= 30 && inside(d, span)) backs.push({ app, d, gap, min });
    }
    backs.sort((a, b) => b.gap - a.gap).forEach((back, i) => add(60, back.d, `${own(p, `${back.d}|${back.app}`)}|${back.app}|back`, { at: noon(back.d), d: back.d, s: 'back', g: 'steam', ids: [p.id], v: back.gap, n: back.min, app: back.app }, i > 0));
  }

  // 추월: 이레 안에 줄곧 뒤였다가 앞섬
  for (const g of ['maple', 'loa'] as const) for (const [a, b] of pairs) {
    const x = a.level[g], y = b.level[g], both = [...x.keys()].filter((d) => y.has(d)).sort();
    const hits: Array<{ d: string; up: Past; down: Past }> = [];
    both.forEach((d, i) => {
      if (!inside(d, span)) return;
      const least = addDays(d, -7), past = both.slice(Math.max(0, i - 7), i).filter((e) => e >= least), up = x.get(d)! > y.get(d)! ? 1 : x.get(d)! < y.get(d)! ? -1 : 0;
      if (up && past.length >= 3 && past.every((e) => Math.sign(x.get(e)! - y.get(e)!) === -up)) hits.push(up > 0 ? { d, up: a, down: b } : { d, up: b, down: a });
    });
    for (const hit of hits) add(72, hit.d, `${g}|${own(hit.up, `${g}|${hit.d}`)}|${own(hit.down, `${g}|${hit.d}`)}`, { at: noon(hit.d), d: hit.d, s: 'pass', g, ids: [hit.up.id, hit.down.id], v: hit.up.level[g].get(hit.d)!, to: hit.down.level[g].get(hit.d)! }, hit !== hits.at(-1));
  }

  const shame = (x: Story) => (SHAMES as readonly string[]).includes(x.s), held = new Set<string>();
  const list = out.filter(({ x }) => !options.game || x.g === options.game).filter(({ x }) => !shame(x) || !options.quiet?.(x.ids[0]!, x.s as Shame)).sort((a, b) => b.w - a.w || b.x.at - a.x.at);
  // 흑역사는 사람마다 하나. 댓글이 달린 것은 남김
  const fair = list.filter(({ x }) => { if (!shame(x) || every || kept(x.key)) return true; const id = x.ids[0]!; if (held.has(id)) return false; held.add(id); return true; });
  // 같은 종류는 둘까지 (열두 명 방이 뒤집힘으로만 차지 않게)
  const count = new Map<string, number>(), mixed = every ? fair : fair.filter(({ x }) => { const n = (count.get(x.s) ?? 0) + 1; count.set(x.s, n); return n <= KIND_MAX || kept(x.key); });
  const cut = mixed.filter(({ x }, i) => i < (options.max ?? 7) || kept(x.key)).map(({ x }) => x);
  const lead = cut.find((x) => !shame(x));
  return [...(lead ? [lead] : []), ...cut.filter((x) => x !== lead).sort((a, b) => b.at - a.at)];
}

/** 한 사람의 명장면, 친구와의 사이, 흑역사. span 없음 = 남은 기록 전부 */
export function portraitOf(all: Past[], id: string, span: Span | null): Portrait | null {
  const cut = all.map((p): Past => ({ ...p, lol: p.lol.filter((g) => inside(kstDate(g.at), span)), tft: p.tft.filter((g) => inside(kstDate(g.at), span)) }));
  const me = cut.find((p) => p.id === id);
  if (!me) return null;
  const others = cut.filter((p) => p !== me), scenes: Scene[] = [], eights = me.tft.filter(eight);
  const max = <T>(list: T[], val: (x: T) => number): T | undefined => list.reduce<T | undefined>((a, b) => (a === undefined || val(b) > val(a) ? b : a), undefined);
  const top = (g: GameId, v: number, best: (p: Past) => number) => { const rivals = others.filter((p) => p.racing(g)); return rivals.length > 0 && me.racing(g) && rivals.every((p) => best(p) < v) ? { top: true as const } : {}; };
  const board = (g: LolGame) => ({ at: g.at, q: g.q, won: g.w, s: g.s, list: [me, ...others].flatMap((p) => { const x = p.lol.find((y) => y.id === g.id); return x ? [{ id: p.id, k: x.k, d: x.d, a: x.a, dr: x.dr, c: String(x.c), t: x.t }] : []; }) });
  const mostOf = (val: (g: LolGame) => number) => (p: Past) => p.lol.reduce((a, g) => Math.max(a, val(g)), 0);
  const kill = max(me.lol, (g) => g.k), hit = max(me.lol, (g) => g.dm);
  if (kill && kill.k > 0) scenes.push({ k: 'kills', g: 'lol', v: kill.k, d: kstDate(kill.at), app: String(kill.c), game: board(kill), ...top('lol', kill.k, mostOf((g) => g.k)) });
  if (hit && hit.dm > 0 && hit !== kill) scenes.push({ k: 'damage', g: 'lol', v: hit.dm, n: hit.dr, d: kstDate(hit.at), app: String(hit.c), game: board(hit), ...top('lol', hit.dm, mostOf((g) => g.dm)) });
  const winsOf = (p: Past) => max(runs(p.lol, (g) => g.w === 1), (x) => x.run.length)?.run ?? [];
  const win = winsOf(me);
  if (win.length >= 3) { const [c, n] = often(win.map((g) => String(g.c)))!; scenes.push({ k: 'win', g: 'lol', v: win.length, d: kstDate(win[0]!.at), to: kstDate(win.at(-1)!.at), app: c, n, ...top('lol', win.length, (p) => winsOf(p).length) }); }
  const firstDay = (p: Past) => max([...byDay(p.tft.filter(eight), (g) => g.at)], ([, l]) => l.filter((g) => g.p === 1).length);
  const first = firstDay(me), firsts = first?.[1].filter((g) => g.p === 1) ?? [];
  if (first && firsts.length) scenes.push({ k: 'firsts', g: 'tft', v: firsts.length, d: first[0], n: first[1].reduce((a, g) => a + g.p, 0) / first[1].length, app: star(firsts.at(-1)), ...top('tft', firsts.length, (p) => firstDay(p)?.[1].filter((g) => g.p === 1).length ?? 0) });
  // 하루 맞대결 완승 (3판부터)
  const sweeps = others.flatMap((p) => [...byDay(duels(me, p), (x) => x.g.at)].flatMap(([d, l]) => (l.length >= 3 && l.every((x) => x.a) ? [{ p, d, l }] : [])));
  const swept = max(sweeps, (x) => x.l.length);
  if (swept) scenes.push({ k: 'sweep', g: 'tft', v: swept.l.length, d: swept.d, with: swept.p.id, app: star(swept.l.at(-1)!.g) });
  const daysOf = (m: Map<string, number>) => [...m].filter(([d]) => inside(d, span));
  const steamDays = (p: Past) => daysOf(new Map([...p.steam].map(([d, m]) => [d, total(m)])));
  const peak = (l: Array<[string, number]>) => max(l, ([, v]) => v);
  const sat = peak(steamDays(me)), gain = peak(daysOf(me.gains));
  if (sat && sat[1] >= 60) scenes.push({ k: 'steam', g: 'steam', v: sat[1], d: sat[0], app: [...me.steam.get(sat[0])!].sort((a, b) => b[1] - a[1])[0]![0], ...top('steam', sat[1], (p) => peak(steamDays(p))?.[1] ?? 0) });
  if (gain && gain[1] > 0) scenes.push({ k: 'exp', g: 'maple', v: gain[1], d: gain[0], ...top('maple', gain[1], (p) => peak(daysOf(p.gains))?.[1] ?? 0) });
  const lift = daysOf(me.level.loa).sort(([a], [b]) => a.localeCompare(b));
  const rose = lift.length > 1 ? Math.round((lift.at(-1)![1] - lift[0]![1]) * 100) / 100 : 0;
  if (rose > 0) scenes.push({ k: 'loa', g: 'loa', v: rose, d: lift[0]![0], to: lift.at(-1)![0] });
  scenes.sort((a, b) => Number(Boolean(b.top)) - Number(Boolean(a.top)));

  const shames: Disgrace[] = [], dead = max(me.lol, (g) => g.d), ping = max(me.lol, pings);
  if (dead && dead.d >= 8) shames.push({ s: 'deaths', g: 'lol', v: dead.d, d: kstDate(dead.at), app: String(dead.c) });
  const eighths = max(runs(eights, (g) => g.p === 8), (x) => x.run.length)?.run ?? [], lost = max(runs(me.lol, (g) => g.w === 0), (x) => x.run.length)?.run ?? [];
  if (eighths.length >= 2) shames.push({ s: 'eighths', g: 'tft', v: eighths.length, d: kstDate(eighths.at(-1)!.at) });
  if (ping && pings(ping) >= 8) shames.push({ s: 'ping', g: 'lol', v: pings(ping), d: kstDate(ping.at), app: String(ping.c) });
  if (lost.length >= 3) shames.push({ s: 'lose', g: 'lol', v: lost.length, d: kstDate(lost.at(-1)!.at) });

  const friends = others.map((p) => { const l = allies(me, p), t = duels(me, p), a = t.filter((x) => x.a).length; return { id: p.id, w: l.filter((g) => g.w).length, n: l.length, a, b: t.length - a }; })
    .filter((x) => x.n + x.a + x.b > 0).sort((x, y) => y.n + y.a + y.b - x.n - x.a - x.b);
  return { scenes, friends, shames };
}
