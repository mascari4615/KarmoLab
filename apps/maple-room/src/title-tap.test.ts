// 폰에서 설명 보기 (public/js/title-tap.js). KarmoToys 의 원본에서 형만 뗀 것과 똑같아야 함
// 다시 옮기기: node --test 대신 TITLE_TAP_WRITE=1 node --test src/title-tap.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = new URL('../../karmolab/src/lib/title-tap.ts', import.meta.url);
const copy = new URL('../public/js/title-tap.js', import.meta.url);

test('KarmoToys 의 title-tap 과 같은 코드', { skip: !fs.existsSync(source) && '원본이 없는 폴더' }, () => {
  const made = '// apps/karmolab/src/lib/title-tap.ts 에서 형만 뗀 것. 그쪽을 고치고 다시 옮김 (src/title-tap.test.ts)\n'
    + stripTypeScriptTypes(fs.readFileSync(source, 'utf8')).replace(/[ \t]+$/gm, '').replace(/ {2,}(?=[),;=])/g, ' ');
  if (process.env.TITLE_TAP_WRITE) fs.writeFileSync(copy, made);
  assert.equal(fs.readFileSync(copy, 'utf8'), made);
});
