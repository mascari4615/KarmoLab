/**
 * 월간 토너먼트 (B14). 라운드 하나 = 1주 결투 (duel.ts). 8강, 4강, 결승.
 * - 그 달 = 이번 주 목요일이 속한 달. 쓸 수 있는 주 = 그 달 목요일 중 방 첫 기록 주와 시즌 시작 주 이후
 * - 라운드는 그 달 마지막 목요일들에 거꾸로 맞춤 (결승 = 마지막 목요일). 대진 크기 = min(8, 인원을 덮는 2의 거듭제곱,
 *   2^쓸 수 있는 주 수). 주가 모자라면 상위 시드만 (예: 2주 남으면 4강부터)
 * - 시드 = 첫 라운드 시작 전 총 경험치 순. 인원이 대진 크기보다 적으면 상위 시드가 부전승
 * - 승자 = 결투 점수 합이 큰 쪽, 같으면 높은 시드
 * - 진행 중 라운드는 잠정 선두, 끝난 라운드만 다음 라운드로 올라감
 */
import { addDays, weekday, weekStart } from './common.ts';
import { realDays, type DerivedRoom } from './exp.ts';
import { duelResult, duelWeek, seedValue, type DuelWeek } from './duel.ts';

export const TOURNAMENT_MAX = 8;

/** 그 달 (YYYY-MM) 의 목요일들 */
export function monthThursdays(month: string): string[] {
  let d = `${month}-01`;
  while (weekday(d) !== 4) d = addDays(d, 1);
  const out: string[] = [];
  for (; d.startsWith(month); d = addDays(d, 7)) out.push(d);
  return out;
}

/** 표준 대진 순서: 2 -> [1,2], 4 -> [1,4,2,3], 8 -> [1,8,4,5,2,7,3,6] */
export function bracketOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2 + 1;
    order = order.flatMap((s) => [s, n - s]);
  }
  return order;
}

export const roundName = (players: number): string => (players === 2 ? '결승' : `${players}강`);

export interface Entrant {
  id: string;
  name: string;
  seed: number;
}

export interface Match {
  /** null = 부전승 자리 또는 앞 라운드 미정 */
  a: Entrant | null;
  b: Entrant | null;
  bye: boolean;
  aTotal: number | null;
  bTotal: number | null;
  /** 끝났으면 승자, 진행 중이면 잠정 선두 (동점이면 높은 시드) */
  leader: string | null;
  final: boolean;
}

export interface Round {
  name: string;
  start: string;
  end: string;
  state: DuelWeek['state'];
  matches: Match[];
}

export type Tournament =
  | { state: 'none'; month: string; reason: 'few_members' | 'no_weeks' }
  | {
      state: 'upcoming' | 'live' | 'done';
      month: string;
      size: number;
      entrants: Entrant[];
      /** 순위에 못 든 사람 (8명 넘을 때, 늦게 들어온 사람) */
      spectators: string[];
      rounds: Round[];
      champion: string | null;
    };

export interface TournamentOptions {
  /** 이 날 전 주는 라운드로 안 씀 (시즌 시작일. 거슬러 채운 기록 때문에 첫 라운드가 지난 주로 잡히지 않게) */
  notBefore?: string;
}

const MAX_ROUNDS = Math.log2(TOURNAMENT_MAX);

export function tournament(room: DerivedRoom, today: string = room.today, opts: TournamentOptions = {}): Tournament {
  const month = weekStart(today).slice(0, 7);
  const firstReal = room.tracks.flatMap((t) => realDays(t).map((x) => x.d)).sort()[0];
  const from = [firstReal ? weekStart(firstReal) : '', opts.notBefore ? weekStart(opts.notBefore) : ''].sort()[1];
  const avail = firstReal ? monthThursdays(month).filter((d) => d >= from) : [];
  if (!avail.length) return { state: 'none', month, reason: 'no_weeks' };
  // 라운드는 달의 마지막 목요일들 (결승 = 마지막 목요일). 라운드 수 = 인원이 필요한 만큼, 남은 주 안에서
  const seedAt = (first: string) =>
    room.tracks
      .map((tr) => ({ id: tr.id, name: tr.name, v: seedValue(tr, first, addDays(first, 6)) }))
      .filter((x) => x.v != null)
      .sort((x, y) => (x.v! === y.v! ? x.name.localeCompare(y.name) : x.v! > y.v! ? -1 : 1));
  let k = Math.min(MAX_ROUNDS, avail.length);
  let seeded = seedAt(avail[avail.length - k]);
  for (;;) {
    const need = seeded.length < 2 ? 0 : Math.ceil(Math.log2(Math.min(TOURNAMENT_MAX, seeded.length)));
    if (need >= k) break;
    if (need === 0 && k === 1) return { state: 'none', month, reason: 'few_members' };
    k = Math.max(1, need === 0 ? k - 1 : need);
    seeded = seedAt(avail[avail.length - k]);
  }
  if (seeded.length < 2) return { state: 'none', month, reason: 'few_members' };
  const weeks = avail.slice(avail.length - k);
  const size = 2 ** k;
  const entrants: Entrant[] = seeded.slice(0, size).map((x, i) => ({ id: x.id, name: x.name, seed: i + 1 }));
  const spectators = [...seeded.slice(size).map((x) => x.id), ...room.tracks.filter((t) => !seeded.some((s) => s.id === t.id)).map((t) => t.id)];
  const bySeed = new Map(entrants.map((e) => [e.seed, e]));
  const rounds: Round[] = [];
  // 첫 라운드 자리. 시드 번호가 인원보다 크면 부전승 자리 (null)
  let slots: Array<Entrant | null | undefined> = bracketOrder(size).map((s) => bySeed.get(s) ?? null);
  let firstRound = true;
  for (let r = 0; slots.length >= 2; r++) {
    const start = weeks[r];
    const week = duelWeek(room, start, today);
    const matches: Match[] = [];
    const next: Array<Entrant | null | undefined> = [];
    for (let i = 0; i < slots.length; i += 2) {
      const a = slots[i];
      const b = slots[i + 1];
      // undefined = 앞 라운드가 아직 안 끝나 모름
      if (a === undefined || b === undefined) {
        matches.push({ a: a ?? null, b: b ?? null, bye: false, aTotal: null, bTotal: null, leader: null, final: false });
        next.push(undefined);
        continue;
      }
      if (!a || !b) {
        const w = a ?? b;
        matches.push({ a: w, b: null, bye: true, aTotal: null, bTotal: null, leader: w?.id ?? null, final: true });
        next.push(w ?? null);
        continue;
      }
      const res = week.state === 'upcoming' ? null : duelResult(week, a.id, b.id);
      const leader = res ? res.leader ?? (a.seed < b.seed ? a.id : b.id) : null;
      const final = week.state === 'done';
      matches.push({ a, b, bye: false, aTotal: res?.aTotal ?? null, bTotal: res?.bTotal ?? null, leader, final });
      next.push(final ? (leader === a.id ? a : b) : undefined);
    }
    rounds.push({ name: roundName(slots.length), start, end: week.end, state: firstRound || rounds[rounds.length - 1]?.state === 'done' ? week.state : 'upcoming', matches });
    firstRound = false;
    slots = next;
  }
  const last = rounds[rounds.length - 1];
  const champ = last.matches[0];
  const champion = last.state === 'done' && champ.final ? champ.leader : null;
  const state = rounds[0].state === 'upcoming' ? 'upcoming' : champion ? 'done' : 'live';
  return { state, month, size, entrants, spectators, rounds, champion };
}
