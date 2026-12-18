/**
 * 그날의 방 (4차 D12, 사진 앱 「n년 전 오늘」). 1주 전, 4주 전 오늘의 순위와 레벨, 그 뒤로 오른 레벨.
 * - 그날 = 기간 끝날 - 7일, - 28일. 그날 점이 있는 멤버만 (보간 점은 「약」 표시용 filled)
 * - 순위 = 그날 총 경험치 순서, 겨루는 멤버만 (구경만 멤버는 순위 null). 지금 순위도 같은 셈
 * - 기간 안 날만 (기간 시작보다 앞이면 그 칸은 빠짐)
 * 순수 함수
 */
import { addDays } from './common.ts';
import { dayOf, type DerivedRoom } from './exp.ts';

export const THAT_DAY_BACK = [7, 28] as const;

export function thatDay(room: DerivedRoom, compIds: Set<string>, from: string, to: string = room.today) {
  const rankOn = (d: string) => {
    const xs = room.tracks.filter((tr) => compIds.has(tr.id) && dayOf(tr, d) && !dayOf(tr, d)!.virtual).map((tr) => ({ id: tr.id, T: dayOf(tr, d)!.T }));
    return new Map(xs.map((x) => [x.id, 1 + xs.filter((o) => o.T > x.T).length]));
  };
  const nowRank = rankOn(to);
  const views = THAT_DAY_BACK.map((back) => {
    const d = addDays(to, -back);
    if (d < from) return { back, d, ready: false, rows: [] };
    const then = rankOn(d);
    const rows = room.tracks.filter((tr) => dayOf(tr, d) && !dayOf(tr, d)!.virtual && dayOf(tr, to)).map((tr) => {
      const a = dayOf(tr, d)!, b = dayOf(tr, to)!;
      return { id: tr.id, lv: a.lv, rate: a.rate, filled: a.filled, rank: then.get(tr.id) ?? null, lvNow: b.lv, rateNow: b.rate, rankNow: nowRank.get(tr.id) ?? null, levels: Math.round((b.lv + b.rate / 100 - a.lv - a.rate / 100) * 100) / 100 };
    }).sort((x, y) => (x.rank ?? 99) - (y.rank ?? 99));
    return { back, d, ready: rows.length > 0, rows };
  });
  return { to, ready: views.some((v) => v.ready), views };
}
