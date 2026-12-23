import { describe, expect, it } from 'vitest';
import { attr, childElements, findElements, parseHtml, textOf } from './html-dom';

describe('html-dom', () => {
  it('요소를 문서 순서로 찾고 속성을 읽는다', () => {
    const doc = parseHtml('<p id="a"><b id="b"></b></p><p id="c">');
    expect(findElements(doc, (e) => !!attr(e, 'id')).map((e) => attr(e, 'id'))).toEqual(['a', 'b', 'c']);
    expect(attr(undefined, 'id')).toBeUndefined();
  });

  it('바로 아래 자식만 고른다', () => {
    const [box] = findElements(parseHtml('<div><a>1</a><p><b>2</b></p><a>3</a></div>'), (e) => e.tagName === 'div');
    expect(childElements(box, 'a').map((e) => textOf(e))).toEqual(['1', '3']);
    expect(childElements(box, 'b')).toEqual([]);
  });

  it('글자에서 script 와 주석을 빼고 요소 뒤에 글자를 붙인다', () => {
    const doc = parseHtml('<p>A &amp; B</p><script>x</script><!-- y --><p>C<br>D</p>');
    const after = (e: { tagName: string }) => (e.tagName === 'p' || e.tagName === 'br' ? '|' : '');
    expect(textOf(doc, { skip: new Set(['script']), after })).toBe('A & B|C|D|');
  });

  it('아주 깊은 문서에서도 스택이 넘치지 않는다', () => {
    const doc = parseHtml('<div>'.repeat(20_000) + '끝');
    expect(textOf(doc)).toBe('끝');
    expect(findElements(doc, (e) => e.tagName === 'div')).toHaveLength(20_000);
  });
});
