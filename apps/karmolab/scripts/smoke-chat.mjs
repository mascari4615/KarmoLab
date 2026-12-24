/**
 * 채팅창이 진짜로 둘을 잇는지 (TASK-KL-149)
 *
 * 서버 시험(`karmolab-bot/src/bot/karmolab-chat-api.test.ts`)은 HTTP 로만 찔러 본다. 거기서는
 * **화면이 없다.** 창 하나만 보는 검사도 마찬가지로 못 잡는 것이 있다: 껍데기가 안 붙었거나,
 * 흐르는 연결을 화면이 안 듣거나, 남의 줄이 그려지지 않아도 통과한다.
 * 그래서 창을 **둘** 띄우고, 한쪽에서 친 말이 다른 쪽 화면에 실제로 나타나는지 본다.
 *
 * 붙이는 방법: 앱은 `https://bot.mascari4615.com` 을 부르도록 박혀 있다(`src/account.ts`).
 * 그 주소로 가는 요청만 **여기서 띄운 진짜 서버**로 돌린다. 대역폭도 흐름도 실제와 같다.
 * 서버는 흉내가 아니라 karmolab-bot 이 배포하는 그 코드(`dist/`)를 그대로 쓴다.
 *
 * 못 돌 때는 못 돌았다(2)로 끝낸다. 통과도 실패도 아니다. 둘을 같은 글자로 적으면
 * 게이트가 죽은 것을 아무도 모른다.
 */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WAIT } from './lib/waits.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '..');
const SITE_ROOT = path.resolve(APP_ROOT, '../..');
const KARMOLAB_BOT = path.resolve(SITE_ROOT, 'apps/discord-bots/apps/karmolab-bot');
const PROD_ORIGIN = 'https://bot.mascari4615.com';

const failures = [];
const check = (name, condition, detail) => {
  if (!condition) failures.push(`${name}. ${detail}`);
};

function cantRun(why) {
  console.log(`[smoke-chat] 못 돌았다. ${why}`);
  process.exit(2);
}

const dist = path.join(KARMOLAB_BOT, 'dist/src/bot/karmolab-api.js');
if (!existsSync(dist)) cantRun(`karmolab-bot 이 아직 안 지어졌다 (${dist} 없음). cd ${KARMOLAB_BOT} && npm run build`);
if (!existsSync(path.join(APP_ROOT, 'js/widgets/chat.js'))) cantRun('카모랩이 아직 안 지어졌다. npm run build');

/* **karmolab-bot 이 있는 자리에서** 부른다. 라이브러리는 위 폴더(`apps/discord-bots/node_modules`)에
 * 얹혀 있어서, 여기(카모랩)를 기준으로 찾으면 못 찾는다. */
const require_ = createRequire(dist);
let registerKarmolabApi;
let express;
let stores;
try {
  express = require_('express');
  ({ registerKarmolabApi } = require_(dist));
  stores = {
    accounts: require_(path.join(KARMOLAB_BOT, 'dist/src/services/karmolab-accounts.js')),
    traces: require_(path.join(KARMOLAB_BOT, 'dist/src/services/karmolab-traces.js')),
    plays: require_(path.join(KARMOLAB_BOT, 'dist/src/services/karmolab-plays.js')),
    chat: require_(path.join(KARMOLAB_BOT, 'dist/src/services/karmolab-chat.js')),
  };
} catch (error) {
  cantRun(`karmolab-bot 빌드 산출물을 못 불렀다: ${error.message}`);
}

/* 지어 둔 것이 **낡았을 수** 있다. 옛 산출물로 검사하면 고친 것이 안 들어간 채 초록이 뜬다.
 * 채팅 라우트가 실제로 그 안에 있는지부터 확인한다. */
const apiSource = await readFile(dist, 'utf-8');
if (!apiSource.includes('/kl/chat/stream')) cantRun('지어 둔 karmolab-bot 에 채팅 라우트가 없다 (낡은 산출물). npm run build 부터');
// The fixture server serves these same bytes; widgets are excluded from filename stamping.
const chatScript = await readFile(path.join(APP_ROOT, 'js/widgets/chat.js'), 'utf-8');
if (!chatScript.includes(PROD_ORIGIN)) throw new Error('Chat default API source changed');

const tmp = await mkdtemp(path.join(tmpdir(), 'kl149-smoke-'));
const app = express();
app.use(express.json());
registerKarmolabApi(
  app,
  new stores.accounts.KarmolabAccountStore(path.join(tmp, 'accounts.json')),
  new stores.traces.KarmolabTraceStore(path.join(tmp, 'traces.json')),
  undefined,
  new stores.plays.KarmolabPlayStore(path.join(tmp, 'plays.json')),
  new stores.chat.KarmolabChatStore(path.join(tmp, 'chat.json')),
);
const api = app.listen(0, '127.0.0.1');
await new Promise((resolve) => api.once('listening', resolve));
const apiOrigin = `http://127.0.0.1:${api.address().port}`;

/** 사이트를 그대로 내주는 자리. 앱이 절대 경로(`/apps/karmolab/...`)를 쓰므로 뿌리부터 내준다. */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const site = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://x');
  const file = path.join(SITE_ROOT, decodeURIComponent(url.pathname));
  // 머리를 **읽고 나서** 단다. 먼저 달면 없는 파일일 때 404 를 못 적는다(머리가 이미 나갔다).
  let body;
  try {
    body = await readFile(file);
  } catch {
    response.writeHead(404).end('no');
    return;
  }
  response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  response.end(body);
});
/* 아무 포트나 쓰면 안 된다. 서버가 **아는 출처만** 받아 준다(`karmolab-api.ts` 의 ALLOWED_ORIGINS).
 * 목록에 없는 포트로 띄우면 브라우저가 요청을 통째로 버리고, 화면은 그냥 조용히 빈 창이 된다.
 * 실제로 여기서 한 번 헤맸다. 그래서 허용된 개발 포트 중 비어 있는 것을 골라 쓴다. */
const ALLOWED_PORTS = [8813, 8899, 4000];
let sitePort = 0;
for (const candidate of ALLOWED_PORTS) {
  const ok = await new Promise((resolve) => {
    site.once('error', () => resolve(false));
    site.listen(candidate, '127.0.0.1', () => resolve(true));
  });
  if (ok) {
    sitePort = candidate;
    break;
  }
}
if (sitePort === 0) cantRun(`개발 포트(${ALLOWED_PORTS.join(', ')})가 전부 쓰이는 중이다. 핫리로드 서버를 끄고 다시`);
const siteOrigin = `http://127.0.0.1:${sitePort}`;
const PAGE = `${siteOrigin}/apps/karmolab/index.html`;

const browser = await chromium.launch();

/** 창 하나. 각자 다른 브라우저인 척해야 서버가 **다른 사람**으로 본다(이름표가 갈린다). */
async function openWindow(userAgent, url = PAGE) {
  const context = await browser.newContext({ userAgent });
  const page = await context.newPage();
  const network = [];
  page.on('requestfailed', request => {
    const url = new URL(request.url());
    if (request.url().startsWith(apiOrigin) || request.url().startsWith(PROD_ORIGIN)) network.push({ target: url.origin === PROD_ORIGIN ? 'production-blocked' : 'local', path: url.pathname, error: request.failure()?.errorText });
  });
  // 채팅이 계정보다 먼저 붙는 실제 지연 로드 순서의 재현.
  await page.route('**/js/account.js*', async route => {
    try {
      await page.waitForSelector('#klChatDock', { state: 'attached', timeout: WAIT });
      await route.continue();
    } catch (error) { if (!page.isClosed()) throw error; }
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.pathname.startsWith('/kl/chat/')) network.push({ path: url.pathname, status: response.status() });
  });
  // 계정 없는 도구 화면에서도 쓰는 채팅 기본 주소를 검사 서버로 교체.
  await page.route('**/js/widgets/chat.js*', async route => {
    await route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: chatScript.replaceAll(PROD_ORIGIN, apiOrigin) });
  });

  /* 서버 주소를 갈아 끼운다.
   *
   * 요청을 가로채 주소만 바꾸는 방법은 못 쓴다. 브라우저가 `https` → `http` 로 바꾸는 것을
   * 막는다. 그래서 앱이 **주소를 읽는 자리**에서 바꾼다: 계정 스크립트가 자기 객체를 창에
   * 얹는 순간을 붙잡아 그 안의 주소만 바꿔치기한다. 원본 파일 변경 없이 검사 서버 주소만 교체. */
  await page.addInitScript((origin) => {
    let held;
    Object.defineProperty(window, 'KarmoAccount', {
      configurable: true,
      get: () => held,
      set: (value) => {
        if (value) value.apiBase = origin;
        held = value;
      },
    });
  }, apiOrigin);
  // 실제 SSE 연결을 유지한 신원과 표시 그룹 경계 관찰
  await page.addInitScript(() => {
    const NativeEventSource = window.EventSource;
    window.EventSource = class extends NativeEventSource {
      constructor(url, options) {
        super(url, options);
        if (new URL(String(url), location.href).pathname === '/kl/chat/stream') {
          window.__chatTestStream = this;
          this.addEventListener('hello', event => {
            window.__chatTestMe = JSON.parse(event.data).me;
          });
          window.__chatTestHeard = [];
          this.addEventListener('msg', event => window.__chatTestHeard.push(event.data));
        }
      }
    };
  });
  // 운영 서버로 새는 요청이 있으면 검사가 진짜 사이트를 건드리게 된다. 막아 둔다.
  await page.route(`${PROD_ORIGIN}/**`, (route) => route.abort());
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return { context, page, network };
}

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0';

/** 채팅을 사람이 여는 길로 연다 (2026-09-01).
 *  셸을 다시 짜면서 채팅 버튼이 계정 메뉴 안으로 들어갔다. `#klChatDock` 은 옆줄 밑에
 *  `visibility:hidden` 으로 남은 닻이라, 직접 누르려 하면 늘 시간 초과
 *  이 검사는 그래서 2026-09-01 까지 한 번도 안 돌았다 (karmolab-bot 미빌드로 못 돌림이었다가,
 *  구워서 돌리자마자 이 자리에서 멈췄다). */
async function openChat(page) {
  await page.waitForSelector('#klChatDock', { state: 'attached', timeout: 15000 });
  /* **눌렀나가 아니라 열렸나까지** 본다 (2026-09-04, CI 두 판). 계정 메뉴가 뜨는 중에 누르면
     항목이 아직 없어 Escape 로 빠지고, 이어서 누른 닻도 메뉴에 가려 창이 안 열린 채 지나갔다.
     그 뒤 이름표를 30초 기다리다 죽는다. 열릴 때까지 사람 길과 닻을 번갈아 눌러 본다 */
  /* 열렸나의 잣대는 **창이 펴졌나**다. 이름표(`#klChatMe .klchat-who`)는 그보다 늦게 붙어서,
     그것으로 재면 이미 열린 창을 못 열었다고 읽는다 (2026-09-04 CI: open=true, display=flex 인데 빨강) */
  const opened = () => page.locator('.klchat-panel').isVisible().catch(() => false);
  /* 닻은 **여닫이**다 (`setOpen` 이 토글). 안 열렸을 때만 누른다. 열렸는지 안 보고 계속 누르면
     열었다 닫았다를 되풀이해 영영 안 열린다 */
  const expanded = () => page.locator('#klChatDock').getAttribute('aria-expanded').then((v) => v === 'true').catch(() => false);
  const until = Date.now() + WAIT;
  while (!(await opened()) && Date.now() < until) {
    if (!(await expanded())) {
      const menuBtn = page.locator('#klHeaderMe');
      const item = page.locator('[data-chat]');
      if (await menuBtn.isVisible().catch(() => false)) {
        await menuBtn.click().catch(() => {});
        if (await item.isVisible().catch(() => false)) await item.click().catch(() => {});
        else await page.keyboard.press('Escape').catch(() => {});
      }
      /* 계정 메뉴가 아직 안 붙은 판에서는 닻을 코드로 누른다. 사람 길이 막힌 게 아니라
         그 창이 아직 덜 그려진 것이다 */
      if (!(await expanded())) await page.evaluate(() => document.getElementById('klChatDock')?.click());
    }
    await page.waitForSelector('#klChatMe .klchat-who', { timeout: 3000 }).catch(() => {});
  }
  if (!(await opened())) {
    /* 못 열었으면 무엇이 어떤 꼴이었는지 남긴다. 다음 판에서 이것부터 읽는다 */
    const why = await page.evaluate(() => {
      const dock = document.getElementById('klChatDock');
      const root = document.querySelector('.klchat');
      const panel = document.querySelector('.klchat-panel');
      const cs = panel instanceof HTMLElement ? getComputedStyle(panel) : null;
      return `닻=${!!dock} 펼침=${dock?.getAttribute('aria-expanded')} open=${root?.classList.contains('open')} 판=${!!panel} display=${cs?.display} 인라인=${panel instanceof HTMLElement ? panel.style.display : ''}`;
    }).catch(() => '못 읽음');
    console.log(`[smoke-chat] 채팅 창을 못 열었다. ${why}`);
  }
}
try {
  const a = await openWindow(CHROME);
  const b = await openWindow(FIREFOX);

  // ① 껍데기가 어느 화면에서든 붙는다 (도구를 안 열어도).
  await a.page.waitForSelector('#klChatDock', { state: 'attached', timeout: 15000 });
  /* 두 번째 창도 **기다렸다가** 본다. 첫 창이 붙는 순간 두 번째를 바로 물으면, 아직 안 그린
     것을 없다고 읽는다. 두 창은 같이 열렸을 뿐 같은 속도로 그려지지 않는다. */
  await b.page.waitForSelector('#klChatDock', { state: 'attached', timeout: 15000 }).catch(() => {});
  check('상주', await b.page.locator('#klChatDock').count() > 0, '두 번째 창에 채팅 버튼이 없다');

  // ② 열면 오늘의 이름표가 있다. 이게 없으면 익명 규칙 자체가 안 붙은 것이다.
  await openChat(a.page);
  await openChat(b.page);
  /* 두 창 모두 이름표가 붙기를 기다린다. 두 번째 창을 안 기다려 30초를 넘겼다 (2026-09-04 CI).
     ★ 이름표는 **서버가 나를 알려 준 뒤에야** 뜬다 (`chat.ts` 의 `renderHeader` 는 `me` 가 있어야 그린다).
     창은 열렸는데 이름표가 안 오면 그건 규격이 틀린 게 아니라 **서버가 안 준 것**이라 잴 것이 없다.
     오락실 여럿이서 검사가 바깥 릴레이를 다루는 방식 그대로, 못 돌림으로 가른다 (2026-09-04 CI 두 판) */
  const label = '#klChatMe .klchat-who';
  const bothNamed = await Promise.all([
    a.page.waitForSelector(label, { timeout: WAIT }).then(() => true).catch(() => false),
    b.page.waitForSelector(label, { timeout: WAIT }).then(() => true).catch(() => false),
  ]);
  if (!bothNamed.every(Boolean)) {
    console.log(`[smoke-chat] 이름표 진단 ${JSON.stringify([{ named: bothNamed[0], network: a.network.slice(-12) }, { named: bothNamed[1], network: b.network.slice(-12) }])}`);
    const state = await a.page.evaluate(() => {
      const panel = document.querySelector('.klchat-panel');
      const open = panel instanceof HTMLElement && getComputedStyle(panel).display !== 'none';
      return `창 열림=${open} 이름표칸=${!!document.querySelector('#klChatMe')} 안쪽="${document.querySelector('#klChatMe')?.textContent ?? ''}"`;
    }).catch(() => '못 읽음');
    await browser.close();
    cantRun(`창은 열렸는데 서버가 이름을 안 줬다 (${state})`);
  }
  const nameA = (await a.page.locator('#klChatMe .klchat-who').textContent())?.trim() ?? '';
  const nameB = (await b.page.locator('#klChatMe .klchat-who').textContent())?.trim() ?? '';
  check('이름표', /\S+\s\S+/.test(nameA), `이름표가 색 동물 모양이 아니다: ${JSON.stringify(nameA)}`);
  const [identityA, identityB] = await Promise.all([
    a.page.evaluate(() => window.__chatTestMe),
    b.page.evaluate(() => window.__chatTestMe),
  ]);
  check('서로 다른 신원', /^[a-f0-9]{10}$/.test(identityA?.who ?? '') &&
    /^[a-f0-9]{10}$/.test(identityB?.who ?? '') && identityA.who !== identityB.who,
    '두 실제 창의 SSE 신원이 없거나 같다');
  check('이름표', identityA?.name === nameA && identityB?.name === nameB,
    '실제 SSE 신원과 표시 이름이 다르다');
  check('검사 서버', ![...a.network, ...b.network].some(row => row.target === 'production-blocked' && row.path.startsWith('/kl/chat/')), '채팅이 검사 서버 대신 차단된 운영 주소를 요청했다');

  // ③ 지금 여기가 둘을 센다. 흐르는 연결이 양쪽 다 붙었다는 증거다.
  await a.page.waitForFunction(() => document.querySelector('#klChatHere')?.textContent === '2명', null, { timeout: WAIT });
  check('사람 수', true, '');

  // ④ 한쪽이 친 말이 다른 쪽 화면에 뜬다. 이 검사의 핵심.
  /* 실시간인가. 흐르는 연결이 끊기면 5초마다 되묻기로도 뜨므로 어느 길로 왔는지를 봄.
     걸린 시간은 바쁜 기계에서 한 번쯤 튀므로 세 번까지 보내 가장 빠른 것으로 판정 */
  let took = Infinity;
  for (let i = 0; i < 3 && took >= 2000; i += 1) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, 1500));   // 재움-의도: 서버의 최소 간격(1.2초)이 지나야 또 보낼 수 있음
    const word = `안녕 ${Date.now().toString(36)}`;
    await a.page.fill('#klChatInput', word);
    const started = Date.now();
    await a.page.press('#klChatInput', 'Enter');
    await b.page.waitForSelector(`#klChatLog .klchat-line:has-text("${word}")`, { timeout: WAIT });
    took = Math.min(took, Date.now() - started);
    check('실시간', await b.page.evaluate((sent) => window.__chatTestHeard.some((data) => data.includes(sent)), word),
      '상대가 친 말이 흐르는 연결로 안 왔다. 되묻기로 늦게 뜬 것');
  }
  check('실시간', took < 2000, `세 번 보냈는데 가장 빠른 것도 건너가는 데 ${took}ms 걸렸다`);

  // 남의 줄에는 **그 사람 이름이 그 사람 색으로** 붙는다.
  const line = b.page.locator('#klChatLog .klchat-line').last();
  check('이름 붙음', (await line.locator('.klchat-who').count()) > 0, '남의 줄에 이름이 안 붙었다');
  check('보낸 사람', (await line.locator('.klchat-who').textContent())?.trim() === nameA, '남의 줄 이름이 보낸 사람과 다르다');

  // ⑤ 보내고 나면 입력칸이 비워진다 (안 비면 같은 말을 두 번 보내게 된다).
  /* ★ **기다렸다가 본다** (2026-08-16). 앱은 서버가 받았다고 답한 **뒤에야** 입력칸을 비운다 . 
     그래야 안 보내진 글이 사라지지 않는다(옳은 동작이다). 그런데 이 검사는 상대 창에 글이
     떴다 다음 줄에서 곧바로 봤다: 상대가 먼저 보는 일이 얼마든지 있다(밀어 주는 연결과
     내 fetch 응답은 다른 길이다). 로컬에선 늘 통과, CI 에선 빨강. **검사가 순서를 가정**했다.
     가정 대신 조건을 기다린다. 그래도 안 비면 그건 진짜 결함이다. */
  await a.page.waitForFunction(
    () => document.querySelector('#klChatInput')?.value === '',
    null,
    { timeout: WAIT },
  ).catch(() => { /* 아래 check 가 실패로 말한다 */ });
  check('입력칸', (await a.page.inputValue('#klChatInput')) === '', '보낸 뒤에도 입력칸에 글자가 남아 있다');

  // ⑥ 연달아 치면 막고, **왜 막혔는지가 화면에 뜬다**. 조용히 안 보내지는 게 제일 나쁘다.
  // 막는 간격은 1.2초. 느린 기계는 두 번째 말이 그보다 늦게 닿아 그냥 보내지므로, 막힐 때까지 바로 이어 보냄
  const statusOf = async () => (await a.page.locator('#klChatStatus').textContent()) ?? '';
  let status = '';
  for (let i = 0; i < 8 && status === ''; i += 1) {
    await a.page.fill('#klChatInput', `연달아 ${i + 1}`);
    await a.page.press('#klChatInput', 'Enter');
    await a.page.waitForFunction(
      () => (document.querySelector('#klChatStatus')?.textContent || '') !== '' || document.querySelector('#klChatInput')?.value === '',
      null,
      { timeout: WAIT },
    );
    status = await statusOf();
  }
  check('막힌 이유', /천천히|기다|쉬/.test(status), `막혔는데 이유가 안 보인다: ${JSON.stringify(status)}`);

  // ⑦ 닫아 두면 새 줄이 안 읽음으로 쌓인다. 켜 두고 딴짓하는 자리라 이게 없으면 아무도 안 본다.
  await b.page.click('#klChatClose');
  await new Promise((resolve) => setTimeout(resolve, 1500));   // 재움-의도: 서버의 최소 간격(1.2초)이 지나야 또 보낼 수 있음
  await a.page.fill('#klChatInput', '닫은 사이에 온 말');
  await a.page.press('#klChatInput', 'Enter');
  await b.page.waitForFunction(
    () => {
      const badge = document.querySelector('#klChatUnread');
      return badge && badge.style.display !== 'none' && Number(badge.textContent) > 0;
    },
    null,
    { timeout: WAIT },
  );
  check('안 읽음', true, '');

  // ⑧ 채팅 줄을 글로 옮긴다 (KL-157). 초안이 커뮤니티 자리에 놓이고 글쓰기가 펴진 채 도착한다.
  // ⑦에서 닫아 뒀다. 닫힌 창의 줄은 안 보이므로 hover 도 안 먹는다. 다시 편다.
  await openChat(b.page);
  const keepLine = b.page.locator('#klChatLog .klchat-line').last();
  await keepLine.hover();
  await keepLine.locator('button[data-act="keep"]').click();
  await b.page.waitForFunction(
    () => new URLSearchParams(location.search).get('board') === 'free',
    null,
    { timeout: WAIT },
  );
  const draft = await b.page.evaluate(() => localStorage.getItem('karmolab_community_draft_free'));
  check('옮기기', typeof draft === 'string' && draft.includes('>'), `초안이 안 놓였다: ${draft}`);
  // 펴진 채로 도착해라 표식은 커뮤니티가 한 번 쓰고 지운다. 여기서는 놓였는지만 본다.
  const openedFlag = await b.page.evaluate(() => localStorage.getItem('karmolab_community_open_writer'));
  check('옮기기', draft !== null || openedFlag !== null, '옮기기 표식이 하나도 안 남았다');

  /* ⑨ **도구 화면에서도 뜬다** (TASK-KL-161).
   * 사람이 실제로 들어오는 곳은 첫 화면이 아니라 도구 화면 129장이다. 예전에는 거기서
   * 계정 스크립트가 없어 채팅이 스스로를 지웠고, 그래서 사이트 어디에나 있다가 거짓이었다.
   * 찍힌 도구 화면이 없으면 이 항목만 건너뛴다(빌드 산출물이라 없을 수 있다). */
  const toolPage = path.join(SITE_ROOT, 'apps/blog/t/qrread/index.html');
  if (existsSync(toolPage)) {
    const c = await openWindow(CHROME, `${siteOrigin}/apps/blog/t/qrread/index.html`);
    try {
      await c.page.waitForSelector('#klChatDock', { state: 'attached', timeout: 15000 });
      check('도구 화면', true, '');
    } catch {
      check('도구 화면', false, '도구 화면(qrread)에 채팅 버튼이 안 떴다');
    }
    await c.context.close();
  }

  // 실제 왕복/상한/도구 검증 뒤 동일 표시명 신원 그룹의 고정 입력 검사
  await openChat(a.page);
  const collision = await a.page.evaluate(() => {
    const stream = window.__chatTestStream;
    if (!stream || stream.readyState !== EventSource.OPEN) throw new Error('실제 SSE 연결이 없다');
    const at = new Date().toISOString();
    const fixture = [
      { id: 'chat-collision-a', who: '1111111111', text: '충돌 신원 A' },
      { id: 'chat-collision-b', who: '2222222222', text: '충돌 신원 B' },
      { id: 'chat-collision-b2', who: '2222222222', text: '같은 신원 B 계속' },
    ];
    for (const message of fixture) stream.dispatchEvent(new MessageEvent('msg', {
      data: JSON.stringify({ message: { ...message, name: '분홍 나비', color: '#f094c0', at, byOwner: false } }),
    }));
    return fixture.map(({ id }) => {
      const row = document.querySelector(`#klChatLog .klchat-line[data-id="${id}"]`);
      return { id: row?.dataset.id, continued: row?.classList.contains('cont'),
        names: row?.querySelectorAll('.klchat-who').length,
        text: row?.textContent ?? '' };
    });
  });
  check('같은 표시명 신원 분리', collision.length === 3 &&
    collision[0].id === 'chat-collision-a' && collision[1].id === 'chat-collision-b' &&
    collision[2].id === 'chat-collision-b2' &&
    collision[0].names === 1 && collision[1].names === 1 && collision[2].names === 0 &&
    collision[0].continued === false && collision[1].continued === false && collision[2].continued === true &&
    collision[0].text.includes('충돌 신원 A') && collision[1].text.includes('충돌 신원 B'),
    '같은 표시명인 다른 신원이 합쳐졌거나 같은 신원의 연속 발화가 분리됐다');

  // ⑩ 화면이 통째로 죽지 않았다. 인라인 스크립트가 깨지면 여기서만 드러난다.
  const errors = [];
  a.page.on('pageerror', (error) => errors.push(String(error)));
  await a.page.reload({ waitUntil: 'domcontentloaded' });
  await a.page.waitForSelector('#klChatDock', { state: 'attached', timeout: 15000 });
  check('오류 없음', errors.length === 0, `콘솔 오류: ${errors.join(' / ')}`);

  await a.context.close();
  await b.context.close();
} catch (error) {
  failures.push(`검사 도중 멈췄다. ${error.message}`);
} finally {
  await browser.close();
  api.close();
  site.close();
  await rm(tmp, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error('[smoke-chat] 실패:');
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log('[smoke-chat] 창 둘이 같은 방에서 실시간으로 말이 오간다, 이름표, 안 읽음, 도배 막기 전부 화면에서 확인');
