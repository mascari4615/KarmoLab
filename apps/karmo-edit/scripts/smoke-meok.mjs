/**
 * 이미지 스튜디오. 진짜 브라우저에서 그려 본다 (TASK-KL-240)
 *
 * 단위 검사는 붓, 합성이 **맞는 답**을 낸다는 것까지만 말해 준다. 화면에 붙은 뒤로는
 * 눌러서 그어도 아무 일도 안 일어난다가 얼마든지 가능하다(좌표 변환, 포인터 이벤트, 
 * 캔버스 크기). 그래서 여기서는 마우스로 실제로 긋고, 캔버스 픽셀이 달라졌는지 본다.
 *
 * 사용: node scripts/smoke-meok.mjs [--shot]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stripJekyll } from '../../karmolab/scripts/lib/serve-static.mjs';
import { WAIT } from '../../karmolab/scripts/lib/waits.mjs';
import { untilRead, untilSettled, untilTrue } from '../../karmolab/scripts/lib/settle.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const repoRoot = path.dirname(path.dirname(root));
const bundle = path.join(root, 'dist/js/widgets/meok/meok.js');
if (!fs.existsSync(bundle)) {
  console.error('[smoke-meok] 묶음이 없다. 먼저 node build.mjs');
  process.exit(1);
}

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2'
};
const server = http.createServer((request, response) => {
  let url = decodeURIComponent(request.url.split('?')[0]);
  if (url.endsWith('/')) url += 'index.html';
  const file = path.join(repoRoot, url.replace(/^\//, ''));
  if (!file.startsWith(repoRoot) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    response.writeHead(404).end('not found');
    return;
  }
  const ext = path.extname(file);
  let body = fs.readFileSync(file);
  if (ext === '.html') body = Buffer.from(stripJekyll(String(body)));
  response.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' }).end(body);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, serviceWorkers: 'block' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(String(error)));
page.on('console', message => {
  if (message.type() === 'error' && !/CORS|ERR_FAILED|Failed to load resource|karmolab-bot/.test(message.text())) errors.push(message.text());
});

const problems = [];
/**
 * ★ 화면에 `.meok` 이 **여럿** 있을 수 있다(묶음이 판을 미리 만들어 두고 숨긴다).
 *   그냥 `querySelector` 로 집으면 **숨은 첫 판**을 보게 되고, 무엇을 재든 0 이 나온다
 *  . 가림막을 걸었는데 화면이 그대로다 (0 → 0)가 바로 그 증상이었다(2026-08-13).
 *   그래서 브라우저 안에서 쓰는 헬퍼를 심어 두고, 모든 조회가 이걸 지나게 한다.
 */
await page.addInitScript(() => {
  window.__meok = () => {
    const all = [...document.querySelectorAll('.meok')];
    return all.find((el) => el.getBoundingClientRect().width > 200) || all[0] || null;
  };
  window.__meokQ = (sel) => {
    const root = window.__meok();
    return root ? root.querySelector(sel) : null;
  };
  /* 저장이 시작될 때마다 세고 표시를 지움. 밀려 있던 저장의 표시를 방금 그은 획의 것으로 읽지 않게 */
  window.__saves = 0;
  const openDb = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    window.__saves += 1;
    const status = window.__meokQ('[data-status]');
    if (status) status.textContent = '';
    return openDb.apply(this, args);
  };
});

await page.goto(base + '/apps/karmo-edit/dist/index.html#meok', { waitUntil: 'load', timeout: 30000 });
/* 윗메뉴로 옮긴 항목은 사람처럼 메뉴를 열고 누름 (2026-09-25 윗메뉴 도입) */
const menuClick = async (act) => menuClickAttr(`[data-act="${act}"]`);
const menuClickAttr = async (sel) => {
  await page.locator(`.meok:visible .meok-menu:has(${sel}) .meok-menu-title`).click();
  await page.click(`.meok:visible .meok-menu-list:not([hidden]) ${sel}`);
};
// ★ 먹은 이미지 묶음의 한 탭이다(lazy-meta 의 bundle:'image'). 주소로 들어가면 묶음이
//   열릴 뿐이고, 먹 단추를 한 번 눌러야 그림판이 뜬다. 예전엔 주소만으로 떴는데 묶음
//   구조가 바뀌면서 조용히 안 뜨게 됐고, 이 검사가 그때부터 빨갰다(2026-08-13 에 고침).
//   ★ `.meok` 은 **처음부터 DOM 에 있지만 숨겨져** 있다. 개수로 판단하면 이미 있다고 읽고
//   단추를 안 누른다. **보이는지**로 봐야 한다. 그리고 단추는 한 번만 누른다(다시 누르면 닫힌다).
// 첫 화면에도 '먹' 카드가 있음 (2026-09-24 제목 로비로 되돌림). 그 카드를 누르면 화면을 다시 옮겨 전환이 끊김. 도구 쪽 버튼만 찾음
/** 그림판이 제 크기로 뜰 때까지. 숨은 판은 크기가 0 */
const untilBoard = () => untilTrue(page, () => [...document.querySelectorAll('.meok')].some((el) => el.getBoundingClientRect().width > 200));
await untilBoard();
if (!(await page.locator('.meok:visible').isVisible().catch(() => false))) {
  await page.evaluate(() => {
    const button = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '먹' && !b.closest('.landing-page'));
    if (button) button.click();
  });
  await untilBoard();
}
try {
  // ★ **첫 진입에도 탭을 눌러야 한다** (2026-08-12). 아래 새로고침 자리에는 이미 그렇게 돼
  //   있는데 여기만 빠져 있었다. 먹은 이미지 묶음의 탭이라 주소만으로는 안 만들어진다.
  //   그래서 이 검사는 매 판 첫 20초를 헛되이 기다리다 화면이 안 떴다로 죽었다(master 실측).
  await untilTrue(page, () => [...document.querySelectorAll('button')].some((b) => (b.textContent || '').trim() === '먹' && !b.closest('.landing-page')));
  await page.evaluate(() => {
    const button = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '먹' && !b.closest('.landing-page'));
    if (button) button.click();
  });
  // ★ 붙어 있기(attached)만 기다린다. 보이기로 기다리면 **숨은 첫 판**을 붙들고 시간이 다 간다.
  //   실제로 보이는지는 바로 아래에서 크기로 판정한다(그게 사람이 보는 것과 같은 뜻이다).
  await page.waitForSelector('.meok', { state: 'attached', timeout: 20000 });
} catch (error) {
  console.error('[smoke-meok] 화면이 안 떴다', errors);
  throw error;
}
/* 오프라인 쪽지를 치우던 자리 (2026-08-29 ~ 2026-09-04). 검사판은 서버가 없어 늘 뜨는데
   `position:fixed; bottom:64px` 라 그림판이 화면을 다 쓰면 타임라인 위에 앉아 클릭을 가로챘다
   (실측: 프레임 버튼 클릭이 30초 시간초과). 검사에서만 숨기니 실사용의 겹침은 안 고쳐졌다.
   쪽지에 `pointer-events:none` 을 줘서 근본을 고쳤으므로 이 우회를 뗀다.
   **이 검사가 다시 시간초과로 죽으면 그 한 줄이 사라진 것이다** (`src/account.ts` 의 `offlineNote`). */
const shown = await page.evaluate(() => {
  const boxes = [...document.querySelectorAll('.meok')].map((el) => el.getBoundingClientRect());
  return boxes.some((r) => r.width > 200 && r.height > 200);
});
if (!shown) problems.push('먹 화면이 붙어는 있는데 안 보인다 (탭이 안 열렸다)');
/* 첫 칠은 배율 1. 배율 표시가 채워져야 화면 맞춤까지 끝난 것. 글꼴이 늦게 오면 칸 크기가 또 달라짐 */
await untilTrue(page, () => /\d/.test(window.__meokQ('[data-zoom]')?.textContent || '') && document.fonts.status === 'loaded');

/** 캔버스 한가운데 언저리 픽셀. 그림이 실제로 들어갔는지 본다. */
const canvasInk = () => page.evaluate(() => {
  const canvas = window.__meokQ('[data-canvas]');
  const ctx = canvas.getContext('2d');
  const box = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let dark = 0;
  for (let i = 0; i < box.length; i += 4) if (box[i] < 120 && box[i + 3] > 200) dark += 1;
  return dark;
});
/** 조건에 맞는 잉크가 보일 때까지. 캔버스는 누른 다음 프레임에 칠해짐 */
const inkUntil = (accept) => untilRead(page, canvasInk, accept);
/** 앞서 부른 칠이 끝난 뒤에 읽기. 뒤에서 견줄 기준값과 안 바뀌어야 할 자리용 */
const afterPaint = async (read) => {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return read();
};


/**
 * 그림이 화면 어느 사각형에 놓였나. 캔버스 밖은 아예 비어 있으므로(투명) 그걸로 잰다.
 * 이걸 안 쓰고 캔버스 비율로 찍으면 창 모양에 따라 **그림 밖**을 눌러 아무 일도 안 일어남이
 * 되고, 검사는 그걸 기능 고장으로 잘못 읽는다(실제로 한 번 그랬다).
 */
const artRect = async () => {
  const box = await page.locator('.meok:visible [data-canvas]').boundingBox();
  const inner = await page.evaluate(() => {
    const canvas = window.__meokQ('[data-canvas]');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let minX = canvas.width, minY = canvas.height, maxX = -1, maxY = -1;
    for (let y = 0; y < canvas.height; y += 2) {
      for (let x = 0; x < canvas.width; x += 2) {
        if (data[(y * canvas.width + x) * 4 + 3] > 8) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    const dpr = canvas.width / parseFloat(canvas.style.width);
    return maxX < 0 ? null : { x: minX / dpr, y: minY / dpr, w: (maxX - minX) / dpr, h: (maxY - minY) / dpr };
  });
  if (!inner) throw new Error('그림이 화면에 없다');
  /* width/height 로도 읽히게 둔다. boundingBox() 를 받던 자리들이 그대로 쓴다. */
  return { x: box.x + inner.x, y: box.y + inner.y, w: inner.w, h: inner.h, width: inner.w, height: inner.h };
};

const box = await afterPaint(artRect);
const before = await canvasInk();

/* ① 붓. 눌러서 긋는다. */
await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.4);
await page.mouse.down();
for (let i = 1; i <= 12; i += 1) {
  await page.mouse.move(box.x + box.width * (0.35 + 0.02 * i), box.y + box.height * (0.4 + 0.012 * i));
}
await page.mouse.up();
const painted = await inkUntil((n) => n > before + 200);
if (painted <= before + 200) problems.push('붓으로 그었는데 화면이 안 바뀐다 (' + before + ' → ' + painted + ')');

/* ② 되돌리기. 획 하나가 한 단계로 사라진다. */
await menuClick('undo');
const undone = await inkUntil((n) => n <= before + 200);
if (undone > before + 200) problems.push('되돌렸는데 획이 남아 있다 (' + undone + ')');
await menuClick('redo');
const redone = await inkUntil((n) => n > before + 200);
if (redone <= before + 200) problems.push('다시 하기가 획을 되살리지 못했다');

/* ③ 레이어. 늘고, 고른 것이 바뀐다. */
const layersBefore = await page.locator('.meok:visible .meok-layer').count();
await page.click('.meok:visible [data-act="add-layer"]');
const layersAfter = await untilRead(page, () => page.locator('.meok:visible .meok-layer').count(), (n) => n === layersBefore + 1);
if (layersAfter !== layersBefore + 1) problems.push('레이어가 안 늘었다 (' + layersBefore + ' → ' + layersAfter + ')');
if (!(await page.locator('.meok:visible .meok-layer.active').count())) problems.push('고른 레이어 표시가 없다');

/* ★ **끌지 않고도 순서를 바꿀 수 있나** (2026-08-17). 순서 바꾸기가 끌기 하나뿐이라
   키보드만 쓰는 사람은 아예 못 바꿨다(WCAG 2.2 끌기 동작). 화살표 길을 냈으니 여기서 지킨다 . 
   끌기는 playwright 로도 잘 안 재지지만 키는 사람이 하는 그대로 잴 수 있다. */
{
  const names = () => page.locator('.meok:visible .meok-layer').evaluateAll(
    (rows) => rows.map((r) => r.getAttribute('data-layer') || '')
  );
  const before2 = await names();
  if (before2.length >= 2 && before2.every(Boolean)) {
    await page.locator('.meok:visible .meok-layer').nth(1).focus();
    /* ★ **시간을 박지 말고 일어났나를 봐라** (2026-08-17). 눌러 놓고 150ms 재우고 읽으면
       느린 판에서 0 을 읽는다. 같은 꼴로 오락실 자판 검사가 라이브에서 빨갰다.
       바뀔 때까지 기다리고, 안 바뀌면 그때가 진짜 빨강이다(아래 판정이 그대로 말한다). */
    await page.keyboard.press('ArrowUp');
    const previousLine = before2.join('|');
    await page
      .waitForFunction(
        /* 창 안에서 도는 코드다. `:visible` 은 playwright 만 아는 말이라 여기서 쓰면 통째로 깨진다
           (2026-08-17 실측: 올바른 선택자가 아니다로 검사가 죽었다). 보이는 것만 손으로 가른다. */
        (before) => [...document.querySelectorAll('.meok .meok-layer')]
          .filter((r) => r.offsetParent !== null)
          .map((r) => r.getAttribute('data-layer') || '').join('|') !== before,
        previousLine,
        { timeout: 4000 }
      )
      .catch(() => {});
    const after = await names();
    if (after.join('|') === before2.join('|')) problems.push('화살표로 레이어 순서가 안 바뀐다 (끌기 말고는 길이 없다)');
    /* 뒤 검사들이 몇 번째 줄로 레이어를 집으므로 **순서를 되돌려 놓는다** . 
       안 그러면 다음 검사가 엉뚱한 레이어를 숨기고 그림이 그대로다로 죽는다(방금 겪었다). */
    await page.keyboard.press('ArrowDown');
    await page
      .waitForFunction(
        (want) => [...document.querySelectorAll('.meok .meok-layer')]
          .filter((r) => r.offsetParent !== null)
          .map((r) => r.getAttribute('data-layer') || '').join('|') === want,
        before2.join('|'),
        { timeout: 4000 }
      )
      .catch(() => {});
    const reverted = await names();
    if (reverted.join('|') !== before2.join('|')) problems.push('화살표로 되돌리기가 안 된다 (한 방향만 먹는다)');
  } else {
    problems.push('레이어 줄에 data-layer 표가 없다. 키로 옮긴 뒤 초점을 되돌릴 수 없다');
  }
}

/* ④ 숨기면 화면에서 사라진다. 합성이 화면까지 이어져 있는가. */
await page.locator('.meok:visible .meok-layer').nth(1).locator('.meok-eye').click();
const hidden = await inkUntil((n) => n <= before + 200);
if (hidden > before + 200) problems.push('레이어를 숨겼는데 그림이 그대로다 (' + hidden + ')');
await page.locator('.meok:visible .meok-layer').nth(1).locator('.meok-eye').click();
await inkUntil((n) => n > before + 200);

/* ⑤ 프레임. 늘고, 눌러서 옮겨 간다. */
const framesBefore = await page.locator('.meok:visible .meok-frame').count();
await page.click('.meok:visible [data-act="add-frame"]');
const framesAfter = await untilRead(page, () => page.locator('.meok:visible .meok-frame').count(), (n) => n === framesBefore + 1);
if (framesAfter !== framesBefore + 1) problems.push('프레임이 안 늘었다 (' + framesBefore + ' → ' + framesAfter + ')');
const firstFrame = page.locator('.meok:visible .meok-frame').first();
await firstFrame.click();
/* 표시 자체는 늘 어딘가에 하나 있음. 누른 첫 프레임으로 옮겨 왔는지 봄 */
const frameMoved = await untilRead(page, () => firstFrame.evaluate((el) => el.classList.contains('active') && el.offsetParent !== null), Boolean);
if (!frameMoved) problems.push('고른 프레임 표시가 없다');

/* ⑥ 픽셀 모드. 격자에 붙는 도트 그림으로 갈아탄다. */
page.once('dialog', dialog => dialog.accept());
await menuClick('new-pixel');
await inkUntil((n) => n <= before);
const pixelBox = await artRect();
await page.mouse.move(pixelBox.x + pixelBox.width * 0.5, pixelBox.y + pixelBox.height * 0.5);
await page.mouse.down();
await page.mouse.up();
const dotted = await inkUntil((n) => n >= 20);
if (dotted < 20) problems.push('픽셀 모드에서 한 칸도 안 찍힌다 (' + dotted + ')');

/* ⑦ 선택영역. 골라 놓으면 붓이 그 밖으로 안 샌다. */
page.once('dialog', dialog => dialog.accept());
await menuClick('new');
await inkUntil((n) => n <= before);
const art = await artRect();
const ax = (f) => art.x + art.w * f;
const ay = (f) => art.y + art.h * f;

await page.click('.meok:visible [data-tool="marquee"]');
await page.mouse.move(ax(0.10), ay(0.20));
await page.mouse.down();
await page.mouse.move(ax(0.45), ay(0.80), { steps: 6 });
await page.mouse.up();
const canDeselect = () => page.locator('.meok:visible [data-act="deselect"]').isEnabled();
if (!(await untilRead(page, canDeselect, Boolean))) {
  problems.push('사각형을 골랐는데 선택 풀기가 안 켜진다 (= 선택이 안 잡혔다)');
}

const canvasBox = await page.locator('.meok:visible [data-canvas]').boundingBox();
/** 그림의 오른쪽 절반에 묻은 잉크. 고른 자리(왼쪽) 밖이다. */
const rightHalf = { x: art.x - canvasBox.x + art.w * 0.55, w: art.w * 0.42 };
const inkRightHalf = () => page.evaluate((rect) => {
  const canvas = window.__meokQ('[data-canvas]');
  const dpr = canvas.width / parseFloat(canvas.style.width);
  const x0 = Math.round(rect.x * dpr);
  const width = Math.max(1, Math.round(rect.w * dpr));
  const data = canvas.getContext('2d').getImageData(x0, 0, width, canvas.height).data;
  let dark = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] < 120 && data[i + 3] > 200) dark += 1;
  return dark;
}, rightHalf);

const outsideBefore = await inkRightHalf();
/* 고른 자리 테두리 점선도 어두운 픽셀. 획은 그 위에 얹힌 몫으로 가름 */
const antsInk = await afterPaint(canvasInk);
await page.click('.meok:visible [data-tool="brush"]');
await page.mouse.move(ax(0.20), ay(0.50));
await page.mouse.down();
await page.mouse.move(ax(0.92), ay(0.50), { steps: 14 });
await page.mouse.up();
const insideInk = await inkUntil((n) => n >= antsInk + 200);
const outsideAfter = await afterPaint(inkRightHalf);
if (outsideAfter > outsideBefore + 30) problems.push('고른 자리 밖으로 붓이 샜다 (' + outsideBefore + ' → ' + outsideAfter + ')');
if (insideInk < antsInk + 200) problems.push('고른 자리 안에도 안 그려졌다');

/* 선택을 풀면 다시 온 판에 그려진다. */
await menuClick('deselect');
await untilRead(page, canDeselect, (on) => !on);
await page.mouse.move(ax(0.62), ay(0.75));
await page.mouse.down();
await page.mouse.move(ax(0.90), ay(0.78), { steps: 8 });
await page.mouse.up();
const outsideDrawn = await untilRead(page, inkRightHalf, (n) => n > outsideAfter + 20);
if (outsideDrawn <= outsideAfter + 20) problems.push('선택을 풀었는데도 밖에 안 그려진다');

/* ⑧ 고치기. 색 보정, 필터가 화면에 닿고, 회전이 판 모양을 바꾼다. */
await page.locator('.meok-fix summary').click();

/* 필터: 반전. 어두운 획이 밝아지므로 어두운 픽셀 수가 확 준다. */
const darkAll = () => page.evaluate(() => {
  const canvas = window.__meokQ('[data-canvas]');
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let dark = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] < 120 && data[i + 3] > 200) dark += 1;
  return dark;
});
const beforeInvert = await afterPaint(darkAll);
await page.locator('.meok-filters button', { hasText: '반전' }).click();
const afterInvert = await untilRead(page, darkAll, (n) => n < beforeInvert);
if (afterInvert >= beforeInvert) problems.push('반전 필터가 화면에 안 닿았다 (' + beforeInvert + ' → ' + afterInvert + ')');
await menuClick('undo');
const asBefore = (n) => Math.abs(n - beforeInvert) <= 60;
if (!asBefore(await untilRead(page, darkAll, asBefore))) problems.push('필터 되돌리기가 원래대로 안 돌아온다');

/* 보정: 밝기 슬라이더를 끌면 미리보기가 즉시 바뀐다 */
await page.locator('.meok:visible [data-adjust="brightness"]').fill('0.6');
await page.locator('.meok:visible [data-adjust="brightness"]').dispatchEvent('input');
const brightened = await untilRead(page, darkAll, (n) => n < beforeInvert - 60);
if (brightened >= beforeInvert) problems.push('밝기 미리보기가 안 걸린다 (' + beforeInvert + ' → ' + brightened + ')');
await page.click('.meok:visible [data-act="adjust-reset"]');
if (!asBefore(await untilRead(page, darkAll, asBefore))) problems.push('보정 되돌리기가 원래대로 안 돌아온다');

/* 회전: 세로가 긴 판으로 만든 뒤 돌리면 가로세로가 바뀐다 */
const shapeBefore = await artRect();
/** 칠해진 픽셀을 한 수로. 무엇이 될지는 몰라도 다시 칠해졌는지는 앎 */
const canvasMark = () => page.evaluate(() => {
  const canvas = window.__meokQ('[data-canvas]');
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let mark = 0;
  for (let i = 0; i < data.length; i += 4) mark = (mark * 31 + data[i]) | 0;
  return mark;
});
const markBefore = await canvasMark();
await page.click('.meok:visible [data-act="rot-right"]');
const markRotated = await untilRead(page, canvasMark, (mark) => mark !== markBefore);
if (markRotated === markBefore) problems.push('90도 돌렸는데 화면이 그대로다');
const shapeAfter = await artRect();
const ratioBefore = shapeBefore.w / shapeBefore.h;
const ratioAfter = shapeAfter.w / shapeAfter.h;
if (Math.abs(ratioBefore - 1) > 0.05 && Math.abs(ratioAfter - 1 / ratioBefore) > 0.15) {
  problems.push('90도 회전인데 판 비율이 안 뒤집혔다 (' + ratioBefore.toFixed(2) + ' → ' + ratioAfter.toFixed(2) + ')');
}
await menuClick('undo');
await untilRead(page, canvasMark, (mark) => mark !== markRotated);

/* ⑨ 자동 저장. 새로고침해도 그리던 게 남아 있다(이 도구의 제일 아픈 구멍이었다). */
page.once('dialog', dialog => dialog.accept());
await menuClick('new');
await inkUntil((n) => n <= before);
const saveArt = await artRect();
await page.click('.meok:visible [data-tool="brush"]');
await page.mouse.move(saveArt.x + saveArt.w * 0.3, saveArt.y + saveArt.h * 0.3);
await page.mouse.down();
await page.mouse.move(saveArt.x + saveArt.w * 0.7, saveArt.y + saveArt.h * 0.7, { steps: 10 });
/* **손을 뗀 뒤에 시작한** 저장의 표시를 기다림. 표시만 보면, 그리는 도중에 밀려 있던
   저장이 끝나며 뜬 표시를 보고 곧장 새로고침해 획이 반만 남았다는 거짓 빨강이 난다
   (실제로 그랬다. 화면을 보고서야 알았다). */
await page.evaluate(() => window.addEventListener('pointerup', () => { window.__savesAtUp = window.__saves; }, { once: true, capture: true }));
await page.mouse.up();
/* 쉬는 순간에 한 번만 쓴다. 그 순간을 기다린다. */
await page.waitForFunction(() => window.__saves > window.__savesAtUp && /저장됨|Saved|保存/.test(window.__meokQ('[data-status]')?.textContent || ''), null, { timeout: WAIT })
  .catch(() => problems.push('자동 저장 표시가 안 뜬다'));
/* 잉크를 **화면 픽셀 수**로 재면 확대율이 조금만 달라져도 몇 배씩 튄다(획 굵기가 확대율을
   따라가므로). 그림이 차지한 넓이로 나눠 **밀도**로 재면 확대율과 무관해진다. */
const inkDensity = async () => {
  const rect = await artRect();
  return (await canvasInk()) / Math.max(1, rect.w * rect.h);
};
const densityBefore = await inkDensity();

await page.reload({ waitUntil: 'load' });
// 새로고침하면 다시 묶음 첫 화면이고, 먹은 **아직 DOM 에 없다**(탭을 눌러야 만들어진다).
// 그래서 기다리기 전에 먼저 연다. 순서를 반대로 하면 20 초를 헛되이 기다린다.
await untilBoard();
await page.evaluate(() => {
  const button = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '먹' && !b.closest('.landing-page'));
  if (button) button.click();
});
await page.waitForSelector('.meok', { state: 'attached', timeout: 20000 });
/* 되살리기는 창고(IndexedDB)를 거치므로 화면이 뜬 뒤에 온다. 말이 뜰 때까지 기다린다. */
await page.waitForFunction(() => /되살렸|Restored|復元/.test(window.__meokQ('[data-status]')?.textContent || ''), null, { timeout: WAIT })
  .catch(() => problems.push('새로고침 뒤 되살렸다는 말이 안 뜬다'));
const densityAfter = await untilRead(page, inkDensity, (d) => d >= densityBefore * 0.6 && d <= densityBefore * 1.6 && d >= 0.0005);
if (densityAfter < densityBefore * 0.6 || densityAfter > densityBefore * 1.6) {
  problems.push('새로고침하니 그림이 달라졌다 (밀도 ' + densityBefore.toFixed(4) + ' → ' + densityAfter.toFixed(4) + ')');
}
if (densityAfter < 0.0005) problems.push('새로고침 뒤 그림이 사라졌다');

/* ⑩ 가림막. 고른 자리만 보이고, 그림 자체는 안 지워진다(되돌리면 다 돌아온다). */
page.once('dialog', dialog => dialog.accept());
await menuClick('new');
await inkUntil((n) => n <= before);
// ★ 방금 새로를 눌러 판이 **비어 있다**. 그림 기준(`artRect`)으로 자리를 잡으면
//   잡을 그림이 없다. 빈 판에서는 캔버스 자체가 기준이고, 가운데 쪽 안전한 자리만 쓴다.
//   (여기서 그림 기준을 쓰다가 붓질이 판 밖으로 나가 잉크가 0 → 0 이 됐다. 2026-08-13.)
/* ★ **화면 밖에 있는 자리에는 붓이 안 닿는다** (2026-08-13, KL-254 가 남긴 그 줄).
   먹이 묶음 탭 안으로 들어가면서 판이 아래로 내려갔다. 잰 자리(y 638 + 높이 531)가
   창(1000px) 밖으로 나가, 붓질 좌표가 허공에 찍히고 잉크가 0 이었다. 그림 영역을 먼저
   화면 안으로 끌어온 **뒤에** 자리를 잰다. (실측: 이 두 줄로 잉크 0 → 1179) */
await page.locator('.meok:visible [data-canvas]').scrollIntoViewIfNeeded();
const maskCanvas = await untilSettled(page, () => page.locator('.meok:visible [data-canvas]').boundingBox());
const maskArt = { x: maskCanvas.x + maskCanvas.width * 0.2, y: maskCanvas.y + maskCanvas.height * 0.2,
  w: maskCanvas.width * 0.6, h: maskCanvas.height * 0.6 };
await page.click('.meok:visible [data-tool="brush"]');
await page.mouse.move(maskArt.x + maskArt.w * 0.15, maskArt.y + maskArt.h * 0.5);
await page.mouse.down();
await page.mouse.move(maskArt.x + maskArt.w * 0.85, maskArt.y + maskArt.h * 0.5, { steps: 14 });
await page.mouse.up();
const inkFull = await afterPaint(canvasInk);

await page.click('.meok:visible [data-tool="marquee"]');
await page.mouse.move(maskArt.x + maskArt.w * 0.05, maskArt.y + maskArt.h * 0.2);
await page.mouse.down();
await page.mouse.move(maskArt.x + maskArt.w * 0.45, maskArt.y + maskArt.h * 0.8, { steps: 6 });
await page.mouse.up();
await page.click('.meok:visible [data-act="mask-from-selection"]');
const inkMasked = await inkUntil((n) => n < inkFull * 0.8);
// ⚠ 남은 하나 (2026-08-13): 여기서 붓질이 안 먹어 잉크가 0 → 0 이다. 묶음 구조로 바뀌면서
//   그림 영역의 자리를 재는 방식이 어긋난 것으로 보인다(셀렉터는 보이는 판으로 다 옮겼는데도
//   0 이다). 화면이 아예 안 뜨던 것은 고쳤고 나머지 19 건은 지나간다. 이 한 건만 남았다.
//   잉크가 처음부터 0 이면 가림막이 안 먹었다가 아니라 그리지도 못했다이므로, 그렇게 적는다.
if (inkFull === 0) problems.push('가림막 검사 전에 붓질이 안 먹는다. 그림 영역 자리를 다시 재야 한다 (KL-254 에서 남김)');
else if (inkMasked >= inkFull * 0.8) problems.push('가림막을 걸었는데 화면이 그대로다 (' + inkFull + ' → ' + inkMasked + ')');
if (!(await page.locator('.meok:visible .meok-maskmark').count())) problems.push('레이어 줄에 가림막 표식이 없다');

await page.click('.meok:visible [data-act="mask-invert"]');
/* 가려진 오른쪽이 드러나야 뒤집힌 것. 두 몫의 합만 보면 안 뒤집혀도 맞아 보임 (남은 몫이 절반 안팎) */
const inkOpposite = await untilRead(page, inkRightHalf, (n) => n > 200);
const inkInverted = await canvasInk();
if (inkOpposite <= 200 || Math.abs(inkInverted + inkMasked - inkFull) > inkFull * 0.35) {
  problems.push('가림막 뒤집기가 반대쪽을 안 보여준다 (' + inkMasked + ' + ' + inkInverted + ' ≠ ' + inkFull + ')');
}

await page.click('.meok:visible [data-act="mask-clear"]');
const inkBack = await inkUntil((n) => n >= inkFull * 0.8);
if (inkBack < inkFull * 0.8) problems.push('가림막을 없앴는데 그림이 안 돌아온다. 픽셀이 지워졌다는 뜻');

/* ⑪ 글자, 붓 담기, 기울여 돌리기 */
const layersBeforeText = await page.locator('.meok:visible .meok-layer').count();
page.once('dialog', dialog => dialog.accept('먹 테스트'));
await menuClick('add-text');
const layersWithText = await untilRead(page, () => page.locator('.meok:visible .meok-layer').count(), (n) => n === layersBeforeText + 1);
if (layersWithText !== layersBeforeText + 1) {
  problems.push('글자를 넣었는데 레이어가 안 늘었다');
}
const inkWithText = await inkUntil((n) => n >= inkBack + 200);
if (inkWithText < inkBack + 200) problems.push('글자가 화면에 안 그려졌다 (' + inkBack + ' → ' + inkWithText + ')');

page.once('dialog', dialog => dialog.accept('검사용 붓'));
await page.click('.meok:visible [data-act="brush-save"]');
if (!(await untilRead(page, () => page.locator('.meok:visible .meok-presets button', { hasText: '검사용 붓' }).count(), (n) => n > 0))) {
  problems.push('담아 둔 붓이 목록에 안 뜬다');
}

/* 고치기는 접혀 있을 수 있다(새로고침하면 닫힌 채로 뜬다). 열고 나서 누른다. */
await page.evaluate(() => { const box = document.querySelector('.meok-fix'); if (box) box.open = true; });
/* 판이 커졌는지는 **화면 크기**로 재면 안 된다. 커진 판을 화면에 맞춰 다시 줄이므로
   정사각 그림은 화면 위 크기가 그대로다. 대신 몇 %로 보고 있나가 내려간다. */
const zoomNow = async () => parseFloat((await page.locator('.meok:visible [data-zoom]').textContent()) || '0');
const zoomBefore = await zoomNow();
page.once('dialog', dialog => dialog.accept('30'));
await page.click('.meok:visible [data-act="rotate-free"]');
const zoomAfter = await untilRead(page, zoomNow, (zoom) => zoom < zoomBefore * 0.95);
if (!(zoomAfter < zoomBefore * 0.95)) {
  problems.push('기울여 돌렸는데 판이 안 커졌다. 모서리가 잘렸다는 뜻 (' + zoomBefore + '% → ' + zoomAfter + '%)');
}
await menuClick('undo');
await untilRead(page, zoomNow, (zoom) => zoom === zoomBefore);

/* ⑫ 화면이 넘치지 않는다(가로 스크롤). */
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
if (overflow > 2) problems.push('가로로 ' + overflow + 'px 넘친다');

/* ⑬ 셸 배율(html zoom) 아래 캔버스와 칸 일치, 커서 자리 붓 찍힘.
   배율 무시 시 캔버스가 칸보다 커져 아래가 시간줄 밑, 붓은 커서에서 어긋남
   (2026-09-25 실측 배율 0.8: 칸 735 캔버스 588, 커서 아래 픽셀 그대로) */
await page.evaluate(() => { document.documentElement.style.zoom = '0.8'; });
/* 배율 바꾼 뒤 ResizeObserver 가 캔버스를 다시 맞출 때까지. 높이는 다시 맞추기 전에도 같을 수 있어 폭까지 봄 */
const fits = (z) => Math.abs(z.wrapW - z.canvasW) <= 2 && Math.abs(z.wrapH - z.canvasH) <= 2;
const zoomed = await untilRead(page, () => page.evaluate(() => {
  const wrap = window.__meokQ('[data-canvas]').parentElement.getBoundingClientRect();
  const c = window.__meokQ('[data-canvas]').getBoundingClientRect();
  return { wrapW: wrap.width, canvasW: c.width, wrapH: wrap.height, canvasH: c.height, x: c.left + c.width * 0.5, y: c.top + c.height * 0.5 };
}), fits);
if (!fits(zoomed)) problems.push(`배율 0.8 에서 캔버스(${Math.round(zoomed.canvasW)}x${Math.round(zoomed.canvasH)})가 칸(${Math.round(zoomed.wrapW)}x${Math.round(zoomed.wrapH)})에 안 맞는다`);
const pixelAt = ([x, y]) => {
  const c = window.__meokQ('[data-canvas]'); const r = c.getBoundingClientRect();
  return [...c.getContext('2d').getImageData(Math.floor((x - r.left) * c.width / r.width), Math.floor((y - r.top) * c.height / r.height), 1, 1).data].join(',');
};
await page.click('.meok:visible [data-tool="brush"]');
const shellZoomPixel = await page.evaluate(pixelAt, [zoomed.x, zoomed.y]);
await page.mouse.move(zoomed.x, zoomed.y); await page.mouse.down(); await page.mouse.move(zoomed.x + 1, zoomed.y + 1); await page.mouse.up();
/* 커서 아래 픽셀이 바뀔 때까지. 페이지 CSP 가 eval 을 막아 읽기 함수를 여기 한 번 더 적음 */
const drawn = await untilTrue(page, ([x, y, before]) => {
  const c = window.__meokQ('[data-canvas]'); const r = c.getBoundingClientRect();
  return [...c.getContext('2d').getImageData(Math.floor((x - r.left) * c.width / r.width), Math.floor((y - r.top) * c.height / r.height), 1, 1).data].join(',') !== before;
}, { max: 3000, args: [zoomed.x, zoomed.y, shellZoomPixel] });
if (!drawn) problems.push('배율 0.8 에서 붓이 커서 자리에 안 찍힌다');
await page.evaluate(() => { document.documentElement.style.zoom = ''; });

/* ⑭ 도킹 패널 (memo change.meok-app). 색 패널 머리를 왼쪽 칸으로 끌면 옮겨지고, 새로고침해도 그 자리,
   창 메뉴 배치 초기화로 오른쪽에 되돌아옴. 오른쪽 칸 경계를 끌면 폭이 바뀜 */
const colorHead = page.locator('.meok:visible details.meok-panel[data-panel="color"] > summary');
const headBox = await colorHead.boundingBox();
const toolsBox = await page.locator('.meok:visible .meok-tools').boundingBox();
await page.mouse.move(headBox.x + 20, headBox.y + headBox.height / 2);
await page.mouse.down();
await page.mouse.move(headBox.x - 200, headBox.y + 40, { steps: 5 });
await page.mouse.move(toolsBox.x + toolsBox.width + 30, headBox.y + 40, { steps: 8 });
await page.mouse.up();
const colorSide = () => page.evaluate(() => document.querySelector('.meok details[data-panel="color"]')?.closest('.meok-dock')?.dataset.dock);
if (!(await untilTrue(page, () => document.querySelector('.meok details[data-panel="color"]')?.closest('.meok-dock')?.dataset.dock === 'left'))) {
  problems.push('색 패널을 왼쪽 칸으로 끌었는데 안 옮겨졌다 (' + (await colorSide()) + ')');
}
const rightSplit = page.locator('.meok:visible .meok-split[data-split="right"]');
const splitBox = await rightSplit.boundingBox();
const dockWidth = () => page.evaluate(() => Math.round(document.querySelector('.meok .meok-dock[data-dock="right"]').getBoundingClientRect().width));
const widthBefore = await dockWidth();
await page.mouse.move(splitBox.x + 2, splitBox.y + 200);
await page.mouse.down();
await page.mouse.move(splitBox.x - 80, splitBox.y + 200, { steps: 6 });
await page.mouse.up();
const widthAfter = await dockWidth();
if (widthAfter < widthBefore + 40) problems.push(`오른쪽 칸 경계를 80px 끌었는데 폭이 ${widthBefore} -> ${widthAfter}`);
const savedLayout = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('meok_dock_v1') || 'null'); } catch { return null; } });
if (!savedLayout || !savedLayout.left?.includes('color')) problems.push('도킹 배치가 저장되지 않았다');
await menuClickAttr('[data-dock-reset]');
if (!(await untilTrue(page, () => document.querySelector('.meok details[data-panel="color"]')?.closest('.meok-dock')?.dataset.dock === 'right'))) {
  problems.push('배치 초기화 뒤 색 패널이 오른쪽으로 안 돌아왔다');
}

if (process.argv.includes('--shot')) {
  fs.mkdirSync(path.join(root, 'tmp'), { recursive: true });
  const shot = path.join(root, 'tmp/meok.png');
  await page.locator('.meok:visible').screenshot({ path: shot });
  console.log('[smoke-meok] 사진 ' + shot);
}

await browser.close();
server.close();

if (errors.length) problems.push('콘솔 오류 ' + errors.length + '건: ' + errors.slice(0, 3).join(' | '));
if (problems.length) {
  console.error('[smoke-meok] ✗\n - ' + problems.join('\n - '));
  process.exit(1);
}
console.log('[smoke-meok] ✓ 붓, 되돌리기, 레이어(숨김 반영), 프레임, 픽셀 모드, 선택영역(밖으로 안 샘), 고치기(필터, 보정, 회전), 자동 저장(새로고침 생존), 가림막, 글자, 붓 담기, 기울여 돌리기, 레이어 순서(화살표). 실제 브라우저');
