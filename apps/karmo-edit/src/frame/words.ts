/** 말 묶음의 "이름. 덧붙임", "이름 (덧붙임)" 을 가름. 화면에는 이름만, 덧붙임은 올렸을 때 */
import { escapeHtml as esc } from '@lab/widgets/tools/shared/text';

const PARTS = /^(.+?)(?:[.]\s+|。\s*(?=.)|\s*[(\uff08](?=[^()\uff08\uff09]*[)\uff09]$))(.+?)[)\uff09]?$/;

export const nameOf = (text: string): string => text.match(PARTS)?.[1] ?? text;
export const tipOf = (text: string): string => {
  const tip = text.match(PARTS)?.[2];
  return tip ? ` title="${esc(tip)}"` : '';
};
/** 이름만 보이는 조각. 태그 안의 글 자리에 */
export const named = (text: string): string => `<span${tipOf(text)}>${esc(nameOf(text))}</span>`;
