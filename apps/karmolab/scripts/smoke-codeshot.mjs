/**
 * 코드 사진. 정말로 색이 칠해지고 껍데기가 갈리는가 (TASK-KL-245).
 *
 * 알맹이 검사(`test-codeshot-core.mjs`)가 **재는 일**을 지킨다면 이쪽은 **칠하는 일**을 지킨다.
 * 문법 색칠은 Prism 이 화면에서 뒤늦게 언어 파일을 받아 와 다시 칠하는 구조라, 한 박자
 * 어긋나면 처음 고른 언어만 색이 없다가 된다. 그건 브라우저를 띄워야만 잡힌다.
 *
 * 사용: node scripts/smoke-codeshot.mjs
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
import { serveRepo } from './lib/serve-static.mjs';
import { untilRead, untilSettled, untilTrue } from './lib/settle.mjs';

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
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
await page.goto(`${BASE}#codeshot`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#csCanvas', { timeout: 20000 });
/* 첫 그림이 끝나면 아래 수치 칸도 참. 빈 캔버스의 기본 크기 (300x150) 는 ① 을 그냥 통과 */
await untilTrue(page, () => (document.querySelector('#csStats')?.children.length ?? 0) > 0);

/** 캔버스에서 **서로 다른 색이 몇 가지** 쓰였나. 색칠이 됐는지의 증거. */
const paletteOf = async () =>
  page.evaluate(() => {
    const cv = document.querySelector('#csCanvas');
    const c = cv.getContext('2d', { willReadFrequently: true });
    const d = c.getImageData(0, 0, cv.width, cv.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 7) {
      // 아주 어두운 바탕은 세지 않는다. 글자 색만 보고 싶다
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      if (r + g + b < 150) continue;
      seen.add(`${r >> 4},${g >> 4},${b >> 4}`);
    }
    return seen.size;
  });

/** 예약어 색 (`code-shot.ts` 의 어두운 벌) 이 칠해진 점의 수. 껍데기, 줄 번호, 본문은 이 색을 안 씀. 위의 색 가짓수는 색칠 없이도 넘음 */
const countKeyword = (source) => {
  const { data } = source.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, source.width, source.height);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] === 0x8f && data[i + 1] === 0xb8 && data[i + 2] === 0xff) n++;
  return n;
};
const keywordOf = (on = page) => on.evaluate(`(${countKeyword})(document.querySelector('#csCanvas'))`);

const sizeOf = async () =>
  page.evaluate(() => {
    const cv = document.querySelector('#csCanvas');
    return { w: cv.width, h: cv.height };
  });

/* ① 열자마자 한 장이 그려져 있다 */
const first = await sizeOf();
check(first.w > 200 && first.h > 100, `열면 바로 그림이 있어야 한다 (지금 ${first.w}×${first.h})`);

/* ② 문법 색칠이 실제로 됐다. 한 가지 색만 쓰였으면 색칠이 안 된 것이다 */
const colors = await untilRead(page, paletteOf, (n) => n >= 4);
check(colors >= 4, `여러 색으로 칠해져야 한다 (지금 ${colors}가지)`);

const painted = await untilRead(page, keywordOf, (n) => n > 0);
check(painted > 0, `예약어가 제 색으로 칠해져야 한다 (예약어 색 점 ${painted}개)`);

/* ③ 껍데기를 갈면 그림이 달라진다 */
/* 화면을 찍으면 장이 떠오르는 중의 그림까지 담겨 껍데기를 안 갈아도 달라짐. 캔버스에 칠한 것만 견줌 */
const shotOf = () => page.evaluate(() => document.querySelector('#csCanvas').toDataURL().slice(0, 4000));
const before = await shotOf();
await page.selectOption('#csFrame', 'paper');
const after = await untilRead(page, shotOf, (shot) => shot !== before);
check(before !== after, '껍데기를 갈면 그림이 달라져야 한다');

/* ④ 종이 껍데기는 밝은 바닥이다. 껍데기가 색 한 벌을 함께 정한다는 규칙의 증거 */
const bg = await page.evaluate(() => {
  const cv = document.querySelector('#csCanvas');
  const c = cv.getContext('2d', { willReadFrequently: true });
  const d = c.getImageData(2, 2, 1, 1).data;
  return d[0] + d[1] + d[2];
});
check(bg > 450, `종이 껍데기의 바닥은 밝아야 한다 (지금 밝기 합 ${bg})`);

/* ⑤ 언어를 바꿔도 색칠이 유지된다. Prism 이 언어 파일을 뒤늦게 받아 오는 자리 */
const longer = await sizeOf();
await page.selectOption('#csFrame', 'specimen');
await page.selectOption('#csLang', 'python');
await page.fill('#csCode', 'def hi(name):\n    # 인사한다\n    return f"hello {name}"\n');
/* 11줄이 3줄로 줄어 그림이 낮아진 뒤의 색만 셈. 바꾸기 전 그림도 네 가지가 넘음 */
const pyColors = await untilRead(page, async () => ((await sizeOf()).h < longer.h ? paletteOf() : 0), (n) => n >= 4);
check(pyColors >= 4, `언어를 바꿔도 색이 칠해져야 한다 (지금 ${pyColors}가지)`);

/* ⑥ 줄이 늘면 그림이 길어진다 (줄을 접지 않는다는 규칙의 화면 쪽 증거) */
const short = await sizeOf();
await page.fill('#csCode', Array.from({ length: 20 }, (_, i) => `line_${i} = ${i}`).join('\n'));
const tall = await untilRead(page, sizeOf, (now) => now.h > short.h);
check(tall.h > short.h, '줄이 늘면 그림이 길어져야 한다');

/* ⑦ 긴 줄은 접지 않고 넓어진다 */
await page.fill('#csCode', 'x = ' + '"' + 'a'.repeat(200) + '"');
const wide = await untilRead(page, sizeOf, (now) => now.w > tall.w * 1.5);
check(wide.w > tall.w * 1.5, '긴 줄은 접지 않고 그림이 넓어져야 한다');

/* ⑧ 언어 파일이 늦게 오는 판. 시간이 아니라 붙잡아 두었다가 놓기. 260ms 안에 안 오면 색 없이 남던 자리 */
const latePage = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
const hold = async (lang) => {
  let open;
  const gate = new Promise((done) => { open = done; });
  await latePage.route(`**/prism-${lang}.min.js*`, async (route) => {
    await gate;
    await route.continue();
  });
  return open;
};
const lateSize = () => latePage.evaluate(() => { const cv = document.querySelector('#csCanvas'); return { w: cv.width, h: cv.height }; });
const releaseTs = await hold('typescript');
await latePage.goto(`${BASE}#codeshot`, { waitUntil: 'domcontentloaded' });
await latePage.waitForSelector('#csCanvas', { timeout: 20000 });
check(await untilTrue(latePage, () => (document.querySelector('#csStats')?.children.length ?? 0) > 0), '언어 파일이 안 와도 색 없는 그림은 나와야 한다');
check((await keywordOf(latePage)) === 0, '붙잡아 둔 동안은 색이 없다 (이 시험의 전제)');
releaseTs();
const lateTs = await untilRead(latePage, () => keywordOf(latePage), (n) => n > 0);
check(lateTs > 0, `늦게 온 언어도 저절로 칠해져야 한다 (예약어 색 점 ${lateTs}개)`);

/* 색이 오는 중에 누른 저장은 색 있는 그림 */
const releasePy = await hold('python');
const tallBefore = await lateSize();
await latePage.selectOption('#csLang', 'python');
await latePage.fill('#csCode', 'def hi(name):\n    return name\n');
await untilRead(latePage, lateSize, (now) => now.h < tallBefore.h);
const download = latePage.waitForEvent('download', { timeout: 10000 }).catch(() => null);
await latePage.click('#csSave');
releasePy();
const saved = await download;
const png = saved ? fs.readFileSync(await saved.path()).toString('base64') : '';
const exported = png
  ? await latePage.evaluate(`(async () => {
      const img = new Image();
      img.src = 'data:image/png;base64,${png}';
      await img.decode();
      const cv = document.createElement('canvas');
      cv.width = img.width;
      cv.height = img.height;
      cv.getContext('2d').drawImage(img, 0, 0);
      return (${countKeyword})(cv);
    })()`)
  : 0;
check(exported > 0, `색이 오는 중에 저장해도 색 있는 그림이 나가야 한다 (받은 파일 ${!!saved}, 예약어 색 점 ${exported}개)`);

/* 늦게 온 색이 그 사이 바뀐 언어와 글을 안 덮음 */
const releaseRust = await hold('rust');
await latePage.selectOption('#csLang', 'rust');
await latePage.fill('#csCode', 'fn main() {\n    let x = 1;\n    let y = 2;\n    let z = 3;\n}\n');
const twoLines = await lateSize();
await untilRead(latePage, lateSize, (now) => now.h > twoLines.h);
await latePage.selectOption('#csLang', 'python');
await latePage.fill('#csCode', 'def hi(name):\n    return name\n');
await untilRead(latePage, async () => ({ ...(await lateSize()), n: await keywordOf(latePage) }), (now) => now.h === twoLines.h && now.n > 0);
const shown = () => latePage.evaluate(() => document.querySelector('#csCanvas').toDataURL());
const beforeRust = await shown();
releaseRust();
await untilTrue(latePage, () => !!window.Prism?.languages.rust);
check((await untilSettled(latePage, shown)) === beforeRust, '늦게 온 다른 언어가 지금 그림을 덮으면 안 된다');

/* 마크다운 안의 코드 언어도 늦게 옴 */
const releaseGo = await hold('go');
await latePage.selectOption('#csLang', 'markdown');
await latePage.fill('#csCode', 'text\n\n```go\nfunc main() { return }\n```\n');
await untilRead(latePage, lateSize, (now) => now.h > twoLines.h);
releaseGo();
const fence = await untilRead(latePage, () => keywordOf(latePage), (n) => n > 0);
check(fence > 0, `마크다운 안의 코드도 언어가 오면 칠해져야 한다 (예약어 색 점 ${fence}개)`);

/* 끝내 못 받는 언어. 색 없이 그리고, 저장도 됨 */
await latePage.route('**/prism-java.min.js*', (route) => route.abort());
const fenceSize = await lateSize();
await latePage.selectOption('#csLang', 'java');
await latePage.fill('#csCode', 'class A {}\n');
const plain = await untilRead(latePage, lateSize, (now) => now.h < fenceSize.h);
check(plain.h < fenceSize.h && (await keywordOf(latePage)) === 0, '언어 파일을 못 받으면 색 없이 그려야 한다');
const [plainFile] = await Promise.all([latePage.waitForEvent('download', { timeout: 10000 }).catch(() => null), latePage.click('#csSave')]);
check(!!plainFile, '언어 파일을 못 받아도 저장은 되어야 한다');

process.stdout.write('\n');
await browser.close();
if (frozen) await frozen.close();

if (failures.length) {
  console.error(`[smoke-codeshot] 실패 ${failures.length}건`);
  failures.forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('[smoke-codeshot] 전부 통과');
