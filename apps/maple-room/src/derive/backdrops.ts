/**
 * 순위 줄 배경 해금 (B10). 레벨 고지에 도착하면 순위 줄 배경 (CSS 그라데이션, 그림 파일 없음) 이 열림.
 * - 도착 = 기록 안 최고 레벨이 고지 이상 (시즌 전에 이미 넘은 고지도 열림)
 * - 방 설정에서 고른 배경 (chosen, 멤버 id -> 열쇠) 이 열린 것이면 그것, 아니면 연 것 중 가장 높은 배경
 * - 화면 클래스 이름 = `bd-<key>` (public/css/sections/contests.css)
 */
import { realDays, type DerivedRoom } from './exp.ts';

export const BACKDROPS = [
  { key: 'lv250', lv: 250, label: '250 고지' },
  { key: 'lv260', lv: 260, label: '260 고지' },
  { key: 'lv270', lv: 270, label: '270 고지' },
  { key: 'lv280', lv: 280, label: '280 고지' },
  { key: 'lv290', lv: 290, label: '290 고지' },
] as const;

export interface BackdropRow {
  memberId: string;
  maxLv: number;
  unlocked: string[];
  /** 지금 쓰는 배경 (없으면 null) */
  current: string | null;
  /** 다음 고지까지 남은 레벨 */
  next: { key: string; lv: number; left: number } | null;
}

export function backdrops(room: DerivedRoom, today: string = room.today, chosen: Record<string, string> = {}): BackdropRow[] {
  return room.tracks.map((tr) => {
    const maxLv = Math.max(0, ...realDays(tr, today).map((x) => x.lv));
    const open = BACKDROPS.filter((b) => maxLv >= b.lv);
    const nx = BACKDROPS.find((b) => maxLv < b.lv);
    return {
      memberId: tr.id,
      maxLv,
      unlocked: open.map((b) => b.key),
      current: open.some((b) => b.key === chosen[tr.id]) ? chosen[tr.id] : open.length ? open[open.length - 1].key : null,
      next: nx ? { key: nx.key, lv: nx.lv, left: nx.lv - maxLv } : null,
    };
  });
}
