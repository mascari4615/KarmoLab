/**
 * 레벨 기준 정렬 (3차 C15, Strava 같은 코스 활동 비교). 가로 = 레벨, 세로 = 그 레벨 하나에 걸린 날. 같은 레벨에서 누가 빨랐나.
 * - 걸린 날은 레벨 스플릿 (level-splits.ts) 그대로 (본인 기록, 기간 안 도착, 최근 12개)
 * - 같은 레벨을 둘 이상이 거친 레벨만 비교판 (shared): 가장 짧은 사람 (동점 모두), 날 수 목록
 * - 레벨 구간 (lo~hi) 은 누구든 스플릿이 있는 레벨 전체
 * 순수 함수
 */
import type { DerivedRoom } from './exp.ts';
import { levelSplits } from './level-splits.ts';

export function levelRace(room: DerivedRoom, from: string, to: string = room.today) {
  const s = levelSplits(room, from, to);
  const points = s.members.flatMap((m) => m.splits.map((x) => ({ id: m.id, lv: x.lv, days: x.days, approx: x.approx })));
  const lvs = [...new Set(points.map((p) => p.lv))].sort((a, b) => a - b);
  const shared = lvs
    .map((lv) => {
      const here = points.filter((p) => p.lv === lv);
      if (new Set(here.map((p) => p.id)).size < 2) return null;
      const best = Math.min(...here.map((p) => p.days));
      return { lv, best, fastest: here.filter((p) => p.days === best).map((p) => p.id), runs: here.map((p) => ({ id: p.id, days: p.days, approx: p.approx })).sort((a, b) => a.days - b.days) };
    })
    .filter((x) => x != null);
  const wins = new Map<string, number>();
  for (const x of shared) for (const id of x.fastest) wins.set(id, (wins.get(id) ?? 0) + 1);
  return {
    from,
    to,
    ready: points.length > 0,
    lo: lvs[0] ?? null,
    hi: lvs.at(-1) ?? null,
    maxDays: Math.max(1, ...points.map((p) => p.days)),
    points,
    shared: shared.slice(-8).reverse(),
    wins: [...wins.entries()].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n),
  };
}
