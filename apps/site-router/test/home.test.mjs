// mascari4615.com 첫 화면 (서비스 소개)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../worker.mjs';
import { render } from '../scripts/build.mjs';

const at = (p) => new URL(p, import.meta.url);
const read = (p) => fs.readFileSync(at(p), 'utf8');
const html = read('../home/index.html');
const { services } = JSON.parse(read('../../../data/services.json'));

test('home/index.html 은 목록과 page/ 로 만든 그대로', () => {
  assert.equal(html, render(), '`npm run build` 를 돌릴 것');
});

test('본인만 쓰는 서비스는 링크로 나가지 않는다', () => {
  const still = html.replace(/<script>[\s\S]*<\/script>/, '');
  for (const s of services) assert.equal(still.includes(`<a href="${s.url}"`), !s.mine, s.name);
  assert.ok(!html.match(/name="description" content="[^"]*(KarmoDash|KarmoFiles)/));
});

test('심사 중인 KarmoGG 와 그 안의 미래시 달력은 넣지 않는다', () => {
  assert.doesNotMatch(html, /karmogg|maple\.mascari|mirae|미래시/i);
});

test('쓰는 그림과 글꼴이 다 있다', () => {
  for (const [, p] of html.matchAll(/(?:src=\\?"|url\()(\/(?:img|font)\/[^"\\)]+)/g)) assert.ok(fs.existsSync(at(`../home${p}`)), p);
});

test('화면 글자는 모두 글꼴에 들어 있다', () => {
  const have = new Set(read('../page/font-chars.txt'));
  const lost = [...new Set(services.map((s) => s.name + s.line).join(''))].filter((c) => c.trim() && !have.has(c));
  assert.deepEqual(lost, [], '글꼴을 다시 만들 것. 방법은 memo systems/sites-page.md');
});

test('런처 목록과 이름, 주소가 같다', () => {
  const { apps } = JSON.parse(read('../../karmo-launcher/manifest.json'));
  for (const a of apps) {
    const s = services.find((x) => x.name === a.name);
    assert.ok(s, `${a.name} 이 data/services.json 에 없음`);
    if (a.kind === 'web') assert.equal(a.open, s.url);
  }
});

const env = {
  ASSETS: {
    fetch: async (r) => (new URL(r.url).pathname === '/' ? new Response(html, { headers: { 'content-type': 'text/html' } }) : new Response('', { status: 404 })),
  },
};

test('apex 는 소개 장, www 는 apex 로, 없는 경로는 404 로 소개 장', async () => {
  const home = await worker.fetch(new Request('https://mascari4615.com/'), env);
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('x-site-router'), 'home');
  assert.ok(home.headers.get('strict-transport-security'));
  assert.match(await home.text(), /마녀: 귀찮아!/);
  const lost = await worker.fetch(new Request('https://mascari4615.com/nope'), env);
  assert.equal(lost.status, 404);
  assert.match(await lost.text(), /KarmoLab/);
  const www = await worker.fetch(new Request('https://www.mascari4615.com/x'), env);
  assert.equal(www.headers.get('location'), 'https://mascari4615.com/x');
});
