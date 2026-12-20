/**
 * 순위 통계와 KST 날짜 묶기
 */
import type { TftMatchDto } from './types.ts';

const KST_MS = 9 * 3600_000;
const DAY_MS = 86_400_000;

/** epoch 밀리초 -> KST 날짜 YYYY-MM-DD */
export function kstDay(ms: number): string {
  return new Date(ms + KST_MS).toISOString().slice(0, 10);
}

/** KST 날짜의 시작 epoch 초 */
export function kstDayStartSec(day: string): number {
  return (Date.parse(`${day}T00:00:00Z`) - KST_MS) / 1000;
}

export function shiftDay(day: string, delta: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * DAY_MS).toISOString().slice(0, 10);
}

/** 매치 id 조회용 창. endDay 포함 days 일, [startTime, endTime) epoch 초 */
export function dayWindow(endDay: string, days = 7): { startTime: number; endTime: number } {
  return { startTime: kstDayStartSec(shiftDay(endDay, -(days - 1))), endTime: kstDayStartSec(shiftDay(endDay, 1)) };
}

export interface PlacementStats {
  games: number;
  avgPlacement: number | null;
  top4Rate: number | null;
}

export function placementStats(placements: number[]): PlacementStats {
  const p = placements.filter((n) => Number.isInteger(n) && n >= 1 && n <= 8);
  if (!p.length) return { games: 0, avgPlacement: null, top4Rate: null };
  const avg = p.reduce((a, b) => a + b, 0) / p.length;
  const top4 = p.filter((n) => n <= 4).length / p.length;
  return { games: p.length, avgPlacement: Math.round(avg * 100) / 100, top4Rate: Math.round(top4 * 1000) / 1000 };
}

/** 한 사람의 매치별 순위. 그 사람이 없는 매치는 건너뜀 */
export function placementsOf(puuid: string, matches: TftMatchDto[]): number[] {
  const out: number[] = [];
  for (const m of matches) {
    const me = m.info.participants.find((x) => x.puuid === puuid);
    if (me) out.push(me.placement);
  }
  return out;
}

/** 한 사람의 판별 등수와 시각, 시간순 (같은 시각은 입력 순서). 범위 밖 등수와 그 사람이 없는 매치는 건너뜀 */
export function placementTimeline(puuid: string, matches: TftMatchDto[]): Array<{ placement: number; at: number }> {
  const out: Array<{ placement: number; at: number }> = [];
  for (const m of matches) {
    const me = m.info.participants.find((x) => x.puuid === puuid);
    if (me && Number.isInteger(me.placement) && me.placement >= 1 && me.placement <= 8) out.push({ placement: me.placement, at: m.info.game_datetime });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function matchesOnDay(day: string, matches: TftMatchDto[]): TftMatchDto[] {
  return matches.filter((m) => kstDay(m.info.game_datetime) === day);
}
