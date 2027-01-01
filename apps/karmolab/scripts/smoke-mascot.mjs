/**
 * 마스코트. 진짜로 살아 있나 (TASK-KL-134)
 *
 * 마스코트는 부위 그림 + 값으로 만들어진다. 그래서 조용히 죽는 길이 많다 . 
 * 아틀라스 좌표가 틀어져도 칸은 그대로 있고, 조각 이름을 오타 내도 화면은
 * 멀쩡해 보이고(그냥 표정이 안 바뀔 뿐), 설정 값이 저장만 되고 안 먹어도
 * 아무도 안 알려 준다. 이 검사는 그 조용한 실패들을 실제 화면에서 찔러 본다:
 *
 *   ① 부위가 다 붙고, 그림은 아틀라스 한 장만 받는다
 *   ② 부위마다 아틀라스의 다른 칸을 가리킨다 (좌표가 죽으면 전부 같은 칸)
 *   ③ 표정을 바꾸면 조각이 갈리고, 그 자리 기본 부품은 숨는다 (안 그러면 눈이 넷)
 *   ④ 환호하면 두 팔이 올라간다
 *   ⑤ 설정(크기, 프레이밍, 끄기, 움직임)이 화면에 실제로 반영된다
 *   ⑥ 움직임을 끄면 눈이 멈춘다 (보간이 끝난 뒤 흔들림으로 판정)
 *   ⑦ 끌어다 놓으면 가까운 벽에 붙고, 새로고침해도 그 벽이다
 *
 * 사용: node scripts/smoke-mascot.mjs
 *       URL=http://127.0.0.1:8813/apps/karmolab/index.html node scripts/smoke-mascot.mjs
 */
import { chromium } from 'playwright';
import { livePage } from './lib/live-url.mjs';
import { untilRead } from './lib/settle.mjs';

const URL_TARGET = livePage('/');
const problems = [];
const note = (ok, msg) => { if (!ok) problems.push(msg); };

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
page.on('pageerror', (e) => problems.push(`페이지 스크립트가 죽었다: ${e.message}`));
/* 처음 온 사람에게는 0.5초 뒤 인사, 6초 뒤 안내가 기분을 `pointing` 으로 바꿈. 느린 판에서는 그때가
   재는 도중이라 표정과 눈이 어긋남. 인사는 이미 한 것으로 두고 시작 */
await page.addInitScript(() => {
  try { localStorage.setItem('mdd_story_progress', JSON.stringify({ seen: ['intro'], chapter: 0 })); } catch { /* 저장소가 막힌 틀 */ }
});

const imageRequests = [];
page.on('request', (r) => {
  const u = r.url();
  if (u.includes('/img/mascot/') && /\.(webp|png|jpe?g)$/.test(u)) imageRequests.push(u.split('/').pop());
});

const res = await page.goto(URL_TARGET, { waitUntil: 'domcontentloaded', timeout: 30000 });
if (!res || res.status() !== 200) problems.push(`첫 화면이 안 열린다 (http ${res && res.status()})`);

// 기본이 꺼짐이라 보일 때까지 기다리면 영영 안 온다. 붙었는지만 본다
await page.waitForSelector('.mdd-av-part', { state: 'attached', timeout: 20000 });
// 마스코트는 기본이 꺼짐이다(그림을 다 다듬을 때까지). 검사는 켜 놓고 본다 . 
// 꺼져 있으면 크기, 자리, 드래그를 잴 수가 없다.
await page.evaluate('Mdd.setPrefs({ enabled: true })');
await untilRead(page, () => imageRequests.length, (n) => n > 0);
// 재움-의도: 첫 그림 뒤로 그림을 더 받는지 봄. 더 안 받는 것이 정상이라 기다릴 신호가 없음
await page.waitForTimeout(1500);

/* ① 부위가 붙었고 그림은 한 장만 받았다 */
const partCount = await page.locator('.mdd-av-part').count();
note(partCount >= 15, `부위가 ${partCount}개뿐이다 (아틀라스나 매니페스트가 안 왔다)`);
/* 같은 그림을 바탕과 가리개가 따로 불러 요청은 여럿. 내려받는 것은 한 번 (2027-01-01 실주소에서 잼: 131KB, 그다음 0) */
const pictures = [...new Set(imageRequests)];
note(pictures.length === 1 && pictures[0].startsWith('atlas'),
  `마스코트 그림이 ${pictures.length}장이다: ${pictures.join(', ')}`);

/* ② 부위마다 다른 칸 */
const positions = await page.evaluate(() => [...document.querySelectorAll('.mdd-av-part')]
  .map((e) => getComputedStyle(e).backgroundPosition));
note(new Set(positions).size >= partCount - 1,
  `부위 ${partCount}개가 아틀라스에서 ${new Set(positions).size}칸만 가리킨다 (좌표가 죽었다)`);

/* 부위 표시 상태를 이름으로 읽는다 */
const shown = () => page.evaluate(() => {
  const out = {};
  for (const el of document.querySelectorAll('.mdd-av-part')) {
    out[el.dataset.part] = getComputedStyle(el).display !== 'none';
  }
  const arm = document.querySelector('.mdd-av-part[data-part="arm-r"]');
  out.__armR = arm ? arm.style.transform : '';
  const el = document.querySelector('.mdd-av-iris');
  const m = /scale\(([\d.]+)/.exec(el && el.style.transform || '');
  out.__iris = m ? parseFloat(m[1]) : null;
  return out;
});

// 화면의 다른 위젯이 제 사정으로 기분을 바꾼다(성공 알림 등). 검사가 그것 때문에
// 빨개지면 제품 고장과 검사 고장을 못 가른다. 촬영 동안 그 경로를 막는다.
await page.evaluate('Mdd.linePreset = () => false');
/** 기분을 걸고 그 모습이 화면에 나올 때까지 읽기. 기분이 덮였을 수 있어 읽을 때마다 다시 걺 */
const wear = (m, accept) => untilRead(page, async () => {
  await page.evaluate(`Mdd.setMood('${m}')`);
  return shown();
}, accept);

/* ③ 표정 교체 + 기본 부품 숨김 */
// 처음 모습이 이미 평소라, 딴 표정을 거쳐 돌아오는 것으로 봄
await wear('happy', (s) => s['eyes-happy'] === true && s['mouth-open'] === true);
let v = await wear('idle', (s) => s.mouth === true && s.eyewhite === true
  && s['mouth-open'] === false && s['eyes-happy'] === false);
note(v.mouth === true && v.eyewhite === true, '평소인데 기본 눈, 입이 숨어 있다');
note(v['mouth-open'] === false && v['eyes-happy'] === false, '평소인데 표정 조각이 켜져 있다');

v = await wear('happy', (s) => s['eyes-happy'] === true && s['mouth-open'] === true
  && s.eyewhite === false && s.mouth === false);
note(v['eyes-happy'] === true && v['mouth-open'] === true, 'happy 인데 표정 조각이 안 켜졌다');
note(v.eyewhite === false && v.mouth === false,
  'happy 에서 기본 눈, 입이 안 숨었다. 조각과 겹쳐 눈이 넷으로 보인다');

v = await wear('shock', (s) => s['mouth-wide'] === true && s.__iris !== null && s.__iris < 0.9);
note(v['mouth-wide'] === true, 'shock 인데 크게 벌린 입이 안 켜졌다');
// 놀란 눈은 조각이 아니라 값이다. 눈동자가 실제로 작아졌는지 본다
const irisScale = v.__iris;
note(irisScale !== null && irisScale < 0.9, `shock 인데 눈동자가 안 작아졌다 (${irisScale})`);

/* ④ 환호 = 두 팔 */
const armDeg = (s) => parseFloat((s.__armR.match(/rotate\((-?[\d.]+)deg\)/) || [])[1] || '0');
v = await wear('cheer', (s) => Math.abs(armDeg(s)) > 25);
const deg = armDeg(v);
note(Math.abs(deg) > 25, `환호인데 오른팔이 ${deg}도밖에 안 올라갔다`);

/* ⑤ 설정이 화면에 먹는다 */
/* ★ 잴 때 `zoom` 에 속지 마라. 셸이 넓은 화면에서 `html` 에 zoom 을 건다 (1280 에서 0.89, 2026-09-05 실측).
   getBoundingClientRect 는 zoom 이 먹은 값이라 240 이 214 로 읽힌다. 설정값은 CSS px 이므로 offsetWidth 로 */
const charBox = () => page.evaluate(() => {
  const c = document.querySelector('.mdd-container');
  const ch = document.querySelector('.mdd-char');
  const av = document.querySelector('.mdd-av');
  return { display: getComputedStyle(c).display, w: ch.offsetWidth, h: ch.offsetHeight,
           opacity: getComputedStyle(ch).opacity, aspect: av ? av.style.aspectRatio : '' };
});
await page.evaluate("Mdd.setMood('idle')");
await page.evaluate('Mdd.setPrefs({ width: 240 })');
let box = await untilRead(page, charBox, (b) => b.w === 240);
note(box.w === 240, `크기를 240 으로 했는데 ${box.w}px 이다`);

await page.evaluate("Mdd.setPrefs({ framing: 'full' })");
box = await untilRead(page, charBox, (b) => b.aspect === '500 / 940');
note(box.aspect === '500 / 940', `전신으로 바꿨는데 비율이 ${box.aspect} 다`);

await page.evaluate("Mdd.setPrefs({ framing: 'bust', enabled: false })");
box = await untilRead(page, charBox, (b) => b.display === 'none');
note(box.display === 'none', '껐는데 마스코트가 그대로 보인다');
await page.evaluate('Mdd.setPrefs({ enabled: true, width: 120 })');
box = await untilRead(page, charBox, (b) => b.display !== 'none');
note(box.display !== 'none', '다시 켰는데 마스코트가 안 보인다');

/* ⑥ 움직임을 끄면 눈이 멈춘다 */
await page.evaluate('Mdd.setPrefs({ motion: false })');
const eye = await page.evaluate(async () => {
  Mdd.setMood('idle');
  // 값은 목표로 점점 가까워지는 방식이라 곧바로 재면 수렴 꼬리를 흔들림으로 읽는다
  // (1.2초에 0.010, 2.5초에 0.00001 이었다. 재는 시점이 판정을 바꿨다).
  // 가까워지는 걸음은 프레임마다 하나. 느린 판은 2.5초에 몇 걸음 못 가므로 초가 아니라 걸음(150)을 셈
  for (let i = 0; i < 150; i++) await new Promise((r) => requestAnimationFrame(r));
  const el = document.querySelector('.mdd-av-part[data-part="eyewhite"]');
  const vals = [];
  for (let i = 0; i < 100; i++) {
    const m = /scaleY\(([\d.]+)\)/.exec(el.style.transform || '');
    if (m) vals.push(parseFloat(m[1]));
    await new Promise((r) => requestAnimationFrame(r));
  }
  return vals.length ? Math.max(...vals) - Math.min(...vals) : null;
});
note(eye !== null && eye < 0.01, `움직임을 껐는데 눈이 ${eye} 만큼 흔들린다`);
await page.evaluate('Mdd.setPrefs({ motion: true })');

/* ⑦ 끌어다 놓으면 벽에 붙고, 새로고침해도 그 벽 */
const wallGap = () => page.evaluate(() => {
  /* 벽 여백 16 은 CSS px. zoom 이 걸린 화면에서는 rect 를 zoom 으로 되돌려 잰다 (위 charBox 와 같은 까닭) */
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const r = document.querySelector('.mdd-container').getBoundingClientRect();
  return { left: Math.round(r.left / z), top: Math.round(r.top / z),
           right: Math.round(innerWidth / z - r.right / z), bottom: Math.round(innerHeight / z - r.bottom / z) };
});
const dragTo = async (x, y) => {
  const b = await page.locator('.mdd-char').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.up();
};
await dragTo(320, 420);
let gap = await untilRead(page, wallGap, (g) => g.left === 16);
note(gap.left === 16, `왼쪽으로 끌었는데 왼쪽 벽과 ${gap.left}px 떨어져 있다`);

await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('.mdd-av-part', { timeout: 20000 });
// 설정은 브라우저에 남으므로 다시 켤 필요는 없다. 켜져 있는지만 확인한다
note(await page.evaluate('Mdd.getPrefs().enabled'), '새로고침했더니 켜 둔 설정이 사라졌다');
gap = await untilRead(page, wallGap, (g) => Math.abs(g.left - 16) <= 2);
note(Math.abs(gap.left - 16) <= 2, `새로고침했더니 왼쪽 벽과 ${gap.left}px 로 벌어졌다`);

await browser.close();

if (problems.length) {
  console.error('[smoke-mascot] 문제 ' + problems.length + '건');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('[smoke-mascot] OK. 부위 ' + partCount + '개, 그림 요청 1건, 표정/팔/설정/자리 전부 반응');
