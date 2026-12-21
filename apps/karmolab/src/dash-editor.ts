/**
 * dash 카드 본문 편집기 번들 (Milkdown Crepe, 마크다운 바로 편집). 카드 상세를 처음 열 때 `mydash/card-body.ts` 가 부름
 * 진입 `dash-app.ts` 에 안 넣는 이유는 크기. 달력 (`dash-calendar.ts`) 과 같은 방식
 *
 * 뺀 기능: 코드 편집기와 수식 (크기), 그림 블록 (올릴 자리가 아직 없어 새로고침하면 깨지는 주소가 남음)
 */
import { CrepeBuilder } from '@milkdown/crepe/builder';
import { blockEdit } from '@milkdown/crepe/feature/block-edit';
import { cursor } from '@milkdown/crepe/feature/cursor';
import { linkTooltip } from '@milkdown/crepe/feature/link-tooltip';
import { listItem } from '@milkdown/crepe/feature/list-item';
import { placeholder } from '@milkdown/crepe/feature/placeholder';
import { table } from '@milkdown/crepe/feature/table';
import { toolbar } from '@milkdown/crepe/feature/toolbar';
import blockEditCss from '@milkdown/crepe/theme/common/block-edit.css';
import cursorCss from '@milkdown/crepe/theme/common/cursor.css';
import linkCss from '@milkdown/crepe/theme/common/link-tooltip.css';
import listCss from '@milkdown/crepe/theme/common/list-item.css';
import placeholderCss from '@milkdown/crepe/theme/common/placeholder.css';
import proseCss from '@milkdown/crepe/theme/common/prosemirror.css';
import resetCss from '@milkdown/crepe/theme/common/reset.css';
import tableCss from '@milkdown/crepe/theme/common/table.css';
import toolbarCss from '@milkdown/crepe/theme/common/toolbar.css';

export type DashEditor = { markdown(): string; destroy(): void };

function addStyle(): void {
  if (document.getElementById('dash-editor-css')) return;
  const style = document.createElement('style');
  style.id = 'dash-editor-css';
  style.textContent = [resetCss, proseCss, blockEditCss, cursorCss, linkCss, listCss, placeholderCss, tableCss, toolbarCss].join('\n');
  document.head.appendChild(style);
}

async function mount(root: HTMLElement, value: string, changed: () => void): Promise<DashEditor> {
  addStyle();
  const builder = new CrepeBuilder({ root, defaultValue: value });
  builder
    .addFeature(listItem)
    .addFeature(cursor)
    .addFeature(linkTooltip)
    .addFeature(blockEdit, {
      textGroup: { label: '글', text: { label: '본문' }, h1: { label: '제목 1' }, h2: { label: '제목 2' }, h3: { label: '제목 3' }, h4: null, h5: null, h6: null, quote: { label: '인용' }, divider: { label: '구분선' } },
      listGroup: { label: '목록', bulletList: { label: '글머리 목록' }, orderedList: { label: '번호 목록' }, taskList: { label: '할 일 목록' } },
      advancedGroup: { label: '그 밖', codeBlock: { label: '코드' }, table: { label: '표' }, image: null, math: null },
    })
    .addFeature(toolbar)
    .addFeature(placeholder, { text: '여기에 쓰기. / 로 블록 고르기', mode: 'doc' })
    .addFeature(table);
  builder.on((listener) => { listener.markdownUpdated(() => changed()); });
  await builder.create();
  return { markdown: () => builder.getMarkdown(), destroy: () => { void builder.destroy(); } };
}

(window as unknown as Record<string, unknown>).KarmoDashEditor = { mount };

export {};
