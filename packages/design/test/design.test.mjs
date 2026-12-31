import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { css, uss, tokens } from '../build.mjs';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const rgb = (c, under) => {
  if (c[0] === '#') return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [r, g, b, a] = c.match(/[\d.]+/g).map(Number);
  return [r, g, b].map((v, i) => v * a + rgb(under)[i] * (1 - a));
};
const light = (c, under) => rgb(c, under).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b, under) => { const [x, y] = [light(a, under), light(b, under)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('dist 는 tokens.json 과 src/ 로 만든 그대로', () => {
  assert.equal(read('../dist/karmo.css'), css(), '`npm run build` 를 돌릴 것');
  assert.equal(read('../dist/karmo.uss'), uss(), '`npm run build` 를 돌릴 것');
});

test('글자는 모든 바탕에서 4.5:1 이상', () => {
  for (const [name, s] of Object.entries(tokens.surface)) {
    /* 장면 위의 판은 뒤가 가장 밝을 때 (어둡게 누른 흰 화면) 로 잼 */
    const under = name === 'scene' ? '#686470' : s.bg;
    for (const ink of ['ink', 'sub', 'off', 'danger', 'ok']) for (const back of ['bg', 'panel', 'panel2']) {
      if (ink === 'off' && back === 'panel2') continue;
      assert.ok(ratio(s[ink], s[back], under) >= 4.5, `${name} ${ink}/${back} ${ratio(s[ink], s[back], under).toFixed(2)}`);
    }
    assert.ok(ratio(s.off, s.panel2, under) >= 3.8, `${name} off/panel2`);
  }
});

test('채움색 위의 글자는 4.5:1, 채움색과 판은 3:1 이상', () => {
  for (const [product, p] of Object.entries(tokens.products)) for (const [name, [fill, on]] of Object.entries(p.fill ?? {})) {
    assert.ok(p.surface.includes(name), product);
    assert.ok(ratio(fill, on) >= 4.5, `${product} 글자 ${ratio(fill, on).toFixed(2)}`);
    assert.ok(ratio(fill, tokens.surface[name].panel, '#111113') >= 3, `${product} 판`);
  }
});

test('소개 장의 색과 같다', () => {
  const page = read('../../../apps/site-router/home/canon.css');
  const { light: l, dark: d } = tokens.surface;
  const full = (c) => (c.length === 4 ? '#' + [...c.slice(1)].map((x) => x + x).join('') : c);
  for (const [theirs, ours] of [['bg', 'bg'], ['band', 'panel'], ['ink', 'ink'], ['sub', 'sub'], ['line', 'line']]) {
    const [, a, b] = new RegExp(`--${theirs}:light-dark\\((#\\w+),(#\\w+)\\)`).exec(page);
    assert.deepEqual([full(a), full(b)], [l[ours], d[ours]], theirs);
  }
});

test('부품은 색과 글자 크기를 직접 적지 않는다', () => {
  for (const file of ['../src/parts.css', '../src/parts.uss']) {
    const text = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(text, /#[0-9a-f]{3,8}\b/i, file);
    assert.doesNotMatch(text, /font-size:\s*\d/, file);
    for (const [, name] of text.matchAll(/var\(--k-([\w-]+)/g)) assert.match(file.endsWith('uss') ? uss() : css(), new RegExp(`--k-${name}:`), name);
  }
});

test('USS 에는 유니티가 모르는 문법이 없다', () => {
  assert.doesNotMatch(uss(), /color-mix|clip-path|light-dark|calc\(|:is\(|:not\(|::|rem\b|\bem\b|@media|gap:/);
});
