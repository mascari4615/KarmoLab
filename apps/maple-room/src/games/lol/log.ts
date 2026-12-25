/** 롤 판 기록: 멤버에 남기는 작은 모양과 화면 재료. 순수 함수 */
import { companyOf, quitsOf, shiftOf, styleOf, type Company, type Quits, type Shift, type Style } from '../../derive/style.ts';
import type { LolMatch } from './client.ts';

export type LolKind = 'aram' | 'solo' | 'flex' | 'normal' | 'etc';
const KIND: Record<number, LolKind> = { 450: 'aram', 420: 'solo', 440: 'flex', 400: 'normal', 430: 'normal', 480: 'normal', 490: 'normal' };
export const lolKind = (queueId: number): LolKind => KIND[queueId] ?? 'etc';

export interface LolGame {
  id: string;
  /** 끝난 시각 (ms) */
  at: number;
  q: LolKind;
  /** 이김 1, 짐 0 */
  w: 0 | 1;
  k: number;
  d: number;
  a: number;
  /** 챔피언 번호 */
  c: number;
  /** 팀 (같은 판에서 편 가르기) */
  t: number;
  /** 판 길이 (초) */
  s: number;
  /** 챔피언에게 준 피해와 그 팀 안 등수 */
  dm: number;
  dr: number;
  /** 버릇을 잰 값 (style.ts). 0 = 잴 수 없는 판. 없음 = 아직 안 잼 */
  y?: Array<number | null> | 0;
  /** [모든 핑, 물음표 핑]. 0 = 이제 못 받는 판. 없음 = 핑을 버리던 때의 판이라 다시 받을 것 */
  pg?: [number, number] | 0;
}

export interface LolLog {
  /** 최신순 */
  games: LolGame[];
  /** 아직 상세를 안 받은 판 id (최신순) */
  todo: string[];
  /** 안 세는 판 (다시하기, 없어진 판). 다시 묻지 않게 */
  skip: string[];
  /** LOL_KEEP 에 걸려 못 받은 앞 판을 거슬러 받는 중 (lol.ts fillOld). since 부터 to (초) 까지. cut = 너무 많아 since 까지 못 감. 다 받은 판은 지난 기록 파일에 옮긴 뒤 비움 (history.ts) */
  old?: { since: string; to: number; start: number; more: boolean; todo: string[]; games: LolGame[]; cut?: true };
  /** 이날부터 빠진 판이 없음 (거슬러 받기를 마침) */
  from?: string;
}

/** 한 사람에 남기는 판 수 */
export const LOL_KEEP = 300;
/** 상한에 닿아 그 앞의 판이 비었을 수 있나. 안 세는 판도 상한에 듦 */
export const cappedLol = (log: LolLog): boolean => log.games.length + log.todo.length + log.skip.length >= LOL_KEEP;
/** 거슬러 받을 것이 남았나 */
export const owesOld = (log: LolLog): boolean => !log.from && !log.todo.length && log.games.length > 0 && cappedLol(log) && (!log.old || log.old.more || log.old.todo.length > 0);
export const emptyLol = (): LolLog => ({ games: [], todo: [], skip: [] });
/** 판 번호 (KR_7654321) 는 나중 판일수록 큼 */
const gameNo = (id: string): number => Number(/(\d+)$/.exec(id)?.[1] ?? 0);

/** 새 판 목록을 할 일에. 이미 아는 판이 섞여 있었으면 true (더 옛날 쪽을 물을 필요 없음) */
export function queueLol(log: LolLog, ids: string[]): boolean {
  const known = new Set([...log.games.map((g) => g.id), ...log.todo, ...log.skip]);
  const fresh = ids.filter((id) => !known.has(id));
  log.todo = [...new Set([...fresh, ...log.todo])].sort((a, b) => gameNo(b) - gameNo(a)).slice(0, LOL_KEEP);
  return fresh.length < ids.length;
}

/** 판 하나에서 이 사람의 기록. 다시하기 (5분 안에 끝난 무효 판) 와 없는 사람은 null */
export function lolGameOf(id: string, match: LolMatch, puuid: string): LolGame | null {
  const { info } = match;
  const me = info.participants.find((p) => p.puuid === puuid);
  if (!me || (me.gameEndedInEarlySurrender && info.gameDuration < 300)) return null;
  const dm = me.totalDamageDealtToChampions ?? 0;
  const team = info.participants.filter((p) => p.teamId === me.teamId);
  return {
    id, at: info.gameEndTimestamp ?? info.gameCreation + info.gameDuration * 1000, q: lolKind(info.queueId), w: me.win ? 1 : 0,
    k: me.kills, d: me.deaths, a: me.assists, c: me.championId, t: me.teamId, s: info.gameDuration,
    dm, dr: 1 + team.filter((p) => (p.totalDamageDealtToChampions ?? 0) > dm).length,
  };
}

export function addLol(log: LolLog, id: string, game: LolGame | null): void {
  log.todo = log.todo.filter((x) => x !== id);
  if (!game) log.skip = [id, ...log.skip.filter((x) => x !== id)].slice(0, 100);
  else if (!log.games.some((g) => g.id === id)) {
    const all = [...log.games, game].sort((a, b) => b.at - a.at);
    log.games = all.slice(0, LOL_KEEP);
    // 거슬러 받는 중에 밀려난 판은 이미 아는 판이라 다시 안 받음. 같이 옮기게 넘김
    log.old?.games.push(...all.slice(LOL_KEEP));
  }
}

/** (처치 + 도움) / 죽음. 한 번도 안 죽었으면 1 로 나눔 */
export function kda(list: Array<Pick<LolGame, 'k' | 'd' | 'a'>>): number {
  const sum = (key: 'k' | 'd' | 'a') => list.reduce((n, g) => n + g[key], 0);
  return (sum('k') + sum('a')) / Math.max(1, sum('d'));
}

const RECENT = 60, TOGETHER = 150, FAVORITES = 3;

export interface LolHome {
  recent: Record<string, Array<Omit<LolGame, 'id' | 'y' | 'pg'>>>;
  /** 둘 이상이 있던 판, 최신순 */
  together: Array<{ at: number; q: LolKind; s: number; r: Array<{ id: string } & Pick<LolGame, 'w' | 'k' | 'd' | 'a' | 'c' | 't' | 'dm' | 'dr'>> }>;
  /** 많이 한 챔피언, 많은 순 */
  favorites: Record<string, Array<{ c: number; n: number; w: number }>>;
  /** 아직 안 받은 판 수 */
  todo: Record<string, number>;
  /** 칼바람과 협곡마다 버릇. 칸 순서 = style.ts, 그 뒤에 핑 둘 */
  style: { aram: Record<string, Style>; rift: Record<string, Style> };
  quits: Record<string, Quits>;
  /** 옛 절반과 새 절반, 같은 편인 친구에 따라 다른 칸. 칸 순서는 style 과 같음 */
  shift: { aram: Record<string, Shift>; rift: Record<string, Shift> };
  company: { aram: Record<string, Company[]>; rift: Record<string, Company[]> };
}

/** 소환사의 협곡 판 */
const isRift = (q: LolKind): boolean => q === 'solo' || q === 'flex' || q === 'normal';

export function lolHome(members: Array<{ id: string; log?: LolLog }>, now = Date.now()): LolHome {
  const out: LolHome = { recent: {}, together: [], favorites: {}, todo: {}, style: { aram: {}, rift: {} }, quits: {}, shift: { aram: {}, rift: {} }, company: { aram: {}, rift: {} } };
  // 판 -> 그 판에 있던 친구와 편
  const seats = new Map<string, Array<{ id: string; t: number }>>();
  for (const { id, log } of members) for (const g of log?.games ?? []) seats.set(g.id, [...(seats.get(g.id) ?? []), { id, t: g.t }]);
  const since = new Map(members.flatMap(({ id, log }) => (log?.games.length && !log.todo.length ? [[id, Math.min(...log.games.map((g) => g.at))] as const] : [])));
  const shared = new Map<string, LolHome['together'][number]>();
  for (const { id, log = emptyLol() } of members) {
    out.recent[id] = log.games.slice(0, RECENT).map(({ id: _, y: _y, pg: _p, ...g }) => g);
    out.todo[id] = log.todo.length;
    for (const [key, ok] of [['aram', (q: LolKind) => q === 'aram'], ['rift', isRift]] as const) {
      const rows = log.games.filter((g) => g.y && ok(g.q)).map((g) => ({
        at: g.at, y: [...(g.y as Array<number | null>), ...(g.pg || [null, null])], with: seats.get(g.id)!.filter((s) => s.id !== id && s.t === g.t).map((s) => s.id),
      }));
      out.style[key][id] = styleOf(rows.map((r) => r.y));
      const shift = shiftOf(rows), company = companyOf(rows, since);
      if (shift) out.shift[key][id] = shift;
      if (company.length) out.company[key][id] = company;
    }
    // 중간이 빈 기록으로는 언제 끊었는지 모름
    const quits = log.todo.length ? null : quitsOf(log.games.map((g) => ({ at: g.at, ms: g.s * 1000, w: g.w === 1 })), now);
    if (quits) out.quits[id] = quits;
    const champs = new Map<number, { c: number; n: number; w: number }>();
    for (const g of log.games) {
      const c = champs.get(g.c) ?? { c: g.c, n: 0, w: 0 };
      c.n += 1;
      c.w += g.w;
      champs.set(g.c, c);
      const s = shared.get(g.id) ?? { at: g.at, q: g.q, s: g.s, r: [] };
      s.r.push({ id, w: g.w, k: g.k, d: g.d, a: g.a, c: g.c, t: g.t, dm: g.dm, dr: g.dr });
      shared.set(g.id, s);
    }
    out.favorites[id] = [...champs.values()].sort((a, b) => b.n - a.n || b.w - a.w).slice(0, FAVORITES);
  }
  out.together = [...shared.values()].filter((g) => g.r.length > 1).sort((a, b) => b.at - a.at).slice(0, TOGETHER);
  return out;
}
