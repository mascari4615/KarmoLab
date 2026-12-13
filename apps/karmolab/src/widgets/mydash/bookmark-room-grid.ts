/**
 * 북마크 격자 배치 (날짜 묶음 머리 + 열마다 가장 짧은 열 밑에 쌓기)
 *
 * 목록을 늘릴 때는 add 로 새 카드만 덧붙임 (전체를 다시 그리지 않음)
 */
import { dayOf, daysBetween } from './bookmark-days';
import { groupHead } from './bookmark-view';
import type { RoomItem } from './bookmark-room-types';

export type GridOptions = {
  today: string;
  /** 지금 열 수 */
  cols: () => number;
  /** 카드 하나의 HTML */
  html: (it: RoomItem) => string;
  /** 이름순이면 날짜 묶음 없이 한 덩어리 */
  flat: () => boolean;
};

export function createGrid(host: HTMLElement, opt: GridOptions) {
  let box: HTMLElement | null = null;
  let cols: HTMLElement[] = [];
  let n = 1;
  let date = '\u0000';
  let shown = 0;
  let totals = new Map<string, number>();
  return {
    /** 비우고 새 목록으로 시작 (열 수와 날짜별 합계를 이때 정함) */
    reset(list: RoomItem[]): void {
      host.textContent = '';
      box = null; cols = []; date = '\u0000'; shown = 0; n = opt.cols(); totals = new Map();
      for (const it of list) totals.set(dayOf(it), (totals.get(dayOf(it)) || 0) + 1);
    },
    /** 목록의 앞 `to` 장까지 그림 (이미 그린 것은 건너뜀) */
    add(list: RoomItem[], to: number): void {
      for (const it of list.slice(shown, to)) {
        const flat = opt.flat();
        const d = flat ? '' : dayOf(it);
        if (!box || d !== date) {
          date = d;
          const section = document.createElement('section');
          section.className = 'bm-group';
          if (!flat) section.innerHTML = groupHead(d, totals.get(d) || 0, daysBetween(d, opt.today));
          const row = document.createElement('div');
          row.className = 'bm-cols';
          cols = [];
          for (let i = 0; i < n; i++) { const c = document.createElement('div'); c.className = 'bm-col'; row.appendChild(c); cols.push(c); }
          section.appendChild(row);
          host.appendChild(section);
          box = section;
        }
        const tmp = document.createElement('div');
        tmp.innerHTML = opt.html(it);
        let best = cols[0];
        for (const c of cols) if (c.offsetHeight < best.offsetHeight) best = c;
        best.appendChild(tmp.firstElementChild as Element);
      }
      shown = Math.min(to, list.length);
    },
  };
}
