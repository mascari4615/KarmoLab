// mascari4615.com 첫 화면 (서비스 소개)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../worker.mjs';
import { MAGIC, render } from '../scripts/build.mjs';
import { PAGE_HOSTS, kindOf, launcherSetup } from '../src/route.mjs';

const at = (p) => new URL(p, import.meta.url);
const read = (p) => fs.readFileSync(at(p), 'utf8');
const html = read('../home/index.html');
const { services } = JSON.parse(read('../../../data/services.json'));

test('home/index.html 은 목록과 page/ 로 만든 그대로', () => {
  assert.equal(html, render(), '`npm run build` 를 돌릴 것');
});

test('첫 화면에는 front 둘만, 나머지는 4615 를 쳐야 나온다', () => {
  const still = html.replace(/<script>[\s\S]*<\/script>/, '');
  for (const s of services) assert.equal(still.includes(`<a href="${s.url}"`), !!s.front, s.name);
  assert.deepEqual(services.filter((s) => s.front).map((s) => s.name), ['Arrivederci', 'KarmoLab 확장']);
  assert.match(html, /CODE='4615'/);
  assert.ok(!html.match(/name="description" content="[^"]*(KarmoDash|KarmoFiles|오락실)/));
});

test('KarmoGG 는 키 심사 중이라 4615 뒤에만, 미래시 달력과 옛 주소는 따로 안 넣는다', () => {
  assert.equal(!!services.find((s) => s.id === 'karmogg').front, false);
  assert.doesNotMatch(html, /maple\.mascari|mirae|미래시/i);
});

test('확장은 두 스토어 가운데 고른다', () => {
  assert.match(html, /class="stores"><a href="https:\/\/chromewebstore\.google\.com\/detail\/karmolab\/[a-p]{32}"/);
  assert.match(html, /href="https:\/\/microsoftedge\.microsoft\.com\/addons\/detail\/karmolab\/[a-p]{32}"/);
});

test('쓰는 그림이 다 있다', () => {
  for (const [, p] of html.matchAll(/src=\\?"(\/img\/[^"\\]+)/g)) assert.ok(fs.existsSync(at(`../home${p}`)), p);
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
  assert.match(await home.text(), /Arrivederci/);
  const lost = await worker.fetch(new Request('https://mascari4615.com/nope'), env);
  assert.equal(lost.status, 404);
  assert.match(await lost.text(), /KarmoLab/);
  const www = await worker.fetch(new Request('https://www.mascari4615.com/x'), env);
  assert.equal(www.headers.get('location'), 'https://mascari4615.com/x');
});

test('메이드 장의 마법은 KarmoMaid 것 그대로', () => {
  for (const [name, from] of Object.entries(MAGIC)) assert.equal(read(`../home/at/maid/magic/${name}`), fs.readFileSync(new URL(encodeURI(from), new URL('../scripts/', import.meta.url)), 'utf8'), '`npm run build` 를 돌릴 것');
});

test('소개 장은 정본 CSS 를 쓰고 색을 새로 칠하지 않는다', () => {
  for (const host of PAGE_HOSTS) {
    const page = read(`../home/at/${host}/index.html`);
    assert.match(page, /<html lang="ko" class="k">[\s\S]*<link rel="stylesheet" href="\/karmo\.css">\n<link rel="stylesheet" href="\/canon\.css">/, host);
    assert.doesNotMatch(page, /--k-[\w-]+:/, host);
  }
});

test('목록의 서비스는 모두 제 주소의 뿌리다', () => {
  for (const s of services) if (!s.edge) assert.match(s.url, /^https:\/\/[a-z]+\.mascari4615\.com\/$/, s.name);
  for (const host of PAGE_HOSTS) assert.ok(services.some((s) => s.url === `https://${host}.mascari4615.com/`), host);
});

/** home/ 폴더를 그대로 읽는 가짜 ASSETS */
const disk = {
  ASSETS: {
    fetch: async (r) => {
      const p = new URL(r.url).pathname;
      const f = at(`../home${p.endsWith('/') ? `${p}index.html` : p}`);
      return fs.existsSync(f) && fs.statSync(f).isFile() ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 });
    },
  },
};

test('소개 장 호스트: 제 장, 같이 쓰는 그림, 없는 경로는 404', async () => {
  for (const host of PAGE_HOSTS) {
    const get = (p) => worker.fetch(new Request(`https://${host}.mascari4615.com${p}`), disk);
    const page = await get('/');
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('x-site-router'), host);
    assert.match(await page.text(), new RegExp(`canonical" href="https://${host}\\.mascari4615\\.com/"`));
    for (const css of ['/karmo.css', '/canon.css']) assert.equal(await (await get(css)).text(), read(`../home${css}`), css);
    for (const [, p] of read(`../home/at/${host}/index.html`).matchAll(/(?:src|href)="(\/[^"#]+)"/g)) if (p !== '/download') assert.equal((await get(p)).status, 200, `${host} ${p}`);
    assert.equal((await get('/nope')).status, 404);
  }
  assert.equal(kindOf('bot.mascari4615.com'), 'lab');
  assert.equal((await worker.fetch(new Request('https://mascari4615.com/at/byeoru/'), disk)).status, 404);
});

test('런처 받기: 최신 판 설치 파일로, 못 읽으면 릴리스 목록으로', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const go = async () => (await worker.fetch(new Request('https://launcher.mascari4615.com/download'), disk)).headers.get('location');
  globalThis.fetch = async () => Response.json({ version: '1.2.3' });
  assert.equal(await go(), launcherSetup('1.2.3'));
  assert.match(await go(), /launcher-v1\.2\.3\/Karmo-Launcher-Setup\.exe$/);
  globalThis.fetch = async () => { throw new Error('끊김'); };
  assert.match(await go(), /\/releases$/);
  assert.equal(launcherSetup('1.0/../x'), null);
});


test('빈 KarmoLab: 뿌리, 서비스 워커, 저장분을 건네는 장만 있고 나머지는 새 자리로', async () => {
  const at = (p, h = 'lab') => worker.fetch(new Request(`https://${h}.mascari4615.com${p}`), disk);
  const root = await at('/');
  assert.equal(root.status, 200);
  assert.match(await root.text(), /<body>KarmoLab<\/body>/);
  for (const p of ['/sw.js', '/lot.js', '/karmo.css', '/moved/', '/moved/send.js']) assert.equal((await at(p)).status, 200, p);
  assert.equal((await at('/t/calc/')).headers.get('location'), 'https://toys.mascari4615.com/t/calc/');
  assert.equal((await at('/t/arcade/gomoku/', 'toys')).headers.get('location'), 'https://arcade.mascari4615.com/gomoku/');
  assert.equal((await at('/moved/', 'edit')).status, 200);
  assert.equal((await at('/', 'edit')).headers.get('location'), 'https://toys.mascari4615.com/');
});

test('Arrivederci 칸: 막판에는 시계, 첫날은 연도, 평소에는 날수', () => {
  const src = /const left=[^\n]+/.exec(html)[0];
  const left = new Function(`const K=9*36e5,two=n=>String(Math.floor(n)%60).padStart(2,'0');${src}return left`)();
  const at = (s) => left(Date.parse(s + '+09:00'));
  assert.equal(at('2026-12-31T23:59:59'), '0:00:01');
  assert.equal(at('2027-01-01T00:00:00'), '2027');
  assert.equal(at('2027-01-01T23:59:59'), '2027');
  assert.equal(at('2027-01-02T00:00:00'), 'D-364');
  assert.equal(at('2027-12-27T19:00:00'), 'D-5');
  assert.equal(at('2027-12-29T00:00:00'), '72:00:00');
});
