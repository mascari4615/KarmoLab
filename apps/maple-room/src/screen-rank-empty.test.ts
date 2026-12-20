/**
 * 빈 방 순위 카드 (public/js/sections/rank.js emptyRows) 시험.
 * - 편집 링크로 연 빈 메이플 방: 닉네임 추가 단추에 글자가 채워지고 템플릿 기호 (${) 가 새지 않음
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
(globalThis as any).location = { hash: '#abcdefghij' };
const core = (await import(pathToFileURL(path.join(pub, 'js', 'core.js')).href)) as any;
const { emptyRows } = (await import(pathToFileURL(path.join(pub, 'js', 'sections', 'rank.js')).href)) as { emptyRows: () => string };

describe('빈 방 순위 카드', () => {
  it('편집 권한이 있으면 추가 단추에 라벨이 들어가고 ${ 가 남지 않음', () => {
    core.state.room = { members: [], canEdit: true };
    const out = emptyRows();
    assert.doesNotMatch(out, /\$\{/);
    assert.match(out, /<button[^>]*id="rankAdd">닉네임 추가<\/button>/);
  });
  it('편집 권한이 없으면 단추가 없음', () => {
    core.state.room = { members: [], canEdit: false };
    const out = emptyRows();
    assert.doesNotMatch(out, /\$\{|rankAdd/);
  });
});
