/**
 * 소식 댓글 화면 시험 (public/js/comments.js 를 그대로 불러옴).
 * - 줄 열쇠: 서버 src/derive/comments.ts parseLineKey 가 받는 모양, 같은 날 같은 종류 같은 멤버는 순번
 * - 이름과 글은 이스케이프 (서버는 글을 그대로 저장)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseLineKey } from './derive/comments.ts';

type Mod = {
  lineKeys: (d: string, items: Array<{ kind: string; memberId: string | null }>) => string[];
  commentListHtml: (list: Array<{ id: string; name: string; text: string; mine: boolean }>, canEdit: boolean) => string;
};
const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'js', 'comments.js');

describe('소식 댓글 화면', () => {
  it('줄 열쇠는 서버가 받는 모양, 겹치면 순번', async () => {
    const m = (await import(pathToFileURL(file).href)) as Mod;
    const keys = m.lineKeys('2026-12-17', [
      { kind: 'level_up', memberId: 'a1' },
      { kind: 'equip:star_up', memberId: 'a1' },
      { kind: 'equip:star_up', memberId: 'a1' },
      { kind: 'overtake', memberId: null },
    ]);
    assert.deepEqual(keys, ['2026-12-17|level_up|a1|0', '2026-12-17|equip:star_up|a1|0', '2026-12-17|equip:star_up|a1|1', '2026-12-17|overtake||0']);
    for (const k of keys) assert.ok(parseLineKey(k), k);
  });

  it('이름, 글, id 는 이스케이프', async () => {
    const m = (await import(pathToFileURL(file).href)) as Mod;
    const html = m.commentListHtml([{ id: '"><x', name: '<img src=x onerror=1>', text: '<script>a&b</script>"\'', mine: true }], true);
    assert.ok(!html.includes('<img') && !html.includes('<script') && !html.includes('"><x'));
    assert.ok(html.includes('&lt;img src=x onerror=1&gt;') && html.includes('&lt;script&gt;a&amp;b&lt;/script&gt;&quot;&#39;'));
    assert.equal(m.commentListHtml([], true), '');
    assert.ok(!m.commentListHtml([{ id: 'a', name: 'n', text: 't', mine: false }], false).includes('data-cdel'), '보기 링크는 지우기 없음');
  });
});
