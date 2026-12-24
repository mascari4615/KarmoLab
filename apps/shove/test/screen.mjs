/**
 * 실제 서버와 브라우저 셋. `npm run serve` 를 켠 뒤 node test/screen.mjs <주소> <사진 폴더>
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const [base, dir = '.'] = process.argv.slice(2);
const b = await chromium.launch();
const errs = [];
const open = async (url, w, h, hasTouch = false) => {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch, isMobile: hasTouch })).newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(url);
  return p;
};
const phase = (p, ph, timeout = 60000) => p.waitForFunction((x) => shove.sim.phase === x, ph, { timeout });
const shot = (p, n) => p.screenshot({ path: `${dir}/${n}.png` });
const alone = async () => {
  const p = await open(base, 1280, 720);
  await p.waitForTimeout(700);
  await shot(p, 'home');
  await p.click('#solo');
  await p.waitForTimeout(900);
  await shot(p, 'count');
  await phase(p, 'play');
  await p.mouse.move(640, 360);
  await p.mouse.down();
  await p.waitForTimeout(600);
  await shot(p, 'charge');
  const v0 = await p.evaluate(() => { const q = shove.sim.p.find((o) => o.id === shove.me); return [q.c, q.alive]; });
  assert(v0[0] > 0.3 || !v0[1], `모으기 ${v0}`);
  await p.mouse.up();
  await p.waitForTimeout(2500);
  await shot(p, 'solo');
  await p.evaluate(() => { shove.sim.round = 4; }); // 혼자 하기는 마지막 판으로 건너뜀. 다섯 판은 아래 친구 셋이 함
  await phase(p, 'podium', 120000);
};
const friends = async () => {
  const a = await open(base, 1280, 720);
  await a.fill('#name', '욘');
  await a.click('#make');
  await a.waitForFunction(() => shove.me > 0);
  const url = a.url();
  assert.match(url, /\?r=[a-z0-9]{6}$/);
  const [q, r] = await Promise.all([open(url, 390, 780, true), open(url, 900, 700)]);
  await q.waitForTimeout(400);
  await shot(q, 'ph-invite');
  await q.fill('#name', '링<b>');
  await q.click('#make');
  await r.click('#make');
  await a.waitForFunction(() => shove.sim.p.length === 3);
  await shot(a, 'lobby');
  await shot(q, 'ph-lobby');
  await a.waitForFunction(() => shove.sim.p.some((o) => o.name === '링<b>'));
  await q.click('#start');
  await Promise.all([a, q, r].map((p) => phase(p, 'play')));
  assert.equal(await a.evaluate(() => shove.sim.p.length), 4, '빈자리 봇');
  // 방향키로 움직인 것이 다른 화면에도
  const idA = await a.evaluate(() => shove.me);
  const at = (p, id) => p.evaluate((i) => { const o = shove.sim.p.find((s) => s.id === i); return [o.x, o.y, o.alive]; }, id);
  await a.keyboard.down('ArrowLeft');
  await a.waitForTimeout(350);
  const [x1, x2] = await Promise.all([at(a, idA), at(q, idA)]);
  await a.keyboard.up('ArrowLeft');
  assert(Math.hypot(x1[0] - x2[0], x1[1] - x2[1]) < 60, `두 화면의 자리 차이 ${x1} ${x2}`);
  await q.waitForTimeout(6000);
  await shot(q, 'ph-play');
  await a.waitForFunction(() => { const o = shove.sim.p.find((s) => s.id === shove.me); return !o.alive && o.out !== undefined && shove.sim.phase === 'play'; }, null, { timeout: 60000 }).then(() => a.waitForTimeout(900)).then(() => shot(a, 'stick'), () => console.log('젓가락 장면 못 찍음'));
  await r.close();
  await a.waitForFunction(() => shove.sim.p.length === 3);
  await phase(a, 'podium', 240000);
  await a.waitForTimeout(400);
  await shot(a, 'podium');
  await shot(q, 'ph-podium');
  await phase(a, 'lobby', 15000);
  assert.equal(await a.evaluate(() => shove.sim.p.length), 2, '봇은 나감');
};
await Promise.all([alone(), friends()]);
assert.deepEqual(errs, []);
console.log('화면 시험 통과');
await b.close();
