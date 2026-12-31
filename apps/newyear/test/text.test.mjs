import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXT } from '../src/lib/text.mjs';
import { clockOf, startOf } from '../src/lib/maker.mjs';
import { secondsOf } from '../src/lib/room.mjs';

test('화면이 쓰는 글이 다 있고 About 의 한글 설명 말고는 영어다', () => {
  const read = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
  const used = [
    ...[...read('index.html').matchAll(/data-[tlp]="(\w+)"/g)],
    ...[...(read('app.mjs') + read('lib/maker.mjs')).matchAll(/\btxt\('(\w+)'/g)],
  ].map((m) => m[1]);
  assert.ok(used.length > 40);
  for (const key of used) assert.ok(TEXT[key], key);
  for (const key of Object.keys(TEXT)) assert.ok(used.includes(key), `안 쓰는 글 ${key}`);
  assert.doesNotMatch(Object.values(TEXT).join('') + read('index.html').replace(/<!--.*?-->|<div lang="ko">.*?<\/div>/gs, ''), /[가-힣]/);
});

test('찍은 순간은 적었다 읽어도 그대로', () => {
  for (const [sec, text] of [[0, '0:00.0'], [83.4, '1:23.4'], [59.97, '1:00.0'], [3605.5, '1:00:05.5']]) {
    assert.equal(clockOf(sec), text);
    assert.equal(secondsOf(text), Math.round(sec * 10) / 10);
  }
});

test('주소에 적힌 시작 시각을 읽는다', () => {
  assert.equal(startOf('https://youtu.be/AW5_k_Cf4wM?t=67'), 67);
  assert.equal(startOf('https://www.youtube.com/watch?v=AW5_k_Cf4wM&t=1m7s'), 67);
  assert.equal(startOf('https://www.youtube.com/watch?v=AW5_k_Cf4wM&start=5'), 5);
  for (const none of ['AW5_k_Cf4wM', 'https://youtu.be/AW5_k_Cf4wM', 'https://youtu.be/AW5_k_Cf4wM?t=abc']) assert.equal(startOf(none), 0);
});
