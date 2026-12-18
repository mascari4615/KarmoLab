/**
 * 2부 리그 승강 (B13). 멤버 6명 이상 방을 상위조, 하위조로.
 * - 첫 주 편성 = 그 주 시작 전 총 경험치 순, 앞 절반 (홀수면 하나 더) 이 상위조
 * - 주 점수 = 그 주 결투 점수 합 (duel.ts, 본인 평소 대비라 레벨 차이가 눌림)
 * - 주가 끝나면 (수요일 지나서) 상위조 꼴찌와 하위조 1등이 자리를 바꿈
 * - 순위 동점은 그 주 끝 총 경험치, 그다음 이름 순 (결정적)
 * - 중간에 들어온 멤버는 처음 기록이 생긴 주부터 하위조. 숨긴 멤버는 입력에서 빠짐
 * - 편성 기록은 저장하지 않고 매번 첫 주부터 다시 계산 (최근 LEAGUE_MAX_WEEKS 주)
 */
import { addDays, dayDiff, weekStart } from './common.ts';
import { lastOnOrBefore, realDays, type DerivedRoom } from './exp.ts';
import { duelWeek, seedValue, type DuelWeek } from './duel.ts';

export const LEAGUE_MIN_MEMBERS = 6;
export const LEAGUE_MAX_WEEKS = 12;

export interface LeagueRow {
  id: string;
  name: string;
  total: number;
  rank: number;
  /** up = 승격권 (하위조 1등), down = 강등권 (상위조 꼴찌) */
  mark: 'up' | 'down' | null;
}

export interface LeagueMove {
  week: string;
  up: string;
  down: string;
}

export type League =
  | { state: 'small'; members: number; need: number }
  | {
      state: 'live';
      week: string;
      end: string;
      /** 몇째 주 (첫 편성 주 = 1) */
      weekNo: number;
      upper: LeagueRow[];
      lower: LeagueRow[];
      /** 최근 승강, 최근 것 먼저 */
      moves: LeagueMove[];
    };

function standings(ids: string[], week: DuelWeek, room: DerivedRoom): Array<{ id: string; name: string; total: number }> {
  const end = week.end;
  return ids
    .map((id) => {
      const m = week.members.find((x) => x.id === id)!;
      const tr = room.tracks.find((t) => t.id === id)!;
      return { id, name: m.name, total: m.total, T: lastOnOrBefore(tr, end)?.T ?? 0n };
    })
    .sort((a, b) => b.total - a.total || (a.T === b.T ? a.name.localeCompare(b.name) : a.T > b.T ? -1 : 1))
    .map(({ id, name, total }) => ({ id, name, total }));
}

/** notBefore = 시즌 시작일. 그 주부터 새로 편성 (거슬러 채운 기록으로 지난 주 승강을 만들지 않게) */
export function league(room: DerivedRoom, today: string = room.today, opts: { notBefore?: string } = {}): League {
  const present = room.tracks.filter((t) => realDays(t, today).length > 0);
  if (present.length < LEAGUE_MIN_MEMBERS) return { state: 'small', members: present.length, need: LEAGUE_MIN_MEMBERS };
  const thisWeek = weekStart(today);
  const firstReal = present.flatMap((t) => realDays(t, today).map((x) => x.d)).sort()[0];
  let start = weekStart(firstReal);
  const earliest = addDays(thisWeek, -7 * (LEAGUE_MAX_WEEKS - 1));
  if (start < earliest) start = earliest;
  if (opts.notBefore && start < weekStart(opts.notBefore)) start = weekStart(opts.notBefore);
  if (start > thisWeek) start = thisWeek;
  // 첫 편성
  const endOf = (w: string) => addDays(w, 6);
  const joined = (id: string, w: string) => realDays(room.tracks.find((t) => t.id === id)!, endOf(w)).length > 0;
  const first = present
    .filter((t) => joined(t.id, start))
    .map((t) => ({ id: t.id, name: t.name, v: seedValue(t, start, endOf(start)) ?? 0n }))
    .sort((a, b) => (a.v === b.v ? a.name.localeCompare(b.name) : a.v > b.v ? -1 : 1));
  const half = Math.ceil(first.length / 2);
  let upper = first.slice(0, half).map((x) => x.id);
  let lower = first.slice(half).map((x) => x.id);
  const moves: LeagueMove[] = [];
  for (let w = start; ; w = addDays(w, 7)) {
    // 이 주에 처음 기록이 생긴 멤버는 하위조로. 상위조가 절반 (홀수면 하나 더) 보다 적어지면
    // 하위조에서 그 주 시작 전 총 경험치가 큰 사람부터 올려 두 조 크기를 맞춤
    let added = false;
    for (const t of present) {
      if (!upper.includes(t.id) && !lower.includes(t.id) && joined(t.id, w)) {
        lower.push(t.id);
        added = true;
      }
    }
    if (added) {
      const want = Math.ceil((upper.length + lower.length) / 2);
      const byExp = lower
        .map((id) => {
          const t = room.tracks.find((x) => x.id === id)!;
          return { id, name: t.name, v: seedValue(t, w, endOf(w)) ?? 0n };
        })
        .sort((a, b) => (a.v === b.v ? a.name.localeCompare(b.name) : a.v > b.v ? -1 : 1));
      while (upper.length < want && byExp.length) {
        const up = byExp.shift()!.id;
        upper.push(up);
        lower = lower.filter((id) => id !== up);
      }
    }
    const week = duelWeek(room, w, today);
    if (w === thisWeek || week.state !== 'done') {
      const up = standings(upper, week, room);
      const low = standings(lower, week, room);
      // 그 주에 아직 아무도 점수가 없으면 (주 첫날) 승강권 표지를 안 붙임
      const canMove = up.length > 0 && low.length > 0 && week.members.some((m) => m.played > 0);
      const row = (list: typeof up, mark: (i: number) => LeagueRow['mark']) => list.map((x, i) => ({ ...x, rank: i + 1, mark: canMove ? mark(i) : null }));
      return {
        state: 'live',
        week: w,
        end: week.end,
        weekNo: dayDiff(start, w) / 7 + 1,
        upper: row(up, (i) => (i === up.length - 1 ? 'down' : null)),
        lower: row(low, (i) => (i === 0 ? 'up' : null)),
        moves: moves.slice(-4).reverse(),
      };
    }
    const up = standings(upper, week, room);
    const low = standings(lower, week, room);
    if (up.length && low.length) {
      const down = up[up.length - 1].id;
      const rise = low[0].id;
      upper = upper.filter((id) => id !== down).concat(rise);
      lower = lower.filter((id) => id !== rise).concat(down);
      moves.push({ week: w, up: rise, down });
    }
  }
}
