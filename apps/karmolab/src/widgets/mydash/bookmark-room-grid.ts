/**
 * 북마크 카드 목록 (날짜 묶음 머리 + 같은 높이의 가로 카드 격자, 열 수는 CSS 가 정함)
 *
 * 목록을 늘릴 때는 add 로 새 카드만 덧붙임 (전체를 다시 그리지 않음)
 */
import { dayOf, daysBetween } from './bookmark-days';
import { groupHead } from './bookmark-view';
import type { RoomItem } from './bookmark-room-types';

export type GridOptions = {
  today: string;
  /** 카드 하나의 HTML */
  html: (it: RoomItem) => string;
  /** 이름순이면 날짜 묶음 없이 한 덩어리 */
  flat: () => boolean;
};

export function createGrid(host: HTMLElement, opt: GridOptions) {
  let row: HTMLElement | null = null;
  let date = '';
  let shown = 0;
  let totals = new Map<string, number>();
  return {
    /** 비우고 새 목록으로 시작 (날짜별 합계를 이때 정함) */
    reset(list: RoomItem[]): void {
      host.textContent = '';
      row = null; date = ''; shown = 0; totals = new Map();
      for (const it of list) totals.set(dayOf(it), (totals.get(dayOf(it)) || 0) + 1);
    },
    /** 목록의 앞 `to` 장까지 그림 (이미 그린 것은 건너뜀) */
    add(list: RoomItem[], to: number): void {
      const flat = opt.flat();
      for (const it of list.slice(shown, to)) {
        const d = flat ? '' : dayOf(it);
        if (!row || d !== date) {
          date = d;
          const section = document.createElement('section');
          section.className = 'bm-group';
          if (!flat) section.innerHTML = groupHead(d, totals.get(d) || 0, daysBetween(d, opt.today));
          row = document.createElement('div');
          row.className = 'bm-cards';
          section.appendChild(row);
          host.appendChild(section);
        }
        row.insertAdjacentHTML('beforeend', opt.html(it));
      }
      shown = Math.min(to, list.length);
    },
  };
}
