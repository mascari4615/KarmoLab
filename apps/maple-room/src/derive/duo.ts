/**
 * 첫 화면 재미 카드 (public/js/fun-cards.js) 의 두 사람 값. 새 셈 없이 성장 궁합 (chemistry.ts) 과 짝 연속 (pair-streaks.ts) 을 짝마다 합침.
 * - 궁합과 같은 날 레벨업의 창은 최근 28일. 시즌 시작으로 자르지 않음 (시즌 첫 주에도 그 전 기록으로 말할 수 있게)
 * - 셋 다 말할 것이 없는 짝은 뺌
 */
import { chemistry } from './chemistry.ts';
import { dayOf, type DerivedRoom } from './exp.ts';
import { addDays } from './common.ts';

export interface DuoFact { a: string; b: string; pct: number | null; ups: number; run: number }

/**
 * 둘 다 오른 날이 이어진 수. 꾸준왕 (titles.ts growthStreak) 처럼 기록 끝까지 세고, 나눠 채운 날은 세지도 끊지도 않음.
 * 끝날에 한쪽 기록이 없거나 아직 실시간이면 전날부터
 */
function runOf(room: DerivedRoom, a: string, b: string): number {
  const pair = [a, b].map((id) => room.tracks.find((t) => t.id === id)!);
  const grew = (d: string) => pair.every((t) => (dayOf(t, d)?.gain ?? 0n) > 0n);
  let d = room.today, n = 0;
  if (!grew(d) && pair.some((t) => !dayOf(t, d) || dayOf(t, d)!.live)) d = addDays(d, -1);
  for (; ; d = addDays(d, -1)) {
    if (pair.some((t) => dayOf(t, d)?.filled)) continue;
    if (!grew(d)) return n;
    n++;
  }
}

export function duoFacts(room: DerivedRoom, start = ''): DuoFact[] {
  const c = chemistry(room, room.today, start);
  return c.pairs.map((p) => ({ a: p.a, b: p.b, pct: p.pct, ups: p.levelUpsTogether, run: runOf(room, p.a, p.b) })).filter((p) => p.pct != null || p.ups > 0 || p.run > 0);
}
