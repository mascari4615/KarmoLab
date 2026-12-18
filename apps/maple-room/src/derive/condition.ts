/**
 * 컨디션 그래프 (3차 C19, Strava Fitness & Freshness). 28일 지수 평균 (체력) 과 7일 지수 평균 (최근 기세) 두 선, 차이가 폼.
 * - 하루 값 = 그날 증가 (TrackDay.gain, 구멍은 나눠 채운 값) / 자기 기록 전체 평균 하루 x 100 (사람마다 크기가 달라 평소 = 100)
 *   잰 값이 없는 날 (기록 전) 은 지수 평균을 멈추고 null. 시작은 기간 앞 기록부터 데워서 (warm) 기간 첫날부터 실음
 * - 지수 평균: a = 2 / (N + 1). 폼 = 7일 - 28일 (양수면 달아오르는 중)
 * - 날이 많으면 최근 90일. 기록 7일부터 (ready)
 * 순수 함수
 */
import type { DerivedRoom } from './exp.ts';
import { datesBetween } from './spot-days.ts';

export const CONDITION_RULES = { long: 28, short: 7, maxDays: 90, minDays: 7 } as const;

const r1 = (x: number) => Math.round(x * 10) / 10;

export function condition(room: DerivedRoom, from: string, to: string = room.today) {
  let shown = datesBetween(from, to);
  if (shown.length > CONDITION_RULES.maxDays) shown = shown.slice(-CONDITION_RULES.maxDays);
  const aL = 2 / (CONDITION_RULES.long + 1);
  const aS = 2 / (CONDITION_RULES.short + 1);
  const members = room.tracks.map((tr) => {
    // 아직 안 끝난 오늘 (실시간 점) 은 빼서 하루 안에서 폼이 오르내리지 않게
    const pts = tr.days.filter((x) => !x.virtual && x.gain != null && x.d <= to && !(x.d === to && x.live));
    const all = pts.map((x) => (x.gain! < 0n ? 0n : x.gain!));
    const mean = all.length ? all.reduce((a, b) => a + b, 0n) / BigInt(all.length) : 0n;
    if (pts.length < CONDITION_RULES.minDays || mean <= 0n) return { id: tr.id, ready: false as const, days: pts.length, long: [], short: [], form: null };
    const by = new Map(pts.map((x) => [x.d, Number(((x.gain! < 0n ? 0n : x.gain!) * 1000n) / mean) / 10]));
    let L: number | null = null;
    let S: number | null = null;
    const long: Array<number | null> = [];
    const short: Array<number | null> = [];
    const first = pts[0].d;
    for (const d of datesBetween(first < shown[0] ? first : shown[0], to)) {
      const v = by.get(d);
      if (v != null) {
        L = L == null ? v : L + aL * (v - L);
        S = S == null ? v : S + aS * (v - S);
      }
      if (d >= shown[0]) {
        long.push(L == null ? null : r1(L));
        short.push(L == null ? null : r1(S!));
      }
    }
    const form = L == null || S == null ? null : r1(S - L);
    return { id: tr.id, ready: true as const, days: pts.length, long, short, form };
  });
  const ok = members.filter((m) => m.ready);
  const max = Math.max(100, ...ok.flatMap((m) => [...m.long, ...m.short].filter((x): x is number => x != null)));
  return { from: shown[0] ?? from, to, dates: shown, ready: ok.length > 0, max: Math.ceil(max / 50) * 50, members };
}
