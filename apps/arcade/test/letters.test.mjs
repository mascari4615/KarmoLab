import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('화면에 쓰는 한글이 미리 부르는 글자 목록에 다 있다', () => {
  const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  const app = read('app.mjs');
  const have = new Set(app.match(/LETTERS = '([^']+)'/)[1]);
  const used = new Set((read('games.mjs') + read('draw.mjs') + read('party.mjs') + read('3d/town.mjs') + readdirSync(new URL('../src/3d/play/', import.meta.url)).map((f) => read(`3d/play/${f}`)).join('') + app).match(/[가-힣]/g));
  assert.deepEqual([...used].filter((x) => !have.has(x)), []);
});
