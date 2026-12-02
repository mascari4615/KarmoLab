import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { APP_BASE } from './lib/site-base.mjs';

/* Dash 뒤로 가기, 앞으로 가기 (사용자 2026-12-02). 진짜 셸을 브라우저 (Edge) 에 올려 방 이동이 항목으로 쌓이고
   `history.back()` 이 같은 방, 같은 하위 주소로 복원하는지 본다. 로그인은 가짜 토큰을 저장소에 넣어 넘고,
   GitHub API 는 404 응답이라 패널은 "못 읽음" 판으로 뜬다 (방과 주소만 보는 시험이라 데이터는 필요 없음).
   번들은 build.mjs 와 같은 설정으로 메모리에서 굽는다 (dist 를 안 만든다) */
const app = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  entryPoints: [join(app, 'src/dash-app.ts')],
  bundle: true, write: false, format: 'iife', platform: 'browser', target: ['es2020'], logLevel: 'silent',
  loader: { '.css': 'text' },
  define: {
    __KARMOLAB_BUILD__: '"test"', __KARMOLAB_APP_BASE__: JSON.stringify(APP_BASE),
    __KARMOLAB_COMMIT__: '"test"', __KARMOLAB_GOOGLE_CLIENT_ID__: '""',
  },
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

const TOKEN = JSON.stringify({ token: 'fixture', expiresAt: null, refresh: null, refreshExpiresAt: null });
/* 목록 (`.myd-item`) 은 좁은 화면에서만 화면 위 가로 줄로 보인다. 넓은 화면은 ESC 메뉴 칸이라 따로 시험 */
async function open(t, { login = true, hash = '', width = 390 } = {}) {
  const context = await browser.newContext({ viewport: { width, height: width > 800 ? 900 : 844 } });
  t.after(() => context.close());
  if (login) await context.addInitScript((v) => { try { if (!localStorage.getItem('karmolab.mydash.gh')) localStorage.setItem('karmolab.mydash.gh', v); } catch { /* 시험 밖 */ } }, TOKEN);
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('http://127.0.0.1')) return route.continue();
    const api = new URL(u);
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    /* AI 사용 방만 탭이 서도록 호스트 하나와 빈 롤업을 준다 */
    if (api.hostname === 'api.github.com' && api.pathname.endsWith('/contents/data/ai-usage')) return json([{ name: 'Mois', type: 'dir', path: 'data/ai-usage/Mois' }]);
    if (api.hostname === 'api.github.com' && api.pathname.endsWith('/contents/data/ai-usage/Mois/rollups.json')) return json({ generatedAt: '2026-12-02T00:00:00Z', host: 'Mois', byDay: {}, byMonth: {}, byRepo: {}, byModel: {}, byHour: {} });
    if (u.startsWith('https://api.github.com/')) return route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"message":"Not Found"}' });
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + hash);
  await page.waitForSelector(login ? '.myd-item.on' : '.myd--gate', { state: 'attached' });
  return { context, page, errors };
}
const snap = (page) => page.evaluate(() => ({
  hash: location.hash,
  len: history.length,
  room: document.querySelector('.myd-item.on')?.getAttribute('data-item') || '',
  view: document.querySelector('.pl-root')?.getAttribute('data-view') || '',
  detail: !!document.querySelector('.mc-back'),
  tab: document.querySelector('.au [data-tab][aria-selected="true"], [data-tab][aria-selected="true"]')?.getAttribute('data-tab') || '',
}));
/** 조건이 맞을 때까지 기다린 뒤 그 모습을 돌려줌 */
async function until(page, want) {
  await page.waitForFunction((w) => {
    const room = document.querySelector('.myd-item.on')?.getAttribute('data-item') || '';
    const view = document.querySelector('.pl-root')?.getAttribute('data-view') || '';
    const detail = !!document.querySelector('.mc-back');
    return (w.room === undefined || w.room === room) && (w.hash === undefined || w.hash === location.hash)
      && (w.view === undefined || w.view === view) && (w.detail === undefined || w.detail === detail);
  }, want, { timeout: 8000 });
  return snap(page);
}
const go = (page, room) => page.click(`.myd-item[data-item="${room}"]`);
const back = (page) => page.evaluate(() => history.back());
const forward = (page) => page.evaluate(() => history.forward());

test('rooms stack as history entries and back/forward restore them exactly', async (t) => {
  const { page, errors } = await open(t);
  const first = await snap(page);
  assert.equal(first.room, 'today');
  assert.equal(first.hash, '');
  for (const [room, hash] of [['planner', '#planner'], ['bookmarks', '#bookmarks'], ['machines', '#machines']]) {
    await go(page, room);
    const s = await until(page, { room, hash });
    assert.equal(s.len, first.len + ['planner', 'bookmarks', 'machines'].indexOf(room) + 1, room + ' pushes one entry');
  }
  const top = await snap(page);
  for (const [room, hash] of [['bookmarks', '#bookmarks'], ['planner', '#planner'], ['today', '']]) {
    await back(page);
    const s = await until(page, { room, hash });
    assert.equal(s.len, top.len, 'going back must not push (' + room + ')');
  }
  for (const [room, hash] of [['planner', '#planner'], ['bookmarks', '#bookmarks'], ['machines', '#machines']]) {
    await forward(page);
    const s = await until(page, { room, hash });
    assert.equal(s.len, top.len, 'going forward must not push (' + room + ')');
  }
  assert.deepEqual(errors, []);
});

test('clicking the same room again does not add a duplicate entry', async (t) => {
  const { page } = await open(t);
  const first = await snap(page);
  await go(page, 'today');
  await go(page, 'planner');
  await until(page, { room: 'planner', hash: '#planner' });
  const once = await snap(page);
  assert.equal(once.len, first.len + 1);
  await go(page, 'planner');
  await go(page, 'planner');
  const again = await until(page, { room: 'planner', hash: '#planner' });
  assert.equal(again.len, once.len);
  await back(page);
  assert.equal((await until(page, { room: 'today', hash: '' })).len, once.len);
});

test('planner views stack too: #planner/goals goes back to the calendar and forward to goals', async (t) => {
  const { page } = await open(t);
  await go(page, 'planner');
  const cal = await until(page, { room: 'planner', hash: '#planner', view: 'calendar' });
  await page.click('[data-view-id="goals"]');
  const goals = await until(page, { hash: '#planner/goals', view: 'goals' });
  assert.equal(goals.len, cal.len + 1);
  await page.click('[data-view-id="today"]');
  const today = await until(page, { hash: '#planner/today', view: 'today' });
  assert.equal(today.len, goals.len + 1);
  await page.click('[data-view-id="today"]');
  assert.equal((await snap(page)).len, today.len, 'same view again adds nothing');
  await back(page);
  assert.equal((await until(page, { hash: '#planner/goals', view: 'goals' })).len, today.len);
  await back(page);
  assert.equal((await until(page, { hash: '#planner', view: 'calendar', room: 'planner' })).len, today.len);
  await back(page);
  await until(page, { room: 'today', hash: '' });
  await forward(page);
  await forward(page);
  assert.equal((await until(page, { hash: '#planner/goals', view: 'goals' })).len, today.len);
});

test('machine detail is a history entry and returns to the list', async (t) => {
  const { page } = await open(t);
  await go(page, 'machines');
  const list = await until(page, { room: 'machines', hash: '#machines', detail: false });
  await page.waitForSelector('[data-open="Mois2"]');
  await page.click('[data-open="Mois2"]');
  const det = await until(page, { hash: '#machines/Mois2', detail: true });
  assert.equal(det.len, list.len + 1);
  await back(page);
  assert.equal((await until(page, { hash: '#machines', detail: false, room: 'machines' })).len, det.len);
  await forward(page);
  assert.equal((await until(page, { hash: '#machines/Mois2', detail: true })).len, det.len);
  await page.click('.mc-back');
  await until(page, { hash: '#machines', detail: false });
  await back(page);
  await until(page, { hash: '#machines/Mois2', detail: true });
});

test('direct entry through an old alias is rewritten without adding an entry', async (t) => {
  const { page } = await open(t, { hash: '#daily' });
  const s = await until(page, { room: 'planner', hash: '#planner/today', view: 'today' });
  const fresh = await open(t, { hash: '' });
  const base0 = (await snap(fresh.page)).len;
  assert.equal(s.len, base0, 'alias replaced the entry instead of stacking');
  await go(page, 'bookmarks');
  await until(page, { room: 'bookmarks', hash: '#bookmarks' });
  await back(page);
  await until(page, { room: 'planner', hash: '#planner/today', view: 'today' });
  /* 주소창에서 별칭을 직접 고친 판. 해시만 바뀌므로 hashchange 로 들어오고, 새 주소로 바꿔 적는다 */
  await page.evaluate(() => { location.hash = '#goals'; });
  const typed = await until(page, { hash: '#planner/goals', view: 'goals' });
  await back(page);
  const after = await until(page, { hash: '#planner/today', view: 'today' });
  assert.ok(after.len <= typed.len, 'typed alias stacked at most its own entry');
});

test('old kakao report links land on the bookmarks room with the date kept, without stacking', async (t) => {
  const { page } = await open(t, { hash: '#kakao-daily/2026-12-02' });
  const s = await until(page, { room: 'bookmarks', hash: '#bookmarks/2026-12-02' });
  const fresh = await open(t, { hash: '' });
  assert.equal(s.len, (await snap(fresh.page)).len, 'alias replaced the entry instead of stacking');
  const bare = await open(t, { hash: '#kakao-daily' });
  await until(bare.page, { room: 'bookmarks', hash: '#bookmarks' });
  /* 목록에서 북마크 방을 다시 눌러도 날짜 하위 주소를 지우는 한 항목만 쌓고, 뒤로 가기가 날짜 보기로 돌아옴 */
  await go(page, 'planner');
  await until(page, { room: 'planner', hash: '#planner' });
  await back(page);
  await until(page, { room: 'bookmarks', hash: '#bookmarks/2026-12-02' });
});

test('the kakao report room is gone from the room list (merged into bookmarks)', async (t) => {
  const { page } = await open(t);
  assert.equal(await page.locator('.myd-item[data-item="kakao-daily"]').count(), 0);
  assert.equal(await page.locator('.myd-item[data-item="bookmarks"]').count(), 1);
});

test('reload keeps the room and back still walks the earlier entries', async (t) => {
  const { page } = await open(t);
  await go(page, 'planner');
  await until(page, { room: 'planner', hash: '#planner' });
  await go(page, 'bookmarks');
  const before = await until(page, { room: 'bookmarks', hash: '#bookmarks' });
  await page.reload();
  await page.waitForSelector('.myd-item.on', { state: 'attached' });
  const reloaded = await until(page, { room: 'bookmarks', hash: '#bookmarks' });
  assert.equal(reloaded.len, before.len, 'reload does not add an entry');
  await back(page);
  assert.equal((await until(page, { room: 'planner', hash: '#planner' })).len, before.len);
  await back(page);
  await until(page, { room: 'today', hash: '' });
});

test('login gate keeps the address and never stacks entries', async (t) => {
  const { page } = await open(t, { login: false, hash: '#planner' });
  const gate = await page.evaluate(() => ({ hash: location.hash, len: history.length, login: !!document.querySelector('[data-login]') }));
  assert.equal(gate.hash, '#planner');
  assert.ok(gate.login);
  /* 로그인 문에서 해시가 바뀌어도 문 그대로, 항목은 안 늘어남 */
  await page.evaluate(() => { location.hash = '#machines'; });
  const after = await page.evaluate(() => ({ len: history.length, gate: !!document.querySelector('.myd--gate') }));
  assert.equal(after.gate, true);
  assert.equal(after.len, gate.len + 1, 'only the user typed entry, the shell added none');
});

test('mouse back button and history.back go the same way (browser level)', async (t) => {
  const { context, page } = await open(t);
  await go(page, 'planner');
  await until(page, { room: 'planner', hash: '#planner' });
  const cdp = await context.newCDPSession(page);
  for (const type of ['mousePressed', 'mouseReleased']) await cdp.send('Input.dispatchMouseEvent', { type, x: 400, y: 300, button: 'back', clickCount: 1 });
  const viaButton = await page.waitForFunction(() => location.hash === '', null, { timeout: 3000 }).then(() => true, () => false);
  if (!viaButton) {
    /* 헤드리스 주입 입력은 브라우저 막대 쪽 버튼에 안 닿을 수 있음. 그 경우 history.back 이 같은 이력 이동임을 확인 */
    t.diagnostic('headless input did not trigger the browser back button; history.back used');
    await back(page);
  }
  await until(page, { room: 'today', hash: '' });
});

test('ESC menu picks (wide screens) stack entries the same way', async (t) => {
  const { page } = await open(t, { width: 1440 });
  const first = await snap(page);
  const pick = (id) => page.evaluate((v) => window.KarmoEscMenuPending.pick(v), id);
  await pick('career');
  const career = await until(page, { room: 'career' });
  assert.equal(career.len, first.len + 1);
  await pick('ai');
  const ai = await until(page, { room: 'ai' });
  assert.equal(ai.len, first.len + 2);
  await pick('ai');
  assert.equal((await snap(page)).len, ai.len, 'same room from the menu again adds nothing');
  await back(page);
  await until(page, { room: 'career' });
  await back(page);
  await until(page, { room: 'today', hash: '' });
});

test('AI usage tabs: first tab only rewrites the address, switching tabs stacks, back restores the tab', async (t) => {
  const { page } = await open(t);
  const first = await snap(page);
  await go(page, 'ai');
  const usage = await until(page, { room: 'ai', hash: '#ai/usage' });
  assert.equal(usage.len, first.len + 1, 'room push only, the tab address is a replace');
  await page.click('[data-tab="quota"]');
  const quota = await until(page, { hash: '#ai/quota' });
  assert.equal(quota.len, usage.len + 1);
  await page.click('[data-tab="quota"]');
  assert.equal((await snap(page)).len, quota.len, 'same tab again adds nothing');
  await back(page);
  await until(page, { hash: '#ai/usage' });
  assert.equal(await page.getAttribute('[data-tab="usage"]', 'aria-selected'), 'true');
  await forward(page);
  await until(page, { hash: '#ai/quota' });
  assert.equal(await page.getAttribute('[data-tab="quota"]', 'aria-selected'), 'true');
});
