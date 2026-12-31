import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COPIES, css, uss, tokens, colors } from '../build.mjs';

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
  for (const to of COPIES) assert.equal(read(`../${to}`), css(), `${to}: \`npm run build\` 를 돌릴 것`);
});

test('팔레트는 24색, 코어는 진한 빨강, 바탕은 검정', () => {
  assert.equal(new Set(Object.values(tokens.palette).flat()).size, 24);
  assert.equal(colors.core, '#602633');
  assert.equal(colors.ground, '#0d0e11');
});

test('글자는 4.5:1 이상. 비치는 판은 흐린 배경에서 가장 밝은 자리로 잼', () => {
  const least = (ink, back, under) => { const r = ratio(colors[ink], colors[back], under); assert.ok(r >= 4.5, `${ink}/${back} ${r.toFixed(2)}`); };
  // 정본 시안의 배경 열한 장을 화면처럼 흐리고 잰 가장 밝은 화소
  for (const ink of ['ink', 'sub-glass']) least(ink, 'glass', '#defcff');
  for (const ink of ['ink', 'sub']) { for (const back of ['ground', 'solid', 'core', 'core-hi']) least(ink, back); }
  for (const ink of ['off', 'danger', 'ok']) for (const back of ['ground', 'solid']) least(ink, back);
  least('on-line', 'line');
});

test('글자는 13px 아래로 안 내려가고 게임은 20px 아래로 안 내려감', () => {
  for (const [kind, s] of Object.entries(tokens.size)) for (const k of ['small', 'body', 'item', 'title']) assert.ok(s[k] >= (kind === 'game' ? 20 : 13), `${kind} ${k}`);
});

test('부품은 색과 글자 크기를 직접 적지 않는다', () => {
  for (const file of ['../src/parts.css', '../src/parts.uss']) {
    const text = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(text, /#[0-9a-f]{3,8}\b/i, file);
    assert.doesNotMatch(text, /font-size:\s*\d/, file);
    const made = file.endsWith('uss') ? uss() : css();
    for (const [, name] of text.matchAll(/var\(--k-([\w-]+)\)/g)) assert.match(made, new RegExp(`--k-${name}:`), name);
  }
});

test('USS 에는 유니티가 모르는 문법이 없다', () => {
  assert.doesNotMatch(uss(), /color-mix|gradient|backdrop|clip-path|light-dark|calc\(|:is\(|:not\(|::|\d(rem|em)\b|@media|[\s;]gap:|[\s;]mask/);
});

test('부품의 이름은 모두 k- 로 시작한다. 제품의 이름과 부딪히지 않게', () => {
  const names = [...read('../src/parts.css').replace(/\/\*[\s\S]*?\*\/|"[^"]*"|url\([^)]*\)/g, '').matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(names)].filter((n) => !/^k(-|$)/.test(n) && n !== 'on'), []);
});
