import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');

test('그림은 모두 있고, 심사 중인 KarmoGG 와 본인 전용 주소는 링크로 없다', () => {
  const shots = [...html.matchAll(/(?:src="|url\()(\/img\/[^")]+)/g)].map((m) => m[1]);
  assert.ok(shots.length >= 5);
  for (const s of shots) assert.ok(fs.existsSync(new URL(`../src${s}`, import.meta.url)), s);
  const links = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
  for (const l of links) assert.match(l, /^https:\/\//);
  assert.doesNotMatch(links.join(' '), /karmogg|dash\.|files\./);
});
