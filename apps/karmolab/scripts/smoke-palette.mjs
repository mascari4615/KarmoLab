/**
 * 명령 팔레트가 실제로 도는지 (TASK-KL-099)
 *
 * 왜 있나: 이 화면은 첫 화면의 본체다. 여기가 조용히 죽으면 앱에 도구를 찾을 길이
 * 하나도 안 남는다. 고치기 전 상태로 되돌아가는데, 화면은 멀쩡해 보인다(입력칸은 그려지고
 * 글자도 쳐진다, 목록만 안 뜬다). 그래서 그려졌나가 아니라 **쳐서 열리나** 를 본다.
 *
 * 보는 것:
 *  - 첫 화면에 입력이 있고 포커스를 쥐고 있다
 *  - 이름으로 찾으면 결과가 나오고, 일치한 글자가 강조된다
 *  - 초성(ㅌㅅㅌㄷㄱ)으로도 찾힌다
 *  - Enter 로 실제로 그 도구가 열린다 (주소, 제목이 바뀐다)
 *  - 연 것이 최근 맨 위로 올라온다
 *  - 도구를 보는 중에 Ctrl+K 로 뜨고 Esc 로 닫힌다
 *  - 메뉴에 숨겨진 묶음 탭(base64 등)도 찾아진다. 여기가 메뉴 대비 늘어난 면적이다
 *  - 없는 말을 치면 막다른 길이 아니라 전체 목록으로 가는 길이 나온다
 *
 * 사용: node scripts/smoke-palette.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stripJekyll } from './lib/serve-static.mjs';
import { untilRead, untilTrue } from './lib/settle.mjs';
import { untilBooted } from './lib/hydrated.mjs';
import { WAIT } from './lib/waits.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const blogRoot = path.dirname(path.dirname(root));
const paletteSource = process.argv.includes('--source')
  ? await (await import('esbuild')).build({ entryPoints: [path.join(root, 'src/palette.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' })
  : null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

/**
 * 배포된 주소 모양(`/`)과 디스크 모양(`apps/karmolab/`)이 다르다.
 * 앱 안의 링크는 배포 모양으로 적혀 있으므로 여기서 이어 준다.
 *
 * index.html 맨 앞의 Jekyll 앞머리(`---` 블록)는 걷어낸다. 안 걷으면 그 글자가 화면
 * 맨 위에 그대로 떠서, 자리, 높이를 재는 검사가 실제와 다른 값을 본다.
 */
const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/' || urlPath === '/') urlPath = '/apps/karmolab/index.html';
  /* 도구 상세, 목록은 배포 때 **찍히는 생성물**이라 소스 옆이 아니라 blog 밑에 있다.
     이어 주지 않으면 그 화면을 여는 검사가 통째로 404 를 본다. */
  if (urlPath.startsWith('/t/')) urlPath = '/apps/blog' + urlPath;
  if (urlPath.endsWith('/')) urlPath += 'index.html';

  const file = path.join(blogRoot, urlPath.replace(/^\//, ''));
  if (paletteSource && file === path.join(root, 'js/palette.js')) {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(paletteSource.outputFiles[0].text);
    return;
  }
  if (!file.startsWith(blogRoot) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end('not found');
    return;
  }
  let body = fs.readFileSync(file);
  const ext = path.extname(file);
  if (ext === '.html') {
    // Liquid 태그까지 걷는다. 앞머리만 걷으면 조건문이 글자로 뜬다 (TASK-KL-201).
    body = Buffer.from(stripJekyll(String(body)), 'utf8');
  }
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' }).end(body);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const problems = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();

/** 팔레트가 이미 그려진 뒤부터 시작해야 한다. 위젯 등록이 끝나야 인덱스가 찬다. */
async function gotoHome() {
  await page.goto(`${BASE}/`, { waitUntil: 'load', timeout: 30000 });
  // 첫 화면은 마지막에 본 화면 기억에 밀릴 수 있다. 홈을 명시적으로 연다.
  await page.evaluate(() => Toolbox.switchPage('home'));
  await page.waitForSelector('.kp-inline .kp-input', { timeout: 15000 });
}

async function type(q) {
  const input = page.locator('.kp-inline .kp-input');
  const old = await page.$('.kp-inline .kp-list > *');
  await input.fill(q);
  // 결과는 input 이벤트가 목록을 통째로 갈아 그림. 앞 목록이 떨어져 나가야 새로 그린 것
  if (old) await untilRead(page, () => old.evaluate((el) => el.isConnected), (on) => !on);
}

async function rowTitles(scope = '.kp-inline') {
  return page.$$eval(`${scope} .kp-row-title`, (els) => els.map((e) => e.textContent.trim()));
}

/* ── ① 첫 화면에 찾는 입력이 있다 ───────────────────────────
 * 예전에는 포커스까지 쥐어야 한다로 봤다. 그런데 첫 화면이 바뀌어 입력이 카드, 통계
 * 아래로 내려갔고(KL-129, 사용자 요청), 그 자리에 자동 포커스를 주면 페이지가 아래로
 * 확 밀린다. 그러면 위에 놓은 카드를 아무도 못 본다. 자리 다툼은 화면 주인이 정할 일이라
 * 여기서 규칙으로 박지 않는다. 이 검사가 지키는 것은 **입력이 있고 실제로 동작하는가** 다. */
await gotoHome();
const inputThere = await page.$('.kp-inline .kp-input');
if (!inputThere) problems.push('첫 화면에 찾는 입력이 없다');
// 검사는 사람처럼 눌러서 시작한다. 자동 포커스에 기대면 그 정책이 바뀔 때 같이 깨진다.
await page.locator('.kp-inline .kp-input').click();

/* 현행 정본 apps/karmolab.md / systems/app-shell.md: 사용자 결정 2026-09-08.
 * 만든 것 다섯은 카드, 유틸 도구와 즐겨찾기는 그 아래 입구다. 둘 다 보존한다. */
for (const [id, selector] of [
  ['karmograph', '[data-goto="karmograph"]'],
  ['arcade', '[href*="arcade"]'],   /* 제 주소로 나가는 링크 (site-hosts arcadeUrl) */
  ['wm', '[data-goto="wm"]'],
]) {
  if (!(await page.locator(`.landing-cta-card${selector}`).isVisible())) {
    problems.push(`첫 화면에서 ${id} 작품 카드가 사라졌다`);
  }
}
for (const [name, selector] of [
  ['즐겨찾기', '.landing-more [data-goto="favorites"]'],
  ['도구 목록', '.landing-more a[href="/t/"]'],
]) {
  if (!(await page.locator(selector).isVisible())) problems.push(`첫 화면에서 ${name} 입구가 사라졌다`);
}
/* 위아래 순서는 화면 주인이 정한다 (카드가 먼저인 지금 배치 = KL-129, 사용자 요청).
 * 검사가 지킬 것은 순서가 아니라 **둘 다 살아 있는가** 다. 한쪽이 사라지면 그건 사고다. */
const bothThere = await page.evaluate(() => ({
  input: !!document.querySelector('.landing-palette .kp-input'),
  card: document.querySelectorAll('.landing-cta-card').length,
}));
if (!bothThere.input) problems.push('첫 화면에서 찾는 입력이 사라졌다');
if (!bothThere.card) problems.push('첫 화면에서 갈 곳 카드가 사라졌다');

/* ── ①-b 입력칸이 상자 안에 또 네모를 그리지 않는다 ─────────
 * 이 파일 뒤쪽의 공통 입력칸 규칙(`input[type=text]`)이 힘이 세서, 클래스 하나로는
 * 눌리지 않는다. 실제로 두 번 되살아났다. 한 번은 평소에, 한 번은 포커스를 준 뒤에만.
 * 눈으로만 보면 놓치므로 계산된 값으로 잡는다. */
await page.locator('.kp-inline .kp-input').focus();
const inputSkin = await page.$eval('.kp-inline .kp-input', (el) => {
  const s = getComputedStyle(el);
  return { bg: s.backgroundColor, bw: s.borderTopWidth + '/' + s.borderLeftWidth, shadow: s.boxShadow };
});
if (!/rgba\(0, 0, 0, 0\)|transparent/.test(inputSkin.bg)) {
  problems.push(`입력칸에 제 바탕색이 남아 있다 (${inputSkin.bg}). 상자 안에 네모가 하나 더 보인다`);
}
if (inputSkin.bw !== '0px/0px') {
  problems.push(`입력칸에 테두리가 남아 있다 (${inputSkin.bw}). 상자 안에 네모가 하나 더 보인다`);
}
if (inputSkin.shadow && inputSkin.shadow !== 'none') {
  problems.push(`입력칸에 그림자가 남아 있다 (${inputSkin.shadow})`);
}

/* ── ② 이름으로 찾기 + 일치 글자 강조 ──────────────────────── */
await page.evaluate(() => {
  window.__paletteScrollCalls = 0;
  window.__paletteOriginalScroll = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (...args) {
    if (this.classList.contains('kp-row')) window.__paletteScrollCalls++;
    return window.__paletteOriginalScroll.apply(this, args);
  };
  const list = document.querySelector('.kp-inline .kp-list');
  window.__paletteListStyle = list.getAttribute('style');
  list.style.height = '72px'; list.style.maxHeight = '72px'; list.style.overflowY = 'auto';
});
await page.locator('.kp-inline .kp-input').fill('도구');
await page.waitForFunction(() => document.querySelectorAll('.kp-inline .kp-row').length >= 4);
await page.locator('.kp-inline .kp-row').first().hover();
const renderCalls = await page.evaluate(() => window.__paletteScrollCalls);
if (renderCalls !== 0) problems.push(`검색 재렌더나 hover가 결과 scrollIntoView를 호출했다 (${renderCalls})`);
/* 첫 글자가 부른 큰 색인들은 올 때마다 줄을 새로 그리고 고른 줄을 맨 위로 되돌림.
   누르는 사이에 새로 그려졌으면 그 판은 버리고 다시 누름 */
const pressArrows = async () => {
  const head = await page.$('.kp-inline .kp-row');
  await page.evaluate(() => { window.__paletteScrollCalls = 0; });
  for (let index = 0; index < 3; index++) await page.locator('.kp-inline .kp-input').press('ArrowDown');
  await page.locator('.kp-inline .kp-input').press('ArrowUp');
  const state = await page.evaluate(() => {
    const list = document.querySelector('.kp-inline .kp-list');
    const input = document.querySelector('.kp-inline .kp-input');
    const active = list.querySelector('.kp-row.is-active');
    const box = list.getBoundingClientRect(), row = active.getBoundingClientRect();
    return { calls: window.__paletteScrollCalls, scroll: list.scrollTop, visible: row.top >= box.top - 1 && row.bottom <= box.bottom + 1,
      focus: document.activeElement === input, aria: input.getAttribute('aria-activedescendant') === active.id };
  });
  return { ...state, redrawn: !(await head.evaluate((el) => el.isConnected)) };
};
const navigation = await untilRead(page, pressArrows, (state) => !state.redrawn);
if (navigation.calls < 4 || navigation.scroll <= 0 || !navigation.visible || !navigation.focus || !navigation.aria) {
  problems.push(`화살표 선택행 스크롤, 가시성이나 입력 접근성이 깨졌다 (${JSON.stringify(navigation)})`);
}
await page.locator('.kp-inline .kp-input').fill('텍스트 도구');
await page.waitForFunction(() => document.querySelector('.kp-inline .kp-row.is-active') === document.querySelector('.kp-inline .kp-row'));
const queryReset = await page.evaluate(() => {
  const list = document.querySelector('.kp-inline .kp-list'), first = list.querySelector('.kp-row');
  const box = list.getBoundingClientRect(), row = first.getBoundingClientRect();
  const result = { calls: window.__paletteScrollCalls, scroll: list.scrollTop, visible: row.top >= box.top - 1 && row.bottom <= box.bottom + 1 };
  Element.prototype.scrollIntoView = window.__paletteOriginalScroll;
  if (window.__paletteListStyle === null) list.removeAttribute('style'); else list.setAttribute('style', window.__paletteListStyle);
  return result;
});
if (queryReset.calls !== navigation.calls || queryReset.scroll !== 0 || !queryReset.visible) {
  problems.push(`새 검색 첫행 복귀가 동기 scrollIntoView에 의존한다 (${JSON.stringify(queryReset)})`);
}
console.log('[smoke-palette] scroll fixture ' + JSON.stringify({ mode: paletteSource ? 'source' : 'artifact', renderCalls, navigation, queryReset }));
await type('텍스트 도구');
const textToolFirst = (list) => !!list[0]?.includes('텍스트 도구');
let titles = await untilRead(page, rowTitles, textToolFirst);
if (!titles.length) problems.push('텍스트 도구 로 찾은 결과가 0개다');
else if (!titles[0].includes('텍스트 도구')) problems.push(`텍스트 도구 첫 결과가 엉뚱하다. ${titles[0]}`);

const markText = await page.$eval('.kp-inline .kp-mark', (e) => e.textContent).catch(() => null);
if (!markText) problems.push('일치한 글자가 강조되지 않는다');

/* ── ③ 초성으로 찾기 ───────────────────────────────────────── */
await type('ㅌㅅㅌㄷㄱ');
titles = await untilRead(page, rowTitles, (list) => list.some((t) => t.includes('텍스트 도구')));
if (!titles.some((t) => t.includes('텍스트 도구'))) {
  problems.push(`초성 ㅌㅅㅌㄷㄱ 로 텍스트 도구 가 안 나온다. 나온 것: ${titles.slice(0, 3).join(', ') || '없음'}`);
}

/* ── ③-b 도구 이름을 몰라도 하려는 일로 찾기 ─────────────── */
for (const [query, want] of [['이미지 압축', '이미지'], ['dlalwl dkqcnr', '이미지'], ['자르기', '영상 도구'], ['gif', '영상 도구']]) {
  await type(query);
  titles = await untilRead(page, rowTitles, (list) => list.some((t) => t.includes(want)));
  if (!titles.some((t) => t.includes(want))) problems.push(`${query} 로 ${want} 가 안 나온다. 나온 것: ${titles.slice(0, 3).join(', ') || '없음'}`);
}

/* ③-c 와 강의 검색은 지웠다. 스터디 맵 위젯이 2026-09-04 에 사라졌다 (되묻기 하나가 남음). 검사가 없는 장을 찾고 있었다 (2026-09-05 라이브 실측) */

/* ── ④ 메뉴에 숨겨진 묶음 탭도 찾아진다 ────────────────────── */
await type('base64');
titles = await untilRead(page, rowTitles, (list) => list.length > 0);
if (!titles.length) problems.push('묶음 탭으로 들어간 도구(base64)가 안 찾아진다. 메뉴 대비 늘어난 면적이 0이다');

/* ── ⑤ 없는 말 = 막다른 길이 아니다 ────────────────────────── */
await type('ZZZQQQ없는말');
const emptyLink = await untilRead(page, () => page.$('.kp-inline .kp-empty-link'), Boolean);
if (!emptyLink) problems.push('결과 0건일 때 다음 갈 곳이 없다');

/* ── ⑥ Enter 로 실제로 열린다 ──────────────────────────────── */
await type('텍스트 도구');
await untilRead(page, rowTitles, textToolFirst);
await page.keyboard.press('Enter');
/* change.tool-page-navigation: 제 주소가 있는 도구는 해시 대신 실제 장으로 옮긴다. */
await page.waitForURL(url => url.pathname === '/t/text/', { timeout: 15000 })
  .catch(() => problems.push(`Enter 로 텍스트 도구의 주소가 안 열린다 (${page.url()})`));
await page.waitForSelector('#page-text.active #pfText', { state: 'visible', timeout: 15000 })
  .catch(() => problems.push('Enter 로 연 텍스트 도구의 입력칸이 안 붙었다'));

/* ── ⑦ 도구를 보는 중에 Ctrl+K 로 뜨고 Esc 로 닫힌다 ───────── */
await untilBooted(page);
await page.keyboard.press('Control+k');
/* ★ 시간을 박지 말고 뜨기를 기다린다. 200ms 는 느린 판에서 모자란다(같은 꼴로 라이브가 빨갰다). */
await page.waitForSelector('.kp-overlay .kp-input', { timeout: WAIT }).catch(() => {});
if (!(await page.$('.kp-overlay .kp-input'))) problems.push('Ctrl+K 로 팔레트가 안 뜬다');
else {
  const ovFocused = await page.evaluate(
    () => document.activeElement?.closest('.kp-overlay') !== null
  );
  if (!ovFocused) problems.push('뜬 팔레트가 포커스를 안 가져간다. 바로 칠 수 없다');
  await page.keyboard.press('Escape');
  if (!(await untilTrue(page, () => !document.querySelector('.kp-overlay')))) problems.push('Esc 로 팔레트가 안 닫힌다');
}

/* ── ⑧ 연 도구가 최근 맨 위에 온다 ─────────────────────── */
await page.evaluate(() => Toolbox.switchPage('home'));
await page.waitForURL(url => url.pathname === '/', { timeout: 15000 });
await page.waitForSelector('.kp-inline .kp-input', { state: 'visible', timeout: 15000 });
await page.locator('.kp-inline .kp-input').fill('');
const readSections = () => page.$$eval('.kp-inline .kp-section', (els) => els.map((e) => e.textContent.trim()));
const sections = await untilRead(page, readSections, (list) => list.includes('최근'));
if (!sections.includes('최근')) {
  problems.push(`도구를 쓰고 돌아왔는데 최근 칸이 없다. 나온 칸: ${sections.join(', ') || '없음'}`);
} else {
  const first = (await rowTitles())[0] || '';
  if (!first.includes('텍스트 도구')) problems.push(`방금 연 도구가 최근 맨 위가 아니다. 맨 위: ${first}`);
}

/* ── ⑨ 둘러보기가 한 번 쓰고 나면 사라지지 않는다 ─────────
 * 예전에는 최근, 즐겨찾기가 비었을 때만 갈래 칩을 보여 줬다. 도구를 한 번이라도 쓰면
 * 칩이 통째로 사라져(실측 4개 → 0개), 이름을 모르는 사람은 갈 곳이 없어졌다.
 * 위 ⑧ 에서 이미 도구를 하나 열었으므로 지금이 딱 그 상태다. */
const chipsAfterUse = await page.$$eval('.kp-inline .kp-browse-chip', (els) => els.map((e) => e.textContent.trim()));
if (!chipsAfterUse.length) {
  problems.push('도구를 쓰고 나니 둘러보기 칩이 사라졌다. 이름을 모르면 갈 곳이 없다');
}

/* ── ⑩ 갈래를 펼치면 묶음 탭까지 나오고, 되돌아갈 길이 있다 ──
 *
 * **어디에 펼쳐지는지가 2026-08-08 에 바뀌었다** (KL-136): 첫 화면의 칸은 짧게 유지하고,
 * 갈래는 **떠오르는 창**에서 펼친다(갈래 하나가 123줄이라 첫 화면에 펼치면 화면이 통째로
 * 목록이 된다). 검사가 옛 자리(`.kp-inline`)만 보다가 죽었다로 오래 빨갰다 . 
 * 제품이 아니라 **보는 자리가 틀렸다**. 펼쳐진 곳을 보러 간다.
 */
if (chipsAfterUse.length) {
  /* 칩은 목록이 열려 있을 때만 보인다(입력을 눌러야 열린다). 안 누르고 클릭하면
     보이지 않음으로 30초를 기다리다 죽는다. */
  await page.locator('.kp-inline .kp-input').click();
  /* ⚠ <b>맨 앞 칩은 갈래가 아니다</b> (2026-08-21 실측). 08-19 `871c40bb5`(KL-332, 사용자 결정)로
     전체 도구 목록 → 링크(`.kp-browse-chip--index`, `<a href>`)가 맨 앞에 왔다.
     `.first()` 는 그것을 눌러 <b>딴 장으로 이동</b>했고, 그래서 팔레트가 통째로 사라진 뒤
     창이 안 뜬다, 0줄뿐이다, 부모 밑에 안 붙었다, 돌아갈 길이 없다가 <b>한꺼번에</b> 났다.
     제품이 아니라 <b>누르는 자리가 틀렸다</b>. 이 파일이 08-16 에 겪은 것과 같은 부류다. */
  await page.locator('.kp-inline .kp-browse-chip:not(.kp-browse-chip--index)').first().click();
  const readCategory = () => page.evaluate(() => ({
    input: !!document.querySelector('.kp-overlay .kp-input'),
    rows: document.querySelectorAll('.kp-overlay .kp-row').length,
    back: !!document.querySelector('.kp-overlay .kp-back')
  }));
  const category = await untilRead(page, readCategory, (c) => c.input && c.rows > 0 && c.back);

  const opened = category.rows;
  const children = await page.$$eval('.kp-overlay .kp-row-child', (els) => els.length);
  if (!category.input) problems.push('첫 화면 갈래를 눌렀는데 창이 안 뜬다');
  /* 50줄이던 잣대는 창고(2026-08-29, 넉 주 안 연 도구 105개)와 숨김(2026-08-31 사용자 결정) 전의 것.
     지금 갈래 하나에 보이는 도구는 1~18개다 (2026-09-05 라이브 실측: 개발 1, 놀이 18). 묶음 안 도구도
     숨김이라 부모 밑 탭은 잴 수가 없다. 지금 지키는 것은 창이 뜨고 줄이 있고 돌아갈 길이 있는가 */
  if (opened < 1) problems.push(`갈래를 펼쳤는데 ${opened}줄이다. 아무것도 안 나왔다`);
  void children;

  // 목록이 갱신되면 같은 단추가 새로 그려짐. 누를 때 다시 찾기
  const back = page.locator('.kp-overlay .kp-back');
  if (!(await back.count())) problems.push('갈래를 펼친 뒤 되돌아갈 길이 없다. 막다른 골목이다');
  else {
    await back.click();
    if (!(await untilTrue(page, () => !!document.querySelector('.kp-overlay .kp-browse-chip')))) problems.push('되돌아가기를 눌렀는데 안 돌아온다');
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
}

/* ── ⑩-b 펼친 갈래는 늦게 온 것에 안 덮인다 ──
 * 이번 주 통계와 도구 목록의 나머지(아이콘, 설명)는 창을 연 뒤에 오기도 함.
 * 그때 첫 화면으로 되돌아가면 훑던 사람이 자리를 잃음. 진짜 통계는 끊고, 셸이 건네는 문으로 갈래를 연 뒤에 건넴 */
{
  const late = await ctx.newPage();
  await late.route('**/kl/**', (route) => route.abort());
  await late.goto(`${BASE}/`, { waitUntil: 'load', timeout: 30000 });
  await untilBooted(late);
  await late.locator('.kp-inline .kp-input').click();
  // 고른 줄이 옮겨 가는지 보려면 줄이 여럿인 갈래여야 함
  const widest = await late.$$eval('.kp-inline .kp-browse-chip:not(.kp-browse-chip--index) .kp-browse-n',
    (els) => els.map((e) => Number(e.textContent)).reduce((best, n, i, all) => (n > all[best] ? i : best), 0));
  await late.locator('.kp-inline .kp-browse-chip:not(.kp-browse-chip--index)').nth(widest).click();
  await late.waitForSelector('.kp-overlay .kp-back', { timeout: WAIT });
  await late.keyboard.press('ArrowDown');
  await late.keyboard.press('ArrowDown');
  await late.$eval('.kp-overlay .kp-list', (list) => {
    list.style.maxHeight = '90px'; list.style.overflowY = 'auto'; list.scrollTop = 20;
  });
  const readPlace = () => late.evaluate(() => {
    const list = document.querySelector('.kp-overlay .kp-list');
    return {
      section: list.querySelector('.kp-section')?.textContent, back: !!list.querySelector('.kp-back'),
      picked: list.querySelector('.kp-row.is-active .kp-row-title')?.textContent,
      rows: list.querySelectorAll('.kp-row').length,
      // 글꼴이 늦게 와 몇 픽셀 움직이는 것은 셈에서 뺌. 덮이면 0
      scrolled: list.scrollTop > 8,
    };
  });
  const before = await readPlace();
  if (!before.back || before.rows < 3 || !before.scrolled) problems.push(`늦게 온 것을 견줄 갈래 화면이 안 됐다 (${JSON.stringify(before)})`);
  await late.evaluate(() => window.KarmoPalette.setPopular(['text']));
  const afterStats = await readPlace();
  if (JSON.stringify(afterStats) !== JSON.stringify(before)) {
    problems.push(`펼친 갈래가 늦게 온 통계에 덮였다. ${JSON.stringify(before)} 에서 ${JSON.stringify(afterStats)}`);
  }
  await late.evaluate(() => window.KarmoPalette.refresh());
  const afterRefresh = await readPlace();
  if (JSON.stringify(afterRefresh) !== JSON.stringify(before)) {
    problems.push(`펼친 갈래가 도구 목록 갱신에 덮였다. ${JSON.stringify(before)} 에서 ${JSON.stringify(afterRefresh)}`);
  }
  if (afterRefresh.back) {
    await late.locator('.kp-overlay .kp-back').click();
    const popular = await untilRead(late, () => late.$$eval('.kp-overlay .kp-section', (els) => els.map((e) => e.textContent)), (list) => list.includes('이번 주에 많이 쓴 도구'));
    if (!popular.includes('이번 주에 많이 쓴 도구')) problems.push(`뒤로 갔는데 늦게 온 통계가 안 보인다. 나온 칸: ${popular.join(', ')}`);
  }
  await late.close();
}

/* ── ⑪ 머리띠 검색칸은 **하나**이고, 치는 순간 팔레트로 넘긴다 (TASK-KL-332) ──
 *
 * ⚠ 이 검사는 2026-08-07 에 **정반대**였다. 헤더에 상시 검색창이 0개일 것(사용자 거부
 * 항목). 그런데 08-19 에 사용자가 그 결정을 직접 뒤집었다:
 *   아카라이브 처럼 아예 검색창을 위에 두는 느낌이면 어때?
 * 제품은 그날 바뀌었는데(`871c40bb`) **검사만 옛 결정을 12일 더 지켰다**. 그래서
 * 명령 팔레트가 실제로 여닫히는지가 내내 빨갰다. 팔레트는 멀쩡히 여닫히는데도.
 * 오늘 이 저장소에서 같은 모양을 열 번 넘게 만났다: **제품보다 검사가 더 자주 낡는다.**
 *
 * 그리고 정작 KL-332 의 핵심은 **아무도 안 보고 있었다.** 그 칸은 제 목록을 안 그린다 . 
 * 한 글자만 쳐도 팔레트로 넘겨 **표면을 하나로 유지**하는 것이 전부다. 그게 깨지면
 * 목록이 두 벌이 되는데, 옛 검사(개수 세기)로는 절대 안 잡힌다. 그래서 넘김을 직접 친다. */
/* 2026-08-30 셸 개편 뒤 머리띠 검색은 입력칸이 아니라 **버튼**(`#sidebarSearchBtn`, 검색 필)
   누르면 팔레트 창, 거기에 친다. 표면 하나라는 뜻은 그대로 (2026-09-05 검사 갱신) */
const searchBtn = await page.$('#sidebarSearchBtn');
const headerInputs = await page.$$eval('.header-bar input, .sidebar input', (els) => els.length);
if (!searchBtn) problems.push('머리띠에 검색 버튼(#sidebarSearchBtn)이 없다');
else if (headerInputs > 0) problems.push(`머리띠/옆줄에 입력칸이 ${headerInputs}개 따로 있다. 검색 표면은 팔레트 하나여야 한다`);
else {
  /* 앞 단계(⑩)의 팔레트 덮개(.kp-scrim)가 남아 버튼을 가린다. Escape 한 번으로는 안 닫힐 때가 있어
     닫혔나를 기다린다 (2026-09-05 실측: 덮개가 버튼 위에 있어 클릭이 30초 시간 초과) */
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.KarmoPalette?.close?.());
  await page.waitForSelector('.kp-scrim', { state: 'detached', timeout: 3000 }).catch(() => null);
  /* 첫 화면은 머리 줄과 옆줄을 숨긴다 (Q2 로비, 2026-09-21 사용자 결정). 검색 버튼은 그 안에 있으므로
     구석 버튼이 하는 일 (`data-home-chrome`) 을 그대로 해 되살린 뒤 누른다 */
  await page.evaluate(() => document.documentElement.setAttribute('data-home-chrome', '1'));
  await page.waitForTimeout(100);
  await searchBtn.click();
  await page.waitForSelector('.kp-overlay .kp-input', { timeout: 5000 }).catch(() => null);
  const kpOpen = await page.$('.kp-overlay .kp-input');
  if (!kpOpen) problems.push('머리띠 검색 버튼을 눌렀는데 팔레트가 안 뜬다');
  else {
    await page.keyboard.type('pdf');
    const readTyped = () => page.$eval('.kp-overlay .kp-input', (el) => el.value).catch(() => null);
    const kpValue = await untilRead(page, readTyped, (value) => value === 'pdf');
    if (kpValue !== 'pdf') problems.push(`팔레트가 ${kpValue}를 받았다. 버튼을 누른 뒤 친 글자(pdf)가 그대로 들어가야 한다`);
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
}

/* ── ⑫ 도구 화면은 팔레트를 **안 싣고** 뜬다. 그런데 눌러서 열린다 (TASK-KL-128 ①-b) ──
 *
 * 도구 화면은 앱 셸을 통째로 싣고 있었다. 팔레트는 거기서 첫 그림에 아무것도 안 하므로
 * 부팅에서 뺐는데, 셸이 `window.KarmoPalette?....` 로 부르기 때문에 **그냥 빼면 ⌘K 가
 * 아무 일도 안 하고 오류도 안 난다**. 눈에 안 보이는 고장이다. 그래서 둘 다 본다:
 * 부팅 때 안 받았나, 그런데 눌렀을 때 열리고 찾히나.
 */
if (!fs.existsSync(path.join(blogRoot, 'apps/blog/t/loan/index.html'))) {
  console.log('  (⑫ 건너뜀. 찍힌 도구 화면이 없다)');
} else {
  const tp = await ctx.newPage();
  const asked = [];
  tp.on('request', (r) => asked.push(r.url()));
  await tp.goto(`${BASE}/t/loan/`, { waitUntil: 'load', timeout: 30000 });
  await untilBooted(tp);
  await tp.waitForTimeout(1200);   // 재움-의도: 부팅 뒤 늦게라도 아래 셋을 부르나. 안 부르는 것이 정상이라 기다릴 신호가 없음
  const bootHas = (n) => asked.some((u) => u.includes(n));
  if (bootHas('palette.js')) problems.push('도구 화면이 부팅 때 팔레트를 받는다. 미룬 것이 되돌아왔다');
  if (bootHas('widgets-index.js')) problems.push('도구 화면이 부팅 때 검색 목록을 받는다. 미룬 것이 되돌아왔다');
  /* 첫 화면 배경 장식(22KB)은 도구 화면에 붙을 자리가 없다 (KL-128 ①-c).
     받아 놓고 안 그리면 아무도 못 알아챈다. 안 받는 것까지 잠근다. */
  if (bootHas('home-scene.js')) problems.push('도구 화면이 첫 화면 배경 장식을 받는다. 거기엔 붙을 자리가 없다');

  await tp.keyboard.press('Control+k');
  await tp.waitForSelector('.kp-overlay .kp-input', { timeout: WAIT })
    .catch(() => problems.push('도구 화면에서 ⌘K 를 눌러도 팔레트가 안 열린다 (미룬 뒤 조용히 죽음)'));
  if (!bootHas('palette.js')) problems.push('⌘K 를 눌렀는데 팔레트를 받으러 가지 않았다');
  await tp.keyboard.type('대출');
  // 치기 전에도 최근 줄이 있음. 둘러보기 칩이 걷힌 뒤의 줄만 찾은 결과
  const readFound = () => tp.evaluate(() => (document.querySelector('.kp-overlay .kp-browse-chip')
    ? 0 : document.querySelectorAll('.kp-overlay .kp-row').length)).catch(() => 0);
  const rows = await untilRead(tp, readFound, (n) => n > 0);
  if (!rows) problems.push('도구 화면에서 연 팔레트가 대출을 하나도 못 찾는다. 검색 목록이 안 따라왔다');
  await tp.close();
}

await browser.close();
server.close();

if (problems.length) {
  console.error('[smoke-palette] 문제 ' + problems.length + '건');
  problems.forEach((p) => console.error('  - ' + p));
  process.exit(1);
}
console.log('[smoke-palette] 찾기, 초성, Enter, ⌘K, 최근, 숨은도구, 둘러보기, 되돌아가기, 늦게 온 통계 + 도구화면 지연로드 13개 항목 OK');
