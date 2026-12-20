/**
 * 육각형 6축: 방 안 1등을 100 으로 둔 상대 점수. 어제와 오늘 두 모양.
 * 축: 총 경험치 T, 일일 페이스 A7, 꾸준함 (최근 14일 성장일 비율), 전투력, 심볼 달성률, 헥사 코어 레벨 합.
 * 값이 없는 축은 null (화면은 점선 「데이터 모으는 중」). 첫날은 hidden.
 */
import { addDays } from './common.ts';
import { lastOnOrBefore, pace, recentGains, type DerivedRoom, type Track } from './exp.ts';
import { symbolProgress } from './symbols.ts';
import { isFirstDay } from './titles.ts';

export type AxisKey = 'exp' | 'pace' | 'steady' | 'power' | 'symbol' | 'hexa';
export const AXES: Array<{ key: AxisKey; label: string }> = [
  { key: 'exp', label: '총 경험치' },
  { key: 'pace', label: '일일 페이스' },
  { key: 'steady', label: '꾸준함' },
  { key: 'power', label: '전투력' },
  { key: 'symbol', label: '심볼' },
  { key: 'hexa', label: '헥사' },
];

/** 꾸준함 축을 채우는 최소 증가 기록 수 (하루치 1/1 = 100% 를 막음) */
export const STEADY_MIN_GAINS = 2;

export type AxisValues = Record<AxisKey, number | null>;

function lastWith<T>(tr: Track, asOf: string, pick: (x: Track['days'][number]) => T | null): T | null {
  for (let i = tr.days.length - 1; i >= 0; i--) {
    const x = tr.days[i];
    if (x.d > asOf) continue;
    const v = pick(x);
    if (v != null) return v;
  }
  return null;
}

/** 축별 원값. 경험치 축은 Number 로 (비율 계산용, 정밀도는 상대 비교에 충분) */
export function rawAxes(tr: Track, asOf: string): AxisValues {
  const cur = lastOnOrBefore(tr, asOf);
  const real = cur && !cur.virtual ? cur : null;
  const a7 = pace(tr, asOf);
  const g14 = recentGains(tr, asOf, 14);
  const sym = lastWith(tr, asOf, (x) => symbolProgress(x.symbols)?.ratio ?? null);
  return {
    // 배치 전 점 (T = -1) 은 0 으로: 음수 축값이 점수와 등급을 깨지 않게 (메이플은 T 가 늘 0 이상이라 같음)
    exp: real ? Math.max(0, Number(real.T)) : null,
    pace: a7 == null ? null : Number(a7 > 0n ? a7 : 0n),
    steady: g14.length >= STEADY_MIN_GAINS ? g14.filter((g) => g > 0n).length / g14.length : null,
    power: lastWith(tr, asOf, (x) => x.power),
    symbol: sym,
    hexa: lastWith(tr, asOf, (x) => x.hexa?.levelSum ?? null),
  };
}

/** 방 최대를 100 으로 */
export function normalizeAxes(rows: AxisValues[]): AxisValues[] {
  const max = {} as Record<AxisKey, number>;
  for (const { key } of AXES) max[key] = Math.max(0, ...rows.map((r) => r[key] ?? 0));
  return rows.map((r) => {
    const out = {} as AxisValues;
    for (const { key } of AXES) {
      const v = r[key];
      out[key] = v == null ? null : max[key] > 0 ? Math.round((v / max[key]) * 1000) / 10 : 0;
    }
    return out;
  });
}

export interface HexagonResult {
  asOf: string;
  hidden: boolean;
  reason?: string;
  axes: typeof AXES;
  members: Array<{ memberId: string; name: string; today: AxisValues; yesterday: AxisValues; raw: AxisValues }>;
}

export function hexagon(room: DerivedRoom, asOf: string = room.today): HexagonResult {
  const y = addDays(asOf, -1);
  const tracks = room.tracks;
  const rawToday = tracks.map((t) => rawAxes(t, asOf));
  const rawY = tracks.map((t) => rawAxes(t, y));
  const nToday = normalizeAxes(rawToday);
  const nY = normalizeAxes(rawY);
  const hidden = isFirstDay(room, asOf);
  return {
    asOf,
    hidden,
    reason: hidden ? '육각형은 기록 이틀째부터' : undefined,
    axes: AXES,
    members: tracks.map((t, i) => ({ memberId: t.id, name: t.name, today: nToday[i], yesterday: nY[i], raw: rawToday[i] })),
  };
}
