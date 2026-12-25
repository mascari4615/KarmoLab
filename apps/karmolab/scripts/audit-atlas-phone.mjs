#!/usr/bin/env node
/**
 * audit-atlas-phone. **폰으로 조종할 수 있나, 그리고 못 할 때 그렇다고 말하나** (TASK-KAR-233).
 *
 * 정본이 못 박는 제약 둘이 이 기능의 생사를 정한다:
 * , `deviceorientation` 은 **보안 컨텍스트(HTTPS)에서만** 온다. 폰이 데스크톱을
 *    `http://192.168.x.x:8813` 로 열면 **센서 API 가 아예 없다**(localhost 가 보안
 *    컨텍스트인 건 데스크톱 얘기다).
 * , iOS 는 `requestPermission()` 을 **누름 안에서** 불러야 한다.
 * 둘 다 **조용히 안 되는** 실패다. 그래서 왜 안 되는지 화면이 말하나를 먼저 건다.
 *
 * 팔은 금방 지친다(어깨를 45° 넘게 벌리면 버티는 시간이 반으로 준다). 그래서 클러치다.
 *
 * 합격선(재기 **전 바퀴에** TASK 문서에 박아 뒀다):
 *  ① HTTPS 가 아니면 **켜지지 않고 화면이 그렇게 적는다**
 *  ② 권한은 누름 안에서, 거절, 미지원을 화면이 말한다
 *  ③ **클러치**. 잡고 기울이면 움직이고, **놓으면 멈춘다**
 *  ④ 다시 잡으면 **그 자세가 0점** (기운 채로 다시 잡아도 안 튄다)
 *  ⑤ 몇 초 안 쓰면 **저절로 꺼진다**
 *  ⑥ API 만 있고 센서가 없으면 **꺼지고 화면이 그렇게 적는다** (데스크톱)
 *  ⑦ 첫 기울기가 조금 늦게 와도 켠 채로 기다린다
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { atlasPath } from './lib/atlas-file.mjs';

import { untilRead, untilTrue } from './lib/settle.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const KARMOLAB = path.resolve(HERE, '..');
const ATLAS = atlasPath(HERE);
const BUNDLE = path.join(KARMOLAB, 'js/widgets/memo-atlas.js');
if (!fs.existsSync(ATLAS) || !fs.existsSync(BUNDLE)) {
  console.log('[phone] 지도나 번들이 없다. 검사 건너뜀');
  process.exit(0);
}
let chromium;
try { ({ chromium } = await import('playwright')); } catch {
  console.log('[phone] playwright 가 없다. 검사 건너뜀');
  process.exit(0);
}

const atlas = fs.readFileSync(ATLAS, 'utf8');
const bundle = fs.readFileSync(BUNDLE, 'utf8');
const bad = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
// 새 크로뮴은 센서 권한을 묻고 답을 기다림. 허락된 폰을 흉내
await ctx.grantPermissions(['accelerometer', 'gyroscope', 'magnetometer']);

/** 아무 출신으로나 연다. `http://` 로 열면 보안 컨텍스트가 아니다(localhost 는 예외라 안 쓴다). */
async function open(origin) {
  const page = await ctx.newPage();
  await page.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.endsWith('/data/memo-atlas.json')) {
      return r.fulfill({ status: 200, contentType: 'application/json', body: atlas });
    }
    return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>t</title>' });
  });
  await page.goto(origin);
  await page.evaluate(() => {
    window.__reg = {};
    window.Toolbox = { register: (t) => { window.__reg[t.id] = t; }, trackUse() {}, copyText() {}, onDispose() {} };
    /* 센서 없는 기계에서 브라우저가 스스로 보내는 빈 기울기 막기. 아무 때나 와서 시험 기울기를 0으로 덮음 */
    window.addEventListener('deviceorientation', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); });
  });
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    const h = document.createElement('div');
    h.id = 'host'; h.style.width = '1200px'; h.style.height = '760px';
    document.body.appendChild(h);
    window.__reg['memo-atlas'].tabs[0].build(h);
  });
  await page.waitForFunction(() => Array.isArray(window.__atlasLabelBoxes), undefined, { timeout: 30000 });
  /* 더 보기 안에 있는 단추다. 열어야 누를 수 있다(사람도 그렇게 쓴다). */
  await page.click('#host [data-more]');
  await page.waitForTimeout(80);
  return page;
}

const tilt = (page, beta, gamma) => page.evaluate(([b, g]) => {
  window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: b, gamma: g, alpha: 0 }));
}, [beta, gamma]);
const at = (page) => page.evaluate(() => window.__atlasControl.state());
const phoneState = (page) => page.evaluate(() => window.__atlasPhone);
/** 켜기를 누른 답이 왔나. 켜졌거나 못 켠 까닭이 적힘 */
const pressAnswered = (page) => untilRead(page, () => phoneState(page), (now) => now.on || now.reason !== '');
/** 보낸 기울기를 제품이 받았나. 꺼져 있으면 받을 일이 없어 안 기다림 */
const tiltArrived = (page, beta, gamma) => untilTrue(page, ([b, g]) => {
  const { on, last } = window.__atlasPhone;
  return !on || (!!last && last[0] === g && last[1] === b);
}, { args: [beta, gamma] });
/** 잡은 뒤 첫 기울기를 0점으로 삼았나. 잡는 순간 비워지므로 앞 판의 0점과 안 섞임 */
const zeroTaken = (page) => untilTrue(page, () => !window.__atlasPhone.on || !!window.__atlasPhone.zero);
/** 안 움직여야 하는 자리의 읽기 */
const stillAt = async (page) => {
  /* 재움-의도: 기울기를 받은 뒤 늦게라도 따라 움직이는지 볼 틈. 아무 일도 없어야 해서 기다릴 값이 없음 */
  await page.waitForTimeout(60);
  return at(page);
};

// ── ① HTTPS 가 아니면 켜지지 않고 화면이 말하나 ───────────────────────
{
  const page = await open('http://atlas.test/');
  const secure = await page.evaluate(() => window.isSecureContext);
  await page.click('#host [data-phone]');
  const st = await pressAnswered(page);
  const text = await page.evaluate(() => document.querySelector('#host')?.textContent || '');
  const saysHttps = /HTTPS/.test(text);
  console.log(`  ① http 로 열면. 보안 컨텍스트 ${secure}, 켜짐 ${st.on}, 까닭 ${st.reason}, 화면이 HTTPS 를 말하나 ${saysHttps ? '○' : '✗'}`);
  if (secure) bad.push('http://atlas.test 가 보안 컨텍스트로 나온다. 이 검사가 아무것도 안 재고 있다');
  if (st.on) bad.push('HTTPS 가 아닌데 폰 조종이 켜졌다. 센서는 안 오는데 켜진 척한다');
  if (!saysHttps) bad.push('HTTPS 가 아니라서 안 된다는 말을 화면이 안 한다. 조용히 안 되는 게 가장 나쁘다');
  await page.close();
}

// ── ②③④⑤ HTTPS 에서 ────────────────────────────────────────────────
{
  const page = await open('https://atlas.test/');
  await page.click('#host [data-phone]');
  let st = await pressAnswered(page);
  console.log(`  ② https 로 열면. 켜짐 ${st.on}, 권한 ${st.permission}`);
  if (!st.on) bad.push(`HTTPS 인데도 안 켜진다 (까닭 ${st.reason})`);
  const hidden = await page.evaluate(() => document.querySelector('#host [data-grab]')?.hidden);
  if (hidden !== false) bad.push('켰는데 잡기 단추가 안 보인다. 클러치 없이 손을 들고 있게 만든다');

  /* ③ 잡고 기울이면 움직이고, 놓으면 멈춘다. */
  const before = await at(page);
  await tilt(page, 0, 0);                       // 안 잡은 채. 움직이면 안 된다
  await tiltArrived(page, 0, 0);
  await tilt(page, 20, 20);
  await tiltArrived(page, 20, 20);
  const idle = await stillAt(page);
  if (Math.abs(idle.x - before.x) > 0.5 || Math.abs(idle.y - before.y) > 0.5) {
    bad.push('안 잡았는데도 지도가 움직인다. 클러치가 없다');
  }
  await page.dispatchEvent('#host [data-grab]', 'pointerdown');
  await tilt(page, 0, 0);                       // 잡은 첫 판 = 0점
  await zeroTaken(page);
  const zeroed = await at(page);
  await tilt(page, 12, 15);
  const moved = await untilRead(page, () => at(page), (now) => Math.hypot(now.x - zeroed.x, now.y - zeroed.y) > 20);
  const dist = Math.hypot(moved.x - zeroed.x, moved.y - zeroed.y);
  console.log(`  ③ 잡고 기울이면. ${dist.toFixed(0)}px 움직인다`);
  if (!(dist > 20)) bad.push(`잡고 기울여도 ${dist.toFixed(0)}px 밖에 안 움직인다. 조종이 안 된다`);

  await page.dispatchEvent('#host [data-grab]', 'pointerup');
  const held = await at(page);
  await tilt(page, -30, -30);
  await tiltArrived(page, -30, -30);
  const after = await stillAt(page);
  const drift = Math.hypot(after.x - held.x, after.y - held.y);
  console.log(`  ③ 놓고 더 기울이면. ${drift.toFixed(0)}px (0 이어야 한다)`);
  if (drift > 0.5) bad.push(`놓았는데도 ${drift.toFixed(0)}px 움직인다. 손을 떼도 지도가 혼자 간다`);

  /* ④ 기운 채로 다시 잡아도 안 튄다. 그 자세가 새 0점. */
  await page.dispatchEvent('#host [data-grab]', 'pointerdown');
  await tilt(page, -30, -30);
  await zeroTaken(page);
  const regrab = await stillAt(page);
  const jump = Math.hypot(regrab.x - after.x, regrab.y - after.y);
  console.log(`  ④ 기운 채로 다시 잡으면. ${jump.toFixed(0)}px 튄다 (0 이어야 한다)`);
  if (jump > 0.5) bad.push(`다시 잡을 때 ${jump.toFixed(0)}px 튄다. 편한 자세에서 못 잡는다`);
  await page.dispatchEvent('#host [data-grab]', 'pointerup');

  /* ⑤ 한동안 안 쓰면 저절로 꺼진다.
     시간은 여기서만 줄임. 처음부터 400ms 면 느린 기계에서 앞 단계 도중에 꺼질 수 있음.
     줄인 값은 기울기가 올 때 읽히므로 한 번 더 기울임. 느린 기계에서는 몇 초 만에 꺼졌나로 못 가르므로
     기울인 그 순간 400ms 짜리 시계를 새로 맞췄나를 봄 */
  const armed = await page.evaluate(() => {
    window.__atlasPhoneIdleMs = 400;
    const realSetTimeout = window.setTimeout;
    const delays = [];
    window.setTimeout = (fn, ms, ...rest) => { delays.push(ms); return realSetTimeout(fn, ms, ...rest); };
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: -30, gamma: -30, alpha: 0 }));
    window.setTimeout = realSetTimeout;
    return delays;
  });
  if (!armed.includes(400)) bad.push(`기울여도 꺼질 시계를 새로 안 맞춘다 (400ms 여야 하는데 ${JSON.stringify(armed)}). 쓰는 중에 꺼지거나 너무 늦게 꺼진다`);
  st = await untilRead(page, () => phoneState(page), (now) => !now.on);
  const text = await page.evaluate(() => document.querySelector('#host')?.textContent || '');
  console.log(`  ⑤ 400ms 넘게 안 쓰면. 켜짐 ${st.on}, 까닭 ${st.reason}`);
  if (st.on) bad.push('한동안 안 써도 안 꺼진다. 켜 둔 걸 잊으면 배터리와 손이 상한다');
  if (st.reason !== 'idle') bad.push(`저절로 꺼진 까닭이 ${st.reason} 이다 (idle 이어야 한다)`);
  if (!/안 움직였/.test(text)) bad.push('저절로 꺼졌는데 화면이 아무 말도 안 한다');
  await page.close();
}

// ── ⑥ 센서 없는 기계 ─────────────────────────────────────────────────
/* API 는 있고 센서는 없는 데스크톱 둘. 크로뮴은 값이 빈 기울기를 한 번 보내고, 아예 안 보내는 브라우저도 있음 */
for (const [how, sendsEmpty] of [['빈 기울기 한 번', true], ['아무것도 안 옴', false]]) {
  const page = await open('https://atlas.test/');
  await page.click('#host [data-phone]');
  await pressAnswered(page);
  if (sendsEmpty) await page.evaluate(() => { window.dispatchEvent(new DeviceOrientationEvent('deviceorientation')); });
  const st = await untilRead(page, () => phoneState(page), (now) => !now.on);
  const seen = await page.evaluate(() => ({
    text: document.querySelector('#host')?.textContent || '',
    grabHidden: document.querySelector('#host [data-grab]')?.hidden,
    lit: document.querySelector('#host [data-phone]')?.classList.contains('on'),
  }));
  console.log(`  ⑥ 센서가 없으면 (${how}). 켜짐 ${st.on}, 까닭 ${st.reason}`);
  if (st.on || seen.lit || !seen.grabHidden) bad.push(`센서가 없는데 (${how}) 폰 조종이 켜진 채다. 잡아도 아무 일이 없다`);
  if (st.reason !== 'unsupported') bad.push(`센서가 없는데 (${how}) 까닭이 ${st.reason} 이다 (unsupported 여야 한다)`);
  if (!/센서가 없어요/.test(seen.text)) bad.push(`센서가 없는데 (${how}) 화면이 그 말을 안 한다`);
  await page.close();
}

// ── ⑦ 첫 기울기가 늦는 폰 ─────────────────────────────────────────────
{
  const page = await open('https://atlas.test/');
  await page.click('#host [data-phone]');
  await pressAnswered(page);
  // 재움-의도: 늦는 센서 흉내. 그동안 켠 채로 기다려야 함
  await page.waitForTimeout(1000);
  await tilt(page, 10, 5);
  await tiltArrived(page, 10, 5);
  // 쓰던 중에 빈 기울기가 와도 0 으로 읽어 튀지 않음
  await page.evaluate(() => { window.dispatchEvent(new DeviceOrientationEvent('deviceorientation')); });
  const st = await phoneState(page);
  console.log(`  ⑦ 첫 기울기가 1초 늦으면. 켜짐 ${st.on}, 마지막 기울기 ${JSON.stringify(st.last)}`);
  if (!st.on) bad.push(`첫 기울기가 1초 늦었다고 꺼졌다 (까닭 ${st.reason}). 진짜 폰을 막는다`);
  if (JSON.stringify(st.last) !== '[5,10]') bad.push(`빈 기울기를 ${JSON.stringify(st.last)} 로 읽었다`);
  await page.close();
}

await browser.close();

if (bad.length) {
  console.log('[phone] **폰 조종이 서지 않는다**');
  for (const b of bad) console.log('  - ' + b);
  console.log('  memo-atlas.ts 의 phone, onTilt, grabDown 을 봐라.');
  process.exit(1);
}
console.log('[phone] HTTPS 가 아니면 그렇게 말하고, 잡는 동안만 움직이고, 다시 잡으면 그 자세가 가운데다');
