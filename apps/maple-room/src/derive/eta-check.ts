/**
 * 예상 적중 기록 (3차 C27, Strava 기록 예측). 레벨에 도착한 날, 그 7일 전에 보였을 예상 날짜와 실제 차이.
 * - 도착 = 레벨 L 이상이 처음 보인 실제 점 (가상 제외). 그 점이나 전날이 나눠 채운 날 (구멍) 이면 도착일을 몰라 뺌
 * - 예상 = 도착 7일 전 (asOf) 그때까지 기록으로 exp.ts daysToLevel (최근 7일 평균 페이스). 그날 실제 점이 아니거나 이미 L 이상이거나 예측 못 하면 뺌
 * - 차이 = 예상 날짜 - 실제 도착 (양수 = 예상보다 빨리 도착). 기간 안 도착만, 사람마다 최근 5개, 평균 절대 오차
 * - 레벨 하나 (다음 레벨) 단위라 고지 사다리 (5단위) 보다 판정이 자주 남
 * 순수 함수
 */
import { addDays } from './common.ts';
import { dayOf, daysToLevel, type DerivedRoom } from './exp.ts';

export const ETA_RULES = { ahead: 7, keep: 5 } as const;

export function etaCheck(room: DerivedRoom, from: string, to: string = room.today) {
  const members = room.tracks.map((tr) => {
    const days = tr.days.filter((x) => !x.virtual && x.d <= to);
    const hits: Array<{ lv: number; d: string; predicted: string; diff: number }> = [];
    for (let i = 1; i < days.length; i++) {
      const p = days[i];
      const q = days[i - 1];
      if (p.lv <= q.lv || p.d < from || p.filled || q.filled) continue;
      const asOf = addDays(p.d, -ETA_RULES.ahead);
      const then = dayOf(tr, asOf);
      if (!then || then.virtual || then.filled) continue;
      for (let L = q.lv + 1; L <= p.lv; L++) {
        if (then.lv >= L) continue;
        const n = daysToLevel(tr, L, asOf, room.table);
        if (n == null) continue;
        const predicted = addDays(asOf, n);
        hits.push({ lv: L, d: p.d, predicted, diff: n - ETA_RULES.ahead });
      }
    }
    const kept = hits.slice(-ETA_RULES.keep);
    const mae = kept.length ? Math.round((kept.reduce((a, h) => a + Math.abs(h.diff), 0) / kept.length) * 10) / 10 : null;
    return { id: tr.id, hits: kept.reverse(), mae, total: hits.length };
  });
  members.sort((a, b) => (a.mae ?? Infinity) - (b.mae ?? Infinity));
  return { from, to, ahead: ETA_RULES.ahead, ready: members.some((m) => m.hits.length > 0), members };
}
