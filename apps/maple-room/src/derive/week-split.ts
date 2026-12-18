/**
 * 주중 주말 나눠 보기 (3차 C28, Chess.com 백 / 흑 나눠 보기). 각자 주중 (월~금) 하루 평균과 주말 (토, 일) 하루 평균, 주말 / 주중 비율 순.
 * - 실제 하루 (spot-days.ts). 두 쪽 모두 하루 이상, 합쳐 7일부터
 * - 비율 = 주말 평균 / 주중 평균 (주중 평균이 0 이면 주말이 있으면 null = 「주말만」)
 * - 요일 열지도 (7칸) 와 달리 두 덩어리 비교
 * 순수 함수
 */
import { formatExp } from './common.ts';
import type { DerivedRoom } from './exp.ts';
import { exactDays, meanGain } from './spot-days.ts';

export const SPLIT_WEEK_RULES = { minDays: 7 } as const;

export function weekSplit(room: DerivedRoom, from: string, to: string = room.today) {
  const rows = room.tracks.map((tr) => {
    const days = exactDays(tr, from, to, true);
    const wk = days.filter((x) => x.wd >= 1 && x.wd <= 5);
    const we = days.filter((x) => x.wd === 0 || x.wd === 6);
    if (days.length < SPLIT_WEEK_RULES.minDays || !wk.length || !we.length) return { id: tr.id, ready: false as const, need: `실제 기록 ${SPLIT_WEEK_RULES.minDays}일과 주말 하루부터 (지금 ${days.length}일)` };
    const a = meanGain(wk)!;
    const b = meanGain(we)!;
    const ratio = a > 0n ? Number((b * 100n) / a) / 100 : null;
    return { id: tr.id, ready: true as const, weekday: a.toString(), weekend: b.toString(), weekdayText: formatExp(a), weekendText: formatExp(b), ratio, onlyWeekend: a === 0n && b > 0n, wkDays: wk.length, weDays: we.length };
  });
  const ok = rows.filter((r) => r.ready);
  const key = (r: (typeof rows)[number]) => (!r.ready ? -1 : r.onlyWeekend ? Infinity : r.ratio ?? 0);
  ok.sort((x, y) => key(y) - key(x));
  return { from, to, ready: ok.length > 0, rows: ok, waiting: rows.filter((r) => !r.ready) };
}
