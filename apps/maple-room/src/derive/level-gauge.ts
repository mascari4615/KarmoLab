/**
 * 레벨 게이지판 (3차 C7, Apple 활동 링, 링피트 게이지). 멤버마다 지금 레벨 % 원 게이지와 오늘 채운 몫.
 * - 지금 = 오늘까지 마지막 점 (실시간 점이면 live). 오늘 채운 몫 = 어제 % 에서 오늘 % 까지 (오늘 레벨업이면 0 부터, up = 오른 레벨 수)
 * - 마지막 점이 오늘이 아니거나 어제 점이 없으면 오늘 몫 없음 (오늘이 첫 기록이면 first)
 * - 다음 레벨까지 n일 = exp.ts daysToLevel (7일 평균 유지 가정). 페이스가 없으면 null
 * - 순서: 레벨업에 가까운 순 (% 큰 순)
 * 순수 함수
 */
import { addDays } from './common.ts';
import { dayOf, daysToLevel, lastOnOrBefore, type DerivedRoom } from './exp.ts';

export function levelGauge(room: DerivedRoom, today: string = room.today) {
  const rows: Array<{ id: string; lv: number; rate: number; from: number; up: number; today: boolean; first: boolean; live: boolean; days: number | null }> = [];
  const missing: string[] = [];
  for (const tr of room.tracks) {
    const last = lastOnOrBefore(tr, today);
    if (!last || last.virtual) {
      missing.push(tr.id);
      continue;
    }
    const prev = dayOf(tr, addDays(last.d, -1));
    const isToday = last.d === today && !last.filled;
    let from = last.rate;
    let up = 0;
    if (isToday && prev && !prev.virtual) {
      up = Math.max(0, last.lv - prev.lv);
      from = up ? 0 : Math.min(prev.rate, last.rate);
    }
    rows.push({ id: tr.id, lv: last.lv, rate: last.rate, from, up, today: isToday && !!prev && !prev.virtual, first: isToday && (!prev || prev.virtual), live: last.live, days: daysToLevel(tr, last.lv + 1, today) });
  }
  rows.sort((a, b) => b.rate - a.rate);
  return { today, rows, missing };
}
