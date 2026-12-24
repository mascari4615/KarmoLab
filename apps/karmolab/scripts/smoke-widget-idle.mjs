/**
 * 안 보는 위젯이 계속 도는가 (change.widget-idle-cost).
 *
 * 재는 법: 창을 열기 전에 `setInterval`, `requestAnimationFrame` 을 감싸 **콜백이 실제로 불린 수**를
 * 센다. 첫 화면에서 2초, 위젯들을 열었다 첫 화면으로 돌아온 뒤 다시 2초. 두 수의 차이가
 * 곧 안 꺼진 것이다.
 *
 * 두 가지를 같이 본다. 하나만 보면 반대쪽으로 넘어진다:
 *  ① 나온 뒤에는 **멈춰야** 한다 (정원 하나가 rAF 를 2초에 1100번 더 돌렸다, 2026-08-29)
 *  ② 보고 있는 동안에는 **돌아야** 한다 (다 멈춰 놓고 초록을 받는 것을 막는다)
 *
 * 재는 법: 창을 열기 전에 setInterval / requestAnimationFrame 을 감싸 **콜백이 실제로 불린 수**를
 * 센다. 첫 화면에서 2초, 위젯 넷을 열었다 첫 화면으로 돌아온 뒤 다시 2초. 두 수의 차이가 곧
 * 안 꺼진 것이다.
 */
import { chromium } from 'playwright';
import { serveRepo } from './lib/serve-static.mjs';
import { untilRead, untilTrue } from './lib/settle.mjs';
import { WAIT } from './lib/waits.mjs';

import { fileURLToPath } from 'node:url';

/* 빈 포트에 뜬다. 8813 고정은 CI 에서 옆 검사와 부딪혀 EADDRINUSE 로 죽었다 (2026-09-03) */
const site = await serveRepo();
const PAGE = `${site.base}/apps/karmolab/index.html`;

const browser = await chromium.launch();
const context = await browser.newContext();
await context.route('https://bot.mascari4615.com/**', (route) => route.abort());
await context.addInitScript(() => {
  window.__tick = { interval: 0, raf: 0, timeout: 0, frames: 0 };
  const si = window.setInterval.bind(window);
  window.setInterval = (fn, ms, ...rest) => si(() => { window.__tick.interval += 1; fn(); }, ms, ...rest);
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (fn) => raf((t) => { window.__tick.raf += 1; fn(t); });
  /* 느린 기계는 장수가 줄어 도는 고리도 덜 불림. 그린 장수를 같이 세어 둠 */
  const beat = () => { window.__tick.frames += 1; raf(beat); };
  beat();
  const st = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...rest) => st(() => { window.__tick.timeout += 1; typeof fn === 'function' && fn(); }, ms, ...rest);
});
const page = await context.newPage();
await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
// 첫 화면 배경이 4초 뒤 스르르 다 설 때까지. 서는 동안의 프레임이 기준에 섞이면 새는 것이 가려짐
await untilTrue(page, () => {
  const moves = [...document.querySelectorAll('.home-decor-float')].flatMap((el) => el.getAnimations());
  return moves.length > 0 && moves.every((a) => a.playState === 'paused');
});

async function sample(label) {
  const before = await page.evaluate(() => ({ ...window.__tick }));
  await page.waitForTimeout(2000);   // 재움-의도: 이 2초 동안 콜백이 몇 번 불리나가 잰 값
  const after = await page.evaluate(() => ({ ...window.__tick }));
  // rAF 는 120장 (60fps × 2초) 기준으로 환산. 문턱과 같은 잣대
  const raf = Math.round(((after.raf - before.raf) * 120) / Math.max(1, after.frames - before.frames));
  const delta = { interval: after.interval - before.interval, raf, timeout: after.timeout - before.timeout };
  console.log(`${label.padEnd(28)} interval ${String(delta.interval).padStart(5)}, rAF ${String(delta.raf).padStart(5)}, timeout ${String(delta.timeout).padStart(5)}  (2초 동안)`);
  return delta;
}

/* 해시로 열면 제 주소가 있는 도구 (moon) 는 `/t/moon/` 으로 새 페이지를 연다. 그러면 세던 수가
   처음부터 다시 세어져 누수를 못 잰다 (2026-09-22 주소 개편 뒤 줄곧 그랬다, 2026-09-25 발견).
   셸 안에서 제자리로 연다. 문서가 바뀌면 못 잼으로 끝낸다 */
await page.waitForFunction(() => typeof Toolbox !== 'undefined' && !!Toolbox.switchPage, null, { timeout: WAIT });
await page.evaluate(() => { window.__samePage = true; });
const open = (id) => page.evaluate((widget) => Toolbox.switchPage(widget, { stay: true }), id);
async function assertSamePage(where) {
  if (!(await page.evaluate(() => window.__samePage === true))) {
    console.error(`[widget-idle] CANNOT-RUN: ${where} 에서 페이지가 새로 열렸다. 세던 수가 사라져 못 잰다`);
    process.exit(2);
  }
}

// 느린 기계는 첫 화면의 타이머가 덜 걸린 채로 재서, 늦게 걸린 것이 위젯이 남긴 것으로 보임. 두 번 재서 같을 때까지
let base = await sample('첫 화면 (아무것도 안 열고)');
for (let i = 0; i < 6; i += 1) {
  const before = base;
  base = await sample('첫 화면 다시');
  if (Math.abs(base.interval - before.interval) <= 4) break;
}

const failures = [];

const WIDGETS = process.argv.slice(2).length ? process.argv.slice(2) : ['hourglass', 'moon', 'particle', 'news'];
for (const id of WIDGETS) {
  await open(id);
  // 위젯이 그려질 때까지. 늦게 받는 기계는 그리기도 전에 떠나 새는 위젯을 놓침
  const drawn = await untilTrue(page, (widget) => {
    const owner = window.KARMOLAB_LAZY_META_BY_ID?.[widget]?.bundle || widget;
    const panel = document.querySelector(`#page-${owner}.active .tab-panel.active:not([id$="-__lazy"])`);
    return !!panel?.childElementCount;
  }, { args: id });
  if (!drawn) failures.push(`${id} 가 안 열려 못 쟀다. 없어진 위젯이면 목록에서 뺀다`);
  await page.waitForTimeout(2500);   // 재움-의도: 열어 둔 동안. 그려진 위젯이 제 타이머와 그리기 고리를 다 거는 시간
  await assertSamePage(id);
}

/* ② 보고 있는 동안에는 돈다. 마지막에 연 것이 아직 앞에 있다. 그림이 있는 위젯만 잰다
   (전부가 매 프레임 그리는 것은 아니다. 안 그리는 것이 정상인 위젯도 많다). */
const LIVE = WIDGETS.filter((id) => ['meong', 'particle', 'bluemarble'].includes(id));
if (LIVE.length) {
  await open(LIVE[LIVE.length - 1]);
  await untilTrue(page, (id) => !!document.querySelector(`#page-${id}.active canvas`), { args: LIVE[LIVE.length - 1] });
  const rafSoFar = () => page.evaluate(() => window.__tick.raf);
  const rafBefore = await rafSoFar();
  await sample(`${LIVE[LIVE.length - 1]} 를 보고 있는 동안`);
  // 느린 기계는 2초에 60번을 못 채움. 빠르기가 아니라 계속 도는지를 보므로 60번을 채울 때까지 셈
  const frames = await untilRead(page, rafSoFar, (n) => n - rafBefore >= 60) - rafBefore;
  if (frames < 60) failures.push(`보고 있는데 안 돈다. ${LIVE[LIVE.length - 1]} 의 rAF ${frames}회 (멈춰 놓고 초록을 받는 것을 막는다)`);
}
await open('home');
await page.waitForTimeout(2500);   // 재움-의도: 닫은 위젯의 마지막 프레임이 흘러나갈 시간. 다 흘렀다는 신호가 없음
await assertSamePage('첫 화면으로 돌아오기');

const after = await sample(`${WIDGETS.length}개 열었다 나온 뒤`);
console.log('');
console.log(`남은 것: interval +${after.interval - base.interval}, rAF +${after.raf - base.raf}, timeout +${after.timeout - base.timeout}`);
const dom = await page.evaluate(() => document.querySelectorAll('.tool-page').length);
const canvases = await page.evaluate(() => document.querySelectorAll('canvas').length);
console.log(`화면에 남아 있는 위젯 장: ${dom}, canvas: ${canvases}`);

/* 문턱: 한 루프분(60fps × 2초)까지는 봐 준다. 셸 자신이 도는 몫이 있다. */
const RAF_BUDGET = 120;
const INTERVAL_BUDGET = 20;
if (after.raf - base.raf > RAF_BUDGET) {
  failures.push(`나왔는데 계속 그린다. rAF +${after.raf - base.raf}/2초 (문턱 ${RAF_BUDGET}). Toolbox.raf 로 바꾼다`);
}
if (after.interval - base.interval > INTERVAL_BUDGET) {
  failures.push(`나왔는데 타이머가 남는다. interval +${after.interval - base.interval}/2초 (문턱 ${INTERVAL_BUDGET}). Toolbox.onHide 로 멈춘다`);
}

await browser.close();
await site.close();

if (failures.length) {
  console.error(`[widget-idle] 실패 ${failures.length}건`);
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log('[widget-idle] OK. 나오면 멈추고, 보고 있으면 돈다');
