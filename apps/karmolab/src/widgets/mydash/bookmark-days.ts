/**
 * 북마크 방의 날짜 계산 (순수 함수)
 *
 * 날짜는 항목의 addedAt (정본 문서에 들어온 날, 한국 날짜 하루 단위)
 * 새로 들어옴 줄의 수, 날짜 고르기 목록, 기간 칩이 같은 값을 씀
 */
import { isBotItem } from './bookmark-judge';
import type { JudgeItem } from './bookmark-judge';

const KST_OFFSET_MS = 9 * 3600000;

export type DayItem = JudgeItem & { id: string; addedAt?: string | null };

/** 한국 날짜 YYYY-MM-DD */
export function kstDay(now: number = Date.now()): string {
  return new Date(now + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 날짜에서 n일 뒤 (음수면 앞) */
export function shiftDay(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}

export function dayOf(it: { addedAt?: string | null }): string {
  return typeof it.addedAt === 'string' ? it.addedAt.slice(0, 10) : '';
}

/** 새로 들어옴 줄 칸 (출처와 봇 여부) */
export type ArrivalKey = 'kgH' | 'kgB' | 'yt' | 'x' | 'edge' | 'me' | 'memo';
export const ARRIVALS: Array<{ key: ArrivalKey; src: string; bot: boolean; label: string; noLabel?: boolean }> = [
  { key: 'kgH', src: 'kakao-group', bot: false, label: '단체방' },
  { key: 'kgB', src: 'kakao-group', bot: true, label: '봇' },
  { key: 'yt', src: 'youtube', bot: false, label: '유튜브' },
  { key: 'x', src: 'x', bot: false, label: 'X', noLabel: true },
  { key: 'edge', src: 'edge', bot: false, label: '브라우저' },
  { key: 'me', src: 'kakao', bot: false, label: '내 채팅' },
  { key: 'memo', src: 'memo', bot: false, label: '메모' },
];

export function arrivalKeyOf(it: DayItem): ArrivalKey | '' {
  const bot = isBotItem(it);
  for (const a of ARRIVALS) if (a.src === it.src && a.bot === bot) return a.key;
  return '';
}

/** 날짜별 출처 칸 수와 합계 (한 번 훑어 전 날짜) */
export function arrivalTable(items: DayItem[]): Map<string, { total: number; by: Record<string, number> }> {
  const out = new Map<string, { total: number; by: Record<string, number> }>();
  for (const it of items) {
    const d = dayOf(it);
    const k = arrivalKeyOf(it);
    if (!d || !k) continue;
    let row = out.get(d);
    if (!row) { row = { total: 0, by: {} }; out.set(d, row); }
    row.total++;
    row.by[k] = (row.by[k] || 0) + 1;
  }
  return out;
}

/** 날짜 고르기 목록 (최신이 앞): 항목이 들어온 날, 보고서가 있는 날, 오늘. 최대 limit 일 */
export function dayList(table: Map<string, unknown>, reportDays: string[], today: string, limit = 90): string[] {
  const set = new Set<string>([today]);
  for (const d of table.keys()) if (d <= today) set.add(d);
  for (const d of reportDays) if (d <= today) set.add(d);
  return Array.from(set).sort().reverse().slice(0, limit);
}

/** 기간 칩 순환: 전체, 오늘, 3일, 7일 */
export const CYCLE_DAYS: number[] = [0, 1, 3, 7];
export function cycleRange(step: number, today: string): [string, string] | null {
  const n = CYCLE_DAYS[step % CYCLE_DAYS.length];
  return n ? [shiftDay(today, -(n - 1)), today] : null;
}
export function cycleLabel(step: number): string {
  const n = CYCLE_DAYS[step % CYCLE_DAYS.length];
  return n ? (n === 1 ? '오늘' : n + '일') : '전체 기간';
}
