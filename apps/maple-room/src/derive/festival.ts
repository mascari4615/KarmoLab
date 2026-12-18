/**
 * 방 레벨업 축제일 (3차 C18, Duolingo 친구 퀘스트 공동 보상). 같은 날 셋 이상 레벨업한 날을 축제일로 달력에 표지.
 * - 그날 레벨업 = 실제 하루 (spot-days.ts) 의 up > 0. 나눠 채운 날 (구멍) 은 언제 올랐는지 몰라 안 셈
 * - 문턱 = 방 인원 절반 (올림), 최소 3명 (FESTIVAL_RULES.min). 멤버가 셋 미만이면 판정 안 함 (small)
 * - 달력 = 기간 끝날이 속한 주 (목요일 시작) 부터 거슬러 최근 6주. 칸마다 그날 레벨업한 사람 수
 * - 함께 만드는 날이라 구경만 멤버도 셈
 * 순수 함수
 */
import { addDays, weekStart } from './common.ts';
import type { DerivedRoom } from './exp.ts';
import { exactDays } from './spot-days.ts';

export const FESTIVAL_RULES = { min: 3, weeks: 6 } as const;

export function festival(room: DerivedRoom, from: string, to: string = room.today) {
  const ups = new Map<string, string[]>();
  for (const tr of room.tracks) {
    for (const x of exactDays(tr, from, to)) {
      if (x.up <= 0) continue;
      if (!ups.has(x.d)) ups.set(x.d, []);
      ups.get(x.d)!.push(tr.id);
    }
  }
  const small = room.tracks.length < FESTIVAL_RULES.min;
  const need = Math.max(FESTIVAL_RULES.min, Math.ceil(room.tracks.length / 2));
  const days = [...ups.entries()].filter(([, ids]) => ids.length >= need).map(([d, ids]) => ({ d, ids })).sort((a, b) => (a.d < b.d ? 1 : -1));
  const start = addDays(weekStart(to), -7 * (FESTIVAL_RULES.weeks - 1));
  const weeks = Array.from({ length: FESTIVAL_RULES.weeks }, (_, w) => {
    const ws = addDays(start, 7 * w);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(ws, i);
      const inside = d >= from && d <= to;
      return { d, n: inside ? (ups.get(d)?.length ?? 0) : null, fest: inside && (ups.get(d)?.length ?? 0) >= need };
    });
  }).filter((w) => w.some((c) => c.n != null));
  return { from, to, small, min: FESTIVAL_RULES.min, need, count: days.length, days: days.slice(0, 10), weeks, anyUp: ups.size > 0 };
}
