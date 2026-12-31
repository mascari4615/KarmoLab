/**
 * 북마크 카드 목록 (묶음 머리 + 같은 높이의 가로 카드 격자, 열 수는 CSS 가 정함)
 *
 * 목록을 늘릴 때는 add 로 새 카드만 덧붙임 (전체를 다시 그리지 않음)
 */
import type { RoomItem } from './bookmark-room-types';

export type GridOptions = {
  /** 카드 하나의 HTML */
  html: (it: RoomItem) => string;
  /** 묶음 (날짜나 덱의 갈래). 이름이 같은 카드가 이어지는 동안 한 묶음이고, 빈 글자면 머리가 없음 */
  group: (it: RoomItem) => string;
  head: (it: RoomItem, n: number) => string;
};

export function createGrid(host: HTMLElement, opt: GridOptions) {
  let row: HTMLElement | null = null;
  let name = '';
  let shown = 0;
  let totals = new Map<string, number>();
  /* 벽돌 보기는 카드 높이가 제각각. 격자 줄을 잘게 쪼개 카드마다 제 높이만큼 차지 (덧붙여도 앞 카드가 안 움직이고 읽는 순서가 왼쪽에서 오른쪽) */
  const sized = new ResizeObserver((entries) => {
    for (const e of entries) {
      const card = e.target as HTMLElement;
      card.style.gridRowEnd = card.offsetHeight ? 'span ' + Math.ceil((card.offsetHeight + 16) / 4) : '';
    }
  });
  return {
    /** 비우고 새 목록으로 시작 (묶음별 합계를 이때 정함) */
    reset(list: RoomItem[]): void {
      host.textContent = '';
      sized.disconnect();
      row = null; name = ''; shown = 0; totals = new Map();
      for (const it of list) { const g = opt.group(it); totals.set(g, (totals.get(g) || 0) + 1); }
    },
    /** 목록의 앞 `to` 장까지 그림 (이미 그린 것은 건너뜀) */
    add(list: RoomItem[], to: number): void {
      for (const it of list.slice(shown, to)) {
        const g = opt.group(it);
        if (!row || g !== name) {
          name = g;
          const section = document.createElement('section');
          section.className = 'bm-group';
          if (g) section.innerHTML = opt.head(it, totals.get(g) || 0);
          row = document.createElement('div');
          row.className = 'bm-cards';
          section.appendChild(row);
          host.appendChild(section);
        }
        row.insertAdjacentHTML('beforeend', opt.html(it));
        if (host.dataset.look === 'wall') sized.observe(row.lastElementChild as Element);
      }
      shown = Math.min(to, list.length);
    },
    /** 카드 하나를 새로 그려 갈아 끼운 뒤 */
    watch(card: Element): void {
      if (host.dataset.look === 'wall') sized.observe(card);
    },
  };
}
