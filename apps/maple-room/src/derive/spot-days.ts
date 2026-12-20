/**
 * 3차 아이디어 묶음 (/spotlight) 공용: 기간 안 「실제 하루 증가」 목록과 작은 수 도구.
 * - 실제 하루 = 그날과 전날 둘 다 실제 점 (가상 출발점, 나눠 채운 날 제외. chemistry.ts exactGain 과 같은 기준)
 * - 경험치가 줄어든 날 (역주행) 은 0 으로 봄 (비교와 점유율이 음수로 뒤집히지 않게). 부호 게임 (profile.ts signed) 은 줄어든 값 그대로
 * 순수 함수만
 */
import { addDays, weekday } from './common.ts';
import { dayOf, type Track } from './exp.ts';
import { exactGain } from './chemistry.ts';
import { clampGain, hasLevels } from './profile.ts';

export interface GainDay {
  d: string;
  gain: bigint;
  /** 그날 오른 레벨 수 (0 이상) */
  up: number;
  /** 요일 0 = 일요일 */
  wd: number;
}

export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 기간 [from, to] 안 실제 하루 증가 (날짜 순) */
export function exactDays(tr: Track, from: string, to: string, settled = false): GainDay[] {
  const out: GainDay[] = [];
  for (const d of datesBetween(from, to)) {
    const g = exactGain(tr, d);
    if (g == null) continue;
    // settled: 기간 끝날의 실시간 점 (아직 하루가 안 끝남) 은 뺌. 판정이 하루 안에서 뒤집히지 않게 (member-summary.ts 와 같은 생각)
    if (settled && d === to && dayOf(tr, d)!.live) continue;
    const up = hasLevels(tr) ? dayOf(tr, d)!.lv - dayOf(tr, addDays(d, -1))!.lv : 0;
    out.push({ d, gain: clampGain(tr, g), up: Math.max(0, up), wd: weekday(d) });
  }
  return out;
}

export const sumGain = (days: GainDay[]): bigint => days.reduce((a, x) => a + x.gain, 0n);

/** 평균 하루 증가. 날이 없으면 null */
export const meanGain = (days: GainDay[]): bigint | null => (days.length ? sumGain(days) / BigInt(days.length) : null);

/** a / b (소수 셋째 자리). b 가 0 이하면 null */
export function rel(a: bigint, b: bigint | null): number | null {
  if (b == null || b <= 0n) return null;
  return Number((a * 1000n) / b) / 1000;
}

/** 기록 안 첫 실제 점 (없으면 null) */
export const firstReal = (tr: Track): string | null => tr.days.find((x) => !x.virtual && !x.filled)?.d ?? null;

/** 같은 값 묶기: 가장 큰 값과 같은 항목 전부 */
export function topTies<T>(items: T[], value: (x: T) => number | bigint | null): T[] {
  let best: number | bigint | null = null;
  for (const x of items) {
    const v = value(x);
    if (v == null) continue;
    if (best == null || v > best) best = v;
  }
  return best == null ? [] : items.filter((x) => value(x) === best);
}
