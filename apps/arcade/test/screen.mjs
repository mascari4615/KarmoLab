/**
 * 실제 서버와 브라우저 셋. `npm run serve` 를 켠 뒤 node test/screen.mjs <주소> <사진 폴더> [full]
 * full 이면 방에서 시상대까지 (약 3분 반), 아니면 혼자 하기와 방 두 판까지
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const [base, dir = '.', full] = process.argv.slice(2);
const b = await chromium.launch();
const errs = [];
// load 를 안 기다림. 그래픽카드 없는 곳에서는 3D 를 그리느라 수십 초 밀림
const on = (p) => p.waitForFunction(() => window.arcade);
const open = async (url, w, h, hasTouch = false) => {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch, isMobile: hasTouch })).newPage();
  p.on('pageerror', (e) => { errs.push(e.message); console.log('화면 오류', e.stack); });
  await p.goto(url, { waitUntil: 'commit' });
  await on(p);
  await p.waitForTimeout(400);
  assert.deepEqual(errs, []);
  return p;
};
const phase = (p, ph, round = 0, timeout = 60000) => p.waitForFunction(([x, r]) => arcade.v.phase === x && (!r || arcade.v.round === r), [ph, round], { timeout });
/** 화면마다 판 결과를 적어 둠. 화면끼리 몇 초 어긋나도 모든 판을 견줄 수 있게 */
const keep = (p) => p.evaluate(() => {
  window.kept = {};
  setInterval(() => {
    const { v, st } = arcade;
    if (v.phase === 'result' && v.res) kept[v.round] = v.res.row.map(([id, score]) => [id, score, st.get(id)?.score, v.game]);
  }, 40);
});
const reach = (p, n) => p.waitForFunction((r) => arcade.v.phase === 'podium' || arcade.v.round > r || (arcade.v.round === r && ['play', 'result'].includes(arcade.v.phase)), n, { timeout: 60000 });
const shot = (p, n) => p.screenshot({ path: `${dir}/${n}.png` });
/** 봇의 머리로 진짜 버튼을 누름. 키보드나 손가락 */
const robot = (p, tap) => p.evaluate((tap) => {
  const q = { skill: 0.7, r: Math.random, next: 0.3 };
  let seed = 0;
  setInterval(() => {
    const { v, st, me, data, GAMES } = arcade;
    if (v.phase !== 'play') return;
    if (seed !== v.seed) { seed = v.seed; Object.assign(q, { next: 0.3, aim: undefined, off: undefined }); }
    const s = st.get(me);
    const t = arcade.now();
    const g = GAMES[v.game];
    if (!s || t > g.dur || t < s.stun) return;
    const x = g.bot(s, t, data, q);
    if (x < 0) return;
    if (tap) document.querySelectorAll('.pad')[x].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    else dispatchEvent(new KeyboardEvent('keydown', { code: ['ArrowLeft', 'ArrowDown', 'ArrowRight'][x], bubbles: true }));
  }, 40);
}, tap);
const alone = async () => {
  const p = await open(base, 1280, 720);
  await p.waitForTimeout(2500);
  await shot(p, 'home');
  const ph = await open(base, 390, 780, true);
  await ph.waitForTimeout(1500);
  await shot(ph, 'ph-home');
  await ph.close();
  await p.click('#solo');
  await p.waitForTimeout(2100);
  await shot(p, 'title');
  await phase(p, 'how');
  await p.waitForTimeout(500);
  await shot(p, 'how');
  await robot(p, false);
  await phase(p, 'play');
  await p.waitForTimeout(4000);
  await shot(p, 'play');
  await phase(p, 'result');
  // 하는 동안은 판정이 누를 때만 따라와서 다를 수 있음. 끝 점수로 견줌
  const mine = await p.evaluate(() => [arcade.st.get(arcade.me).score, arcade.local.st.get(arcade.me).score]);
  assert.equal(mine[0], mine[1], '내 화면과 진행이 같은 점수');
  await p.waitForTimeout(1900);
  await shot(p, 'result');
  await p.evaluate(() => { arcade.local.round = 9; });
  await phase(p, 'podium', 0, 90000);
  await p.waitForTimeout(500);
  await shot(p, 'podium');
  // 혼자 하면 시상대가 남아 있다가, 한 판 더를 누르면 바로 첫 판
  await p.waitForTimeout(1500);
  assert.equal(await p.evaluate(() => arcade.v.phase), 'podium');
  await p.click('#start');
  await phase(p, 'title', 1, 5000);
  await shot(p, 'again');
  await p.close();
  console.log('혼자 하기 통과');
};
const friends = async () => {
  const a = await open(base, 1280, 720);
  await a.fill('#name', '욘');
  await a.click('#make');
  await a.waitForFunction(() => arcade.me > 0);
  const url = a.url();
  assert.match(url, /\?r=[a-z0-9]{6}$/);
  const [q, r] = await Promise.all([open(url, 390, 780, true), open(url, 1000, 640)]);
  await q.fill('#name', '링<b>');
  await q.click('#make');
  await r.click('#make');
  await a.waitForFunction(() => arcade.v.p.length === 3);
  await a.waitForTimeout(300);
  await shot(a, 'lobby');
  await shot(q, 'ph-lobby');
  assert(await q.evaluate(() => arcade.v.p.some((o) => o.name === '링<b>')));
  await q.click('#start');
  await Promise.all([keep(a), keep(q), keep(r), robot(a, false), robot(q, true), robot(r, false)]);
  await phase(q, 'title');
  await q.waitForTimeout(1900);
  await shot(q, 'ph-title');
  let last = 0;
  for (let n = 1; n <= 10; n += 1) {
    await reach(a, n);
    if (await a.evaluate((k) => arcade.v.phase === 'podium' && !kept[k], n)) break; // 열 판 전에 끝난 경기
    await q.waitForTimeout(4500);
    if (n < 3) await shot(q, `ph-play${n}`);
    await shot(a, `room${n}`);
    // 세 화면이 각자 계산한 모두의 점수와 서버가 매긴 점수
    const seen = await Promise.all((n > 2 ? [a, q] : [a, q, r]).map(async (p) => {
      await p.waitForFunction((k) => kept[k] && (arcade.v.round !== k || arcade.v.phase !== 'result' || arcade.now() > 1), n, { timeout: 60000 });
      return p.evaluate((k) => kept[k], n);
    }));
    for (const row of seen) for (const [id, real, mine, g] of row) if (real !== mine) { last += 1; console.log(`${n}판 ${g} ${id}번: 서버 ${real}, 화면 ${mine}`); }
    console.log(`${n}판 ${seen[0][0][3]}: 화면 ${seen.length}개, 점수 ${seen.reduce((k, o) => k + o.length, 0)}개 견줌`);
    if (n === 1) { await q.waitForTimeout(1800); await shot(q, 'ph-result'); }
    if (n === 1) {
      // 한 명이 새로고침하면 같은 자리로
      const id = await r.evaluate(() => arcade.me);
      await r.reload({ waitUntil: 'commit' });
      await on(r);
      await r.click('#make');
      await r.waitForFunction(() => arcade.me > 0);
      assert.equal(await r.evaluate(() => arcade.me), id, '앉던 자리');
      assert.equal(await a.evaluate(() => arcade.v.p.length), 4);
      await Promise.all([keep(r), robot(r, false)]);
    }
    if (n === 2) { await r.click('#leave'); await a.waitForFunction(() => arcade.v.p.length === 3); if (!full) break; }
  }
  if (full) {
    await phase(a, 'podium', 0, 240000);
    await a.waitForTimeout(500);
    await shot(q, 'ph-podium');
    await phase(a, 'lobby', 0, 20000);
    assert.equal(await a.evaluate(() => arcade.v.p.length), 2, '봇은 나가고 둘만 남음');
  }
  console.log(`점수 어긋남 ${last}번`);
};
// 하나씩. 3D 화면이 다섯이면 그래픽카드 없는 곳에서는 멎음
if (!full) await alone();
await friends();
assert.deepEqual(errs, []);
console.log('화면 시험 통과');
await b.close();
