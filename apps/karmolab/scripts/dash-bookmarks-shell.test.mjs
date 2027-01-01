import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { APP_BASE } from './lib/site-base.mjs';
import { untilSettled } from './lib/settle.mjs';

/* 북마크 방을 진짜 셸 안에서 (Edge): 셸 윗줄 숨김과 메뉴 아이콘 하나, 방에서 판정한 수가 홈 칸에 이어짐, 없는 날짜 주소
   로그인은 가짜 토큰, GitHub 은 summary 와 axes 만 주고 쓰기는 201 (dash-history.test.mjs 와 같은 틀) */
const app = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  entryPoints: [join(app, 'src/dash-app.ts')],
  bundle: true, write: false, format: 'iife', platform: 'browser', target: ['es2020'], logLevel: 'silent',
  loader: { '.css': 'text' },
  define: { __KARMOLAB_BUILD__: '"test"', __KARMOLAB_APP_BASE__: JSON.stringify(APP_BASE), __KARMOLAB_COMMIT__: '"test"', __KARMOLAB_GOOGLE_CLIENT_ID__: '""' },
});
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/apps/karmolab/js/dash-app.js') { res.setHeader('content-type', TYPES['.js']); res.end(bundle.outputFiles[0].text); return; }
  const rel = url.pathname === '/' || url.pathname.endsWith('/dash/index.html') ? 'dash/index.html' : normalize(url.pathname.replace(/^\/apps\/karmolab\//, '')).replace(/^(\.\.[\\/])+/, '');
  try {
    const body = await readFile(join(app, rel));
    res.setHeader('content-type', TYPES[extname(rel)] || 'application/octet-stream');
    res.end(body);
  } catch { res.statusCode = 404; res.end(''); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}/apps/karmolab/dash/index.html`;
const browser = await chromium.launch({ ...(process.platform === 'win32' ? { channel: 'msedge' } : {}), headless: true });
test.after(async () => { await browser.close(); server.close(); });

const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const item = (id, over) => ({ id, src: 'x', url: 'https://x.com/a/status/' + id.replace(/\D/g, ''), label: id, recordedAt: today, addedAt: today, axes: { intent: [], status: 'unsorted' }, ...over });
const summary = { schema: 'bookmarks/1', generatedAt: new Date().toISOString(), data: { items: [
  item('x1', { addedAt: '2026-08-28', pending: 'visual' }), item('x2', { addedAt: '2026-08-28', pending: 'visual' }),
  item('x3', {}),
  item('kg1', { src: 'kakao-group', subhead: '사람이 공유', url: 'https://example.com/kg1' }),
  item('kg2', { src: 'kakao-group', subhead: '사람이 공유', url: 'https://example.com/kg2', axes: { intent: ['learn'], status: 'tagged' } }),
] } };
const axes = { axes: [{ key: 'priority', label: '우선순위', cap: { now: 8 }, values: [{ key: 'now', label: '지금' }, { key: 'soon', label: '곧' }, { key: 'someday', label: '언젠가' }] }] };
const cardIndex = { cards: [{ p: 'projects/a/plan.md', t: '문서 카드', d: ['덱'], a: today, s: '첫머리만' }] };
const TOKEN = JSON.stringify({ token: 'fixture', expiresAt: null, refresh: null, refreshExpiresAt: null });

/* news 를 주면 두 번째부터 그 자료를, gate 가 풀린 뒤에 */
async function open(t, { hash = '', width = 1440, height = 900, data = summary, news = null } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  t.after(() => context.close());
  await context.addInitScript((v) => { try { if (!localStorage.getItem('karmolab.mydash.gh')) localStorage.setItem('karmolab.mydash.gh', v); } catch { /* 시험 밖 */ } }, TOKEN);
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('http://127.0.0.1')) return route.continue();
    const api = new URL(u);
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (api.hostname === 'api.github.com') {
      if (route.request().method() === 'PUT') return json(201, { content: {} });
      if (api.pathname.endsWith('/contents/data/bookmarks/summary.json')) { if (!news?.on) return json(200, data); return void news.gate.then(() => json(200, news.data)); }
      if (api.pathname.endsWith('/contents/data/bookmarks/axes.json')) return json(200, axes);
      if (api.pathname.endsWith('/contents/data/cards/index.json')) return json(200, cardIndex);
      if (api.pathname.endsWith('/contents/cards')) return json(200, [{ name: 'decks', path: 'cards/decks', type: 'dir' }]);
      if (api.pathname.endsWith('/contents/cards/decks')) return json(200, [{ name: 'a.md', path: 'cards/decks/a.md', type: 'file' }]);
      if (api.pathname.endsWith('/contents/cards/decks/a.md')) return route.fulfill({ status: 200, contentType: 'text/plain', headers: cors, body: '---\ntitle: 덱\n---\n## ' + today + '\n- 한 줄이 한 장 ^aaaa1\n  AI 해석\n' });
      if (api.pathname.endsWith('/contents/projects/a/plan.md')) return route.fulfill({ status: 200, contentType: 'text/plain', headers: cors, body: '# 문서 카드\n\n원본에만 있는 문장.\n' });
      return json(404, { message: 'Not Found' });
    }
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + hash);
  await page.waitForSelector('.myd-item.on', { state: 'attached' });
  return { page, errors };
}
const homeCount = (page) => page.locator('.mydh-cell[data-item="bookmarks"] .mydh-n').textContent();

test('북마크 방에서는 셸의 윗줄과 셸 메뉴 버튼이 숨고 메뉴 아이콘은 방의 것 하나', async (t) => {
  const { page, errors } = await open(t, { hash: '#bookmarks' });
  await page.waitForSelector('.bm-card');
  assert.equal(await page.locator('.myd-head').isVisible(), false);
  assert.equal(await page.locator('.myd-menu').isVisible(), false);
  assert.equal(await page.locator('.bm-mbtn').isVisible(), true);
  const visibleMenus = await page.evaluate(() => [...document.querySelectorAll('.myd-menu, .bm-mbtn')].filter((b) => b.getBoundingClientRect().width > 0 && getComputedStyle(b).display !== 'none').length);
  assert.equal(visibleMenus, 1);
  assert.deepEqual(errors, []);
});

test('다른 방에서는 셸 윗줄이 그대로', async (t) => {
  const { page } = await open(t, { hash: '#planner' });
  assert.equal(await page.locator('.myd-head').count(), 1);
  assert.notEqual(await page.locator('.myd-head').evaluate((el) => getComputedStyle(el).display), 'none');
});

test('홈 북마크 칸의 수는 오늘 내가 담은 링크 수 (단체방 제외)', async (t) => {
  const { page } = await open(t, { width: 390 });
  await page.waitForFunction(() => document.querySelector('.mydh-cell[data-item="bookmarks"] .mydh-n')?.textContent === '1');
});

test('없는 날짜 주소는 방을 죽이지 않고 날짜 없는 방으로', async (t) => {
  const direct = await open(t, { hash: '#bookmarks/2026-13-45' });
  await direct.page.waitForSelector('.bm-card');
  assert.equal(await direct.page.evaluate(() => location.hash), '#bookmarks');
  assert.equal(await direct.page.locator('text=Invalid time value').count(), 0);
  assert.deepEqual(direct.errors, []);
  const alias = await open(t, { hash: '#kakao-daily/2026-13-45' });
  await alias.page.waitForSelector('.bm-card');
  assert.equal(await alias.page.evaluate(() => location.hash), '#bookmarks');
  assert.equal(await alias.page.locator('text=Invalid time value').count(), 0);
  assert.deepEqual(alias.errors, []);
});

test('문서 카드 주소로 들어오면 목록이 아니라 그 카드의 본문 (PC, 폰)', async (t) => {
  for (const width of [1440, 390]) {
    const { page, errors } = await open(t, { hash: '#bookmarks//i%3Acard%3Aprojects%2Fa%2Fplan.md', width });
    const body = page.locator('.bm-doc .ProseMirror').getByText('원본에만 있는 문장');
    await body.waitFor({ timeout: 8000 });
    await page.reload();
    await body.waitFor({ timeout: 8000 });
    assert.deepEqual(errors, []);
  }
});

test('덱 파일의 카드가 진짜 셸에서 뜨고, 카드에서 누른 OK 가 이벤트로 나감', async (t) => {
  const { page, errors } = await open(t, { hash: '#bookmarks' });
  const card = page.locator('.bm-card[data-id="card:aaaa1"]');
  await card.waitFor();
  const [put] = await Promise.all([page.waitForRequest((r) => r.method() === 'PUT'), card.locator('[data-j="like"]').click()]);
  assert.match(put.url(), /\/contents\/bookmarks\/events\/\d{4}-\d{2}\/\d+-[0-9a-f]{6}-[0-9a-f]{4}\.json$/);
  const ev = JSON.parse(Buffer.from(put.postDataJSON().content, 'base64').toString('utf8'));
  assert.deepEqual([ev.type, ev.target, ev.verdict, ev.seen], ['verdict', 'card:aaaa1', 'ok', '한 줄이 한 장']);
  assert.deepEqual(errors, []);
});

/* ── 뒤에서 온 새 자료는 저절로 (사용자 2026-12-31 "바로 갱신을 그냥 시켜주면 안되나") ── */
const many = (n, over = {}) => ({ ...summary, ...over, data: { items: Array.from({ length: n }, (_, i) => item('n' + String(900 - i), { src: 'edge', url: 'https://example.com/' + i, label: '글 ' + (900 - i), note: '' })) } });
/** 옛 자료로 한 번 열어 기기에 남긴 뒤, 다시 열어 옛것을 보는 동안 새것이 오게 */
async function late(t, hash, then) {
  let go; const news = { on: false, data: null, gate: new Promise((ok) => { go = ok; }) };
  const got = await open(t, { hash, data: many(60), news });
  await got.page.waitForSelector('.bm-card');
  news.data = then; news.on = true;
  await got.page.reload();
  await got.page.waitForSelector('.bm-card');
  return { ...got, go };
}
const grown = () => { const next = many(60); next.data.items.unshift(item('fresh1', { src: 'edge', url: 'https://example.com/new', label: '새로 온 글' })); return next; };
const spot = (page, id) => page.locator(`.bm-card[data-id="${id}"]`).evaluate((el) => Math.round(el.getBoundingClientRect().top));

test('새 자료가 오면 묻지 않고 카드가 늘고, 보던 자리와 고른 카드, 연 상세, 누른 판정이 그대로', async (t) => {
  const { page, errors, go } = await late(t, '#bookmarks', grown());
  await page.locator('.bm-card [data-open]').nth(20).click();
  await page.locator('.bm-jbig [data-j="like"]').click();
  const cur = await page.locator('.bm-card.is-sel').getAttribute('data-id');
  const before = await untilSettled(page, () => spot(page, cur));
  const top = await page.locator('.bm-scroll').evaluate((el) => el.scrollTop);
  assert.ok(top > 0);
  go();
  await page.waitForFunction(() => / 62건/.test(document.querySelector('.bm-pos')?.textContent || ''));
  assert.equal(await page.locator('.bm-card.is-sel').getAttribute('data-id'), cur);
  assert.ok(Math.abs((await spot(page, cur)) - before) <= 2, '보던 카드가 화면의 같은 자리');
  assert.equal(await page.locator('.bm-detail').isVisible(), true);
  assert.equal(await page.locator('.bm-jbig [data-j="like"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('text=새 판 있음').count(), 0);
  assert.deepEqual(errors, []);
});

test('메모를 쓰는 중에는 새 자료를 안 끼우고, 글이 남은 채 손을 뗀 뒤 저절로 반영', async (t) => {
  const { page, errors, go } = await late(t, '#bookmarks', grown());
  await page.locator('.bm-card [data-open]').nth(1).click();
  const memo = page.locator('.bm-doc .ProseMirror');
  await memo.click();
  await page.keyboard.type('쓰는 중인 메모');
  go();
  // 재움-의도: 기다려도 안 바뀌는 것을 봄. 새 자료는 이미 왔고 쓰는 중 유예 1.5초보다 길게
  await page.waitForTimeout(2600);
  assert.match(await page.locator('.bm-pos').textContent(), / 61건/, '아직 안 끼움');
  await page.keyboard.type(' 이어서');
  assert.match(await memo.textContent(), /쓰는 중인 메모 이어서/);
  await page.locator('.bm-dttl').click();
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForFunction(() => / 62건/.test(document.querySelector('.bm-pos')?.textContent || ''));
  assert.match(await memo.textContent(), /쓰는 중인 메모 이어서/);
  assert.deepEqual(errors, []);
});

test('검색어와 거름을 켠 채 새 자료가 오면 조건은 그대로, 맞는 것만 늘어남', async (t) => {
  const { page, errors, go } = await late(t, '#bookmarks', grown());
  await page.locator('#bm-q').fill('새로 온');
  await page.waitForFunction(() => !document.querySelector('.bm-card'));
  go();
  await page.waitForSelector('.bm-card[data-id="fresh1"]');
  assert.equal(await page.locator('.bm-card').count(), 1);
  assert.equal(await page.locator('#bm-q').inputValue(), '새로 온');
  assert.deepEqual(errors, []);
});

test('태그 칩은 누를 때마다 이것만, 제외, 해제로 돌고 제외는 다시 열어도 남음', async (t) => {
  const data = { ...summary, data: { items: [
    item('x1', { axes: { intent: [], topic: ['NSFW'], status: 'unsorted' } }),
    item('x2', { axes: { intent: [], topic: ['개발'], status: 'unsorted' } }),
    item('x3', {}),
  ] } };
  const { page } = await open(t, { hash: '#bookmarks', data });
  const ids = () => page.locator('.bm-card').evaluateAll((list) => list.map((c) => c.dataset.id).sort().join());
  await page.locator('.bm-card').first().waitFor();
  const chip = page.locator('[data-chip="t:topic:NSFW"]');
  await page.locator('#bm-q').click();
  await chip.click();
  assert.equal(await ids(), 'x1');
  await chip.click();
  assert.equal(await ids(), 'card:aaaa1,x2,x3');
  assert.equal(await chip.getAttribute('data-out'), '');
  assert.equal(await page.locator('.bm-on').innerText(), 'NSFW 제외\n×');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.reload();
  await page.locator('.bm-card').first().waitFor();
  assert.equal(await ids(), 'card:aaaa1,x2,x3');
  await page.locator('.bm-on').click();
  assert.equal(await ids(), 'card:aaaa1,x1,x2,x3');
});

test('NSFW 태그가 달린 카드는 NSFW 덱에 들고, 덱에서 빼면 태그도 빠짐', async (t) => {
  const data = { ...summary, data: { items: [item('x1', { axes: { intent: [], topic: ['NSFW'], status: 'unsorted' } }), item('x2', {})] } };
  const nsfwAxes = { key: 'topic', label: '태그', values: [{ key: 'NSFW', label: 'NSFW' }] };
  axes.axes.push(nsfwAxes);
  t.after(() => { axes.axes.splice(axes.axes.indexOf(nsfwAxes), 1); });
  const { page } = await open(t, { hash: '#bookmarks', data });
  const deck = page.locator('.bm-side [data-nav="NSFW"]');
  await deck.click();
  assert.deepEqual(await page.locator('.bm-card').evaluateAll((list) => list.map((c) => c.dataset.id)), ['x1']);
  await page.locator('.bm-card [data-open]').first().click();
  await page.locator('[data-tag="deck"][data-value="NSFW"]').click();
  assert.equal(await page.locator('[data-tag="topic"][data-value="NSFW"]').getAttribute('aria-pressed'), 'false');
  await page.locator('[data-tag="topic"][data-value="NSFW"]').click();
  assert.equal(await page.locator('[data-tag="deck"][data-value="NSFW"]').getAttribute('aria-pressed'), 'true');
});
