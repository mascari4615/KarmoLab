/**
 * 롤토체스 첫 화면 재료 (순수 함수). 저장된 최근 판에서 같이한 판, 자주 쓴 챔피언, 3성 수를 셈. 새 호출 없음
 * - 지금 시즌 판만 (recent.ts inSeason). 시즌이 바뀌면 지난 시즌 값이 섞이지 않고 비워짐
 * - 시즌은 everyone (숨긴 멤버 포함) 으로 정함: 새 시즌을 한 사람을 숨겨도 방이 지난 시즌으로 안 돌아감
 * - 같이한 판 = 같은 판 id 를 가진 멤버가 둘 이상. 판 id 는 밖으로 안 나감
 */
import { companyOf, quitsOf, shiftOf, styleOf, type Company, type Quits, type Shift, type Style } from '../../derive/style.ts';
import { currentSeason, inSeason, RECENT_PAGE, seasonSince, type CasualKind, type RecentGame, type RecentLog } from './recent.ts';

export interface HomeMember {
  id: string;
  log?: RecentLog;
}
export interface TogetherGame {
  at: number;
  /** 오래된 판이라 쓴 챔피언을 안 실음 (u 가 빔). 기록이 없는 것과 구분 */
  cut?: true;
  /** 비랭크 판의 종류. 없음 = 랭크 */
  k?: CasualKind;
  /** 등수 순. u = 별 많은 순 챔피언 [id, 별] */
  r: Array<{ id: string; p: number; u: Array<[string, number]> }>;
}
export interface TftHome {
  season: number | null;
  since: number;
  together: TogetherGame[];
  /** 멤버 id -> 최근 20판 (최신순). u = 별 많은 순 챔피언 */
  recent: Record<string, Array<{ at: number; p: number; k?: CasualKind; u: Array<[string, number]> }>>;
  /** 멤버 id -> 많이 쓴 순 챔피언 id (같으면 평균 등수가 좋은 것) */
  favorites: Record<string, string[]>;
  /** 멤버 id -> 최근 20판에서 3성 이상 만든 수 */
  stars: Record<string, number>;
  /** 멤버 id -> 랭크와 일반 판의 버릇 (칸 순서 = recent.ts 의 y), 언제 끊나. 이긴 판 = 4등 안 */
  style: Record<string, Style>;
  quits: Record<string, Quits>;
  /** 옛 절반과 새 절반, 같은 판에 있던 친구에 따라 다른 칸 */
  shift: Record<string, Shift>;
  company: Record<string, Company[]>;
}

/** 판 길이를 안 남겨 어림하는 길이 */
const USUAL_MS = 35 * 60_000;
/** 화면에 내보내는 같이한 판 상한 */
export const TOGETHER_MAX = 300;
/** 쓴 챔피언까지 싣는 최신 판 수 (나머지는 등수만, 맞대결 셈에 씀) */
export const TOGETHER_UNITS = 40;
/** 한 사람의 최근 판에서 챔피언까지 싣는 수 */
export const RECENT_SHOWN = 40;
/** 화면에 내보내는 한 사람의 최근 판 상한 */
export const RECENT_SENT = 200;

const byStars = (g: RecentGame): Array<[string, number]> => [...(g.u ?? [])].sort((a, b) => b[1] - a[1]);

export function tftHome(members: HomeMember[], everyone: Array<RecentLog | undefined> = members.map((m) => m.log), now = Date.now()): TftHome {
  const season = currentSeason(everyone);
  const since = seasonSince(everyone, season);
  const byGame = new Map<string, TogetherGame>();
  const favorites: TftHome['favorites'] = {};
  const stars: TftHome['stars'] = {};
  const recent: TftHome['recent'] = {};
  const style: TftHome['style'] = {};
  const quits: TftHome['quits'] = {};
  const shift: TftHome['shift'] = {}, company: TftHome['company'] = {};
  const seats = new Map<string, string[]>();
  // 랭크와 일반을 따로 남기므로 둘 다 있는 때부터
  const oldest = (list: Array<{ at: number }> = []) => (list.length ? Math.min(...list.map((g) => g.at)) : -Infinity);
  const from = new Map(members.flatMap(({ id, log }) => (log?.games.length && !log.todo ? [[id, Math.max(oldest(log.games), oldest(log.casual))] as const] : [])));
  for (const { id, log } of members) for (const g of [...(log?.games ?? []), ...(log?.casual ?? [])]) seats.set(g.id, [...(seats.get(g.id) ?? []), id]);
  for (const { id, log } of members) {
    const used = new Map<string, number[]>();
    stars[id] = 0;
    const games = log ? inSeason(log, season, since) : [];
    // 랭크와 비랭크를 함께 (화면이 종류로 거르고 최근 20판을 셈). 챔피언은 앞의 판만
    const casual = (log?.casual ?? []).filter((g) => season === null || g.s === season);
    recent[id] = [...games, ...casual].sort((a, b) => b.at - a.at).slice(0, RECENT_SENT).map((g, i) => ({ at: g.at, p: g.p, ...(g.k ? { k: g.k } : {}), u: i < RECENT_SHOWN ? byStars(g) : [] }));
    // 더블업과 기타는 등수와 피해의 뜻이 다름: 앉은 자리에만 셈
    const plain = (g: RecentGame) => g.k !== 'double' && g.k !== 'other' && g.k !== 'hyper';
    const measured = [...games, ...casual].flatMap((g) => (g.y && plain(g) ? [{ at: g.at, y: g.y, with: seats.get(g.id)!.filter((x) => x !== id) }] : []));
    style[id] = styleOf(measured.map((g) => g.y));
    const moved = shiftOf(measured), near = companyOf(measured, from);
    if (moved) shift[id] = moved;
    if (near.length) company[id] = near;
    const known = new Set([...(log?.games ?? []), ...(log?.casual ?? [])].map((g) => g.id).concat(log?.seen ?? []));
    const quit = !log || log.todo || log.ids?.some((x) => !known.has(x)) ? null : quitsOf([...games, ...casual].map((g) => ({ at: g.at, ms: USUAL_MS, w: plain(g) ? g.p <= 4 : null })), now);
    if (quit) quits[id] = quit;
    const share = (g: RecentGame, u = byStars(g)) => {
      const game = byGame.get(g.id) ?? { at: g.at, ...(g.k ? { k: g.k } : {}), r: [] };
      if (!game.r.some((x) => x.id === id)) game.r.push({ id, p: g.p, u });
      byGame.set(g.id, game);
    };
    for (const [i, g] of games.entries()) {
      const u = byStars(g);
      if (i < RECENT_PAGE) stars[id] += u.filter(([, star]) => star >= 3).length;
      for (const c of new Set(u.map(([c]) => c))) used.set(c, [...(used.get(c) ?? []), g.p]);
      share(g, u);
    }
    // 비랭크 판은 같이한 판에만
    for (const g of casual) share(g);
    const avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
    favorites[id] = [...used].sort((a, b) => b[1].length - a[1].length || avg(a[1]) - avg(b[1])).map(([c]) => c);
  }
  const together = [...byGame.values()].filter((g) => g.r.length > 1).sort((a, b) => b.at - a.at).slice(0, TOGETHER_MAX);
  together.forEach((g, i) => {
    g.r.sort((a, b) => a.p - b.p);
    if (i >= TOGETHER_UNITS) { g.cut = true; for (const r of g.r) r.u = []; }
  });
  return { season, since, together, recent, favorites, stars, style, quits, shift, company };
}
