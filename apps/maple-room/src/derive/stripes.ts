/**
 * 성장 줄무늬 (3차 C10, 기후 줄무늬, GitHub 잔디). 멤버 한 줄씩 기간 전체를 색 띠 한 장 (자기 평소 대비).
 * - 칸 = 하루. 값 = 그날 실제 하루 증가 / 자기 기간 평균 (spot-days.ts). 단계 0 (쉼), 1 (평소 반 아래), 2 (평소 근처, 1.5배 아래), 3 (1.5배 이상), 4 (3배 이상)
 * - 잰 값이 없는 날 (구멍, 기록 전) 은 '-'. 한 사람 4단계 잔디와 달리 방 전원이 한 장에
 * - 칸 글자를 이어 붙인 문자열 (cells) 로 실음 (90일 x 12명이 작게). 날이 많으면 최근 90일
 * 순수 함수
 */
import type { DerivedRoom } from './exp.ts';
import { datesBetween, exactDays, meanGain } from './spot-days.ts';

export const STRIPE_RULES = { maxDays: 90, steps: [0.5, 1.5, 3] } as const;

export function stripes(room: DerivedRoom, from: string, to: string = room.today) {
  let dates = datesBetween(from, to);
  const cut = dates.length > STRIPE_RULES.maxDays;
  if (cut) dates = dates.slice(-STRIPE_RULES.maxDays);
  const rows = room.tracks.map((tr) => {
    const days = exactDays(tr, from, to, true);
    const avg = meanGain(days);
    const by = new Map(days.map((x) => [x.d, x.gain]));
    const cells = dates.map((d) => {
      const g = by.get(d);
      if (g == null) return '-';
      if (g === 0n || avg == null || avg <= 0n) return g === 0n ? '0' : '2';
      const r = Number((g * 1000n) / avg) / 1000;
      return r < STRIPE_RULES.steps[0] ? '1' : r < STRIPE_RULES.steps[1] ? '2' : r < STRIPE_RULES.steps[2] ? '3' : '4';
    }).join('');
    return { id: tr.id, cells, measured: days.length };
  });
  return { from: dates[0] ?? from, to, cut, ready: rows.some((r) => r.measured > 0), dates: dates.length, rows };
}
