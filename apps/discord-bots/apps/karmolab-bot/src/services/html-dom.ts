import { parse, type DefaultTreeAdapterTypes } from 'parse5';

/* 남의 페이지에서 태그와 글자만 뽑는 최소 도우미.
   cheerio 는 최신판도 취약한 domutils, css-what 을 끌고 와서 뺐다 (2026-12-23).
   남이 보낸 문서라 깊이를 믿지 않는다. 재귀 대신 스택으로 훑는다 */
export type HtmlNode = DefaultTreeAdapterTypes.Node;
export type HtmlElement = DefaultTreeAdapterTypes.Element;

export function parseHtml(html: string): HtmlNode {
  return parse(html);
}

const isElement = (node: HtmlNode): node is HtmlElement => 'tagName' in node;
const childrenOf = (node: HtmlNode): HtmlNode[] => ('childNodes' in node ? node.childNodes : []);

export function attr(el: HtmlElement | undefined, name: string): string | undefined {
  return el?.attrs.find((a) => a.name === name)?.value;
}

/** 바로 아래 자식 중 그 태그만 */
export function childElements(el: HtmlElement, tag: string): HtmlElement[] {
  return childrenOf(el).filter(isElement).filter((c) => c.tagName === tag);
}

/** 문서 순서대로 조건에 맞는 요소 전부 */
export function findElements(root: HtmlNode, match: (el: HtmlElement) => boolean): HtmlElement[] {
  const out: HtmlElement[] = [];
  const stack: HtmlNode[] = [root];
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (isElement(node) && match(node)) out.push(node);
    const kids = childrenOf(node);
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
  return out;
}

/** 안쪽 글자. skip 태그는 통째로 빼고, after 는 그 요소가 끝난 자리에 붙일 글자 */
export function textOf(
  root: HtmlNode,
  { skip, after }: { skip?: ReadonlySet<string>; after?: (el: HtmlElement) => string } = {},
): string {
  const out: string[] = [];
  const stack: Array<HtmlNode | string> = [root];
  for (let item = stack.pop(); item !== undefined; item = stack.pop()) {
    if (typeof item === 'string') {
      out.push(item);
      continue;
    }
    if (item.nodeName === '#text') {
      out.push((item as DefaultTreeAdapterTypes.TextNode).value);
      continue;
    }
    if (isElement(item)) {
      if (skip?.has(item.tagName)) continue;
      const tail = item === root ? '' : after?.(item);
      if (tail) stack.push(tail);
    }
    const kids = childrenOf(item);
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
  return out.join('');
}
