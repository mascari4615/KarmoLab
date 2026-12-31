import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { untilSettled, untilTrue } from './lib/settle.mjs';

/* 북마크 방 실제 화면 시험, 브라우저 (Edge)
   저장소는 가짜 객체: 실제 summary.json 형식의 항목 (X 대기, 카톡 단체방 사람과 봇, 유튜브, 브라우저, 내 채팅, 메모) 과
   카톡 정리 파일 (index, 날짜, 대화). 쓰기는 window.bookmarkWrites 에 모음
   BM_SHOTS=폴더 를 주면 PC 1440, FHD, HD, 폰 390 의 밝은 판과 어두운 판 캡처를 그 폴더에 저장 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'dash-bookmarks-'));
const kst = (offset = 0) => new Date(Date.now() + 9 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
const T = kst(), Y = kst(-1), BAD = '2026-11-03';
const svg = (c) => `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="${c}"/></svg>`;
const base = (id, over) => ({ id, src: 'x', url: 'https://x.com/a/status/' + id.replace(/\D/g, ''), label: id, recordedAt: T, addedAt: T, axes: { intent: [], status: 'unsorted' }, ...over });
const xItem = (id, over = {}) => base(id, { addedAt: '2026-08-28', pending: 'visual', media: { kind: 'tweet', text: id + ' 일러스트', who: { name: '작가', handle: 'a' }, photos: [{ url: 'https://pics.test/' + id + '.svg', w: 300, h: 400 }] }, ...over });
const link = (id, src, over = {}) => base(id, { src, url: 'https://example.com/' + id + '?utm_source=kakao', subhead: '사람이 공유', media: { kind: 'page', title: id + ' 제목', description: id + ' 설명', image: 'https://pics.test/' + id + '.svg', site: 'example.com' }, ...over });
const items = [
  xItem('x1'), xItem('x2', { axes: { intent: [], status: 'unsorted', priority: 'soon' } }), xItem('x3'), xItem('x4'), xItem('x5'),
  link('kgh1', 'kakao-group'), link('kgh2', 'kakao-group'), link('kgh3', 'kakao-group'),
  link('kgb1', 'kakao-group', { subhead: '봇이 올림' }), link('folded', 'kakao-group', { axes: { intent: ['learn'], status: 'tagged' } }), link('yt1', 'youtube', { url: 'https://www.youtube.com/watch?v=abcdefghijk' }),
  link('me1', 'kakao'), link('memo1', 'memo', { url: null, label: '메모 글 하나' }), link('edge1', 'edge', { addedAt: Y }),
  link('oldkg', 'kakao-group', { addedAt: '2026-11-10' }),
];
const summary = { schema: 'bookmarks/1', generatedAt: new Date().toISOString(), data: { items } };
const axes = { axes: [
  { key: 'intent', label: '의도', values: [{ key: 'learn', label: '배우기' }] },
  { key: 'topic', label: '주제', values: [{ key: 'dev', label: '개발' }, { key: 'art', label: '그림' }, { key: 'game', label: '게임' }] },
  { key: 'domain', label: '영역', values: [{ key: 'wm', label: 'WM' }, { key: 'lab', label: 'KarmoLab' }] },
  { key: 'form', label: '형태', values: [{ key: 'video', label: '영상' }] },
  { key: 'priority', label: '우선순위', cap: { now: 2 }, values: [{ key: 'now', label: '지금' }, { key: 'soon', label: '곧' }, { key: 'someday', label: '언젠가' }] },
  { key: 'status', label: '상태', values: [{ key: 'unsorted', label: '미분류' }, { key: 'tagged', label: '분류함' }, { key: 'dropped', label: '버림' }] },
] };
const at = (d, hh, mm) => `${d}T${hh}:${mm}:00Z`;
const files = {
  'data/kakao-daily/index.json': { schema: 'kakao-daily-index/1', days: [{ date: T, links: 3, runs: 1 }, { date: Y, links: 1, runs: 2 }, { date: BAD, links: 0, runs: 1 }] },
  [`data/kakao-daily/${T}.json`]: { schema: 'kakao-daily/1', date: T, runs: [{ id: 'r1', startedAt: at(T, '02', '00'), finishedAt: at(T, '02', '05'), conversationPath: `data/kakao-daily-content/${T}/1.json`,
    links: [{ url: 'https://example.com/kgh1?utm_source=kakao', label: 'kgh1', rooms: ['개발 방'], bot: false, occurrences: [{ room: '개발 방', at: at(T, '01', '23'), order: 2, bot: false }] }] }] },
  [`data/kakao-daily-content/${T}/1.json`]: { schema: 'kakao-daily-content/1', rooms: [{ room: '개발 방', botMessages: 0,
    messages: [{ id: 'm1', at: at(T, '01', '23'), order: 1, speaker: '가', text: '이 글 봤어요' }, { id: 'm2', at: at(T, '01', '23'), order: 2, speaker: '나', text: 'https://example.com/kgh1 괜찮네요' }],
    summary: { status: 'ready', topics: [{ title: '글 공유', summary: '좋은 글을 서로 알려 줌', messageIds: ['m1', 'm2'] }] } }] },
  [`data/kakao-daily/${Y}.json`]: { schema: 'kakao-daily/1', date: Y, runs: [{ id: 'r2', startedAt: at(Y, '02', '00'), finishedAt: at(Y, '02', '01'), error: 'export 실패', links: [] }, { id: 'r3', startedAt: at(Y, '03', '00'), finishedAt: at(Y, '03', '01'), error: 'lane-commit 실패', links: [] }] },
};
const bundle = path.join(temp, 'bookmarks.js');
await build({ stdin: { contents: `import './src/widgets/mydash/bookmarks.ts'; import './src/dash-editor.ts';`, resolveDir: root }, bundle: true, outfile: bundle, format: 'iife', logLevel: 'silent', loader: { '.css': 'text' } });
const html = `<!doctype html><html lang="ko" class="k" data-size="program" data-site="dash"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>북마크 방 시험</title>
<link rel="stylesheet" href="/css/karmo.css"><link rel="stylesheet" href="/src/widgets/mydash/mydash.css"><link rel="stylesheet" href="/src/widgets/mydash/dash.css">
<style>html,body{height:100%;margin:0;background:#c9d6e4}#root{height:100%}</style><div id="root" class="myd-main"></div><script src="/bookmarks.js"></script></html>`;
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/') { res.setHeader('content-type', 'text/html; charset=utf-8'); return res.end(html); }
    if (url.pathname === '/bookmarks.js') { res.setHeader('content-type', 'text/javascript'); return res.end(await fs.readFile(bundle)); }
    const file = path.resolve(root, '.' + url.pathname.replace(/^\/apps\/karmolab/, ''));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
    res.setHeader('content-type', file.endsWith('.css') ? 'text/css' : file.endsWith('.png') ? 'image/png' : 'text/javascript');
    res.end(await fs.readFile(file));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ ...(process.platform === 'win32' ? { channel: 'msedge' } : {}), headless: true });
test.after(async () => { await browser.close(); server.close(); await fs.rm(temp, { recursive: true, force: true }); });

async function open(t, { width = 1440, height = 900, hash = '#bookmarks', files: extra = {}, denyWrites = false, theme = 'light', cards = true, extra: more = [], scope = 'all' } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  t.after(() => context.close());
  /* 목록 선택은 기기에 남는 값. 빈 글자면 처음 온 기기 */
  if (scope) await context.addInitScript((v) => { if (!localStorage.getItem('karmolab.mydash.bm.scope')) localStorage.setItem('karmolab.mydash.bm.scope', v); }, scope);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('https://pics.test/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: svg('#85b3db') }));
  await page.route('https://**', (route) => route.abort());
  await page.goto(origin + '/' + hash);
  await page.evaluate(({ summary, axes, files: fs2, denyWrites, theme }) => {
    summary = { ...summary, data: { items: summary.data.items.slice() } };
    document.documentElement.setAttribute('data-theme', theme);
    window.bookmarkWrites = [];
    const repo = { eventsBranch: 'events', deviceId: 'abcdef', nonce: 'abcd', readBlob: async () => (await fetch('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')).blob(), list: async (d) => [...new Set(Object.keys(fs2).filter((p) => p.startsWith(d + '/')).map((p) => p.slice(d.length + 1).split('/')[0]))].map((name) => ({ name, path: d + '/' + name, type: d + '/' + name in fs2 ? 'file' : 'dir' })), readText: async (p) => fs2[p], tree: async () => [], flushOutbox: async () => ({ sent: 0 }),
      readJson: async (p) => {
        if (p.endsWith('/summary.json')) return window.nextSummary || summary;
        if (p.endsWith('/axes.json')) return axes;
        if (p.startsWith('data/kakao-daily/') && /\d{4}-11-03\.json$/.test(p)) { const e = new Error('읽기 실패'); e.kind = 'net'; throw e; }
        if (fs2[p]) return fs2[p];
        const e = new Error('없음'); e.kind = 'notfound'; throw e;
      },
      putNewJson: async (_p, value) => { if (window.holdWrites) await window.holdWrites; if (denyWrites || window.denyNow) { const e = new Error('권한'); e.kind = 'perm'; throw e; } window.bookmarkWrites.push(value); },
      enqueueJson: (_p, value) => { (window.queued ||= []).push(value); },
      putNewJsonMany: async (list) => { if (denyWrites || window.denyNow) { const e = new Error('권한'); e.kind = 'perm'; throw e; } if (window.failNow) throw new Error('네트워크'); window.batches = (window.batches || 0) + 1; for (const v of list) window.bookmarkWrites.push(v.value); } };
    window.menuOpened = 0;
    /* 약속을 창 밖에서 기다리지 않음. CI 에서만 'Resulting promise was garbage collected' 로 세 번 실패 (2026-12-31)
       여기서 재현은 못 함. 끝과 오류를 창에 적고 아래에서 읽음 */
    window.rendered = 'going';
    window.KarmoDash.panels.find((p) => p.id === 'bookmarks').render({ root: document.querySelector('#root'), repo, status() {}, onFresh(fn) { window.fresh = fn; }, onDispose() {}, isCurrent: () => true, setCount() {}, openItem() {}, openMenu() { window.menuOpened++; }, repoInfo: {}, mode: 'judge' }).then(() => { window.rendered = 'done'; }, (e) => { window.rendered = String(e?.stack || e); });
  }, { summary: { ...summary, data: { items: [...items, ...more] } }, axes, files: { ...files, ...extra }, denyWrites, theme });
  /* 창이 도중에 갈리면 적어 둔 값이 사라져 'gone' */
  const end = await page.waitForFunction(() => (window.rendered === 'going' ? '' : window.rendered || 'gone')).then((h) => h.jsonValue());
  assert.equal(end, 'done', '북마크 그리기');
  await page.waitForSelector(cards ? '.bm-card' : '.bm-strip');
  return { page, errors, context };
}
/* 조건 목록은 검색 칸을, 덱 목록은 덱 단추를 눌러 열고, 고른 뒤 닫음 */
const openCond = async (page) => { if (!(await page.locator('.bm-conds [data-strip]').isVisible())) await page.locator('#bm-q').click(); };
const tap = async (page, key) => {
  if (key.startsWith('t:deck:')) await page.evaluate(() => document.querySelectorAll('.bm-side details').forEach((d) => { d.open = true; }));
  if (key.startsWith('t:deck:')) return page.locator('.bm-nav[data-nav="' + key.slice(7) + '"]').click();
  const c = page.locator('.bm [data-chip="' + key + '"]');
  if (!(await c.isVisible())) await page.locator('#bm-q').click();
  await c.click();
  if (await page.locator('.bm-conds').isVisible()) await page.keyboard.press('Escape');
};
const pendingView = (page) => tap(page, 's:pending');
const ids = (page) => page.locator('.bm-card').evaluateAll((cards) => cards.map((c) => c.dataset.id));
const writes = (page) => page.evaluate(() => window.bookmarkWrites.map((w) => w.type + ':' + w.target + ':' + (w.priority ?? w.status ?? '')));

test('구조: 캐릭터와 상단 헤더 줄 없이 도구 줄이 맨 위, 카드는 가로형 3열 이상, 가로 넘침 없음', async (t) => {
  const { page, errors } = await open(t);
  assert.equal(await page.locator('.bm header').count(), 1);
  assert.equal(await page.locator('.bm .bm-character, .bm [class*="yawn"], .bm .myd-head, .bm h1, .bm h2').count(), 0);
  const geo = await page.evaluate(() => {
    const bm = document.querySelector('.bm').getBoundingClientRect(), strip = document.querySelector('.bm-strip').getBoundingClientRect();
    const group = document.querySelector('.bm-group');
    return { scrollW: document.querySelector('.bm-scroll').clientWidth, railW: document.querySelector('.bm-conds').getBoundingClientRect().width, mainW: document.querySelector('#root').getBoundingClientRect().width, stripGap: Math.round(strip.top - bm.top), cols: getComputedStyle(group.querySelector('.bm-cards')).gridTemplateColumns.split(' ').length, overflow: document.documentElement.scrollWidth - innerWidth, bmWidth: Math.round(bm.width), vw: innerWidth };
  });
  assert.equal(geo.stripGap <= 1, true, '도구 줄이 방 맨 위에서 시작');
  assert.ok(geo.cols >= 3, '1440 에서 3열 이상: ' + JSON.stringify(geo));
  assert.equal(geo.overflow, 0);
  assert.ok(geo.bmWidth >= geo.vw - 20, '방이 화면 전체 폭: ' + geo.bmWidth);
  assert.deepEqual(errors, []);
});

test('기본 목록은 새로 들어온 순 전체, 대기 칩을 누르면 X 대기와 새 사람 링크만', async (t) => {
  const { page } = await open(t);
  assert.equal(await page.locator('[data-chip^="s:"][aria-pressed="true"]').count(), 0, '고른 상태 없음이 전체');
  const all = await ids(page);
  assert.equal(all.length, 14, '봇만 빠진 전체');
  assert.ok(all.indexOf('kgh1') < all.indexOf('oldkg') && all.indexOf('oldkg') < all.indexOf('x1'), '새로 들어온 것이 앞: ' + all);
  assert.equal(await page.locator('[data-act="reset"]').count(), 0, '기본 상태에는 해제 버튼 없음');
  await pendingView(page);
  const got = (await ids(page)).sort();
  assert.deepEqual(got, ['edge1', 'kgh1', 'kgh2', 'kgh3', 'me1', 'memo1', 'x1', 'x3', 'x4', 'x5', 'yt1'].sort());
  const chips = await page.locator('.bm-conds [data-chip^="s:"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  assert.deepEqual(chips, ['대기 11', '지금 0/2', '곧 1', '언젠가 0', '버림 0']);
});

test('카드에는 판정 버튼이 없고 정해진 판정 이름만, 탭 정지는 선택 카드 하나', async (t) => {
  const { page } = await open(t);
  assert.equal(await page.locator('.bm-card [data-j]').count(), 0);
  assert.deepEqual(await page.locator('.bm-jt').allTextContents(), ['곧'], '이미 판정한 x2 만 이름표');
  assert.equal(await page.locator('.bm-card:not(.is-sel) button[tabindex="0"]').count(), 0, '선택 안 한 카드는 탭 정지 없음');
  assert.equal(await page.locator('.bm-card.is-sel [data-open][tabindex="0"]').count() > 0, true);
  const label = await page.locator('.bm-card .bm-pic').first().getAttribute('aria-label');
  assert.match(label, /열기$/);
  assert.ok(label.length > 3, '그림 버튼 이름에 제목');
});

test('판정 한 번이면 대기에서 빠지고 다음 카드로 이동, 토스트에 이름과 수, Z 로 되돌림', async (t) => {
  const { page } = await open(t);
  await pendingView(page);
  const first = (await ids(page))[0];
  await page.keyboard.press('2');
  assert.match(await page.locator('.bm-toast').textContent(), /곧 2/);
  assert.equal(await page.locator(`.bm-card[data-id="${first}"] .bm-jt`).textContent(), '곧');
  const cur = await page.locator('.bm-card.is-sel').getAttribute('data-id');
  assert.notEqual(cur, first, '다음 카드로 이동');
  assert.equal(await page.locator('[data-chip="s:pending"] .bm-n').textContent(), '10');
  assert.deepEqual(await writes(page), [`priority:${first}:soon`]);
  await page.keyboard.press('z');
  await page.waitForFunction(() => window.bookmarkWrites.length === 2);
  assert.deepEqual(await writes(page), [`priority:${first}:soon`, `priority:${first}:`]);
  assert.equal(await page.locator('[data-chip="s:pending"] .bm-n').textContent(), '11');
});

test('숫자 키 1~4 로 판정, 입력 칸에서는 안 동작, 지금은 상한에서 막힘', async (t) => {
  const { page } = await open(t);
  await pendingView(page);
  await page.locator('#bm-q').click();
  await page.keyboard.type('1');
  assert.equal(await page.locator('#bm-q').inputValue(), '1');
  assert.deepEqual(await writes(page), []);
  await page.locator('#bm-q').fill('');
  await page.keyboard.press('Escape');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('1');
  await page.keyboard.press('1');
  await page.waitForFunction(() => window.bookmarkWrites.length === 2);
  await page.keyboard.press('1');
  assert.match(await page.locator('.bm-toast').textContent(), /가득 참/);
  assert.equal((await writes(page)).length, 2);
  assert.match(await page.locator('[data-chip="s:now"]').textContent(), /2\/2/);
});

test('쓰기 권한이 없으면 판정을 되돌리고 경고 토스트', async (t) => {
  const { page } = await open(t, { denyWrites: true });
  await pendingView(page);
  const first = (await ids(page))[0];
  await page.locator(`.bm-card[data-id="${first}"] [data-open]`).click();
  await page.locator('.bm-jbig [data-j="drop"]').click();
  assert.match(await page.locator('.bm-toast').textContent(), /권한/);
  assert.equal(await page.locator('[data-chip="s:pending"] .bm-n').textContent(), '11');
});

test('날짜 이동은 주소에 실려 history 항목이 쌓이고 뒤로 가기로 돌아옴, 칩과 판정은 안 쌓임', async (t) => {
  const { page } = await open(t);
  const len0 = await page.evaluate(() => history.length);
  await tap(page, 's:soon');
  await page.locator('#bm-q').fill('x');
  assert.equal(await page.evaluate(() => history.length), len0, '칩과 검색은 안 쌓음');
  await page.locator('#bm-q').fill('');
  await tap(page, 's:soon');
  await tap(page, 's:pending');
  await openCond(page);
  await page.locator('[data-act="dprev"]').click();
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => location.hash), '#bookmarks/' + Y);
  assert.equal(await page.evaluate(() => history.length), len0 + 1);
  assert.deepEqual(await ids(page), ['edge1']);
  assert.equal(await page.locator('.bm-warnb').count(), 1, '마지막 실행이 오류인 날만 경고');
  await page.goBack();
  await page.waitForFunction(() => location.hash === '#bookmarks');
  assert.equal(await page.locator('.bm-warnb').count(), 0);
  assert.match(await page.locator('.bm-dtext').textContent(), /오늘/);
  await page.goForward();
  await page.waitForFunction((y) => location.hash === '#bookmarks/' + y, Y);
});

test('옛 카톡 정리 주소의 날짜로 열면 그 날 들어온 링크가 전체 상태로 보임', async (t) => {
  const { page } = await open(t, { hash: '#bookmarks/' + T });
  const got = (await ids(page)).sort();
  assert.deepEqual(got, ['folded', 'kgh1', 'kgh2', 'kgh3', 'me1', 'memo1', 'yt1'].sort());
  assert.match(await page.locator('.bm-pos').textContent(), /1 \/ 7/);
});

test('상세는 주소에 쌓이고 좁아진 목록의 필터 판은 버튼으로 나오며 Esc 로 닫힘, 링크 상세에 대화 한 패널', async (t) => {
  const { page } = await open(t);
  const len0 = await page.evaluate(() => history.length);
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  assert.equal(await page.evaluate(() => location.hash.startsWith('#bookmarks/')), true);
  assert.equal(await page.evaluate(() => history.length), len0 + 1);
  assert.equal(await page.locator('.bm-conds').isVisible(), false, '조건 목록은 닫힘');
  await page.locator('#bm-q').click();
  assert.equal(await chip(page, 'c:1').isVisible(), true, '상세를 연 채로도 거를 수 있음');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.bm-conds').isVisible(), false, 'Esc 는 목록부터 닫음');
  assert.equal(await page.locator('.bm-detail').isVisible(), true);
  assert.equal(await page.locator('.bm-jbig [data-j]').count(), 4);
  await page.waitForSelector('.bm-detail .bm-topic');
  await page.locator('.bm-detail .bm-th').click();
  assert.equal(await page.locator('.bm-detail .bm-msg.link').count(), 1, '링크가 나온 줄 강조');
  assert.match(await page.locator('.bm-detail .bm-msg.link').textContent(), /example\.com\/kgh1/, '같은 분의 다른 줄이 아니라 링크가 있는 줄');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => location.hash === '#bookmarks');
  assert.equal(await page.locator('.bm-detail').isVisible(), false);
  assert.equal(await page.locator('.bm-conds').isVisible(), false);
});

test('대화 버튼은 그날 요약과 원문을 한 패널로, 오류 날은 실패 틀과 실행 기록', async (t) => {
  const { page } = await open(t);
  await openCond(page);
  await page.locator('[data-act="convo"].bm-cvbtn').click();
  await page.waitForSelector('.bm-detail .bm-room');
  assert.match(await page.locator('.bm-detail').textContent(), /글 공유/);
  await page.locator('.bm-detail .bm-th').click();
  assert.match(await page.locator('.bm-detail .bm-msgs').textContent(), /이 글 봤어요/);
  await page.locator('[data-act="close"]').click();
  await page.waitForFunction(() => location.hash === '#bookmarks');
  await openCond(page);
  await page.locator('[data-act="dprev"]').click();
  await page.keyboard.press('Escape');
  await openCond(page);
  await page.locator('.bm-warnb').click();
  await page.waitForSelector('.bm-detail .bm-runs');
  const runs = await page.locator('.bm-detail .bm-runs').textContent();
  assert.match(runs, /카톡 가져오기 실패/);
  assert.match(runs, /저장 실패/);
  assert.doesNotMatch(runs, /lane-commit|export 실패/);
});

test('실패 이름은 첫 원인으로. 뒤에 붙은 파일 이름과 못 한 일에 안 걸림', async () => {
  const out = path.join(temp, 'bookmark-kakao.mjs');
  await build({ entryPoints: [path.join(root, 'src/widgets/mydash/bookmark-kakao.ts')], bundle: true, outfile: out, format: 'esm', logLevel: 'silent', loader: { '.css': 'text' } });
  const { failLabel } = await import(pathToFileURL(out).href);
  /* data/kakao-daily 에 실제로 쌓인 문구 */
  for (const [error, label] of [
    ['내보내기 실패, 반영과 삭제 미실행', '카톡 가져오기 실패'],
    ['lane-commit 실패 2: [lane-commit] 경로가 디스크에도 HEAD 에도 없다: kakao-bookmarks.md', '저장 실패'],
    ['lane-commit 실패 4', '저장 실패'],
    ['저장소 반영 확인 실패, 삭제 미실행', '저장 실패'],
    ['작업 폴더 생성 실패', '준비 실패'],
    ['디스크 여유 1.3 GB 부족, 내보내기 미실행', '디스크 부족'],
    ['extract 실패', '실행 실패'],
  ]) assert.equal(failLabel(error), label, error);
});

test('읽기 실패한 날은 글자 한 줄과 다시 읽기 버튼 하나', async (t) => {
  const { page } = await open(t, { hash: '#bookmarks/' + BAD, cards: false });
  await openCond(page);
  await page.locator('[data-act="convo"].bm-cvbtn').click();
  await page.waitForSelector('.bm-failbox');
  assert.match(await page.locator('.bm-failbox').textContent(), /대화를 읽지 못했습니다/);
  assert.equal(await page.locator('.bm-failbox button').count(), 1);
  assert.match(await page.locator('.bm-empty').textContent(), /들어온 링크 없음|조건에 맞는 것 없음/);
});

test('검색 결과가 없으면 글자 한 줄과 해결 버튼 하나, 메뉴 아이콘은 셸 메뉴를 부름', async (t) => {
  const { page } = await open(t);
  await page.locator('#bm-q').fill('zzzz');
  assert.match(await page.locator('.bm-empty').textContent(), /검색 결과 없음/);
  await page.locator('[data-act="clearq"]').click();
  assert.equal((await ids(page)).length, 14);
  assert.equal(await page.locator('.bm-mbtn').getAttribute('title'), '메뉴 (Esc)');
  await page.locator('.bm-mbtn').click();
  assert.equal(await page.evaluate(() => window.menuOpened), 1);
});

test('상세의 내가 쓴 말은 note 이벤트, 분류 칩은 tag 이벤트로 저장', async (t) => {
  const { page } = await open(t);
  await page.locator('.bm-card[data-id="x1"] [data-open]').click();
  await page.locator('.bm-doc .ProseMirror').click();
  await page.keyboard.type('메모 하나');
  await page.locator('.bm-doc .ProseMirror').blur();
  await page.waitForFunction(() => window.bookmarkWrites.some((w) => w.type === 'note'));
  await page.locator('.bm-detail [data-tag="topic"]').first().click();
  await page.waitForFunction(() => window.bookmarkWrites.some((w) => w.type === 'tag'));
  assert.equal(await page.locator('[data-chip="s:pending"] .bm-n').textContent(), '10', '의도를 정하면 X 대기가 풀림');
});

test('폰 390: 한 열, 가로 넘침 없음, 상세 판정 버튼 48px 이상, 14px 미만 글자 없음', async (t) => {
  const { page, errors } = await open(t, { width: 390, height: 844 });
  const m = await page.evaluate(() => {
    const small = [];
    for (const el of document.querySelectorAll('.bm *')) {
      if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (px < 14) small.push(el.className + ':' + px);
    }
    return { overflow: document.documentElement.scrollWidth - innerWidth, cols: getComputedStyle(document.querySelector('.bm-cards')).gridTemplateColumns.split(' ').length, small };
  });
  await page.locator('.bm-card [data-open]').first().click();
  const jb = await page.locator('.bm-jb2').first().evaluate((el) => Math.round(el.getBoundingClientRect().height));
  assert.equal(m.overflow, 0);
  assert.equal(m.cols, 1);
  assert.ok(jb >= 48);
  assert.deepEqual(m.small, []);
  assert.deepEqual(errors, []);
});

test('캡처 (BM_SHOTS 폴더가 있을 때만)', async (t) => {
  const dir = process.env.BM_SHOTS;
  if (!dir) return t.skip('BM_SHOTS 없음');
  await fs.mkdir(dir, { recursive: true });
  /* 보이는 그림이 다 실리고 화면이 멎은 모습을 저장 */
  const shoot = async (page, name) => {
    await untilTrue(page, () => [...document.querySelectorAll('.bm img')].every((img) => {
      const box = img.getBoundingClientRect();
      return img.complete || !box.width || box.bottom < 0 || box.top > innerHeight;
    }));
    await fs.writeFile(path.join(dir, name), await untilSettled(page, async () => (await page.screenshot()).toString('base64')), 'base64');
  };
  const sizes = [['pc', 1440, 900], ['fhd', 1920, 1080], ['hd', 1280, 720], ['phone', 390, 844]];
  for (const theme of ['light', 'dark']) {
    for (const [name, w, h] of sizes) {
      const { page } = await open(t, { width: w, height: h, theme });
      await shoot(page, `${name}-${theme}.png`);
      await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
      await page.waitForSelector('.bm-detail .bm-topic');
      await shoot(page, `${name}-${theme}-detail.png`);
    }
  }
});


test('검색 칸은 다시 그려지지 않아 공백이 남고 한글 조합이 끊기지 않음', async (t) => {
  const { page } = await open(t);
  await page.locator('#bm-q').evaluate((el) => { el.dataset.same = '1'; });
  await page.locator('#bm-q').click();
  await page.keyboard.type('kgh 1');
  assert.equal(await page.locator('#bm-q').inputValue(), 'kgh 1');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'bm-q');
  await page.locator('#bm-q').fill('');
  const cdp = await page.context().newCDPSession(page);
  await page.locator('#bm-q').click();
  await cdp.send('Input.imeSetComposition', { text: 'ㅎ', selectionStart: 1, selectionEnd: 1 });
  await cdp.send('Input.imeSetComposition', { text: '하', selectionStart: 1, selectionEnd: 1 });
  assert.equal(await page.locator('#bm-q').evaluate((el) => el.dataset.same), '1', '조합 중 칸이 그대로');
  await cdp.send('Input.insertText', { text: '하' });
  assert.equal(await page.locator('#bm-q').inputValue(), '하');
  assert.equal(await page.locator('#bm-q').evaluate((el) => el.dataset.same), '1');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'bm-q');
});

test('칩과 날짜 버튼을 키보드로 눌러도 초점이 그 버튼에 남음', async (t) => {
  const { page } = await open(t);
  await page.locator('#bm-q').click();
  await page.locator('[data-chip="s:soon"]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.chip), 's:soon');
  await openCond(page);
  await page.locator('[data-act="dprev"]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.act), 'dprev');
});

test('상세에서 j 와 k 와 카드 눌러 바꾸기는 주소를 따라가고 항목을 안 쌓으며 Esc 한 번에 닫힘', async (t) => {
  const { page } = await open(t);
  const len0 = await page.evaluate(() => history.length);
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  const first = await page.evaluate(() => location.hash);
  await page.keyboard.press('j');
  const second = await page.evaluate(() => location.hash);
  assert.notEqual(second, first, '주소가 새 카드로');
  assert.match(second, /\/i(:|%3A)/i);
  assert.equal(await page.evaluate(() => history.length), len0 + 1, 'j 는 항목을 안 쌓음');
  await page.keyboard.press('k');
  assert.equal(await page.evaluate(() => location.hash), first);
  await page.locator('.bm-card[data-id="kgh3"] [data-open]').click();
  assert.match(await page.evaluate(() => location.hash), /i(:|%3A)kgh3$/i);
  assert.equal(await page.evaluate(() => history.length), len0 + 1, '상세가 열린 채 카드를 또 눌러도 안 쌓음');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => location.hash === '#bookmarks');
  assert.equal(await page.locator('.bm-detail').isVisible(), false);
});

test('없는 날짜 주소는 날짜 없는 방으로 열림', async (t) => {
  const { page, errors } = await open(t, { hash: '#bookmarks/2026-13-45' });
  assert.equal(await page.evaluate(() => location.hash), '#bookmarks');
  assert.equal((await ids(page)).length, 14);
  assert.deepEqual(errors, []);
});

test('목록이 늘 때 앞 카드를 다시 그리지 않고 새 카드만 덧붙임', async (t) => {
  const more = Array.from({ length: 90 }, (_, i) => xItem('xm' + i));
  const { page } = await open(t, { extra: more });
  const before = await page.locator('.bm-card').count();
  await page.locator('.bm-card').first().evaluate((el) => { el.dataset.keepme = '1'; });
  await page.locator('.bm-scroll').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForFunction((n) => document.querySelectorAll('.bm-card').length > n, before);
  assert.equal(await page.locator('.bm-card').first().evaluate((el) => el.dataset.keepme), '1', '첫 카드가 그대로');
  assert.ok((await page.locator('.bm-card').count()) > before);
});

test('되돌리기가 권한 거절이면 상태를 그대로 두고 경고', async (t) => {
  const { page } = await open(t);
  const first = (await ids(page))[0];
  await page.keyboard.press('2');
  await page.waitForFunction(() => window.bookmarkWrites.length === 1);
  await page.evaluate(() => { window.denyNow = true; });
  await page.keyboard.press('z');
  await page.waitForSelector('.bm-toast.warn');
  assert.equal(await page.locator(`.bm-card[data-id="${first}"] .bm-jt`).textContent(), '곧');
  await page.evaluate(() => { window.denyNow = false; });
  await page.keyboard.press('z');
  await page.waitForFunction(() => window.bookmarkWrites.length === 2);
});

test('열람 화면에서는 판정 뒤 넘어가지 않고, 같은 키를 다시 누르면 그 카드만 취소', async (t) => {
  const { page } = await open(t);
  const first = await page.locator('.bm-card.is-sel').getAttribute('data-id');
  await page.keyboard.press('3');
  await page.waitForFunction(() => window.bookmarkWrites.length === 1);
  assert.equal(await page.locator('.bm-card.is-sel').getAttribute('data-id'), first);
  await page.keyboard.press('3');
  await page.waitForFunction(() => window.bookmarkWrites.length === 2);
  assert.deepEqual(await writes(page), [`priority:${first}:someday`, `priority:${first}:`]);
});

test('상세를 연 채 위 칩으로 목록을 바꿔도 숫자 키는 상세의 항목을 판정', async (t) => {
  const { page } = await open(t);
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  await openCond(page);
  await page.locator('.bm-arr[data-arr="yt"]').click();
  await page.keyboard.press('Escape');
  await page.locator('.bm-dscroll').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('3');
  await page.waitForFunction(() => window.bookmarkWrites.length === 1);
  assert.deepEqual(await writes(page), ['priority:kgh1:someday']);
  assert.match(await page.evaluate(() => location.hash), /i(:|%3A)kgh1$/i);
});

test('들어온 날이 없는 항목은 날짜 정렬 끝에 따로 묶임', async (t) => {
  const { page } = await open(t, { extra: [link('nodate', 'memo', { addedAt: null })] });
  assert.equal((await ids(page)).at(-1), 'nodate');
  assert.match(await page.locator('.bm-gh2').last().textContent(), /날짜 없음/);
});

test('분류는 늘 펼쳐져 있고 누르면 보내기를 기다리지 않고 바로 바뀌어 이어서 고름', async (t) => {
  const { page } = await open(t);
  await page.locator('.bm-card[data-id="x1"] [data-open]').click();
  await page.evaluate(() => { window.holdWrites = new Promise((r) => { window.releaseWrites = r; }); });
  const chip = page.locator('.bm-detail [data-tag="topic"]').first();
  await chip.click();
  assert.equal(await chip.getAttribute('aria-pressed'), 'true', '보내는 중에도 눌린 모양');
  assert.equal(await page.locator('.bm-detail [data-part="tags"] details').count(), 0, '접는 칸 없음');
  await chip.click();
  assert.equal(await chip.getAttribute('aria-pressed'), 'false', '이어서 다시 고름');
  await page.evaluate(() => window.releaseWrites());
});

test('연달아 누른 판정이 둘 다 거부되면 저장 안 된 값이 남지 않음', async (t) => {
  const { page } = await open(t);
  await page.locator('.bm-card[data-id="x1"] [data-open]').click();
  await page.evaluate(() => { window.denyNow = true; window.holdWrites = new Promise((r) => { window.releaseWrites = r; }); });
  await page.locator('.bm-jbig [data-j="soon"]').click();
  await page.locator('.bm-jbig [data-j="someday"]').click();
  assert.equal(await page.locator('.bm-jbig [data-j="someday"]').getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => window.releaseWrites());
  await page.waitForSelector('.bm-toast.warn');
  await page.waitForFunction(() => !document.querySelector('.bm-jbig [aria-pressed="true"]'));
  assert.equal(await page.locator('.bm-card[data-id="x1"] .bm-jt').count(), 0);
});

test('영상 트윗 상세는 그 자리에서 트는 video, 다시 그려도 같은 요소', async (t) => {
  const clip = xItem('x9', { addedAt: T, pending: undefined, media: { kind: 'tweet', text: '영상', who: { name: '작가', handle: 'a' }, photos: [], video: { poster: 'https://pbs.twimg.com/p.jpg', src: 'https://video.twimg.com/v.mp4' } } });
  const { page } = await open(t, { hash: '#bookmarks/' + T + '/i:x9', extra: [clip] });
  const video = page.locator('.bm-detail video.bm-dvid');
  assert.equal(await video.getAttribute('src'), 'https://video.twimg.com/v.mp4');
  assert.equal(await page.locator('.bm-detail .bm-dpic').count(), 0, '포스터 그림을 겹쳐 두지 않음');
  await video.evaluate((v) => { v.dataset.same = '1'; });
  await page.locator('.bm-detail [data-tag="topic"]').first().click();
  await page.waitForFunction(() => window.bookmarkWrites.some((w) => w.type === 'tag'));
  assert.equal(await video.getAttribute('data-same'), '1');
});

/* 태그 달린 내 북마크 넷과 단체방 하나 */
const tagged = [
  xItem('t1', { pending: undefined, axes: { intent: ['learn'], topic: ['dev'], domain: 'wm', form: 'video', status: 'unsorted' } }),
  xItem('t2', { pending: undefined, axes: { intent: [], topic: ['dev', 'art'], domain: null, form: 'video', status: 'unsorted' } }),
  xItem('t3', { pending: undefined, axes: { intent: [], topic: ['game'], domain: 'wm', form: 'thread', status: 'unsorted' } }),
  link('tg', 'kakao-group', { axes: { intent: [], topic: ['dev'], domain: null, form: 'article', status: 'unsorted' } }),
];
const chip = (page, key) => page.locator('.bm [data-chip="' + key + '"]');
const count = async (page, key) => {
  const c = key.startsWith('t:deck:') ? page.locator('.bm-nav[data-nav="' + key.slice(7) + '"]') : chip(page, key);
  return Number(await c.locator('.bm-n').textContent());
};

test('처음 온 기기는 내 북마크만, 단체방과 모두는 칩으로 바꾸고 고른 목록은 남음', async (t) => {
  const { page, context } = await open(t, { scope: '' });
  assert.equal(await chip(page, 'l:personal').getAttribute('aria-pressed'), 'true');
  const mine = await ids(page);
  assert.equal(mine.some((id) => id.startsWith('kg')), false);
  assert.equal(await count(page, 'l:personal'), mine.length);
  assert.equal(await page.locator('[data-act="reset"]').count(), 0, '목록 선택은 조건이 아님');
  await tap(page, 'l:collected');
  assert.equal((await ids(page)).every((id) => id.startsWith('kg') || id === 'folded' || id === 'oldkg'), true);
  assert.equal(await count(page, 'l:collected'), (await ids(page)).length);
  const kept = await context.storageState();
  assert.ok(JSON.stringify(kept).includes('collected'));
});

test('태그 칩: 한 칸 안은 하나만 맞으면 되고 칸끼리는 다 맞아야 함, 칩 숫자가 누른 결과와 같음', async (t) => {
  const { page, errors } = await open(t, { scope: 'personal', extra: tagged });
  assert.equal(await count(page, 't:topic:dev'), 2, '가려진 단체방은 안 셈');
  await tap(page, 't:topic:dev');
  assert.deepEqual((await ids(page)).sort(), ['t1', 't2']);
  assert.equal(await count(page, 't:topic:game'), 1, '같은 칸의 다른 값은 그대로 셈');
  await tap(page, 't:topic:game');
  assert.deepEqual((await ids(page)).sort(), ['t1', 't2', 't3']);
  assert.equal(await count(page, 't:deck:WM'), 2);
  await tap(page, 't:deck:WM');
  assert.deepEqual((await ids(page)).sort(), ['t1', 't3']);
  assert.deepEqual(await page.locator('.bm-on').evaluateAll((els) => els.map((e) => e.dataset.un)), ['t:topic:dev', 't:topic:game', 't:deck:WM']);
  await page.locator('.bm-on[data-un="t:topic:dev"]').click();
  assert.deepEqual(await ids(page), ['t3']);
  await page.locator('[data-act="reset"]').click();
  assert.equal(await page.locator('.bm-on').count(), 0);
  const none = await count(page, 't:topic:');
  await tap(page, 't:topic:');
  const left = await ids(page);
  assert.equal(left.length, none);
  assert.equal(left.some((id) => /^t\d/.test(id)), false, '태그 없음은 태그 없는 것만');
  assert.deepEqual(errors, []);
});

test('카드에 태그가 보이고 누르면 그 태그로 거름, 검색도 태그 이름을 찾음', async (t) => {
  const { page } = await open(t, { extra: tagged });
  assert.deepEqual(await page.locator('.bm-card[data-id="t1"] .bm-ctag').allTextContents(), ['배우기', 'WM', '개발']);
  await page.locator('.bm-card[data-id="t1"] .bm-ctag', { hasText: '개발' }).click();
  assert.deepEqual((await ids(page)).sort(), ['t1', 't2', 'tg']);
  assert.equal(await page.locator('.bm-detail').isVisible(), false, '태그를 눌러도 상세는 안 열림');
  await page.locator('[data-act="reset"]').click();
  await page.locator('#bm-q').fill('그림');
  assert.deepEqual(await ids(page), ['t2']);
});

test('가려진 목록에만 있으면 그렇게 말하고 모두 보기로 풀림, 줄의 단체방 칩은 바로 보여 줌', async (t) => {
  const { page } = await open(t, { scope: 'personal' });
  await page.locator('#bm-q').fill('kgh1');
  assert.match(await page.locator('.bm-empty').textContent(), /다른 목록/);
  await page.locator('[data-act="scopeall"]').click();
  assert.deepEqual(await ids(page), ['kgh1']);
  await tap(page, 'l:personal');
  await page.locator('[data-act="reset"]').click();
  await openCond(page);
  await page.locator('.bm-arr[data-arr="kgH"]').click();
  await page.keyboard.press('Escape');
  assert.ok((await ids(page)).includes('kgh1'));
  await page.locator('[data-act="reset"]').click();
  assert.equal(await chip(page, 'l:personal').getAttribute('aria-pressed'), 'true', '해제하면 고른 목록으로 돌아옴');
});

test('날짜 주소로 바로 들어오면 내 북마크로 골라 둔 기기에서도 단체방이 보임', async (t) => {
  const { page } = await open(t, { scope: 'personal', hash: '#bookmarks/' + T });
  assert.ok((await ids(page)).includes('kgh1'));
});

test('기간은 칩 넷에서 바로 고르고 정렬은 목록에서 고름', async (t) => {
  const { page } = await open(t);
  await tap(page, 'c:1');
  assert.equal((await ids(page)).includes('edge1'), false);
  await tap(page, 'c:2');
  assert.ok((await ids(page)).includes('edge1'));
  await tap(page, 'c:0');
  await page.locator('.bm-sort').selectOption('priority');
  assert.equal((await ids(page))[0], 'x2', '곧으로 판정한 것이 앞');
  await page.locator('.bm-sort').selectOption('old');
  assert.ok((await ids(page)).indexOf('x1') < (await ids(page)).indexOf('oldkg'));
});

test('여러 개 골라 분류는 합쳐서 커밋 하나, 조건을 바꾸면 고른 것이 비고 Esc 로 끝남', async (t) => {
  const { page } = await open(t, { scope: 'personal', extra: tagged });
  await page.locator('[data-pa="start"]').click();
  await page.locator('.bm-card[data-id="t1"] [data-open]').click();
  await page.locator('.bm-card[data-id="t3"] .bm-ctag').first().click();
  assert.equal(await page.locator('.bm-detail').isVisible(), false, '고르는 중에는 상세가 안 열림');
  assert.match(await page.locator('.bm-pbar b').textContent(), /2건/);
  await page.locator('[data-pa="menu"]').click();
  await page.locator('[data-pt="topic"][data-value="art"]').click();
  await page.locator('[data-pa="apply"]').click();
  await page.waitForFunction(() => window.bookmarkWrites.length === 2);
  assert.equal(await page.evaluate(() => window.batches), 1);
  const sent = await page.evaluate(() => window.bookmarkWrites.map((w) => [w.target, w.topic, w.intent, w.domain]));
  assert.deepEqual(sent.sort(), [['t1', ['dev', 'art'], ['learn'], 'wm'], ['t3', ['game', 'art'], [], 'wm']]);
  assert.equal(await count(page, 't:topic:art'), 3);
  await page.locator('.bm-card[data-id="t1"] [data-open]').click();
  await tap(page, 't:topic:game');
  assert.match(await page.locator('.bm-pbar b').textContent(), /0건/);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.bm-pbar').count(), 0);
});

test('Shift 로 사이를 다 고르고 한꺼번에 버림, 되돌리기 한 번에 전부 돌아옴', async (t) => {
  const { page } = await open(t);
  /* 같은 날은 id 차례: folded, kgh1, kgh2, kgh3 */
  await page.locator('.bm-card[data-id="folded"] [data-open]').click({ modifiers: ['Control'] });
  await page.locator('.bm-card[data-id="kgh3"] [data-open]').click({ modifiers: ['Shift'] });
  assert.equal(await page.locator('.bm-card.is-picked').count(), 4);
  await page.locator('[data-pj="drop"]').click();
  await page.waitForFunction(() => window.bookmarkWrites.length === 4);
  assert.equal(await page.locator('[data-chip="s:drop"] .bm-n').textContent(), '4');
  await page.locator('.bm-toast [data-act="undo"]').click();
  await page.waitForFunction(() => window.bookmarkWrites.length === 8);
  assert.equal(await page.locator('[data-chip="s:drop"] .bm-n').textContent(), '0');
});

test('여러 개 저장이 권한에서 막히면 되돌리고 고른 것이 남음, 네트워크 실패는 큐로', async (t) => {
  const { page } = await open(t);
  const first = (await ids(page))[0];
  await page.locator('.bm-card[data-id="' + first + '"] [data-open]').click({ modifiers: ['Control'] });
  await page.evaluate(() => { window.denyNow = true; });
  await page.locator('[data-pj="drop"]').click();
  await page.waitForSelector('.bm-toast.warn');
  assert.equal(await page.locator('[data-chip="s:drop"] .bm-n').textContent(), '0');
  assert.match(await page.locator('.bm-pbar b').textContent(), /1건/);
  await page.evaluate(() => { window.denyNow = false; window.failNow = true; });
  await page.locator('[data-pj="drop"]').click();
  await page.waitForFunction(() => (window.queued || []).length === 1);
  assert.equal(await page.locator('[data-chip="s:drop"] .bm-n').textContent(), '1');
});

test('폰: 검색 칸을 눌러 조건 목록을 열고 고르면 켜진 조건이 목록 위에 뜸', async (t) => {
  const { page } = await open(t, { width: 390, height: 844, extra: tagged });
  assert.equal(await chip(page, 't:topic:dev').isVisible(), false);
  await page.locator('#bm-q').click();
  assert.ok((await chip(page, 't:topic:dev').boundingBox()).height >= 48);
  await chip(page, 't:topic:dev').click();
  assert.equal(await page.locator('.bm-on').count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
});

test('여러 개 판정한 것은 대기 목록에서 빠져 전체 선택에 다시 안 들어감, 되돌린 카드는 다음 이동에 다시 나옴', async (t) => {
  const { page } = await open(t);
  await pendingView(page);
  await page.locator('[data-pa="start"]').click();
  for (const id of ['kgh1', 'kgh2']) await page.locator('.bm-card[data-id="' + id + '"] [data-open]').click();
  await page.locator('[data-pj="drop"]').click();
  await page.waitForFunction(() => window.bookmarkWrites.length === 2 && !document.querySelector('[data-pa="all"]').disabled);
  assert.equal((await ids(page)).includes('kgh1'), false);
  await page.locator('[data-pa="all"]').click();
  assert.match(await page.locator('.bm-pbar b').textContent(), /^9건/);
  assert.equal(await page.locator('[data-chip="s:drop"] .bm-n').textContent(), '2');
  await page.locator('[data-act="undo"]').click();
  await page.waitForFunction(() => window.bookmarkWrites.length === 4);
  await page.locator('[data-pa="stop"]').click();
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  await page.keyboard.press('3');
  assert.equal(await page.locator('.bm-card.is-sel').getAttribute('data-id'), 'kgh2');
});

test('한 건 판정으로 제자리에 남은 카드도 전체 선택에서 빠짐', async (t) => {
  const { page } = await open(t);
  await pendingView(page);
  await page.keyboard.press('3');
  const seen = (await ids(page)).length;
  await page.locator('[data-pa="start"]').click();
  await page.locator('[data-pa="all"]').click();
  assert.match(await page.locator('.bm-pbar b').textContent(), new RegExp('^' + (seen - 1) + '건'));
});

test('여러 개에 태그를 달고 Z 한 번에 전 값으로, 막히면 고른 분류가 남음', async (t) => {
  const { page } = await open(t, { scope: 'personal', extra: tagged });
  await page.locator('.bm-card[data-id="t1"] [data-open]').click({ modifiers: ['Control'] });
  await page.locator('[data-pa="menu"]').click();
  await page.locator('[data-pt="topic"][data-value="game"]').click();
  await page.evaluate(() => { window.denyNow = true; });
  await page.locator('[data-pa="apply"]').click();
  await page.waitForSelector('.bm-toast.warn');
  assert.equal(await page.locator('[data-pt="topic"][data-value="game"]').getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => { window.denyNow = false; });
  await page.locator('[data-pa="apply"]').click();
  await page.waitForFunction(() => window.bookmarkWrites.length === 1);
  await page.keyboard.press('Escape');
  await page.locator('.bm-toast [data-act="undo"]').click();
  await page.waitForFunction(() => window.bookmarkWrites.some((w, i) => i && w.type === 'tag'));
  const back = await page.evaluate(() => window.bookmarkWrites.filter((w) => w.type === 'tag').at(-1));
  assert.deepEqual([back.target, back.domain, back.topic, back.intent], ['t1', 'wm', ['dev'], ['learn']]);
  assert.deepEqual(await page.locator('.bm-card[data-id="t1"] .bm-ctag').allTextContents(), ['배우기', 'WM', '개발']);
});

test('목록에서 사라진 카드는 선택에서도 빠짐', async (t) => {
  const { page } = await open(t, { scope: 'personal', extra: tagged });
  await tap(page, 't:topic:dev');
  await page.locator('.bm-card[data-id="t1"] [data-open]').click();
  await page.locator('.bm-card[data-id="t1"] [data-open]').click({ modifiers: ['Control'] });
  await page.locator('.bm-detail [data-tag="topic"][data-value="dev"]').click();
  await page.locator('.bm-detail [data-act="close"]').click();
  await page.waitForFunction(() => location.hash === '#bookmarks');
  assert.deepEqual(await ids(page), ['t2']);
  assert.match(await page.locator('.bm-pbar b').textContent(), /^0건/);
});

test('상세를 연 채 끈 날짜는 닫아도 안 돌아오고, 뒤로 앞으로 가도 태그 조건이 남음', async (t) => {
  const { page } = await open(t, { extra: tagged });
  await openCond(page);
  await page.locator('[data-act="dprev"]').click();
  await page.keyboard.press('Escape');
  await page.locator('.bm-card[data-id="edge1"] [data-open]').click();
  await page.locator('.bm-on[data-un="range"]').click();
  const n = (await ids(page)).length;
  await page.locator('.bm-detail [data-act="close"]').click();
  await page.waitForFunction(() => !document.querySelector('.has-detail'));
  await page.waitForTimeout(100);   // 재움-의도: 늦게 온 뒤로 가기가 끈 날짜를 되살리나 지켜보는 시간. 안 와야 통과라 기다릴 신호 없음
  assert.equal((await ids(page)).length, n);
  assert.equal(await page.locator('.bm-on').count(), 0);
  await tap(page, 't:topic:dev');
  await page.locator('.bm-card[data-id="t1"] [data-open]').click();
  await page.goBack();
  await page.waitForFunction(() => !document.querySelector('.has-detail'));
  await page.goForward();
  await page.waitForSelector('.has-detail');
  assert.deepEqual(await page.locator('.bm-on').evaluateAll((els) => els.map((e) => e.dataset.un)), ['t:topic:dev']);
});

test('줄의 단체방을 켠 뒤 조건을 하나씩 꺼도 고른 목록으로 돌아오고 초점이 이어짐', async (t) => {
  const { page } = await open(t, { scope: 'personal' });
  const n = (await ids(page)).length;
  await openCond(page);
  await page.locator('.bm-arr[data-arr="kgH"]').click();
  await page.keyboard.press('Escape');
  await page.locator('.bm-on').first().focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'bm-on');
  await page.keyboard.press('Enter');
  assert.equal((await ids(page)).length, n);
  assert.equal(await chip(page, 'l:personal').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.pa), 'start');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.pa), 'all');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('j');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.bm-card.is-picked').count(), 1, 'Enter 로도 고름');
});

test('작은 폰: 분류 판의 추가 버튼이 화면 안, 조건 칩을 눌러도 목록 스크롤이 그대로', async (t) => {
  const { page } = await open(t, { width: 390, height: 664, extra: tagged });
  await page.locator('[data-pa="start"]').click();
  await page.locator('.bm-card [data-open]').first().click();
  await page.locator('[data-pa="menu"]').click();
  /* 실제 축 크기만큼 채움 */
  await page.evaluate(() => { const g = document.querySelector('.bm-pscroll .bm-tg'); for (let i = 0; i < 60; i++) g.append(g.querySelector('.bm-tag').cloneNode(true)); });
  const box = await page.locator('[data-pa="apply"]').boundingBox();
  assert.ok(box.y > 0 && box.y + box.height <= 664, JSON.stringify(box));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 480 });
  await page.locator('#bm-q').click();
  const before = await page.locator('.bm-conds').evaluate((el) => { el.scrollTop = 120; return el.scrollTop; });
  assert.ok(before > 0);
  await page.locator('.bm-conds').evaluate((el) => { const r = el.getBoundingClientRect(); [...el.querySelectorAll('.bm-chip')].find((c) => c.getBoundingClientRect().top > r.top + 4 && c.dataset.chip.startsWith('t:')).click(); });
  assert.ok(await page.locator('.bm-conds').evaluate((el) => el.scrollTop) > 0);
});

test('출처와 상태도 여러 개 켤 수 있고 0건인 아이콘은 자리를 지킨 채 못 누름', async (t) => {
  const { page } = await open(t, { extra: tagged });
  await tap(page, 'r:youtube');
  await tap(page, 'r:edge');
  assert.deepEqual((await ids(page)).sort(), ['edge1', 'yt1']);
  assert.equal(await chip(page, 't:form:video').isDisabled(), true);
  await page.locator('[data-act="reset"]').click();
  await tap(page, 's:soon');
  assert.deepEqual(await ids(page), ['x2']);
  await page.locator('.bm-card[data-id="x2"] [data-open]').click();
  await page.locator('.bm-jbig [data-j="drop"]').click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => location.hash === '#bookmarks');
  await tap(page, 's:drop');
  assert.deepEqual(await ids(page), ['x2']);
  assert.deepEqual(await page.locator('.bm-on').evaluateAll((els) => els.map((e) => e.dataset.un)), ['s:soon', 's:drop']);
});

test('목록과 상세의 폭: 끌기, 방향키, 두 번 누르기, 새로 열어도 남음, 양쪽 최소 폭', async (t) => {
  const { page } = await open(t);
  await page.locator('.bm-card[data-id="x1"] [data-open]').click();
  const bar = page.locator('.bm-split');
  const width = () => page.locator('.bm-detail').evaluate((el) => Math.round(el.getBoundingClientRect().width));
  const start = await width();
  const drag = async (x) => { const b = await bar.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + 100); await page.mouse.down(); await page.mouse.move(x, b.y + 100, { steps: 4 }); await page.mouse.up(); };
  await drag(900);
  const small = await width();
  assert.ok(small < start - 100 && Math.abs(small - 535) < 20, start + ' -> ' + small);
  await bar.focus();
  await page.keyboard.press('ArrowLeft');
  assert.ok(await width() > small + 30);
  assert.match(await page.evaluate(() => location.hash), /x1$/, '방향키가 카드를 옮기지 않음');
  const kept = await page.evaluate(() => localStorage.getItem('karmolab.mydash.bm.split'));
  assert.equal(Number(kept) > 25, true);
  await drag(10);
  assert.ok(await page.locator('.bm-left').evaluate((el) => el.getBoundingClientRect().width) >= 420, '목록 최소 폭');
  await page.keyboard.press('ArrowRight');
  const back = await width();
  assert.ok(back < 1440 - 424 - 30, '끝에서 한 번 눌러도 바로 움직임: ' + back);
  await drag(1430);
  assert.ok(await width() >= 399, '상세 최소 폭');
  await bar.dblclick();
  assert.equal(await width(), start);
});

test('크게 보기: 내용이 방을 채우고 밑의 목록은 자리를 지키며 F 와 버튼으로 오감, 고른 모양이 남음', async (t) => {
  const more = Array.from({ length: 60 }, (_, i) => xItem('xm' + i));
  const { page, errors } = await open(t, { extra: more });
  await page.locator('.bm-card[data-id="x3"] [data-open]').click();
  await page.locator('[data-act="wide"]').click();
  const geo = await page.evaluate(() => { const a = document.querySelector('.bm').getBoundingClientRect(), b = document.querySelector('.bm-detail').getBoundingClientRect(); return [a.width - b.width, a.height - b.height].map(Math.round); });
  assert.ok(geo[0] <= 2 && geo[1] <= 2, '방 전체: ' + geo);
  assert.equal(await page.locator('.bm-left').evaluate((el) => el.inert), true);
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'bm-dmain', '방향키와 Space 로 글을 내림');
  const sides = await page.evaluate(() => ['.bm-dmain', '.bm-dside'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().width)));
  assert.ok(sides[0] > sides[1] * 2, '내용이 조작 칸보다 넓음: ' + sides);
  await page.keyboard.press('j');
  assert.match(await page.evaluate(() => location.hash), /x4$/);
  assert.equal(await page.evaluate(() => document.activeElement?.className), 'bm-dmain', '넘겨도 초점이 남음');
  await page.keyboard.press('f');
  assert.equal(await page.locator('.bm.is-wide').count(), 0);
  assert.equal(await page.locator('.bm-left').evaluate((el) => el.inert), false);
  await page.keyboard.press('f');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => location.hash === '#bookmarks');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.open), 'x4', '보던 카드로 초점');
  await page.locator('.bm-card[data-id="x4"] [data-open]').click();
  assert.equal(await page.locator('.bm.is-wide').count(), 1, '다음에도 크게');
  assert.deepEqual(errors, []);
});

test('사진이 여러 장이면 상세에 전부, 조건 목록은 검색 칸에서 열리고 글을 치거나 밖을 누르면 닫힘', async (t) => {
  const album = xItem('x8', { addedAt: T, media: { kind: 'tweet', text: '여러 장', who: { name: '작가', handle: 'a' }, photos: [1, 2, 3].map((n) => ({ url: 'https://pics.test/' + n + '.svg', w: 300, h: 400 })) } });
  const { page } = await open(t, { extra: [album] });
  await page.locator('.bm-card[data-id="x8"] .bm-cap').click({ position: { x: 4, y: 4 } });
  assert.equal(await page.locator('.bm-detail .bm-dpic').count(), 3, '카드 글자 자리를 눌러도 열림');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => location.hash === '#bookmarks');
  const conds = page.locator('.bm-conds');
  assert.equal(await conds.isVisible(), false);
  await page.locator('#bm-q').click();
  assert.equal(await conds.isVisible(), true);
  await page.keyboard.type('여');
  assert.equal(await conds.isVisible(), false);
  await page.locator('#bm-q').click();
  await page.locator('[data-pa="start"]').click();
  assert.equal(await conds.isVisible(), false);
  await page.setViewportSize({ width: 860, height: 900 });
  await page.locator('[data-act="decks"]').click();
  assert.equal(await page.locator('.bm-side').isVisible(), true, '좁은 창의 덱 단추는 옆 목록을 띄움');
  assert.equal(await conds.isVisible(), false);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.bm-side').isVisible(), false);
});

test('폰 폭에서 연 상세를 넓은 창으로 바꾸면 목록이 다시 눌림, j 뒤 Enter 는 보이는 카드를 엶', async (t) => {
  const { page } = await open(t, { width: 390, height: 800 });
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  const inert = () => page.locator('.bm-left').evaluate((el) => el.inert);
  assert.equal(await inert(), true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForFunction(() => !document.querySelector('.bm-left').inert);
  await page.locator('.bm-card[data-id="kgh2"] [data-open]').click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => location.hash === '#bookmarks');
  await page.keyboard.press('j');
  const cur = await page.locator('.bm-card.is-sel').getAttribute('data-id');
  assert.notEqual(cur, 'kgh2');
  await page.keyboard.press('Enter');
  assert.ok((await page.evaluate(() => decodeURIComponent(location.hash))).endsWith('i:' + cur));
});

test('날짜 판은 화면 안에서 스크롤, 폰 분류 판은 닫기 버튼으로 닫힘, 폰 상세의 알림은 위에', async (t) => {
  const many = Array.from({ length: 70 }, (_, i) => link('old' + i, 'edge', { addedAt: kst(-i - 2) }));
  const { page } = await open(t, { width: 390, height: 844, extra: many });
  await openCond(page);
  await page.locator('[data-act="dpick"]').click();
  const pop = await page.locator('.bm-pop').evaluate((el) => ({ bottom: el.getBoundingClientRect().bottom, scroll: el.scrollHeight > el.clientHeight }));
  assert.ok(pop.bottom <= 844 && pop.scroll, JSON.stringify(pop));
  await openCond(page);
  await page.locator('[data-act="dpick"]').click();
  await page.keyboard.press('Escape');
  await page.locator('[data-pa="start"]').click();
  await page.locator('.bm-card [data-open]').first().click();
  await page.locator('[data-pa="menu"]').click();
  await page.locator('.bm-pfoot [data-pa="menu"]').click();
  assert.equal(await page.locator('.bm-pmenu').count(), 0);
  await page.locator('[data-pa="stop"]').click();
  await page.locator('.bm-card [data-open]').first().click();
  await page.locator('.bm-jbig [data-j="soon"]').click();
  assert.ok((await page.locator('.bm-toast').boundingBox()).y < 100);
});

test('직접 쓰는 카드는 다른 항목과 섞여 뜨고, 작업 상태가 제목 앞에, 보관된 판정 이벤트를 덮음', async (t) => {
  const card = `---\nid: orb\ntitle: 경험치 오브 발광\ntype: task\nstatus: 확인 중\ndecks: [WM, 화면]\ntags: [dev]\nadded: ${T}\n---\n\n노트북에서 확인 중.\n`;
  const kept = { events: [{ v: 1, at: `${T}T01:00:00.000Z`, device: 'abcdef', type: 'deck', target: 'card:orb', deck: ['WM', '보관'] }] };
  const { page, errors } = await open(t, { files: { 'cards/orb.md': card, 'cards/README.md': '# 카드', 'data/bookmarks/card-events.json': kept } });
  assert.match(await page.locator('.bm-card[data-id="card:orb"]').textContent(), /\[확인 중\] 경험치 오브 발광/);
  assert.equal(await page.locator('.bm-conds [aria-label^="카드"]').count(), 0, '카드는 출처가 아님');
  await page.evaluate(() => document.querySelectorAll('.bm-side details').forEach((d) => { d.open = true; }));
  await page.locator('.bm-nav[data-nav="보관"]').click();
  assert.deepEqual(await ids(page), ['card:orb']);
  assert.deepEqual(errors, []);
});

test('어느 항목이든 상세에서 새 덱 이름을 적으면 덱이 붙고 덱 칸에 뜸', async (t) => {
  const { page, errors } = await open(t);
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  await page.locator('[data-act="deckadd"]').click();
  await page.locator('.bm-detail [data-newdeck]').fill('WM UI');
  await page.locator('.bm-detail [data-newdeck]').press('Enter');
  await page.waitForFunction(() => window.bookmarkWrites.length === 1);
  const sent = await page.evaluate(() => window.bookmarkWrites[0]);
  assert.deepEqual([sent.type, sent.target, sent.deck], ['deck', 'kgh1', ['WM UI']]);
  assert.equal(await page.locator('.bm-detail [data-tag="deck"][data-value="WM UI"]').getAttribute('aria-pressed'), 'true');
  if (process.env.BM_CARD_SHOT) await page.screenshot({ path: process.env.BM_CARD_SHOT });
  assert.deepEqual(errors, []);
});

test('덱에 넣기는 분류 판정이 아니라서 대기에 남고 deck 이벤트만 보냄. Escape 는 저장하지 않음', async (t) => {
  const { page, errors } = await open(t);
  await pendingView(page);
  const first = (await ids(page))[0];
  const before = await page.locator('[data-chip="s:pending"] .bm-n').textContent();
  await page.locator('.bm-card[data-id="' + first + '"] [data-open]').click();
  const input = page.locator('.bm-detail [data-newdeck]');
  await page.locator('[data-act="deckadd"]').click();
  await input.fill('버릴 이름');
  await input.press('Escape');
  assert.equal(await input.count(), 0, 'Escape 는 덱 추가 판만 닫음');
  await page.locator('[data-act="deckadd"]').click();
  await input.fill('적다 만 이름');
  await page.locator('.bm-dttl').click();
  await page.locator('[data-act="deckadd"]').click();
  await page.locator('[data-act="deckadd"]').click();
  await input.fill('WM');
  await input.press('Enter');
  await page.waitForFunction(() => window.bookmarkWrites.length >= 1);
  assert.deepEqual(await page.evaluate(() => window.bookmarkWrites.map((w) => [w.type, w.deck])), [['deck', ['WM']]]);
  assert.equal(await page.locator('[data-chip="s:pending"] .bm-n').textContent(), before);
  assert.deepEqual(errors, []);
});

test('상세에는 이 카드가 든 덱만. 나머지는 덱 추가를 눌러 찾고, 뺀 덱은 카드를 옮길 때까지 남음', async (t) => {
  const decks = Array.from({ length: 40 }, (_, i) => '덱 ' + String(i).padStart(2, '0'));
  const more = decks.map((d, i) => link('dk' + i, 'edge', { axes: { intent: [], deck: i === 0 ? ['덱 00', '덱 01'] : [d], status: 'tagged' } }));
  const { page, errors } = await open(t, { extra: more });
  await page.locator('.bm-card[data-id="dk0"] [data-open]').click();
  const shown = () => page.locator('.bm-detail [data-tag="deck"]:visible').evaluateAll((l) => l.map((b) => b.dataset.value));
  assert.deepEqual(await shown(), ['덱 00', '덱 01']);
  await page.locator('[data-act="deckadd"]').click();
  assert.equal((await shown()).length >= 40, true);
  await page.locator('[data-newdeck]').fill('덱 3');
  assert.equal((await shown()).length, 12, '든 것 둘과 30 에서 39');
  await page.locator('.bm-decklist [data-value="덱 35"]').click();
  await page.waitForFunction(() => window.bookmarkWrites.length === 1);
  assert.deepEqual(await page.evaluate(() => window.bookmarkWrites[0].deck), ['덱 00', '덱 01', '덱 35']);
  assert.deepEqual(await shown(), ['덱 00', '덱 01', '덱 35'], '고르면 덱 추가 판이 닫힘');
  await page.locator('.bm-detail [data-tag="deck"][data-value="덱 01"]').click();
  assert.equal(await page.locator('.bm-detail [data-tag="deck"][data-value="덱 01"]').getAttribute('aria-pressed'), 'false');
  assert.deepEqual(errors, []);
});

test('본문: 마크다운을 쓰는 모습 그대로 편집하고, 열기만 해서는 저장 안 함', async (t) => {
  const { page, errors } = await open(t);
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  const body = page.locator('.bm-doc .ProseMirror');
  await body.waitFor();
  await page.locator('.bm-card[data-id="kgh2"] [data-open]').click();
  await page.locator('.bm-doc[data-body="kgh2"] .ProseMirror').click();
  assert.deepEqual(await page.evaluate(() => window.bookmarkWrites), [], '열기만 하면 저장 없음');
  await page.keyboard.type('## 큰 제목');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- 첫 줄');
  await body.locator('h2').waitFor();
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  await page.waitForFunction(() => window.bookmarkWrites.length === 1);
  const sent = await page.evaluate(() => window.bookmarkWrites[0]);
  assert.deepEqual([sent.type, sent.target], ['note', 'kgh2']);
  assert.match(sent.note, /^## 큰 제목\n\n[*-] 첫 줄/);
  await page.locator('.bm-card[data-id="kgh2"] [data-open]').click();
  await page.locator('.bm-doc[data-body="kgh2"] h2').waitFor();
  if (process.env.BM_CARD_SHOT) await page.screenshot({ path: process.env.BM_CARD_SHOT });
  assert.deepEqual(errors, []);
});

test('본문: / 메뉴를 Esc 로 닫아도 편집기에 남아 글자가 단축키가 안 됨', async (t) => {
  const { page, errors } = await open(t);
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  const body = page.locator('.bm-doc .ProseMirror');
  await body.click();
  await page.keyboard.type('/');
  await page.locator('.milkdown-slash-menu').waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.type('2');
  assert.match(await body.textContent(), /2/);
  assert.deepEqual(await page.evaluate(() => window.bookmarkWrites.filter((w) => w.type !== 'note')), []);
  assert.deepEqual(errors, []);
});

test('본문: 저장이 거절돼도 친 글은 다시 열면 남아 있음', async (t) => {
  const { page } = await open(t);
  await page.evaluate(() => { window.denyNow = true; });
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  await page.locator('.bm-doc .ProseMirror').click();
  await page.keyboard.type('잃으면 안 되는 글');
  await page.locator('.bm-card[data-id="kgh2"] [data-open]').click();
  await page.locator('.bm-doc[data-body="kgh2"] .ProseMirror').waitFor();
  await page.evaluate(() => { window.denyNow = false; });
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  await page.locator('.bm-doc[data-body="kgh1"] .ProseMirror').getByText('잃으면 안 되는 글').waitFor();
  await page.waitForFunction(() => window.bookmarkWrites.some((w) => w.type === 'note' && w.note === '잃으면 안 되는 글'));
  assert.equal(await page.evaluate(() => localStorage.getItem('karmolab.mydash.bm.draft:kgh1')), null);
});

test('직접 쓰는 카드의 memo 그림이 표지와 상세에 뜨고 크게 보기가 됨', async (t) => {
  const card = `---\nid: hud\ntitle: 전투 화면\ntype: memo\ndecks: [WM HUD]\nimages: [wm/design/a.png, wm/design/b.png]\nadded: ${T}\n---\n\n정한 것.\n`;
  const { page, errors } = await open(t, { files: { 'cards/hud.md': card } });
  await page.locator('.bm-card[data-id="card:hud"] img[src^="blob:"]').waitFor();
  await page.locator('.bm-card[data-id="card:hud"] [data-open]').click();
  await page.locator('.bm-detail [data-part="media"] img[src^="blob:"]').nth(1).waitFor();
  assert.deepEqual(errors, []);
});

test('문서가 곧 카드: 목록에서 뜨고 베껴 묶은 카드는 빠지며, 본문은 열 때 읽음', async (t) => {
  const index = { cards: [{ p: 'wm/plan.md', t: '놀이 기획', d: ['WM 기획'], a: T.slice(0, 10), s: '첫머리만' }] };
  const copy = `---\nid: copy\ntitle: 베낀 묶음\ntype: canon\ndecks: [WM 기획]\ndocs: [wm/plan.md]\nadded: ${T}\n---\n\n베낀 글.\n`;
  const { page, errors } = await open(t, { files: { 'data/cards/index.json': index, 'cards/copy.md': copy, 'wm/plan.md': '# 놀이 기획\n\n원본에만 있는 문장.\n' } });
  await tap(page, 'r:doc');
  await page.locator('.bm-card[data-id="card:wm/plan.md"]').waitFor();
  assert.equal(await page.locator('.bm-card[data-id="card:copy"]').count(), 0);
  await page.locator('.bm-card[data-id="card:wm/plan.md"] [data-open]').click();
  await page.locator('.bm-doc .ProseMirror').getByText('원본에만 있는 문장').waitFor();
  assert.deepEqual(await page.evaluate(() => window.bookmarkWrites), []);
  assert.deepEqual(errors, []);
});

test('문서 카드 주소: 경로에 / 가 있어도 바로 열리고, 뒤로 앞으로에도 그 카드', async (t) => {
  const index = { cards: [{ p: 'wm/plan.md', t: '놀이 기획', d: ['WM 기획'], a: T.slice(0, 10), s: '첫머리만' }] };
  const files = { 'data/cards/index.json': index, 'wm/plan.md': '# 놀이 기획\n\n원본에만 있는 문장.\n' };
  const doc = (page) => page.locator('.bm-doc .ProseMirror').getByText('원본에만 있는 문장').waitFor({ timeout: 8000 });
  for (const hash of ['#bookmarks//i%3Acard%3Awm%2Fplan.md', '#bookmarks/' + T + '/i%3Acard%3Awm%2Fplan.md']) {
    const { page, errors } = await open(t, { hash, files });
    await doc(page);
    assert.deepEqual(errors, []);
  }
  const { page, errors } = await open(t, { files });
  await tap(page, 'r:doc');
  await page.locator('.bm-card[data-id="card:wm/plan.md"] [data-open]').click();
  await doc(page);
  await page.goBack();
  await page.waitForFunction(() => location.hash === '#bookmarks');
  await page.goForward();
  await doc(page);
  assert.deepEqual(errors, []);
});

test('보기: 격자와 벽돌로 바꾸면 카드가 여러 열로 서고, 다시 열어도 남음', async (t) => {
  const { page, errors } = await open(t);
  const lefts = () => page.locator('.bm-card').evaluateAll((list) => new Set(list.map((el) => Math.round(el.getBoundingClientRect().left))).size);
  await page.locator('[data-act="look-grid"]').click();
  assert.equal(await page.locator('[data-groups]').getAttribute('data-look'), 'grid');
  assert.ok((await lefts()) >= 3);
  await page.locator('[data-act="look-wall"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.bm-card')].every((el) => el.style.gridRowEnd));
  const overlap = await page.locator('.bm-card').evaluateAll((list) => {
    const r = list.map((el) => el.getBoundingClientRect());
    return r.some((a, i) => r.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
  });
  assert.equal(overlap, false);
  assert.equal(await page.locator('.bm-group').count(), 1);
  assert.equal(await page.evaluate(() => localStorage.getItem('karmolab.mydash.bm.look')), 'wall');
  assert.deepEqual(errors, []);
});

const DECK = `---\ntitle: 새 집\n---\n\n## ${T}\n\n### 방\n\n- 창문은 크게 ^aaaa1\n  사용자 "크게"\n\n  design/a.md\n- 책장은 벽마다 ^aaaa2\n  AI 해석\n- 의자는 넷 ^aaaa3\n  AI 해석\n- ~~마루는 돌~~ ^aaaa4\n  사용자 "돌로". 뒤에 "차가움"\n- 표식 없는 줄\n`;
const deckRoom = async (t, over = {}) => {
  const got = await open(t, { ...over, files: { 'cards/decks/screen.md': DECK, ...over.files } });
  await got.page.evaluate(() => document.querySelectorAll('.bm-side details').forEach((d) => { d.open = true; }));
  if ((over.width || 1440) >= 900) await got.page.locator('.bm-nav[data-nav="새 집"]').click();
  return got;
};
const fact = (page, n) => page.locator(`.bm-card[data-id="card:aaaa${n}"]`);

test('덱 파일은 한 줄이 카드 한 장. 적힌 순서로 뜨고 AI 해석만 대기, 뒤집힌 카드는 줄이 그어짐', async (t) => {
  const { page, errors } = await deckRoom(t);
  assert.deepEqual(await ids(page), [1, 2, 3, 4].map((n) => 'card:aaaa' + n));
  assert.match(await fact(page, 1).locator('.bm-snip').textContent(), /^사용자 "크게"$/, '출처는 카드에 안 보임');
  assert.deepEqual(await page.locator('.bm-card.is-guess').evaluateAll((l) => l.map((c) => c.dataset.id)), ['card:aaaa2', 'card:aaaa3']);
  assert.match(await fact(page, 4).locator('.bm-ttl').evaluate((el) => getComputedStyle(el).textDecorationLine), /line-through/);
  await pendingView(page);
  assert.deepEqual(await ids(page), ['card:aaaa2', 'card:aaaa3']);
  assert.deepEqual(errors, []);
});

test('카드에서 바로 OK 와 개추를 누르고 다시 누르면 풀림. 본 글을 같이 보내고 Z 로 되돌림', async (t) => {
  const { page, errors } = await deckRoom(t);
  const sent = () => page.evaluate(() => window.bookmarkWrites.map((w) => [w.type, w.target, w.verdict ?? w.vote ?? null, w.seen]));
  const on = (n) => fact(page, n).locator('.bm-act[aria-pressed="true"]').evaluateAll((l) => l.map((b) => b.dataset.j));
  await fact(page, 1).locator('[data-j="ok"]').click();
  await fact(page, 1).locator('[data-j="up"]').click();
  assert.deepEqual(await on(1), ['ok', 'up'], 'OK 와 개추는 따로');
  await fact(page, 1).locator('[data-j="no"]').click();
  assert.deepEqual(await on(1), ['no', 'up']);
  await fact(page, 1).locator('[data-j="up"]').click();
  assert.deepEqual(await on(1), ['no']);
  assert.equal(await page.locator('.bm-detail').isVisible(), false, '단추를 눌러도 상세가 안 열림');
  assert.deepEqual(await sent(), [['verdict', 'card:aaaa1', 'ok', '창문은 크게'], ['vote', 'card:aaaa1', 'up', '창문은 크게'], ['verdict', 'card:aaaa1', 'no', '창문은 크게'], ['vote', 'card:aaaa1', null, '창문은 크게']]);
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.j), 'up', '다시 그려도 초점이 그 단추에');
  await page.keyboard.press('z');
  await page.keyboard.press('z');
  assert.deepEqual(await on(1), ['ok', 'up']);
  assert.deepEqual(errors, []);
});

test('사실 카드의 대기 목록: 개추는 그 자리에 남고 숫자 키 1 은 OK, 다음 카드로 넘어감', async (t) => {
  const { page } = await deckRoom(t);
  await pendingView(page);
  await page.keyboard.press('3');
  assert.equal(await page.locator('.bm-card.is-sel').getAttribute('data-id'), 'card:aaaa2');
  await page.keyboard.press('1');
  assert.equal(await page.locator('.bm-card.is-sel').getAttribute('data-id'), 'card:aaaa3');
  assert.equal(await page.locator('.bm-card.is-guess .bm-wait').count(), 1);
  assert.equal(await page.locator('.bm-card.is-guess').count(), 1, '정한 카드는 대기 표시가 없어짐');
  await tap(page, 's:pending');
  await tap(page, 's:ok');
  assert.deepEqual(await ids(page), ['card:aaaa2']);
});

test('보관된 판정은 다시 열어도 보이고, 그 뒤 글이 바뀐 카드의 것은 안 씀', async (t) => {
  const ev = (n, seen) => ({ v: 1, at: `${T}T01:00:0${n}.000Z`, device: 'abcdef', type: 'verdict', target: 'card:aaaa' + n, verdict: 'ok', seen });
  const { page } = await deckRoom(t, { files: { 'data/bookmarks/card-events.json': { events: [ev(2, '책장은 벽마다'), ev(3, '의자는 둘')] } } });
  assert.equal(await fact(page, 2).locator('[data-j="ok"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await fact(page, 3).locator('[data-j="ok"]').getAttribute('aria-pressed'), 'false');
});

test('사실 카드 여러 장을 골라 한꺼번에 OK', async (t) => {
  const { page } = await deckRoom(t);
  await page.locator('[data-pa="start"]').click();
  await fact(page, 1).locator('.bm-pic').click();
  await fact(page, 2).locator('.bm-pic').click();
  await page.locator('[data-pj="ok"]').click();
  await page.waitForFunction(() => window.bookmarkWrites.length === 2);
  assert.deepEqual(await page.evaluate(() => [window.batches, ...window.bookmarkWrites.map((w) => w.verdict)]), [1, 'ok', 'ok']);
});

test('링크 카드에도 상세에서 OK 와 개추를 주고, 접힌 값은 카드에 아이콘으로 뜸', async (t) => {
  const { page } = await open(t, { extra: [link('liked', 'edge', { verdict: 'ok', vote: 'up' })] });
  assert.deepEqual(await page.locator('.bm-card[data-id="liked"] .bm-jt').allTextContents(), ['OK', '개추']);
  await page.locator('.bm-card[data-id="kgh1"] [data-open]').click();
  await page.locator('.bm-detail .bm-act[data-j="down"]').click();
  assert.deepEqual(await page.evaluate(() => window.bookmarkWrites.map((w) => [w.type, w.target, w.vote, 'seen' in w])), [['vote', 'kgh1', 'down', false]]);
});

test('폰: 사실 카드의 단추는 48px, 가로 넘침 없음 (목록, 격자)', async (t) => {
  const { page } = await open(t, { width: 390, height: 844, files: { 'cards/decks/screen.md': DECK } });
  const size = () => fact(page, 1).locator('.bm-act').evaluateAll((l) => l.map((b) => b.getBoundingClientRect()).map((r) => [r.width, r.height]));
  assert.ok((await size()).every(([w, h]) => w >= 48 && h >= 48));
  await page.locator('.bm-look[aria-pressed="true"]').click();
  assert.ok((await size()).every(([w, h]) => w >= 24 && h >= 44), JSON.stringify(await size()));
  const over = await page.locator('.bm-card.is-fact').evaluateAll((l) => l.some((c) => c.scrollWidth > c.clientWidth + 1));
  assert.equal(over, false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
});

test('새 자료를 끼울 때 보내는 중인 판정과 거름, 펼친 덱이 남음 (접힌 시각이 판정보다 늦어도)', async (t) => {
  const { page, errors } = await open(t);
  await page.evaluate(() => { window.holdWrites = new Promise((ok) => { window.letGo = ok; }); document.querySelectorAll('.bm-side details').forEach((d) => { d.open = true; }); });
  await pendingView(page);
  const id = (await ids(page))[0], n = (await ids(page)).length;
  await page.locator('.bm-card[data-id="' + id + '"] [data-open]').click();
  await page.locator('.bm-jbig [data-j="soon"]').click();
  const opened = await page.locator('.bm-side details[open]').count();
  const next = { ...summary, foldedThrough: new Date(Date.now() + 60000).toISOString(), data: { items: [...items, link('fresh1', 'edge', { addedAt: T })] } };
  assert.equal(await page.evaluate((v) => { window.nextSummary = v; return window.fresh(); }, next), true);
  await page.waitForSelector('.bm-card[data-id="fresh1"]');
  await page.locator('.bm-card[data-id="' + id + '"] [data-open]').click();
  assert.equal(await page.locator('.bm-jbig [data-j="soon"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-chip="s:pending"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.bm-side details[open]').count(), opened);
  assert.ok((await ids(page)).length >= n);
  await page.evaluate(() => window.letGo());
  await page.waitForFunction(() => window.bookmarkWrites.length > 0);
  assert.deepEqual(errors, []);
});

/* 카드와 원본 문서 가르기, 카드 덱 (사용자 2026-12-31 "카드는 게임이나 TCG 같은 그런 카드") */
const HAND = `---\ntitle: 새 집\n---\n\n## ${T}\n\n### 창\n- 창문은 크게 낸다 ^hhhh1\n  사용자 "크게"\n- 커튼은 하얗다 ^hhhh2\n  AI 해석\n\n  ![](../../pics/curtain.png)\n### 바닥\n- 바닥은 나무다 ^hhhh3\n  사용자 "나무"\n### 물음\n- 마당에 나무를 심는다 ^hhhh4\n  사용자 "심을까"\n`;
const HOUSE = { 'cards/decks/house.md': HAND, 'wm/plan.md': '# 창문 기획\n', 'data/cards/index.json': { cards: [{ p: 'wm/plan.md', t: '창문 기획', d: ['문서 폴더'], a: T, s: '창문' }] } };
const deckNavs = (page) => page.locator('.bm-side [data-nav]').evaluateAll((l) => l.map((b) => b.dataset.nav));

test('원본 문서는 문서를 켜거나 찾을 때만, 찾으면 카드 아래에', async (t) => {
  const { page, errors } = await open(t, { files: HOUSE });
  const doc = page.locator('.bm-card[data-id="card:wm/plan.md"]');
  assert.equal(await doc.count(), 0);
  assert.equal((await deckNavs(page)).includes('문서 폴더'), false);
  await page.locator('#bm-q').fill('창문');
  await doc.waitFor();
  const found = await ids(page);
  assert.ok(found.indexOf('card:hhhh1') < found.indexOf('card:wm/plan.md'), found.join());
  assert.equal(found.at(-1), 'card:wm/plan.md');
  await page.locator('#bm-q').fill('');
  await page.waitForFunction(() => !document.querySelector('.bm-card[data-id="card:wm/plan.md"]'));
  await tap(page, 'r:doc');
  assert.deepEqual(await ids(page), ['card:wm/plan.md']);
  assert.equal((await deckNavs(page)).includes('문서 폴더'), true);
  assert.deepEqual(errors, []);
});

test('카드 덱이 먼저 서고 장 수와 그림이 있으며, 고르면 갈래 차례로 넘기며 판정', async (t) => {
  const { page, errors } = await open(t, { files: HOUSE });
  const nav = page.locator('.bm-side [data-nav="새 집"]');
  assert.equal((await deckNavs(page))[0], '새 집');
  assert.equal(await nav.locator('.bm-n').textContent(), '4');
  await page.waitForFunction(() => document.querySelector('.bm-side .is-hand img')?.naturalWidth > 0);
  await nav.click();
  assert.deepEqual(await page.locator('.bm-gh2').allTextContents(), ['창', '바닥', '물음']);
  assert.deepEqual(await ids(page), ['card:hhhh1', 'card:hhhh2', 'card:hhhh3', 'card:hhhh4']);
  assert.equal(await page.locator('.bm-sort').inputValue(), 'deck');
  await page.waitForFunction(() => document.querySelector('.bm-card[data-id="card:hhhh2"] img')?.naturalWidth > 0);
  assert.deepEqual(await page.locator('.bm-card.is-guess').evaluateAll((l) => l.map((c) => c.dataset.id)), ['card:hhhh2', 'card:hhhh4'], 'AI 해석과 물음이 판정을 기다림');
  await page.locator('.bm-card[data-id="card:hhhh1"] [data-open]').click();
  await page.locator('.bm-jbig [data-j="ok"]').click();
  await page.locator('.bm-detail button', { hasText: '다음' }).click();
  await page.waitForFunction(() => document.querySelector('.bm-detail img')?.naturalWidth > 0);
  await page.locator('.bm-jbig [data-j="no"]').click();
  await page.waitForFunction(() => window.bookmarkWrites.length === 2);
  assert.deepEqual(await page.evaluate(() => window.bookmarkWrites.map((w) => [w.target, w.verdict])), [['card:hhhh1', 'ok'], ['card:hhhh2', 'no']]);
  await page.keyboard.press('Escape');
  await page.locator('.bm-sort').selectOption('title');
  assert.deepEqual(await ids(page), ['card:hhhh4', 'card:hhhh3', 'card:hhhh1', 'card:hhhh2'], '다른 정렬을 고르면 그 차례');
  assert.deepEqual(errors, []);
});
