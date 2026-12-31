import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { APP_BASE } from './lib/site-base.mjs';
import { untilRead } from './lib/settle.mjs';

/* 그림일지 방과 홈 큰 칸을 진짜 셸 안에서. 로그인은 가짜 토큰, GitHub 은 지어낸 기록만 줌
   셈만 보는 시험은 dash-journal.test.mjs */
const app = fileURLToPath(new URL('../', import.meta.url));
const bundles = Object.fromEntries((await Promise.all(['dash-app', 'dash-journal'].map(async (name) => [name, (await build({
  entryPoints: [join(app, 'src', name + '.ts')], bundle: true, write: false, format: 'iife', platform: 'browser', target: ['es2020'], logLevel: 'silent', loader: { '.css': 'text' },
  define: { __KARMOLAB_BUILD__: '"test"', __KARMOLAB_APP_BASE__: JSON.stringify(APP_BASE), __KARMOLAB_COMMIT__: '"test"', __KARMOLAB_GOOGLE_CLIENT_ID__: '""' },
})).outputFiles[0].text]))));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const made = /^\/apps\/karmolab\/js\/([a-z-]+)\.js$/.exec(url.pathname);
  const words = /^\/apps\/karmolab\/js\/i18n\/(ko)\/([a-z-]+)\.js$/.exec(url.pathname);
  if (words) { const text = await readFile(join(app, 'i18n', words[1], words[2] + '.json'), 'utf8').catch(() => '{}'); res.setHeader('content-type', TYPES['.js']); res.end(`((window.__KARMO_I18N ||= {}).${words[1]} ||= {})['${words[2]}'] = ${text};`); return; }
  if (made && bundles[made[1]]) { res.setHeader('content-type', TYPES['.js']); res.end(bundles[made[1]]); return; }
  const rel = url.pathname === '/' || url.pathname.endsWith('/dash/index.html') ? 'dash/index.html' : normalize(url.pathname.replace(/^\/apps\/karmolab\//, '')).replace(/^(\.\.[\\/])+/, '');
  try { const body = await readFile(join(app, rel)); res.setHeader('content-type', TYPES[extname(rel)] || 'application/octet-stream'); res.end(body); } catch { res.statusCode = 404; res.end(''); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}/apps/karmolab/dash/index.html`;
const browser = await chromium.launch({ ...(process.platform === 'win32' ? { channel: 'msedge' } : {}), headless: true });
test.after(async () => { await browser.close(); server.close(); });

/* ── 지어낸 기록. 오늘은 2030-05-20 ── */
const NOW = '2030-05-20T03:00:00Z';
const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const days = [...Array.from({ length: 30 }, (_, i) => plus('2028-05-01', i * 2)), ...Array.from({ length: 60 }, (_, i) => plus('2029-04-01', i)), ...Array.from({ length: 50 }, (_, i) => plus('2030-03-31', i))];
const rec = (d, i) => ({ d, k: ['big', 'low', 'cap', 'bar', 'num'][i % 5], t: i % 5 === 3 ? ['작은 말', '우산 두고 옴'] : ['우산 ' + i + '번째', '두고 옴'], ...(i % 5 === 4 ? { n: String(i) } : {}), w: 1 + (i % 5), x: d + ' 에는 우산을 두고 왔다.' });
const recs = days.map(rec);
const years = [2028, 2029, 2030].map((y) => {
  const mine = recs.filter((r) => r.d.startsWith(String(y))); const months = [...new Set(mine.map((r) => r.d.slice(0, 7)))];
  return { doc: { year: y, x: y + '년은 우산의 해.', months: months.map((m) => ({ m, x: m + ' 은 비가 잦았다.', best: [] })), days: mine }, raw: Object.fromEntries(mine.map((r) => [r.d, { diary: ['비가 왔다', '고양이가 신발을 물어 갔다', r.d === '2029-05-10' ? '수박을 통째로 먹음' : '집에 옴'], chat: [['21:10', '자야지']] }])) };
});
const index = { v: 1, years: years.map(({ doc }) => ({ y: doc.year, x: doc.x, days: doc.days.map((r) => r.d.slice(5).replace('-', '')).join(' '), w: doc.days.map((r) => r.w).join(''), months: doc.months })), cast: null, covers: null, ahead: [['2030-06-10', '우산 사기']], sets: [{ id: 'umbrella', name: '우산', x: '두고 온 우산들.', k: 'big', t: ['우산'], count: 2, items: [['2028-05-01', '우산을 두고 옴'], ['2030-04-02', '우산을 또 두고 옴']] }] };
const FILES = { 'index.json': index, ...Object.fromEntries(years.flatMap(({ doc, raw }) => [[doc.year + '.json', doc], ['raw/' + doc.year + '.json', raw]])) };
const TOKEN = JSON.stringify({ token: 'fixture', expiresAt: null, refresh: null, refreshExpiresAt: null });

/* fail 은 그 글자가 든 주소에 준 상태, late 는 그만큼 늦게. 시험 도중에 바꿔도 됨. put 은 쓰기 응답 */
async function open(t, { hash = '', width = 1440, height = 900, touch = false, files = FILES, events = [], fail = {}, late = {}, put = { status: 201, wait: 0 }, random } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  t.after(() => context.close());
  await context.addInitScript((v) => { try { if (!localStorage.getItem('karmolab.mydash.gh')) localStorage.setItem('karmolab.mydash.gh', v); } catch { /* 시험 밖 */ } }, TOKEN);
  if (random !== undefined) await context.addInitScript((v) => { Math.random = () => v; }, random);
  const writes = [];
  await context.route('**/*', async (route) => {
    const q = route.request(); const u = q.url();
    if (u.startsWith('http://127.0.0.1')) return route.continue();
    const api = new URL(u); const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (api.hostname !== 'api.github.com') return route.abort();
    // 재움-의도: 늦게 답하는 서버 흉내
    const slow = Object.keys(late).find((k) => api.pathname.includes(k)); if (slow) await new Promise((ok) => setTimeout(ok, late[slow]));
    const bad = Object.keys(fail).find((k) => api.pathname.includes(k)); if (bad && q.method() === 'GET') return json(fail[bad], { message: 'no' });
    // 재움-의도: 저장이 늦게 끝나는 서버 흉내
    if (q.method() === 'PUT') { if (put.wait) await new Promise((ok) => setTimeout(ok, put.wait)); if (put.status !== 201) return json(put.status, { message: 'no' }); const body = q.postDataJSON(); writes.push({ path: decodeURIComponent(api.pathname.split('/contents/')[1]), branch: body.branch, value: JSON.parse(Buffer.from(body.content, 'base64').toString('utf8')) }); return json(201, { content: {} }); }
    if (api.pathname.endsWith('/git/trees/karmolab-dashboard')) return json(200, { tree: events.map((e) => ({ path: e.path, type: 'blob', size: 1 })) });
    const event = events.find((e) => api.pathname.endsWith('/contents/' + e.path)); if (event) return json(200, event.value);
    const name = api.pathname.split('/contents/data/journal/')[1]; if (name && files[name]) return json(200, files[name]);
    return json(404, { message: 'Not Found' });
  });
  const page = await context.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto(base + hash);
  await page.waitForSelector('.myd-item.on', { state: 'attached' });
  return { page, errors, writes };
}
const at = (page) => page.evaluate(() => location.hash);
const at2 = (page, hash) => page.waitForFunction((h) => location.hash === h, hash);

test('벽에 모든 날이 한 칸씩 있고, 어제와 지난 해들의 오늘이 맨 앞', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal' });
  await page.waitForSelector('.jr-tb canvas');
  assert.equal(await page.locator('.jr-tb').getAttribute('data-d'), '2030-05-19');
  assert.equal(await page.locator('.jr-tb > b').textContent(), '어제');
  assert.deepEqual(await page.locator('.jr-tq').evaluateAll((e) => e.map((v) => v.querySelector('b').textContent)), ['1년 전 오늘', '2년 전 5.21 일', '1년 전 5.21 월', '2년 전 5.19 금']);
  assert.deepEqual(await page.evaluate((all) => { const seen = new Set([...document.querySelectorAll('.jr-wall [data-d]')].map((e) => e.dataset.d)); return all.filter((d) => !seen.has(d)); }, days), []);
  assert.equal(await page.locator('.myd-head').isVisible(), false);
  assert.deepEqual(errors, []);
});

test('뒤로 가기는 보던 자리로, 앞으로 가기는 다시 그날로', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal' });
  await page.waitForSelector('.jr-t1');
  await page.evaluate(() => { document.querySelector('.jr-scroll').scrollTop = 1200; });
  const day = await page.evaluate(() => { const r = document.querySelector('.jr-stage').getBoundingClientRect(); const e = [...document.querySelectorAll('.jr-t1')].find((v) => v.getBoundingClientRect().top > r.top + 60); e.click(); return e.dataset.d; });
  await at2(page, '#journal/' + day);
  await page.keyboard.press('ArrowLeft');
  await at2(page, '#journal/' + days[days.indexOf(day) - 1]);
  await page.click('[data-z="month"]'); await page.waitForFunction(() => /^#journal\/\d{4}-\d{2}$/.test(location.hash));
  for (let i = 0; i < 3; i++) { const was = await at(page); await page.goBack(); await page.waitForFunction((h) => location.hash !== h, was); }
  assert.equal(await at(page), '#journal');
  await page.waitForFunction(() => document.querySelector('.jr-scroll')?.scrollTop === 1200);
  await page.goForward(); await at2(page, '#journal/' + day);
  assert.deepEqual(errors, []);
});

test('하루 화면은 그날 이야기와 원문. 색칠은 고른 말에만', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal/2029-05-10' });
  await page.waitForSelector('.jr-raw .jr-g');
  assert.equal(await page.locator('.jr-text time').textContent(), '2029년 5월 10일 목요일');
  assert.match(await page.locator('.jr-raw').textContent(), /수박을 통째로 먹음[\s\S]*21:10[\s\S]*자야지/);
  assert.equal(await page.locator('.jr-near a').first().getAttribute('data-d'), '2029-05-09');
  assert.ok((await page.locator('.jr-near a').evaluateAll((e) => e.map((v) => v.dataset.d))).includes('2030-05-10'));
  assert.deepEqual(errors, []);
});

test('찾기는 원문까지. 찾는 동안 화살표는 글자 사이를 옮기고 Esc 는 입력에서 나옴', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal' });
  await page.waitForSelector('.jr-t1'); await page.keyboard.press('/');
  await page.waitForSelector('.jr-q input:focus'); await page.keyboard.type('수박');
  await page.waitForFunction(() => document.querySelectorAll('.jr-row').length === 1);
  assert.equal(await page.locator('.jr-row mark').textContent(), '수박');
  assert.equal(decodeURIComponent(await at(page)), '#journal/q/수박');
  await page.keyboard.press('ArrowLeft'); assert.equal(decodeURIComponent(await at(page)), '#journal/q/수박');
  await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'BODY');
  await page.click('.jr-row'); await at2(page, '#journal/2029-05-10');
  assert.deepEqual(errors, []);
});

test('원문 줄을 누르면 썸네일 글이 되고, 저장은 이벤트 브랜치에 새 파일 하나', async (t) => {
  const { page, errors, writes } = await open(t, { hash: '#journal/2029-05-10' });
  await page.waitForSelector('.jr-raw .jr-g'); await page.click('[data-a="edit"]'); await page.waitForSelector('.jr-ed');
  await page.click('.jr-raw p:has-text("수박을 통째로 먹음")');
  assert.match(await page.locator('.jr-ed textarea').inputValue(), /^수박을\s통째로\s먹음$/);
  await page.click('[data-e="save"]'); await page.waitForSelector('.jr-ed', { state: 'detached' });
  assert.equal(writes.length, 1);
  assert.match(writes[0].path, /^journal\/events\/2030-05\/\d{13}-[0-9a-f]{6}-[0-9a-f]{4}\.json$/);
  assert.equal(writes[0].branch, 'karmolab-dashboard');
  assert.deepEqual([writes[0].value.type, writes[0].value.d, writes[0].value.set.t.join(' ')], ['journal-edit', '2029-05-10', '수박을 통째로 먹음']);
  await page.waitForFunction(() => document.querySelector('.jr-hero').getAttribute('aria-label') === '2029년 5월 10일 목요일 수박을 통째로 먹음');
  assert.deepEqual(errors, []);
});

test('숨긴 날은 벽과 홈에서 사라지고, 고친 날은 고친 글로', async (t) => {
  const events = [
    { path: 'journal/events/2030-05/1905000000000-aaaaaa-0001.json', value: { type: 'journal-edit', d: '2030-05-19', at: 1905000000000, set: null, hide: true } },
    { path: 'journal/events/2030-05/1905000000001-aaaaaa-0001.json', value: { type: 'journal-edit', d: '2030-05-18', at: 1905000000001, set: { k: 'big', t: ['고쳐 쓴 글'] } } },
  ];
  const { page, errors } = await open(t, { hash: '#journal', events });
  await page.waitForFunction(() => document.querySelector('.jr-tb')?.dataset.d === '2030-05-18');
  assert.equal(await page.locator('.jr-wall [data-d="2030-05-19"]').count(), 0);
  await page.click('.jr-tb'); await page.waitForSelector('.jr-hero');
  await page.waitForFunction(() => /고쳐 쓴 글/.test(document.querySelector('.jr-near') ? document.querySelector('.jr-hero').getAttribute('aria-label') : ''));
  const home = await open(t, { events });
  await home.page.waitForSelector('.mydh-pic canvas');
  assert.doesNotMatch(await home.page.locator('.mydh-pic').getAttribute('href'), /2030-05-19/);
  assert.deepEqual([...errors, ...home.errors], []);
});

test('차례로 보기는 그 기간의 날만, Esc 는 재생만 닫음', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal/2030-04' });
  await page.waitForSelector('.jr-mosaic canvas'); await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.jr-cap time')?.textContent === '2030.4.1');
  await page.keyboard.press('Space'); await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.jr-cap time')?.textContent === '2030.4.2');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.jr-play').count(), 0);
  assert.equal(await at(page), '#journal/2030-04');
  assert.equal(await page.locator('.esc-menu:not([hidden])').count(), 0);
  assert.deepEqual(errors, []);
});

test('폰: 자리마다 가로로 안 넘치고, 누르는 것은 40 이상', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal', width: 390, height: 844, touch: true });
  await page.waitForSelector('.jr-t1');
  for (const hash of ['#journal', '#journal/2030', '#journal/2030-04', '#journal/2030-04-01~2030-04-07', '#journal/2029-05-10', '#journal/s', '#journal/s/umbrella', '#journal/q/%EC%88%98%EB%B0%95']) {
    // 앞 화면에 표를 달고, 표 없는 새 화면만 남을 때까지
    await page.evaluate((h) => { if (location.hash === h) return; [...document.querySelector('.jr-stage').children].forEach((e) => { e.dataset.old = '1'; }); location.hash = h; }, hash);
    await page.waitForFunction(() => document.querySelector('.jr-stage').children.length > 0 && !document.querySelector('.jr-stage > [data-old]'));
    const bad = await page.evaluate(() => {
      const out = []; const wide = document.documentElement.scrollWidth; if (wide > innerWidth) out.push('화면 폭 ' + wide);
      document.querySelectorAll('.jr-scroll, .jr-day').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1) out.push(e.className + ' ' + e.scrollWidth); });
      document.querySelectorAll('.jr-bar button, .jr-row, .jr-set').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && (r.width < 40 || r.height < 40)) out.push((e.getAttribute('aria-label') || e.textContent) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); });
      return out;
    });
    assert.deepEqual(bad, [], hash);
  }
  assert.deepEqual(errors, []);
});

test('홈 큰 칸은 그날 그림이고 누르면 그날. 기록이 없거나 못 읽어도 홈은 그대로', async (t) => {
  const { page, errors } = await open(t);
  await page.waitForSelector('.mydh-pic canvas');
  const href = await page.locator('.mydh-pic').getAttribute('href'); assert.match(href, /^#journal\/\d{4}-\d{2}-\d{2}$/);
  await page.click('.mydh-pic'); await at2(page, href); await page.waitForSelector('.jr-hero');
  await page.goBack(); await page.waitForSelector('.mydh-cell[data-item="planner"]');
  const none = await open(t, { files: {} });
  await none.page.waitForSelector('.mydh-cell[data-item="planner"]'); await none.page.waitForFunction(() => /못 읽음/.test(document.querySelector('.mydh-cells').textContent));
  assert.equal(await none.page.locator('.mydh-cell[data-item="journal"]').count(), 1);
  assert.equal(await none.page.locator('.mydh-cell[data-item="planner"]').count(), 1);
  const room = await open(t, { files: {}, hash: '#journal' });
  await room.page.waitForFunction(() => /못 읽|없/.test(document.querySelector('.myd-main')?.textContent || ''));
  assert.deepEqual([...errors, ...none.errors, ...room.errors], []);
});

/* ── 검토에서 찾아 고친 것들 ── */
const hide = (d, at = 1905000000000) => ({ path: 'journal/events/2030-05/' + at + '-aaaaaa-0001.json', value: { type: 'journal-edit', d, at, set: null, hide: true } });
const edit = async (page) => { await page.waitForSelector('.jr-raw .jr-g'); await page.click('[data-a="edit"]'); await page.waitForSelector('.jr-ed'); };

test('하루 화면에서 연 찾기도 원문까지 찾고, 늦은 찾기가 뒤로 간 자리의 주소를 안 바꿈', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal' });
  await page.waitForSelector('.jr-tb canvas'); await page.click('.jr-tb'); await page.waitForSelector('.jr-raw .jr-g');
  await page.keyboard.press('/'); await page.waitForSelector('.jr-q input:focus'); await page.keyboard.type('수박');
  await page.waitForFunction(() => document.querySelectorAll('.jr-row').length === 1);
  await page.keyboard.type('화채'); await page.goBack(); await page.waitForSelector('.jr-hero'); const was = await at(page);
  await page.waitForTimeout(300); assert.equal(await at(page), was); assert.match(was, /^#journal\/2030-05-19$/);
  assert.deepEqual(errors, []);
});

test('고친 것이 늦게 와도 찾던 글자와 읽던 자리는 그대로', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal/q/', events: [hide('2029-05-10')], late: { 'git/trees/karmolab-dashboard': 900 } });
  await page.waitForSelector('.jr-q input:focus'); await page.keyboard.type('수박');
  await page.waitForFunction(() => document.querySelectorAll('.jr-row').length === 1);
  await page.waitForFunction(() => document.querySelectorAll('.jr-row').length === 0);
  assert.equal(await page.locator('.jr-q input').inputValue(), '수박'); assert.ok(await page.evaluate(() => document.activeElement.matches('.jr-q input')));
  await page.fill('.jr-q input', ''); await page.click('.jr-off a'); await at2(page, '#journal/2029-05-10'); await page.waitForSelector('.jr-back');
  assert.deepEqual(errors, []);
});

test('숨기면 그 자리에서 되돌릴 수 있고, 모음집과 홈에서도 빠짐', async (t) => {
  const { page, errors, writes } = await open(t, { hash: '#journal/2029-05-10' });
  await edit(page); await page.click('[data-e="hide"]'); await page.waitForSelector('.jr-back');
  assert.equal(await at(page), '#journal/2029-05-10'); assert.equal(await page.locator('.jr-raw').isVisible(), false); assert.equal(writes[0].value.hide, true);
  await page.click('.jr-back'); await page.waitForSelector('.jr-raw .jr-g'); assert.equal(writes[1].value.hide, undefined); assert.equal(writes[1].value.set, null);
  const day = index.sets[0].items[0][0]; const set = await open(t, { hash: '#journal/s/umbrella', events: [hide(day)] });
  await set.page.waitForSelector('.jr-lead'); await set.page.waitForFunction((d) => !document.querySelector('.jr-row[data-d="' + d + '"]'), day);
  for (const random of [0, 0.25, 0.5, 0.75, 0.999]) {
    const home = await open(t, { events: [hide('2030-05-19')], random }); await home.page.waitForSelector('.mydh-pic canvas');
    assert.doesNotMatch(await home.page.locator('.mydh-pic').getAttribute('href'), /2030-05-19/); errors.push(...home.errors); await home.page.close();
  }
  assert.deepEqual([...errors, ...set.errors], []);
});

test('저장은 두 번 눌러도 하나, 저장하는 사이 옮긴 화면을 안 되돌림', async (t) => {
  const { page, errors, writes } = await open(t, { hash: '#journal/2029-05-10', put: { status: 201, wait: 500 } });
  await edit(page); await page.click('.jr-raw p:has-text("비가 왔다")'); await page.locator('[data-e="save"]').dblclick({ force: true });
  await page.click('[data-a="next"]'); await at2(page, '#journal/2029-05-11'); await edit(page); await page.fill('.jr-ed textarea', '고치는 중');
  await untilRead(page, () => writes.length, (n) => n > 0);
  // 재움-의도: 저장 답이 온 뒤에도 화면이 안 바뀌는지 볼 틈
  await page.waitForTimeout(300);
  assert.equal(writes.length, 1); assert.equal(await at(page), '#journal/2029-05-11'); assert.equal(await page.locator('.jr-ed textarea').inputValue(), '고치는 중');
  await page.locator('.jr-ed textarea').press('Escape'); assert.equal(await page.locator('.jr-ed').count(), 1);
  await page.keyboard.press('ArrowLeft'); assert.equal(await at(page), '#journal/2029-05-11');
  await page.click('[data-a="prev"]'); await at2(page, '#journal/2029-05-10'); await page.waitForFunction(() => /비가 왔다/.test(document.querySelector('.jr-hero').getAttribute('aria-label')));
  // 저장 안 하고 떠난 것은 그날을 다시 고칠 때 이어서
  await page.click('[data-a="next"]'); await edit(page); assert.equal(await page.locator('.jr-ed textarea').inputValue(), '고치는 중');
  assert.deepEqual(errors, []);
});

test('못 보낸 저장은 새로고침 뒤에도 보이고, 그대로면 안 씀', async (t) => {
  const { page, errors, writes } = await open(t, { hash: '#journal/2029-05-10', put: { status: 500, wait: 0 } });
  await edit(page); await page.click('[data-e="save"]'); await page.waitForSelector('.jr-ed', { state: 'detached' });
  assert.equal(await page.evaluate(() => localStorage.getItem('karmolab.mydash.outbox')), null);
  await edit(page); await page.click('.jr-raw p:has-text("비가 왔다")'); await page.click('[data-e="save"]');
  await page.waitForFunction(() => /연결되면 저장됨/.test(document.querySelector('.jr-now').textContent));
  await page.reload(); await page.waitForFunction(() => /비가 왔다/.test(document.querySelector('.jr-hero')?.getAttribute('aria-label') || ''));
  assert.equal(writes.length, 0); assert.deepEqual(errors, []);
});

test('모양을 바꿨다 돌아와도 글이 그대로고, 위 띠는 작은 말을 한 번만', async (t) => {
  const put = { status: 201, wait: 0 }; const files = { ...FILES, '2029.json': { ...FILES['2029.json'], days: FILES['2029.json'].days.map((r) => (r.d === '2029-05-10' ? { ...r, k: 'news', t: ['수박 한 통 사라져', '범인은 고양이'], a: 1 } : r)) } };
  const { page, errors, writes } = await open(t, { hash: '#journal/2029-05-10', files, put });
  await edit(page); const text = () => page.locator('.jr-ed textarea').inputValue();
  await page.click('[data-k="news"]'); assert.equal(await text(), '수박 한 통 사라져\n범인은 고양이');
  await page.click('[data-k="big"]'); assert.doesNotMatch(await text(), /범인/); await page.click('[data-k="news"]'); assert.equal(await text(), '수박 한 통 사라져\n범인은 고양이');
  await page.click('[data-k="bar"]'); await page.click('[data-e="save"]'); await page.waitForSelector('.jr-ed', { state: 'detached' });
  assert.deepEqual([writes[0].value.set.k, writes[0].value.set.t, writes[0].value.set.g, writes[0].value.set.a], ['bar', ['5월 10일', '수박 한 통 사라져'], undefined, 1]);
  await edit(page); await page.fill('.jr-ed textarea', ''); await page.click('[data-e="save"]'); assert.match(await page.locator('.jr-now').textContent(), /비어 있음/);
  assert.equal(writes.length, 1); assert.deepEqual(errors, []);
});

test('못 받은 기록은 그 자리에서 다시 시도, 로그인이 풀리면 로그인 화면', async (t) => {
  const fail = { 'raw/2029.json': 500 }; const { page, errors } = await open(t, { hash: '#journal/2029-05-10', fail });
  await page.waitForSelector('.jr-fail'); delete fail['raw/2029.json']; await page.click('.jr-fail button');
  await page.waitForSelector('.jr-raw .jr-g'); assert.equal(await page.locator('.jr-fail').count(), 0);
  const out = await open(t, { hash: '#journal/2029-05-10', fail: { 'data/journal/2029.json': 401 } });
  await out.page.waitForFunction(() => /다시 로그인/.test(document.body.textContent)); assert.equal(await out.page.locator('.jr').count(), 0);
  assert.deepEqual([...errors, ...out.errors], []);
});

test('낮은 화면에서도 그림이 남고, 자를 끝까지 끌면 마지막 날까지', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal/2029-05-10', width: 932, height: 430 });
  await page.waitForSelector('.jr-hero canvas'); const r = await page.locator('.jr-hero').boundingBox(); assert.ok(r.width >= 340 && r.height >= 190, JSON.stringify(r));
  const wide = await open(t, { hash: '#journal' }); await wide.page.waitForSelector('.jr-t1');
  const bar = await wide.page.locator('.jr-rail').boundingBox(); const y = bar.y + bar.height / 2;
  await wide.page.mouse.move(bar.x + bar.width * 0.9, y); await wide.page.mouse.down(); await wide.page.mouse.move(bar.x + bar.width * 0.95, y); await wide.page.mouse.move(bar.x + bar.width - 2, y); await wide.page.mouse.up();
  await wide.page.waitForFunction(() => /~2030-05-19$/.test(decodeURIComponent(location.hash)));
  assert.deepEqual([...errors, ...wide.errors], []);
});

test('재생은 폰에서도 닫히고, 스페이스는 눌렀던 단추가 아니라 재생', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal/2030-04', width: 390, height: 844, touch: true });
  await page.waitForSelector('.jr-cover'); await page.tap('[data-a="play"]'); await page.waitForSelector('.jr-cap time:not(:empty)');
  await page.tap('.jr-x'); await page.waitForSelector('.jr-play', { state: 'detached' }); assert.equal(await at(page), '#journal/2030-04');
  await page.tap('[data-a="play"]'); await page.waitForSelector('.jr-play'); await page.tap('[data-z="month"]'); await page.waitForSelector('.jr-play', { state: 'detached' });
  const pc = await open(t, { hash: '#journal/2030-04-10' }); await pc.page.waitForSelector('.jr-hero'); await pc.page.click('[data-z="month"]'); await at2(pc.page, '#journal/2030-04');
  await pc.page.keyboard.press('Space'); await pc.page.waitForSelector('.jr-play'); await pc.page.keyboard.press('Escape'); await pc.page.waitForSelector('.jr-play', { state: 'detached' });
  // 화면이 넘어가는 중에 눌러도 새 화면이 재생을 지우지 않음
  await pc.page.goto(base + '#journal/2030-04-10'); await at2(pc.page, '#journal/2030-04-10'); await pc.page.waitForSelector('.jr-hero');
  await pc.page.evaluate(() => { document.querySelector('[data-z="month"]').click(); document.activeElement?.blur(); document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); });
  await pc.page.waitForSelector('.jr-stage .jr-cover', { state: 'attached' }); assert.equal(await pc.page.locator('.jr-play').count(), 1);
  assert.deepEqual([...errors, ...pc.errors], []);
});

test('폰에서 고치는 동안 그림이 위에 붙어 있고, 창 크기를 바꿔도 고치던 그림', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal/2029-05-10', width: 390, height: 844, touch: true });
  await edit(page); await page.evaluate(() => { const e = document.querySelector('.jr-day'); e.scrollTop = e.scrollHeight; });
  const gap = await untilRead(page, () => page.evaluate(() => document.querySelector('.jr-hero').getBoundingClientRect().top - document.querySelector('.jr-stage').getBoundingClientRect().top), (v) => Math.abs(v) < 2); assert.ok(Math.abs(gap) < 2, String(gap));
  const pc = await open(t, { hash: '#journal/2029-05-10' }); await edit(pc.page); await pc.page.fill('.jr-ed textarea', '바뀐 글'); await pc.page.waitForTimeout(400);
  // 재움-의도: 크기가 바뀐 뒤 다시 그려도 고치던 그림인지 볼 틈
  await pc.page.setViewportSize({ width: 1300, height: 860 }); await pc.page.waitForTimeout(500);
  assert.equal(await pc.page.locator('.jr-hero canvas').getAttribute('data-id'), 'edit');
  await pc.page.click('[data-a="next"]'); await at2(pc.page, '#journal/2029-05-11'); assert.equal(await pc.page.locator('[data-a="edit"]').getAttribute('aria-pressed'), 'false');
  assert.deepEqual([...errors, ...pc.errors], []);
});

test('벽을 내린 뒤 해 단추는 지금 보이는 해로', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal' }); await page.waitForSelector('.jr-t1');
  await page.evaluate(() => { const e = document.querySelector('.jr-scroll'); e.scrollTop = e.scrollHeight; }); await page.waitForTimeout(300);
  await page.click('[data-z="year"]'); await page.waitForFunction(() => /^#journal\/20(28|29)$/.test(location.hash)); assert.deepEqual(errors, []);
});

test('위에 뜬 것은 뒤로 가기로 하나만 닫힘. 글은 그림 밑에, 그림을 누르면 그날로', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal' }); await page.waitForSelector('.jr-t1');
  await page.evaluate(() => { location.hash = '#journal/2030-04'; }); await page.waitForSelector('.jr-cover');
  const play = async () => { await page.click('[data-a="play"]'); await page.waitForSelector('.jr-cap time:not(:empty)'); };
  await play(); assert.ok(await page.evaluate(() => document.querySelector('.jr-cap').getBoundingClientRect().top >= document.querySelector('.jr-frame').getBoundingClientRect().bottom - 1));
  await page.goBack(); await page.waitForSelector('.jr-play', { state: 'detached' }); assert.equal(await at(page), '#journal/2030-04');
  // 단추로 닫아도 쌓은 항목이 안 남음
  await play(); await page.click('.jr-x'); await page.waitForSelector('.jr-play', { state: 'detached' });
  await play(); await page.click('.jr-frame'); await page.waitForFunction(() => /^#journal\/2030-04-\d\d$/.test(location.hash)); await page.waitForSelector('.jr-hero');
  await page.goBack(); await at2(page, '#journal/2030-04'); await page.click('[data-a="menu"]'); await page.waitForSelector('.esc-menu:not([hidden])');
  await page.goBack(); await page.waitForSelector('.esc-menu:not([hidden])', { state: 'detached' }); assert.equal(await at(page), '#journal/2030-04');
  await page.goBack(); await at2(page, '#journal'); await page.waitForSelector('.jr-wall');
  // 메뉴에서 방을 고르면 그 방으로. 뒤로 가면 메뉴가 아니라 그림일지
  await page.click('[data-a="menu"]'); await page.click('[data-esc-pick="planner"]'); await at2(page, '#planner'); await page.goBack(); await at2(page, '#journal'); await page.waitForSelector('.jr-wall');
  assert.equal(await page.locator('.esc-menu:not([hidden])').count(), 0);
  assert.deepEqual(errors, []);
});

test('누인 폰에서 고치는 칸과 원문이 안 겹치고, 폰 홈은 끝까지 굴러감', async (t) => {
  const { page, errors } = await open(t, { hash: '#journal/2029-05-10', width: 844, height: 390, touch: true });
  await edit(page);
  const r = await page.evaluate(() => { const box = (s) => document.querySelector(s).getBoundingClientRect(); const [h, e, w] = ['.jr-hero', '.jr-ed', '.jr-raw'].map(box); return { side: e.left >= h.right - 1, below: w.top >= e.bottom - 1, tall: e.height, wide: document.documentElement.scrollWidth <= innerWidth }; });
  assert.ok(r.side && r.below && r.wide && r.tall > 200, JSON.stringify(r));
  const home = await open(t, { width: 390, height: 640, touch: true }); await home.page.waitForSelector('.mydh-pic canvas');
  const last = await home.page.evaluate(() => { const m = document.querySelector('.myd-main'); m.scrollTop = m.scrollHeight; const c = [...document.querySelectorAll('.mydh-cell')].pop().getBoundingClientRect(); return c.bottom <= innerHeight + 1; });
  assert.ok(last, '마지막 칸이 화면 안');
  assert.deepEqual([...errors, ...home.errors], []);
});

test('크게 연 사진은 좌우 키로 넘기고, 뒤로 가기나 Esc 로 사진만 닫힘', async (t) => {
  const raw = structuredClone(FILES['raw/2029.json']); raw['2029-05-10'].pics = [['a', '하나'], ['b', '둘'], ['c', '셋']];
  const files = { ...FILES, 'raw/2029.json': raw, 'pic/a.webp': {}, 'pic/b.webp': {}, 'pic/c.webp': {} };
  const ready = (page) => page.waitForFunction(() => [...document.querySelectorAll('[data-pic] img')].filter((v) => v.src).length === 3);
  const { page, errors } = await open(t, { hash: '#journal/2029-05-10', files }); await ready(page);
  await page.click('[data-pic="a"]'); await page.waitForSelector('.jr-hero img');
  await page.keyboard.press('ArrowLeft'); assert.equal(await page.locator('.jr-strip .is-on').getAttribute('data-pic'), 'c');
  await page.keyboard.press('ArrowRight'); assert.equal(await page.locator('.jr-strip .is-on').getAttribute('data-pic'), 'a'); assert.equal(await at(page), '#journal/2029-05-10');
  await page.keyboard.press('Escape'); assert.equal(await page.locator('.jr-hero img, .jr-strip .is-on').count(), 0);
  await page.keyboard.press('ArrowRight'); await at2(page, '#journal/2029-05-11');
  const phone = await open(t, { hash: '#journal/2029-05-10', files, width: 390, height: 844, touch: true }); await ready(phone.page);
  await phone.page.locator('[data-pic="b"]').scrollIntoViewIfNeeded(); const was = await phone.page.evaluate(() => document.querySelector('.jr-day').scrollTop);
  await phone.page.tap('[data-pic="b"]'); const box = await phone.page.locator('.jr-full').boundingBox(); assert.deepEqual([box.width, box.height], [390, 844]);
  await phone.page.goBack(); await phone.page.waitForSelector('.jr-full', { state: 'detached' });
  assert.equal(await at(phone.page), '#journal/2029-05-10'); assert.equal(await phone.page.evaluate(() => document.querySelector('.jr-day').scrollTop), was);
  assert.deepEqual([...errors, ...phone.errors], []);
});

test('새 자료가 오면 보던 자리와 스크롤 그대로 다시 그리고, 고치는 중에는 닫은 뒤에', async (t) => {
  const files = structuredClone(FILES); const late = {};
  const { page, errors } = await open(t, { hash: '#journal', files, late }); await page.waitForSelector('.jr-tb canvas');
  const turn = async () => { files['index.json'] = { ...files['index.json'], bump: (files['index.json'].bump || 0) + 1 }; late['index.json'] = 3000; await page.reload(); };
  await turn(); await page.waitForSelector('.jr-tb canvas');
  await page.evaluate(() => { document.querySelector('.jr-scroll').scrollTop = 420; window.was = document.querySelector('.jr'); });
  await page.waitForFunction(() => document.querySelector('.jr') && document.querySelector('.jr') !== window.was);
  await page.waitForFunction(() => document.querySelector('.jr-scroll')?.scrollTop === 420);
  await page.goto(base + '#journal/2029-05-10'); await turn(); await page.waitForSelector('.jr-hero canvas');
  await edit(page); await page.waitForSelector('.jr-ed textarea'); await page.evaluate(() => { window.was = document.querySelector('.jr'); });
  // 재움-의도: 고치는 중에는 기다려도 안 바뀌는 것을 봄. 새 자료가 오는 3초보다 길게
  await page.waitForTimeout(4500); assert.equal(await page.evaluate(() => document.querySelector('.jr') === window.was), true, '고치는 중에는 그대로');
  await page.click('[data-a="edit"]'); await page.waitForFunction(() => document.querySelector('.jr') && document.querySelector('.jr') !== window.was);
  assert.equal(await at(page), '#journal/2029-05-10'); assert.deepEqual(errors, []);
});
