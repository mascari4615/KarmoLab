/**
 * 이번 주 노력 범위 (3차 C14, Strava 상대 노력 주간 띠). 이번 주 합을 지난 3주 최소~최대 띠 위 점으로.
 * - 주 = 목요일 시작 (common.ts weekStart). 이번 주 = 기간 끝날이 속한 주, 끝날까지 n일
 * - 끝날이 목요일 (이번 주 첫날, n = 1) 이면 하루로는 견줄 게 없어 막 끝난 지난 주 전체 (7일) 를 봄 (lastWeek)
 * - 지난 주들은 같은 n일 (주 첫날부터) 만 합해 견줌 (주 중간에 전체 주와 비교하지 않게)
 * - 합 = 실제 하루 (spot-days.ts) 증가 합. 그 n일에 잰 날이 하나도 없는 지난 주는 뺌. 지난 주 2개부터
 * - 위치: below (최소 아래), inside, above (최대 위)
 * - 기간과 상관없이 기간 끝날 기준 최근 4주 (그래야 「지난 3주」)
 * 순수 함수
 */
import { addDays, dayDiff, formatExp, weekStart } from './common.ts';
import { dayOf, type DerivedRoom } from './exp.ts';
import { exactDays, sumGain } from './spot-days.ts';

export const EFFORT_RULES = { past: 3, minPast: 2 } as const;

export function effortRange(room: DerivedRoom, end: string = room.today) {
  // 끝날이 아직 안 끝난 오늘이면 어제까지로 견줌 (오늘 몫만큼 이번 주가 불리해지지 않게)
  const to = room.tracks.some((tr) => dayOf(tr, end)?.live) ? addDays(end, -1) : end;
  const cur = weekStart(to);
  const lastWeek = cur === to;
  const ws = lastWeek ? addDays(cur, -7) : cur;
  const n = lastWeek ? 7 : dayDiff(ws, to) + 1;
  const rows = room.tracks.map((tr) => {
    const span = (start: string) => {
      const days = exactDays(tr, start, addDays(start, n - 1));
      return days.length ? sumGain(days) : null;
    };
    const now = span(ws);
    const past = Array.from({ length: EFFORT_RULES.past }, (_, i) => span(addDays(ws, -7 * (i + 1)))).filter((x): x is bigint => x != null);
    if (now == null || past.length < EFFORT_RULES.minPast) return { id: tr.id, ready: false as const, past: past.length };
    const lo = past.reduce((a, b) => (b < a ? b : a));
    const hi = past.reduce((a, b) => (b > a ? b : a));
    const where = now < lo ? 'below' : now > hi ? 'above' : 'inside';
    return { id: tr.id, ready: true as const, now: now.toString(), lo: lo.toString(), hi: hi.toString(), nowText: formatExp(now), loText: formatExp(lo), hiText: formatExp(hi), where, past: past.length };
  });
  return { week: ws, to: addDays(ws, n - 1), days: n, lastWeek, ready: rows.some((r) => r.ready), rows };
}
