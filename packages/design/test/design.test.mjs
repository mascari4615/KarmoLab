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
/* 비치는 판은 뒤가 그 하늘에서 가장 밝을 때로 잼 */
const BRIGHTEST = { day: '#ffffff', night: '#c98a63', scene: '#807c88' };

test('dist 는 tokens.json 과 src/ 로 만든 그대로', () => {
  assert.equal(read('../dist/karmo.css'), css(), '`npm run build` 를 돌릴 것');
  assert.equal(read('../dist/karmo.uss'), uss(), '`npm run build` 를 돌릴 것');
});

test('판 위의 글자는 4.5:1 이상', () => {
  for (const [name, s] of Object.entries(tokens.surface)) {
    const least = (ink, back) => assert.ok(ratio(s[ink], s[back], BRIGHTEST[name]) >= 4.5, `${name} ${ink}/${back} ${ratio(s[ink], s[back], BRIGHTEST[name]).toFixed(2)}`);
    for (const ink of ['ink', 'sub', 'off', 'danger', 'ok']) least(ink, 'tile');
    for (const ink of ['ink', 'sub', 'off']) least(ink, 'tile2');
    least('on-strong', 'strong');
    least('on-ground', 'ground');
  }
});

test('색 판 위의 글자는 4.5:1 이상', () => {
  for (const [product, p] of Object.entries(tokens.products)) assert.ok(ratio(...p.fill) >= 4.5, `${product} ${ratio(...p.fill).toFixed(2)}`);
});

test('글자는 14px 아래로 안 내려가고 게임은 20px 아래로 안 내려감', () => {
  for (const [kind, s] of Object.entries(tokens.size)) for (const k of ['small', 'body', 'item', 'title', 'huge']) assert.ok(s[k] >= (kind === 'game' ? 20 : 14), `${kind} ${k}`);
});

test('부품은 색과 글자 크기를 직접 적지 않는다', () => {
  for (const file of ['../src/parts.css', '../src/parts.uss']) {
    const text = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(text.replace('background: #fff; transition: left', ''), /#[0-9a-f]{3,8}\b/i, file);
    assert.doesNotMatch(text, /font-size:\s*\d/, file);
    const made = file.endsWith('uss') ? uss() : css();
    for (const [, name] of text.matchAll(/var\(--k-([\w-]+)\)/g)) assert.match(made, new RegExp(`--k-${name}:`), name);
  }
});

test('USS 에는 유니티가 모르는 문법이 없다', () => {
  assert.doesNotMatch(uss(), /color-mix|clip-path|light-dark|calc\(|:is\(|:not\(|::|\d(rem|em)\b|@media|[\s;]gap:|mask/);
});
