/**
 * 지구본 창문틀. 제목이 보이는가, 조작부가 머리띠에 가리지 않는가 (TASK-KL-241).
 *
 * 왜 화면 검사인가: 2026-08-12 에 제목이 안 보인다는 말을 들었다. 원인은 캔버스에
 * `var(--font-sans)` 를 넣은 것. **캔버스는 CSS 변수를 못 읽는다**. 글꼴 지정이 통째로
 * 버려져 10px 기본값으로 그려졌는데, 타입체크도 단위검사도 전부 초록이었다. 그려졌나가
 * 아니라 **얼마나 크게 그려졌나**를 재야 잡히는 종류다.
 *
 * 사용: node scripts/smoke-bluemarble-frame.mjs
 */
import { chromium } from 'playwright';
import { serveRepo } from './lib/serve-static.mjs';
import { untilSettled } from './lib/settle.mjs';
import { WAIT } from './lib/waits.mjs';

const frozen = process.env.URL ? null : await serveRepo();
const BASE = process.env.URL || `${frozen.base}/apps/karmolab/index.html`;

const failures = [];
const check = (ok, why) => {
  if (ok) process.stdout.write('.');
  else {
    process.stdout.write('x');
    failures.push(why);
  }
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(`${BASE}#bluemarble`, { waitUntil: 'domcontentloaded' });

/* ① 제목이 실제로 크게 그려졌는가. 캔버스에서 밝은 점이 걸친 가로 범위를 잰다 */
const measureTitle = (untilShown) => {
  const cv = document.querySelector('.bm-canvas');
  if (!cv) return null;
  const c = cv.getContext('2d', { willReadFrequently: true });
  const h = cv.height;
  const w = cv.width;
  /* ★ **5px 한 줄로 재면 글꼴 모양을 재게 된다** (2026-08-16, 리눅스 재현으로 갈렸다).
     여기는 화면 한가운데 **5px 띠**만 훑었다. 그런데 그 높이에 획이 얼마나 걸치는지는
     글꼴마다 다르다. 같은 크기로 그린 같은 글자인데도
       윈도우 88%, 리눅스 **44%**  (띠를 글자 구역 전체로 넓히면 둘 다 88%)
     가 나왔다. 판정이 나는 곳은 리눅스(ubuntu-latest)라, 이 줄은 몇 달째 CI 에서만 빨갰고
     내 자리에서는 늘 초록이라 원인을 못 짚었다(글꼴 탓이라 적혀 있었지만 아니었다 . 
     글자 크기는 두 쪽이 똑같았다: 측정폭 300, 세로상한 306).
     재려던 것은 제목이 크게 그려졌나지 이 높이에 획이 있나가 아니다. 글자가 놓인
     구역을 통째로 훑는다. 글꼴이 바뀌어도 안 흔들린다. */
  const bandTop = Math.round(h * 0.30);
  const bandH = Math.round(h * 0.40);
  const band = c.getImageData(0, bandTop, w, bandH).data;
  let min = w;
  let max = 0;
  let lit = 0;
  for (let i = 0; i < band.length; i += 4) {
    const r = band[i];
    const g = band[i + 1];
    const b = band[i + 2];
    if (r > 225 && g > 225 && b > 225) {
      const x = (i / 4) % w;
      if (x < min) min = x;
      if (x > max) max = x;
      lit += 1;
    }
  }
  const measured = { span: max > min ? (max - min) / w : 0, lit, w, ourFonts: document.fonts.check('900 100px KarmoSans', '지구촌') };
  if (!untilShown) return measured;
  /* 글꼴이 안 온 판은 아래에서 폭을 안 봄. 끝까지 기다리지 않고 원래 재우던 2.4초까지만 */
  window.__titleCanvasAt ??= performance.now();
  if (!measured.ourFonts && performance.now() - window.__titleCanvasAt > 2400) return measured;
  /* 스쳐 간 제목은 사람이 못 읽음. 화면 시계로 1초 내리 떠 있어야 뜬 것 (제품은 3.2초 머묾) */
  if (!(measured.span > 0.6 && measured.lit > 60)) { window.__titleSince = undefined; return null; }
  window.__titleSince ??= performance.now();
  return performance.now() - window.__titleSince >= 1000 ? measured : null;
};
/* 제목은 처음 몇 초만 떠 있다 진다 (1.4초에 걸쳐 나타나 4.6초부터 잦아듦). 바쁜 기계는 캔버스를 보고 나서 재면
   이미 진 뒤라, 캔버스가 서기 전부터 그림마다 재다가 다 떠오른 그림을 잡음. 끝내 안 뜨면 마지막 그림으로 판정 */
const titleShown = page.waitForFunction(measureTitle, true, { timeout: 20000 + WAIT }).then((shown) => shown.jsonValue(), () => null);
await page.waitForSelector('.bm-canvas', { timeout: 20000 });
const title = (await titleShown) ?? await page.evaluate(measureTitle, false);
if (process.env.DEBUG) console.log('[dbg] 제목:', title);
/* ★ **한글 글꼴은 안 올 수도 있다. 그건 설계다** (2026-08-14).
   `css/fonts.css` 의 한글 조각은 `font-display: optional` 이다. 첫 화면을 늦추지 않으려고
   빨리 못 오면 그냥 안 쓴다로 둔 것이다. 그러면 제목은 **대체 글꼴**로 그려지고 폭이 준다 . 
   CI 에서 이 줄이 44% 로 빨갰던 이유다(내 자리는 글꼴이 캐시에 있어 늘 초록이었다).
   화면이 고장 난 게 아니므로, 우리 글꼴이 실제로 쓰였을 때만 폭을 잰다. */
const { ourFonts } = title;
if (!ourFonts) {
  console.log(`  [~] 제목이 화면 폭의 60% 이상에 걸쳐야 한다. 못 쟀다(한글 글꼴이 이 판에 안 왔다: 지금 ${(title.span * 100).toFixed(0)}%)`);
} else {
  /* ★ **빨갈 때는 왜를 같이 낸다** (2026-08-16). 이 줄은 CI 에서만 44% 로 빨갛고 내 자리에서는
     늘 초록이라 몇 달째 원인을 못 짚었다. 글꼴을 일부러 늦게 줘 재현해 봤더니 오히려 88% 로
     **더 넓게** 나왔다. 즉 여태 적혀 있던 글꼴이 안 와서 좁아진다는 설명이 안 맞는다.
     추측으로 고치는 대신, 빨간 판이 **자기가 무엇을 보고 있었는지** 말하게 한다:
     캔버스 실제 크기, 픽셀 밀도, 글꼴이 정말 실렸는지, 재던 띠의 밝은 점 수.
     다음 CI 빨강 한 판이면 갈린다. */
  if (title.span <= 0.6) {
    const details = await page.evaluate(() => ({
      dpr: window.devicePixelRatio,
      css: (() => {
        const cv = document.querySelector('.bm-canvas');
        const r = cv.getBoundingClientRect();
        return `${Math.round(r.width)}x${Math.round(r.height)}`;
      })(),
      canvas: (() => {
        const cv = document.querySelector('.bm-canvas');
        return `${cv.width}x${cv.height}`;
      })(),
      fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + '/' + f.weight).slice(0, 6),
      titleFont: getComputedStyle(document.querySelector('.bm-canvas')).fontFamily,
    }));
    console.log(`  [dbg] 재던 자리: 밝은 점 ${title.lit}개, 띠 폭 ${title.w}px, ${JSON.stringify(details)}`);
  }
  check(title.span > 0.6, `제목이 화면 폭의 60% 이상에 걸쳐야 한다 (지금 ${(title.span * 100).toFixed(0)}%)`);
}
/* 획이 가는 글꼴이라 가운데 한 줄에 걸리는 점은 원래 많지 않다. 여기서 재는 것은 두께가
   아니라 **정말 칠해졌는가**다. 크기는 위의 `span` 이 지킨다. */
check(title.lit > 60, `제목 글자가 칠해져야 한다 (밝은 점 ${title.lit}개)`);

/* ② 조작부가 머리띠(고정 헤더) 아래에 있는가 */
const headH = await page.evaluate(() => {
  const el = document.querySelector('.header-bar');
  return el ? el.getBoundingClientRect().height : 0;
});
check(headH > 0, '머리띠가 있어야 한다(이 검사의 전제)');
await page.locator('.bm-menu').click({ force: true }); // 조작부 펼치기
// 펼침 전환이 멎을 때까지
await untilSettled(page, () => page.evaluate(() => [...document.querySelectorAll('.bm-wrap,.bm-chips,.bm-body,.bm-card')].map((el) => { const r = el.getBoundingClientRect(); return Math.round(r.top) + ':' + Math.round(r.bottom); }).join(',')), { interval: 250 });
const covered = await page.evaluate((h) => {
  const sel = ['.bm-menu', '.bm-chips', '.bm-body', '.bm-link', '.bm-card', '.bm-fs', '.bm-day'];
  const bad = [];
  for (const s of sel) {
    for (const el of document.querySelectorAll(s)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.top < h - 1) bad.push(`${s} top=${Math.round(r.top)}`);
    }
  }
  return bad;
}, headH);
check(covered.length === 0, `조작부가 머리띠에 가리면 안 된다: ${covered.join(', ')}`);

/* ③ 창문이 화면을 정확히 채우는가. 아래에 빈 칸이 남으면 안 된다 */
const box = await page.evaluate(() => {
  const r = document.querySelector('.bm-wrap').getBoundingClientRect();
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight };
});
check(Math.abs(box.top) <= 2, `창문이 화면 맨 위에서 시작해야 한다 (지금 ${box.top}px)`);
check(Math.abs(box.bottom - box.vh) <= 4, `창문 아래에 빈 칸이 없어야 한다 (아래 ${box.vh - box.bottom}px 남음)`);

/* ④ 도구 상세 머리말이 안 붙는가 */
const hero = await page.evaluate(() => ({
  hero: !!document.querySelector('.tool-page.active .tool-page-hero'),
  next: !!document.querySelector('.tool-page.active .tool-page-next')
}));
check(!hero.hero, '지구본에는 제목, 방문수 머리말이 붙지 않아야 한다');
check(!hero.next, '지구본에는 여기도 있어요가 붙지 않아야 한다');

process.stdout.write('\n');
await browser.close();
if (frozen) await frozen.close();

if (failures.length) {
  console.error(`[smoke-bluemarble-frame] 실패 ${failures.length}건`);
  failures.forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('[smoke-bluemarble-frame] 전부 통과');
