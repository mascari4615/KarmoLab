/**
 * 「우리」 의 한 해. 열두 달의 장면, 친구마다 언제 시작해 언제 가장 많이 했나, 달 1등을 몇 번 했나. 순수 함수
 * - 달마다의 셈은 달 화면과 같은 것 (crew.ts crewOf) 이라 눌러 들어가도 같은 값
 * - 달의 장면 = 그달의 가장 큰 이야깃거리. 흑역사는 크게 안 실음. 없으면 큰 숫자 하나, 그것도 없으면 그달에 한 판 수
 */
import { SHAMES, type Past, type Story } from './crew-stories.ts';
import { type Best, type Lineup, type Period, type Rank, type Span } from './crew-period.ts';
import { kstDate } from './derive/common.ts';
import type { GameId } from './games/adapter.ts';

export interface YearMonth {
  /** YYYY-MM */
  m: string;
  /** 같이 논 날 수 */
  met: number;
  /** 그달에 가장 많이 한 것 (모두 합쳐): 그림 */
  top?: { g: GameId; app: string };
  story?: Story;
  best?: Best;
  /** 이야깃거리도 큰 숫자도 없는 달: 가장 많이 한 사람 */
  most?: { id: string; g: GameId; v: number; alone: boolean };
}
/** 게임을 한 첫 달과 가장 많이 한 달 */
export interface YearLine { from?: string; peak?: string; peakV?: number }

/** 한 해에 같은 종류의 장면이 나오는 달 수 */
const SAME_MAX = 3;
/** 장면으로 쓸 큰 숫자의 차례: 같이 한 것 먼저 */
const SCENES: Array<Best['k']> = ['long', 'kills', 'duo', 'rival', 'exp', 'steam', 'loa', 'games'];
export const yearMonths = (year: string): string[] => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
const isShame = (x: Story) => (SHAMES as readonly string[]).includes(x.s);

function topOf(lineup: Lineup[]): YearMonth['top'] {
  // 게임끼리는 재는 것이 달라, 그달에 가장 여럿이 한 게임에서 고름
  const games = new Map<GameId, Lineup[]>();
  for (const x of lineup) if (x.picks.length) games.set(x.g, [...(games.get(x.g) ?? []), x]);
  const [g, list] = [...games].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  if (!g || !list) return undefined;
  const n = new Map<string, number>();
  for (const [app, v] of list.flatMap((x) => x.picks)) n.set(app, (n.get(app) ?? 0) + v);
  return { g, app: [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0] };
}

type Scene = Pick<YearMonth, 'story' | 'best' | 'most'>;
/** 같은 편 연승과 혼자 연승은 같은 종류로 봄 */
const kindOf = (x: Scene): string => (x.story ? (x.story.s === 'win' ? 'duo' : x.story.s) : x.best ? `best ${x.best.k}` : '');
/** 열두 달의 장면. 같은 종류는 세 달까지만: 값이 작은 달부터 그달의 다음 것으로 바꿈 */
export function monthScenes(list: Array<{ m: string; period: Period; stories: Story[] }>): YearMonth[] {
  // 달을 넘긴 연승은 끝난 달에만
  const later = (m: string, key: string) => list.some((x) => x.m > m && x.stories.some((y) => y.key === key));
  const all = list.map(({ m, period, stories }) => {
    const one = period.lineup[0], top = topOf(period.lineup);
    const can: Scene[] = [...stories.filter((x) => !isShame(x) && !later(m, x.key)).map((story) => ({ story })), ...SCENES.flatMap((k) => period.best.filter((x) => x.k === k)).map((best) => ({ best }))];
    return { base: { m, met: period.met.length, ...(top ? { top } : {}) }, can: can.length || !one ? can : [{ most: { id: one.id, g: one.g, v: one.v, alone: period.lineup.length === 1 } }], at: 0 };
  });
  const kind = (x: (typeof all)[number], at = x.at) => (x.can[at] ? kindOf(x.can[at]) : ''), size = (x: (typeof all)[number]) => x.can[x.at]?.story?.v ?? 0;
  const used = (k: string) => all.filter((x) => kind(x) === k);
  for (const k of new Set(all.map((x) => kind(x)))) if (k) for (const x of used(k).sort((a, b) => size(a) - size(b))) {
    if (used(k).length <= SAME_MAX) break;
    const next = x.can.findIndex((_, i) => i !== x.at && kind(x, i) !== k && used(kind(x, i)).length < SAME_MAX);
    if (next >= 0) x.at = next;
  }
  return all.map((x) => ({ ...x.base, ...x.can[x.at] }));
}

/** 끝난 달마다의 1등 수를 순위에 붙임. 진행 중인 달은 아직 1등이 아님 */
export function withWins(ranks: Rank[], months: Array<{ m: string; period: Period }>, now: string): Array<Omit<Rank, 'list'> & { list: Array<Rank['list'][number] & { won?: number }> }> {
  const won = new Map<string, number>();
  for (const { m, period } of months) if (m < now) for (const { g, list } of period.ranks) for (const x of list) if (x.at === 1) won.set(`${g}|${x.id}`, (won.get(`${g}|${x.id}`) ?? 0) + 1);
  return ranks.map((r) => ({ ...r, list: r.list.map((x) => { const n = won.get(`${r.g}|${x.id}`); return n ? { ...x, won: n } : x; }) }));
}

/** 한 해 동안 가장 많이 한 게임 (g) 의 첫 달과 가장 많이 한 달. 첫 달은 처음부터 기록이 있는 롤과 롤토체스만 */
export function yearLine(p: Past, g: GameId, span: Span): YearLine {
  const n = new Map<string, number>(), add = (d: string, v: number) => { if (v > 0 && d >= span.from && d <= span.to) n.set(d.slice(0, 7), (n.get(d.slice(0, 7)) ?? 0) + v); };
  if (g === 'lol' || g === 'tft') for (const x of p[g]) add(kstDate(x.at), 1);
  else if (g === 'steam') for (const [d, apps] of p.steam) add(d, [...apps.values()].reduce((a, b) => a + b, 0));
  else if (g === 'maple') for (const [d, v] of p.gains) add(d, v);
  const list = [...n].sort(([a], [b]) => a.localeCompare(b));
  if (!list.length) return {};
  const peak = list.reduce((a, b) => (b[1] > a[1] ? b : a));
  return { ...(g === 'lol' || g === 'tft' ? { from: list[0]![0] } : {}), ...(list.length > 1 ? { peak: peak[0], peakV: peak[1] } : {}) };
}

/** 기록을 받기 시작한 날이 이 해 안인 게임. 메이플, 스팀, 로아는 방에 넣은 날부터만 있음 */
export function yearSince(all: Past[], span: Span): Partial<Record<GameId, string>> {
  const first = (days: string[]) => days.reduce<string | undefined>((a, d) => (!a || d < a ? d : a), undefined);
  const list = { maple: first(all.flatMap((p) => [...p.level.maple.keys()])), steam: first(all.flatMap((p) => [...p.steam.keys()])), loa: first(all.flatMap((p) => [...p.level.loa.keys()])) };
  return Object.fromEntries(Object.entries(list).filter(([, d]) => d && d > span.from && d <= span.to));
}
