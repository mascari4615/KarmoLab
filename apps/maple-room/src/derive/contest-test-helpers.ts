// 시험 전용 도우미 (경쟁 놀이 묶음 *.test.ts 만 부름)
import { addDays, type DayPoint, type MemberInput } from './common.ts';
import { levelFromTotal, totalExp } from './exp.ts';

/** 시작 (lv, rate) 에서 날마다 gains[i] 만큼 (경험치 절대량) 오르는 멤버. 점은 gains.length + 1 개 */
export function grow(name: string, from: string, lv: number, rate: number, gains: bigint[], extra: Partial<MemberInput> = {}): MemberInput {
  let T = totalExp(lv, rate);
  const series: DayPoint[] = [];
  for (let i = 0; i <= gains.length; i++) {
    const p = levelFromTotal(T);
    series.push({ d: addDays(from, i), lv: p.lv, rate: Math.round(p.rate * 1000) / 1000, power: null, union: null });
    if (i < gains.length) T += gains[i];
  }
  return { id: `id-${name}`, name, series, ...extra };
}
