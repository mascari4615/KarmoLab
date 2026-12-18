/**
 * 전투력 지수 그래프 (3차 C29, 주가 지수 비교). 기간 출발 전투력 = 100 으로 맞춘 선. 절대값이 다른 사람끼리 상승률 비교.
 * - 점 = 기간 안 실제 점 (가상, 나눠 채운 날 제외) 중 전투력 > 0. 기준 = 기간 안 첫 전투력 (기간 전날 실제 점이 있으면 그것)
 * - 지수 = 그날 전투력 / 기준 x 100 (소수 첫째 자리). 전투력이 없는 날은 null (선이 끊김)
 * - 전투력 점 둘부터 ready. 마지막 지수 순
 * - 날이 많으면 최근 90일 (기준은 그대로)
 * 순수 함수
 */
import { addDays } from './common.ts';
import { dayOf, type DerivedRoom } from './exp.ts';
import { datesBetween } from './spot-days.ts';

export const POWER_INDEX_RULES = { maxDays: 90 } as const;

export function powerIndex(room: DerivedRoom, from: string, to: string = room.today) {
  let dates = datesBetween(from, to);
  const cut = dates.length > POWER_INDEX_RULES.maxDays;
  if (cut) dates = dates.slice(-POWER_INDEX_RULES.maxDays);
  const members = room.tracks.map((tr) => {
    const real = (d: string) => { const p = dayOf(tr, d); return p && !p.virtual && !p.filled && p.power != null && p.power > 0 ? p.power : null; };
    const pts = datesBetween(from, to).map((d) => ({ d, p: real(d) })).filter((x) => x.p != null);
    const pre = real(addDays(from, -1));
    const base = pre ?? pts[0]?.p ?? null;
    if (base == null || pts.length + (pre != null ? 1 : 0) < 2) return { id: tr.id, ready: false as const, vals: [], last: null, base: null };
    const vals = dates.map((d) => { const p = real(d); return p == null ? null : Math.round((p / base) * 1000) / 10; });
    const lastP = pts[pts.length - 1].p!;
    return { id: tr.id, ready: true as const, vals, last: Math.round((lastP / base) * 1000) / 10, base };
  });
  const ok = members.filter((m) => m.ready);
  const all = ok.flatMap((m) => m.vals.filter((x): x is number => x != null));
  members.sort((a, b) => (b.last ?? -1) - (a.last ?? -1));
  return { from, to, cut, dates, ready: ok.length > 0, min: Math.min(100, ...all), max: Math.max(100, ...all), members };
}
