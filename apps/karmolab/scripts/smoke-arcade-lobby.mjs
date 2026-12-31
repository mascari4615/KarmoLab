/**
 * 오락실이 **나갈 폴더 그대로** 도나 (memo change.karmotoys)
 *
 * 다른 오락실 검사는 저장소를 그대로 내주는 서버에서 판만 잰다. 여기는 배포될 `apps/arcade/dist` 를 열어
 *  ① 첫 화면 하나에서 파티게임과 나머지를 다 고를 수 있나. 쪽을 넘기면 전부 나오나, 폰에서 스크롤이 없나
 *  ② 링크. 판의 방 (다섯 글자) 과 파티게임의 방 (여섯 글자) 이 안 섞이나, 게임 장, 다른 말, 표를 들고 온 링크
 *  ③ 빠진 파일이 없나. 저장소에는 있는데 폴더에 안 담긴 것은 다른 검사가 못 봄
 *  ④ 첫 화면이 받는 양. 판의 묶음은 고른 다음에
 *
 * 먼저 `npm run build:arcade`
 */
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { stripFrontMatter } from './lib/serve-html.mjs';
import { arcadeReady, quietArcade } from './lib/arcade-page.mjs';

const dist = fileURLToPath(new URL('../../arcade/dist/', import.meta.url));
if (!existsSync(join(dist, 'index.html'))) {
  console.log('[arcade-lobby] 못 돌았다. apps/arcade/dist 가 없다. npm run build:arcade 먼저 (통과 아님)');
  process.exit(2);
}
const fails = [];
const check = (name, cond, detail = '') => {
  console.log(`  [${cond ? 'O' : 'X'}] ${name}${cond || !detail ? '' : `. ${detail}`}`);
  if (!cond) fails.push(name);
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const missing = [];
const server = http.createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  let file = join(dist, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) {
    if (path !== '/api/room' && path !== '/favicon.ico') missing.push(path);
    res.writeHead(404).end();
    return;
  }
  const body = readFileSync(file);
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(extname(file) === '.html' ? stripFrontMatter(String(body)) : body);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
/** 창 하나. 바깥은 막음. 받은 파일의 이름을 모음. 뒤에 선 그림은 `party` 일 때만 (소프트웨어 그리기가 CPU 를 다 먹음) */
async function open(path, { viewport = { width: 1440, height: 900 }, party = false, passed = false } = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', locale: 'ko-KR' });
  await ctx.route((u) => !u.href.startsWith(base), (r) => r.abort());
  /* 지금은 통과한 게임이 하나라 쪽을 못 봄. 다 통과한 것처럼 표만 바꿔 줌 */
  if (passed) await ctx.route((u) => /\/arcade-lobby[^/]*\.js$/.test(u.pathname), async (r) => {
    const res = await r.fetch();
    const body = (await res.text()).replace(/,hidden:!0|, ?hidden: true/g, '');
    await r.fulfill({ response: res, body });
  });
  /* 판은 평면으로. 입체는 다른 검사 (`test:arcade:ui`) 가 봄 */
  await ctx.addInitScript(() => localStorage.setItem('karmolab.arcade.dim', '2d'));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fails.push(`${path}: 창에서 터짐. ${e.message}`));
  if (!party) await quietArcade(page);
  page.got = [];
  page.on('request', (r) => page.got.push(new URL(r.url()).pathname));
  await page.goto(base + path, { waitUntil: 'domcontentloaded' });
  await arcadeReady(page);
  return page;
}
const seen = (page, selector) => page.locator(selector).isVisible();
const meta = [...readFileSync(new URL('../src/widgets/arcade/catalog-meta.generated.ts', import.meta.url), 'utf8').matchAll(/\{ id: '([a-z0-9-]+)',/g)].map((m) => m[1]);

const listed = [...readFileSync(new URL('../src/widgets/arcade/catalog-meta.generated.ts', import.meta.url), 'utf8').matchAll(/\{ id: '([a-z0-9-]+)',[^}]*\}/g)].filter((m) => !/hidden: true/.test(m[0])).map((m) => m[1]);

try {
  console.log('[arcade-lobby] 첫 화면');
  for (const [name, viewport] of [['PC', { width: 1440, height: 900 }], ['폰', { width: 390, height: 844 }]]) {
    const now = await open('/', { viewport });
    const shown = await now.locator('#picks [data-obj]').evaluateAll((all) => all.map((b) => b.dataset.obj));
    check(`${name}: 통과한 게임만 서 있고, 더 펼 것이 없으면 모든 게임 단추도 없음`, shown.join() === listed.join() && !(await seen(now, '#all')), shown.join());
    await now.context().close();
    const page = await open('/', { viewport, passed: true });
    check(`${name}: 파티게임, 세운 게임, 모든 게임을 한 화면에서 고름`, (await seen(page, '#party')) && (await page.locator('#picks [data-obj]:visible').count()) === 4 && (await seen(page, '#all')) && (await seen(page, '#solo')));
    check(`${name}: 판의 묶음은 아직 안 받음`, !page.got.some((p) => p.endsWith('/arcade-app.js')));
    await page.click('#all');
    const found = new Set();
    let pages = 0;
    for (; pages < 20; pages += 1) {
      for (const id of await page.locator('#gpGrid [data-obj]:visible').evaluateAll((all) => all.map((b) => b.dataset.obj))) found.add(id);
      if (await page.locator('#gpNext').isDisabled()) break;
      await page.click('#gpNext');
    }
    check(`${name}: 쪽을 넘기면 게임 ${meta.length}개가 다 나옴`, meta.every((id) => found.has(id)), meta.filter((id) => !found.has(id)).join(', '));
    const cut = await page.locator('#gpGrid').evaluate((g) => {
      const end = g.getBoundingClientRect().bottom + 1;
      return [...g.children].filter((b) => !b.hidden && b.getBoundingClientRect().bottom > end).length + (document.documentElement.scrollHeight > innerHeight ? 1 : 0);
    });
    check(`${name}: 잘린 칸도 스크롤도 없음 (${pages + 1}쪽)`, cut === 0, String(cut));
    await page.fill('#find', '블랙');
    check(`${name}: 찾기`, (await page.locator('#gpGrid [data-obj]:visible').count()) === 1 && (await seen(page, '#gpGrid [data-obj="blackjack"]')));
    await page.fill('#find', '');
    await page.click('[data-kind="card"]');
    check(`${name}: 갈래`, (await seen(page, '#gpGrid [data-obj="solitaire"]')) && !(await page.locator('#gpGrid [data-obj="gomoku"]').count()));
    await page.click('#gpGrid [data-obj="solitaire"]');
    await page.waitForSelector('#acDetail [data-solo="solitaire"]');
    const box = await page.locator('#acLobby').boundingBox();
    check(`${name}: 상세가 화면 안에 들어옴`, box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height, JSON.stringify(box));
    await page.fill('#name', '욘').catch(() => {});
    await page.click('[data-solo="solitaire"]');
    await page.click('#acIntro');
    await page.waitForFunction(() => window.__arcade?.game === 'solitaire');
    if (await seen(page, '#acMenu')) await page.click('#acMenu');
    await page.click('#acQuit');
    check(`${name}: 나오면 첫 화면. 방금 한 게임이 고를 것에 섬`, (await seen(page, '#party')) && (await seen(page, '#picks [data-obj="solitaire"]')));
    await page.context().close();
  }

  console.log('[arcade-lobby] 링크');
  {
    const board = await open('/?r=crl99');
    check('판의 방 링크 (다섯 글자) 는 그 방에서 기다림', (await board.locator('#acCode').textContent()) === 'CRL99' && !board.got.some((p) => p.endsWith('/app.mjs')));
    const party = await open('/?r=ABC234%EC%97%90%EC%84%9C', { party: true });
    await party.waitForFunction(() => window.arcade);
    check('파티게임 방 링크 (여섯 글자) 는 파티게임으로', (await party.locator('#make').textContent()) === '들어가기' && (await seen(party, '#lead')) && !(await seen(party, '#picks')));
    const page = await open('/gomoku/', { party: true });
    check('게임 장은 그 게임의 상세부터', (await seen(page, '#acDetail [data-solo="gomoku"]')) && (await page.title()) === '오목, 오락실' && !page.got.some((p) => p.endsWith('/app.mjs')));
    await page.click('[data-host="gomoku"]');
    check('거기서 연 방의 링크는 첫 주소로', /^http:\/\/[^/]+\/\?r=[A-Z2-9]{5}$/.test(await page.locator('#acUrl').inputValue()), await page.locator('#acUrl').inputValue());
    await page.click('#acWaitQuit');
    await page.waitForFunction(() => window.arcade);
    check('나오면 첫 화면이 그때 섬', await seen(page, '#party'));
    const en = await open('/en/');
    check('영어 자리', (await en.locator('#picks [data-obj="gomoku"]').textContent()) === 'Gomoku' && (await en.locator('#all').textContent()) === 'All games', await en.locator('#picks').innerText());
    const code = Buffer.from(JSON.stringify({ t: '내 표', e: '🎲', f: [{ key: 'f1', label: '키', kind: 'number' }], i: [1, 2, 3, 4].map((n) => ({ name: `${n}번`, f1: n })) })).toString('base64url');
    const packed = await open(`/higher/#pack=${code}`);
    const got = await packed.evaluate(() => ({ list: JSON.parse(localStorage.getItem('karmolab_packs')), pick: localStorage.getItem('karmolab_pack_pick') }));
    check('들고 온 표가 그 게임이 고를 표로 섬', got.list?.length === 1 && got.list[0].title === '내 표' && got.pick === got.list[0].id, JSON.stringify(got).slice(0, 90));
    for (const p of [board, party, page, en, packed]) await p.context().close();
  }

  console.log('[arcade-lobby] 폴더');
  const chunks = JSON.parse(readFileSync(new URL('../src/widgets/arcade/chunks.generated.json', import.meta.url), 'utf8'));
  const lost = chunks.flatMap((g) => [`apps/karmolab/arcade/games/${g.chunk}.js`, ...(g.d3 ? [`apps/karmolab/arcade/games3d/${g.chunk}.js`] : []), `${g.id}/index.html`]).filter((f) => !existsSync(join(dist, f)));
  check('게임마다 조각과 장이 담김', lost.length === 0, lost.slice(0, 5).join(', '));
  check('부른 파일이 다 있음', missing.length === 0, [...new Set(missing)].slice(0, 8).join(', '));
  const kb = (f) => gzipSync(readFileSync(join(dist, f)), { level: 9 }).length / 1024;
  const front = kb('apps/karmolab/js/arcade-lobby.js') + kb('apps/karmolab/js/i18n/ko/arcade.js');
  check(`첫 화면에 더해진 것 ${front.toFixed(1)}KB (gzip) 가 30KB 안`, front < 30);
  const app = readFileSync(join(dist, 'apps/karmolab/js/arcade-app.js'), 'utf8');
  check(`판의 묶음 ${kb('apps/karmolab/js/arcade-app.js').toFixed(1)}KB 가 64KB 안, P2P 없음`, kb('apps/karmolab/js/arcade-app.js') < 64 && !app.includes('wss://'));
} finally {
  await browser.close();
  server.close();
}
if (fails.length) {
  console.log(`[arcade-lobby] 실패 ${fails.length}건\n  ${fails.join('\n  ')}`);
  process.exit(1);
}
console.log('[arcade-lobby] 통과. 첫 화면 하나에서 전부 고르고, 링크가 제 자리로 감');
