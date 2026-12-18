/**
 * 화면 이스케이프 시험 (public/js/core.js esc 를 그대로 불러옴). 리뷰 4 중4
 * - 사용자가 적은 문구 (소식 댓글 등) 의 태그는 글자로 보임. 이 시험 문장은 공개 모의 방에 두지 않고 여기서만
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { esc } = (await import(pathToFileURL(path.join(root, 'public', 'js', 'core.js')).href)) as { esc: (s: unknown) => string };

describe('화면 이스케이프', () => {
  it('사용자 문구의 태그와 따옴표는 글자로', () => {
    assert.equal(esc('<b>굵게</b> 쓰면 그대로 글자로 보여야 함'), '&lt;b&gt;굵게&lt;/b&gt; 쓰면 그대로 글자로 보여야 함');
    assert.equal(esc(`"a" & 'b'`), '&quot;a&quot; &amp; &#39;b&#39;');
    assert.equal(esc(null), '');
  });

  it('공개 모의 방 놀이 원본에는 시험용 태그 문장이 없음', () => {
    const social = JSON.parse(fs.readFileSync(path.join(root, 'fixtures', 'demo-social.json'), 'utf8')) as { bets?: Array<Record<string, unknown>>; comments?: Array<{ text: string }> };
    for (const c of social.comments ?? []) assert.ok(!/[<>&]/.test(c.text), c.text);
    for (const b of social.bets ?? []) assert.ok(!('penalty' in b), '모의 내기에 벌칙 문구 없음');
  });
});
