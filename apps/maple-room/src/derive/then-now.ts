/**
 * 시즌 첫날의 나 (44). 시즌 첫 실제 점과 지금 점을 나란히: 레벨, 총 경험치 배수, 전투력 배수, 유니온 차이.
 * - 심볼, 헥사는 두 점에 값이 있을 때만 (WP8a 수집 뒤 자동으로 채워짐)
 * - 실제 점이 하루뿐이면 null (화면은 「내일부터」)
 * - 순수 함수. 넥슨 호출 0
 */
import { dayDiff, formatExp, ratio } from './common.ts';
import type { DerivedRoom, Track, TrackDay } from './exp.ts';

export interface ThenNowSide {
  d: string;
  lv: number;
  rate: number;
  power: number | null;
  union: number | null;
  symbolLv: number | null;
  hexaLv: number | null;
}

export interface ThenNow {
  memberId: string;
  name: string;
  from: ThenNowSide;
  to: ThenNowSide;
  days: number;
  lvUp: number;
  expTimes: number | null;
  expGainText: string;
  powerTimes: number | null;
  unionDiff: number | null;
  symbolDiff: number | null;
  hexaDiff: number | null;
}

const side = (x: TrackDay): ThenNowSide => ({
  d: x.d,
  lv: x.lv,
  rate: x.rate,
  power: x.power,
  union: x.union,
  symbolLv: x.symbols ? x.symbols.regions.reduce((s, r) => s + r.level, 0) : null,
  hexaLv: x.hexa ? x.hexa.levelSum : null,
});

const diff = (a: number | null, b: number | null): number | null => (a == null || b == null ? null : b - a);
const round2 = (v: number | null): number | null => (v == null ? null : Math.round(v * 100) / 100);

/** 첫 점 = seasonStart 이후 첫 실제 (가상, 보간 아님) 점. 그런 점이 없거나 지금 점과 같은 날이면 null */
export function thenNow(t: Track, seasonStart: string, asOf: string): ThenNow | null {
  const real = t.days.filter((x) => !x.virtual && !x.filled && x.d <= asOf);
  const first = real.find((x) => x.d >= seasonStart);
  const last = real[real.length - 1];
  if (!first || !last || first.d >= last.d) return null;
  // 전투력 첫 값: 첫날 전투력이 비었으면 그 뒤 첫 값
  const firstPower = real.find((x) => x.d >= first.d && x.power != null)?.power ?? null;
  // 심볼, 헥사 첫 값도 같은 방식 (스냅샷 수집이 시즌 중간에 시작돼도 첫 스냅샷과 비교)
  // 지금 값은 마지막 스냅샷 (스냅샷은 어제 날짜라 오늘 실시간 점에는 없음). 첫 값과 같은 날이면 비교 안 함
  const withSnap = real.filter((x) => x.d >= first.d).map(side);
  const firstOf = (pick: (s: ThenNowSide) => number | null) => withSnap.find((s) => pick(s) != null);
  const lastOf = (pick: (s: ThenNowSide) => number | null) => withSnap.findLast((s) => pick(s) != null);
  const pair = (pick: (s: ThenNowSide) => number | null): [number | null, number | null] => {
    const a = firstOf(pick);
    const b = lastOf(pick);
    return [a && b && a.d < b.d ? pick(a) : null, b ? pick(b) : null];
  };
  const [symbolFrom, symbolTo] = pair((s) => s.symbolLv);
  const [hexaFrom, hexaTo] = pair((s) => s.hexaLv);
  const from = { ...side(first), power: firstPower, symbolLv: symbolFrom, hexaLv: hexaFrom };
  const to = { ...side(last), symbolLv: symbolTo, hexaLv: hexaTo };
  return {
    memberId: t.id,
    name: t.name,
    from,
    to,
    days: dayDiff(first.d, last.d),
    lvUp: last.lv - first.lv,
    expTimes: first.T > 0n ? round2(ratio(last.T, first.T)) : null,
    expGainText: `+${formatExp(last.T - first.T)}`,
    powerTimes: from.power && to.power ? round2(to.power / from.power) : null,
    unionDiff: diff(from.union, to.union),
    symbolDiff: diff(from.symbolLv, to.symbolLv),
    hexaDiff: diff(from.hexaLv, to.hexaLv),
  };
}

/** 방 전체. 값이 없는 멤버는 null 로 둠 (화면 빈 상태용) */
export function thenNowAll(room: DerivedRoom, seasonStart: string, asOf: string = room.today): Record<string, ThenNow | null> {
  return Object.fromEntries(room.tracks.map((t) => [t.id, thenNow(t, seasonStart, asOf)]));
}
