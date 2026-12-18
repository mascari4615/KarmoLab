/**
 * 레벨 스플릿 (3차 C9, Strava 구간 스플릿). 한 사람이 레벨 하나를 올리는 데 걸린 날.
 * - 레벨 L 도착일 = 그 레벨 이상이 처음 보인 날 (가상 출발점 제외). 첫 기록의 레벨은 언제 도착했는지 몰라 그다음 레벨부터 셈
 * - 스플릿 L = 도착일(L) - 도착일(L-1). 같은 날 여러 레벨이면 0일. 도착일이나 그 전날이 나눠 채운 날 (구멍) 이면 approx
 * - 기간 [from, to] 안에 도착한 레벨만, 최근 12개. faster = 바로 앞 스플릿보다 짧음 (첫 스플릿은 null)
 * - 지금 레벨 진행 중 (ongoing) = 지금 레벨 도착일부터 to 까지 (첫 기록 레벨이면 모름 = null)
 * - 사람끼리 같은 구간을 겨루는 구간 왕관 (titles.ts) 과 달리 본인 레벨 사이 비교
 * 순수 함수
 */
import { dayDiff } from './common.ts';
import type { DerivedRoom } from './exp.ts';

export const SPLIT_RULES = { keep: 12 } as const;

export function levelSplits(room: DerivedRoom, from: string, to: string = room.today) {
  const members = room.tracks.map((tr) => {
    const days = tr.days.filter((x) => !x.virtual && x.d <= to);
    if (!days.length) return { id: tr.id, splits: [], ongoing: null, avg: null };
    const startLv = days[0].lv;
    const reach = new Map<number, { d: string; approx: boolean }>();
    // 도착일 앞이 나눠 채운 날 (구멍) 이면 실제 도착은 구멍 안 어느 날일 수 있어 approx
    days.forEach((x, i) => {
      const approx = x.filled || (i > 0 && days[i - 1].filled);
      for (let L = startLv + 1; L <= x.lv; L++) if (!reach.has(L)) reach.set(L, { d: x.d, approx });
    });
    const cur = days[days.length - 1].lv;
    const splits: Array<{ lv: number; days: number; approx: boolean; faster: boolean | null }> = [];
    for (let L = startLv + 2; L <= cur; L++) {
      const a = reach.get(L - 1)!;
      const b = reach.get(L)!;
      if (b.d < from) continue;
      splits.push({ lv: L, days: dayDiff(a.d, b.d), approx: a.approx || b.approx, faster: null });
    }
    for (let i = 1; i < splits.length; i++) splits[i].faster = splits[i].days < splits[i - 1].days;
    const kept = splits.slice(-SPLIT_RULES.keep);
    const r = reach.get(cur);
    const avg = kept.length ? Math.round((kept.reduce((s, x) => s + x.days, 0) / kept.length) * 10) / 10 : null;
    return { id: tr.id, splits: kept, ongoing: r ? { lv: cur, days: dayDiff(r.d, to) } : null, avg };
  });
  return { from, to, members, ready: members.some((m) => m.splits.length > 0) };
}
