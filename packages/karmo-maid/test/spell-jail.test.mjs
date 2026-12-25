import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';

import { Book, Conductor, magicRoutes, webBody } from '../dist/index.js';

/* 마법 코드는 AI 가 그 자리에서 쓴 것. 무엇이 적혀 와도 화면 밖으로 말이 안 나가고, 컴퓨터를 멈춰 세우지 못해야 함.
   진짜 브라우저에서 진짜 무대와 진짜 액자로 봄 */
const port = 4682;
const spells = fileURLToPath(new URL('../assets/spells', import.meta.url));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const outside = [];
let folder;
let body;
let browser;
let page;
let listener;

before(async () => {
  let playwright = null;
  try {
    playwright = createRequire(import.meta.url)('playwright');
  } catch { /* 아래에서 실패로 */ }
  assert.notEqual(playwright, null, '크로뮴이 없다. `npx playwright install chromium`. 검사를 건너뛰지 않는다');
  folder = mkdtempSync(join(tmpdir(), 'karmo-maid-jail-'));
  const book = new Book({ folder });
  const conductor = new Conductor({ book, pen: { model: 'fake', warm() {}, write() { throw new Error('안 씀'); }, close() {} }, signal: () => {}, say: () => {}, stages: () => 1 });
  const routes = magicRoutes({ conductor, book, assetsDir: fileURLToPath(new URL('../assets', import.meta.url)), hands: () => 0 });
  body = webBody({ port, open: false, magic: routes.handle });
  body.sense.start(() => {});
  listener = createServer((req, res) => { outside.push(req.url); res.end(); });
  await new Promise((done) => listener.listen(0, '127.0.0.1', done));
  browser = await playwright.chromium.launch();
  page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="spells" style="position:fixed;inset:0"></div>' }));
  await page.goto(`http://127.0.0.1:${port}/blank`);
  await page.evaluate(async () => {
    const { Stage } = await import('/magic.js');
    const runtime = await (await fetch('/spell-runtime.js')).text();
    window.said = [];
    window.ended = [];
    window.tempo = null;
    window.stage = new Stage({
      layer: document.getElementById('spells'),
      newFrame: () => Object.assign(document.createElement('iframe'), { sandbox: 'allow-scripts', src: '/magic/frame' }),
      runtime: async () => runtime,
      world: () => ({
        w: innerWidth, h: innerHeight, floor: innerHeight - 1, mouse: { x: 5, y: 5 }, hour: 3, minute: 4, second: 5, month: 6, day: 7, weekday: 1,
        yon: { x: 900, y: 500, w: 160, h: 300, handX: 960, handY: 600 },
        windows: [{ id: 1, l: 100, r: 700, t: 300, b: 700 }],
        ledges: [{ id: 1, l: 100, r: 700, y: 300, base: 100, window: true }, { id: 'floor', l: 0, r: innerWidth, y: innerHeight - 1, base: 0, window: false }],
      }),
      on: { say: (text) => window.said.push(text), end: (_, why, error) => window.ended.push({ why, ...error }), tempo: (k) => { window.tempo = k; } },
    });
  });
});

after(async () => {
  await browser?.close();
  body?.sense.stop();
  listener?.close();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

const BALL = "const ball = toy(20, (d) => d.circle(0, 0, 18, '#f80'));";
const cast = (code, id = 'x') => page.evaluate(([code, id]) => window.stage.cast({ id, name: id, code }).then(() => {}), [code, id]);
const clear = async () => {
  await page.evaluate(() => window.stage.stop());
  await page.waitForFunction(() => window.stage.live.length === 0);
  await page.evaluate(() => { window.said = []; window.ended = []; });
};
/** 마법 안에서 해 본 것의 결과 */
const inside = async (code) => {
  await cast(`${BALL} let got; try { got = String((() => { ${code} })()); } catch (e) { got = '막힘 ' + e.message; } say(got); spell({ seconds: 0, draw() { ball(200, 200); } });`);
  await page.waitForFunction(() => window.said.length > 0, null, { timeout: 5000 });
  const got = await page.evaluate(() => window.said[0]);
  await clear();
  return got;
};

test('바깥으로 나가는 이름이 없고, 불러도 안 나간다', async () => {
  assert.equal(await inside("return ['fetch', 'postMessage', 'WebSocket', 'EventSource', 'Worker', 'importScripts', 'SharedArrayBuffer'].filter((k) => self[k] !== undefined).length"), '0');
  const url = `http://127.0.0.1:${listener.address().port}/`;
  await inside(`import('${url}a').catch(() => {}); new FontFace('x', 'url(${url}b)').load().catch(() => {}); return 1`);
  await wait(300);
  assert.deepEqual(outside, []);
});

test('3D 로 그리는 길이 없다. 얘 몸을 그리는 프로세스까지 멈춘다', async () => {
  assert.equal(await inside("return [new OffscreenCanvas(9, 9).getContext('webgl2'), new OffscreenCanvas(9, 9).constructor === OffscreenCanvas, typeof navigator.gpu]"), ',true,undefined');
});

test('막과 배열을 끝없이 못 만든다. 제대로 쓰는 만큼은 된다', async () => {
  assert.match(await inside('const all = []; for (let i = 0; i < 12; i += 1) all.push(new OffscreenCanvas(8000, 8000)); return all.length'), /^막힘 메모리/);
  assert.match(await inside('const all = []; for (let i = 0; i < 50; i += 1) all.push(new Uint8Array(5e7)); return all.length'), /^막힘 메모리/);
  assert.match(await inside('const c = new OffscreenCanvas(10, 10); c.width = 9000; c.height = 9000; return 1'), /^막힘 메모리/);
  assert.equal(await inside("const a = new Float32Array(2000); const c = new OffscreenCanvas(64, 64); c.getContext('2d').fillRect(0, 0, 9, 9); return [a.length, a instanceof Float32Array, Float32Array.from([1, 2]).length]"), '2000,true,2');
});

test('끝없이 돌면서 말을 쏟아 내거나 대답을 지어내도 멎은 것으로 치워진다', { timeout: 40_000 }, async () => {
  for (const loop of ['tempo(1)', "self.dispatchEvent(new MessageEvent('message', { data: { kind: 'ping' } })); self.onmessage?.({ data: { kind: 'ping' } })"]) {
    await cast(`${BALL} spell({ seconds: 0, draw(t) { ball(200, 200); if (t > 0.3) while (true) { ${loop}; } } });`);
    await page.waitForFunction(() => window.ended.length > 0, null, { timeout: 15_000 });
    const [end] = await page.evaluate(() => window.ended);
    assert.deepEqual([end.why, end.where], ['broke', 'stuck']);
    await clear();
  }
});

test('만질 자리를 다 합쳐도 화면의 12% 를 안 넘는다', async () => {
  await cast(`${BALL} spell({ seconds: 0, draw() { ball(200, 200); }, hot: () => Array.from({ length: 48 }, (_, i) => [(i % 8) * 150, Math.floor(i / 8) * 130, 260]) });`);
  await page.waitForFunction(() => window.stage.areas().length > 0);
  const share = await page.evaluate(() => window.stage.areas().reduce((sum, [, , w, h]) => sum + w * h, 0) / innerWidth / innerHeight);
  assert.ok(share <= 0.12, `화면의 ${Math.round(share * 100)}% 를 가로챈다`);
  await clear();
});

test('느리게 한 마법이 끝나면 다른 마법이 남아 있어도 제 빠르기로', async () => {
  await cast(`${BALL} spell({ seconds: 0, draw() { ball(200, 200); } });`, '남는 것');
  await cast(`${BALL} spell({ seconds: 0, draw() { ball(300, 200); tempo(0.3); } });`, '느린 것');
  await page.waitForFunction(() => window.tempo === 0.3);
  await page.evaluate(() => window.stage.stop('느린 것'));
  await page.waitForFunction(() => window.tempo === 1);
  assert.equal(await page.evaluate(() => window.stage.live.length), 1);
  await clear();
});

test('처음부터 들어 있는 마법은 전부 연습을 통과한다', { timeout: 60_000 }, async () => {
  const names = readdirSync(spells).filter((f) => f.endsWith('.js'));
  assert.ok(names.length > 0);
  for (const name of names) {
    const got = await page.evaluate((code) => window.stage.rehearse(code).then(({ picture, ...rest }) => ({ ...rest, picture: picture !== null })), readFileSync(join(spells, name), 'utf8'));
    assert.equal(got.ok, true, `${name}: ${got.message}`);
    assert.equal(got.picture, true, name);
  }
});
