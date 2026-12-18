// 화면 배치 (public/js/shell.js LAYOUT) 글자 시험. shell.js 는 DOM 을 쓰므로 불러오지 않고 원문에서 줄을 읽음
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'js');
const shell = fs.readFileSync(path.join(pub, 'shell.js'), 'utf8');

test('직업 1위까지 (2차 B6) 는 경쟁 > 직업 칩, 칩은 TABS 에 있음', () => {
  const id = /<section id="(\w+)"/.exec(fs.readFileSync(path.join(pub, 'sections', 'joblead.js'), 'utf8'))?.[1];
  assert.equal(id, 'jobLeadBox');
  assert.match(shell, new RegExp(`\\b${id}: \\['경쟁', '직업'\\]`));
  assert.match(shell, /'경쟁': \[[^\]]*'직업'[^\]]*\]/);
});
