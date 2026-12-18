/**
 * 연속 위기 (4차 D4, Duolingo 연속 위기 알림). 연속 성장이 이어지는 멤버 중 기간 끝날 (오늘) 아직 안 오른 사람.
 * - 연속 = 전날부터 거꾸로 실제 하루 증가 > 0 인 날 수 (구멍, 쉼, 기간 시작에서 끊김)
 * - 오늘 실제 하루 > 0 이면 safe (연속 + 1), 아니면 연속 3일 이상인 사람만 위기 (atRisk)
 * - 끝날 점이 실시간이 아니면 하루가 끝난 것이라 위기 대신 끊김 (broken)
 * - 함께 보는 판이라 구경만 멤버도 셈
 * 순수 함수
 */
import { addDays } from './common.ts';
import { dayOf, type DerivedRoom, type Track } from './exp.ts';
import { exactGain } from './chemistry.ts';

export const RISK_MIN = 3;

function streakBefore(tr: Track, from: string, d: string): number {
  let n = 0;
  for (let x = addDays(d, -1); x >= from; x = addDays(x, -1)) {
    const g = exactGain(tr, x);
    if (g == null || g <= 0n) break;
    n++;
  }
  return n;
}

export function streakRisk(room: DerivedRoom, from: string, to: string = room.today) {
  const rows = room.tracks.map((tr) => {
    const before = streakBefore(tr, from, to);
    const g = exactGain(tr, to);
    const grown = g != null && g > 0n;
    return { id: tr.id, before, grown, live: !!dayOf(tr, to)?.live, now: grown ? before + 1 : before };
  });
  const live = rows.some((r) => r.live);
  const risky = rows.filter((r) => !r.grown && r.before >= RISK_MIN).sort((a, b) => b.before - a.before);
  const safe = rows.filter((r) => r.grown && r.now >= RISK_MIN).sort((a, b) => b.now - a.now);
  return {
    d: to,
    live,
    ready: rows.some((r) => r.before > 0 || r.grown),
    atRisk: live ? risky.map((r) => ({ id: r.id, streak: r.before })) : [],
    broken: live ? [] : risky.map((r) => ({ id: r.id, streak: r.before })),
    safe: safe.map((r) => ({ id: r.id, streak: r.now })),
    min: RISK_MIN,
  };
}
