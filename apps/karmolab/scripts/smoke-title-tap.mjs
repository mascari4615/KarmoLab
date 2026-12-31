/**
 * 폰에서 `title` 설명을 볼 수 있나 (src/lib/title-tap.ts). 톡 누르면 뜨고, 단추는 하던 일만 하고 길게 누르면 뜸
 * 사용: node scripts/smoke-title-tap.mjs
 */
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { chromium } from 'playwright';

const dir = fileURLToPath(new URL('../src/lib', import.meta.url));
const code = (await esbuild.build({ stdin: { contents: "import { initTitleTap } from './title-tap'; initTitleTap();", resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
await page.setContent(`<meta name="viewport" content="width=device-width"><style>.title-tap{position:fixed}body>*{display:block;margin:60px 8px;height:44px}</style>
<b id="label" title="쉼표로 나눔">사람</b><button id="go" title="다시 뽑기" onclick="window.hit=(window.hit||0)+1">뽑기</button><p id="plain">글</p>`);
await page.addScriptTag({ content: code });
const seen = () => page.evaluate(() => document.querySelector('.title-tap')?.textContent ?? null);
const hold = async (sel, ms) => {
  const box = await page.locator(sel).boundingBox();
  const at = { x: box.x + 20, y: box.y + 20 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await page.waitForTimeout(ms); // 재움-의도: 누르고 있는 길이
  const now = await seen();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return now;
};
const fails = [];
const check = (name, ok, got) => { console.log(`  [${ok ? 'O' : 'X'}] ${name}${ok ? '' : `. ${got}`}`); if (!ok) fails.push(name); };

await page.tap('#label');
check('이름표를 톡 누르면 설명이 뜸', (await seen()) === '쉼표로 나눔', await seen());
const box = await page.locator('.title-tap').boundingBox();
check('화면 안에 뜸', box.x >= 0 && box.y >= 0 && box.x + box.width <= 390, JSON.stringify(box));
await page.tap('#plain');
check('다른 데를 누르면 사라짐', (await seen()) === null, await seen());
await page.tap('#go');
check('단추는 하던 일만', (await seen()) === null && (await page.evaluate(() => window.hit)) === 1, await seen());
const held = await hold('#go', 700);
check('단추는 길게 누르면 뜸', held === '다시 뽑기', held);
await browser.close();
if (fails.length) { console.error(`[title-tap] 실패 ${fails.length}건`); process.exit(1); }
console.log('[title-tap] 통과');
