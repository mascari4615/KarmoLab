/**
 * 하루 증가 분포 상자 (3차 C20, op.gg, Chess.com 성적 분포). 각자 하루 증가 (자기 평균 = 100) 의 사분위 상자.
 * - 값 = 실제 하루 (spot-days.ts) / 자기 기간 평균 x 100. 평균이 0 이면 판정 안 함
 * - 사분위는 선형 보간 (정렬한 값의 (n-1)p 자리). 최소, 아래 사분위, 중앙, 위 사분위, 최대
 * - 실제 하루 5일부터. 기복 = 값의 표준편차 (평균 = 100 이라 변동계수 x 100), 작은 순. 사분위 폭은 쉰 날이 많으면 0 이 돼 기복으로 안 씀
 * 순수 함수
 */
import type { DerivedRoom } from './exp.ts';
import { exactDays, meanGain } from './spot-days.ts';

export const BOX_RULES = { minDays: 5 } as const;

function q(sorted: number[], p: number): number {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return Math.round((sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)) * 10) / 10;
}

export function gainBox(room: DerivedRoom, from: string, to: string = room.today) {
  const rows = room.tracks.map((tr) => {
    const days = exactDays(tr, from, to, true);
    const avg = meanGain(days);
    if (days.length < BOX_RULES.minDays || avg == null || avg <= 0n) return { id: tr.id, ready: false as const, days: days.length };
    const xs = days.map((x) => Number((x.gain * 1000n) / avg) / 10).sort((a, b) => a - b);
    const box = { min: q(xs, 0), q1: q(xs, 0.25), med: q(xs, 0.5), q3: q(xs, 0.75), max: q(xs, 1) };
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
    return { id: tr.id, ready: true as const, days: days.length, ...box, spread: Math.round(sd), rest: xs.filter((x) => x === 0).length };
  });
  const ok = rows.filter((r) => r.ready);
  rows.sort((a, b) => (a.ready && b.ready ? a.spread - b.spread : a.ready ? -1 : b.ready ? 1 : 0));
  return { from, to, ready: ok.length > 0, min: BOX_RULES.minDays, rows };
}
