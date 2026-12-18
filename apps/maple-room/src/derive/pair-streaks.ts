/**
 * 짝 연속판 (4차 D6, Duolingo Friend Streak). 방 모든 두 사람 짝의 「둘 다 오른 날」 연속.
 * - 둘 다 오른 날 = 그날 두 사람 모두 실제 하루 증가 > 0
 * - 지금 연속 = 기간 끝날 전날부터 거꾸로 이어진 수 (+ 끝날도 둘 다 올랐으면 그날도), 최장 = 기간 안
 * - 끝날 상태: both (둘 다 오름, 이어짐), one (한쪽만, 남은 사람 id = turn), none (둘 다 아직)
 * - 끝날 점이 실시간이 아니면 하루가 끝난 것이라 both 가 아닌 짝은 broken (지금 연속 0, streak-risk 와 같은 판정)
 * - 2차 N4 단짝 연속은 주간 짝 퀘스트 조 안에서만, 이것은 모든 짝. 함께 보는 판이라 구경만 멤버도 셈
 * - 지금 연속, 최장 순으로 위 PAIR_RULES.show 개만 (12명 방 66짝)
 * 순수 함수
 */
import { addDays } from './common.ts';
import { dayOf, type DerivedRoom } from './exp.ts';
import { exactGain } from './chemistry.ts';
import { datesBetween } from './spot-days.ts';

export const PAIR_RULES = { show: 8, min: 2 } as const;

export function pairStreaks(room: DerivedRoom, from: string, to: string = room.today) {
  const days = datesBetween(from, to);
  const up = new Map(room.tracks.map((tr) => [tr.id, new Set(days.filter((d) => { const g = exactGain(tr, d); return g != null && g > 0n; }))]));
  const live = room.tracks.some((tr) => dayOf(tr, to)?.live);
  const pairs: { a: string; b: string; now: number; best: number; state: 'both' | 'one' | 'none' | 'broken'; turn: string | null }[] = [];
  const ids = room.tracks.map((t) => t.id);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const A = up.get(ids[i])!, Bs = up.get(ids[j])!;
    const both = (d: string) => A.has(d) && Bs.has(d);
    let best = 0, run = 0;
    for (const d of days) { run = both(d) ? run + 1 : 0; if (run > best) best = run; }
    let now = 0;
    for (let d = addDays(to, -1); d >= from && both(d); d = addDays(d, -1)) now++;
    const state = both(to) ? 'both' : !live ? 'broken' : A.has(to) || Bs.has(to) ? 'one' : 'none';
    if (state === 'both') now++;
    if (state === 'broken') now = 0;
    const turn = state === 'one' ? (A.has(to) ? ids[j] : ids[i]) : null;
    pairs.push({ a: ids[i], b: ids[j], now, best, state, turn });
  }
  pairs.sort((x, y) => y.now - x.now || y.best - x.best);
  const shown = pairs.filter((p) => p.best >= PAIR_RULES.min).slice(0, PAIR_RULES.show);
  return { d: to, live, ready: pairs.some((p) => p.best > 0), pairs: shown, total: pairs.length, min: PAIR_RULES.min };
}
