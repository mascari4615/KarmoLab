import { build } from 'esbuild';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { checkSessionMessage } from './lib/check-session-message.mjs';
const compiled = await build({ entryPoints: ['src/widgets/mydash/work-sessions.ts'], bundle: true, format: 'iife', globalName: 'WorkSessions', write: false });
const browser = await chromium.launch({ ...(process.platform === 'win32' ? { channel: 'msedge' } : {}), headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
let data = [];
let lost = true;
let releaseTurn;
let releaseLost;
let notifyTurn;
let notifyLost;
const turnReceived = new Promise(resolve => { notifyTurn = resolve; });
const lostReceived = new Promise(resolve => { notifyLost = resolve; });
const requests = [];
await page.route('http://127.0.0.1:8839/**', route => route.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:12px;font:16px sans-serif"><header style="height:100px">Dash / AI 사용 / 작업 세션</header><main id="root"></main></body>' }));
await page.route('https://sessions.mascari4615.com/dash/mobile-cli/sessions**', async route => {
  const req = route.request();
  assert.equal(req.headers().authorization, 'Bearer fixture-owner');
  const tail = new URL(req.url()).pathname.split('/sessions')[1];
  const body = req.postDataJSON();
  if (req.method() === 'POST') {
    requests.push({ tail, body });
    if (body.prompt === '작업자 혼잡 시험') { await route.fulfill({ status: 409, json: { error: 'Worker busy' } }); return; }
    if (!tail && lost) {
      lost = false;
      await new Promise(resolve => { releaseLost = resolve; notifyLost(); });
      await route.abort('connectionfailed'); return;
    }
    if (!tail) data.push({ id: 's' + (data.length + 1), title: body.prompt, project: body.project, state: 'idle', updatedAt: '2026-11-30T07:00:00Z', messages: [{ role: 'user', text: body.prompt }, { role: 'assistant', text: '응답 <script>safe</script>' }] });
    const target = tail ? data.find(s => s.id === tail.split('/')[1]) : data.at(-1);
    if (tail.endsWith('/turn')) {
      if (target.id === 'windowed') {
        target.messages = [{ role: 'user', text: body.prompt }, { role: 'assistant', text: '두 번째 답변' }];
      } else {
        await new Promise(resolve => { releaseTurn = resolve; notifyTurn(); });
        target.messages.push({ role: 'user', text: body.prompt }); target.state = 'approval'; target.approval = { id: 'approval-1', title: '실행 승인', detail: '명령 확인' };
      }
    }
    if (tail.endsWith('/decision')) { target.state = 'running'; delete target.approval; }
    if (tail.endsWith('/stop')) target.state = 'stopped';
    await route.fulfill({ json: { id: target.id } }); return;
  }
  const found = tail ? data.find(s => s.id === tail.slice(1)) : { sessions: data.map(({ messages, approval, ...summary }) => summary) };
  await route.fulfill({ status: found ? 200 : 404, json: found || { error: 'not found' } });
});
async function mount() {
  await page.goto('http://127.0.0.1:8839/');
  await page.addScriptTag({ content: compiled.outputFiles[0].text });
  await page.evaluate(() => { window.cleanup = []; WorkSessions.buildWorkSessions({ root: document.querySelector('#root'), repo: {}, ghToken: async () => 'fixture-owner', onDispose: fn => window.cleanup.push(fn), isCurrent: () => true }); });
  await page.waitForFunction(() => document.querySelector('[data-network]').textContent.includes('연결됨'));
}
try {
  await mount();
  assert.equal(await page.locator('[data-prompt]').getAttribute('maxlength'), '16000');
  await page.locator('[data-prompt]').fill('첫 작업');
  await page.locator('[data-send]').click();
  await page.waitForFunction(() => document.querySelector('[data-output]').textContent.includes('첫 작업') && document.querySelector('[data-state]').textContent);
  await lostReceived;
  releaseLost();
  await page.locator('[data-retry]').waitFor({ state: 'visible' });
  await page.waitForFunction(() => !document.querySelector('[data-new]').disabled);
  await page.reload();
  await page.addScriptTag({ content: compiled.outputFiles[0].text });
  await page.evaluate(() => { window.cleanup = []; WorkSessions.buildWorkSessions({ root: document.querySelector('#root'), repo: {}, ghToken: async () => 'fixture-owner', onDispose: fn => window.cleanup.push(fn), isCurrent: () => true }); });
  assert.equal(await page.locator('[data-prompt]').inputValue(), '첫 작업');
  await page.locator('[data-retry]').click();
  await page.waitForFunction(() => document.querySelector('[data-output]').textContent.includes('safe'));
  assert.equal(requests[0].body.requestId, requests[1].body.requestId);
  assert.equal(await page.locator('[data-output] script').count(), 0);
  await page.locator('[data-prompt]').fill('이어서');
  await page.locator('[data-send]').click();
  await page.waitForFunction(() => ['safe', '이어서'].every(t => document.querySelector('[data-output]').textContent.includes(t)));
  await turnReceived;
  releaseTurn();
  await page.locator('[data-decision=yes]').waitFor();
  await page.locator('[data-decision=no]').click();
  await page.waitForFunction(() => document.querySelector('[data-state]').textContent.includes('실행 중'));
  assert.equal(requests.at(-1).body.allow, false);
  await page.locator('[data-stop]').click();
  await page.waitForFunction(() => document.querySelector('[data-state]').textContent.includes('중단됨'));
  await page.locator('[data-new]').click();
  await page.locator('[data-project]').selectOption('wm');
  await page.locator('[data-prompt]').fill('두 번째 작업');
  await page.locator('[data-send]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-session]').length === 2);
  await page.locator('[data-history-toggle]').click();
  await page.locator('[data-session=s1]').click();
  await page.waitForFunction(() => document.querySelector('[data-title]').textContent === '첫 작업');
  assert.equal(await page.locator('[data-history]').isVisible(), false);
  assert.equal(data.length, 2);
  await page.locator('.ws-settings > summary').click();
  await page.locator('[data-remote]').fill('https://antigravity.google.com.evil.test/a');
  await page.locator('[data-remote-form] button').click();
  assert.match(await page.locator('[data-remote-error]').textContent(), /공식 링크만/);
  await page.locator('[data-remote]').fill('https://antigravity.google.com/session/test');
  await page.locator('[data-remote-form] button').click();
  assert.equal(await page.locator('[data-remote-link]').getAttribute('href'), 'https://antigravity.google.com/session/test');
  assert.equal(await page.locator('[data-remote-launch]').getAttribute('href'), 'https://antigravity.google.com/session/test');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.evaluate(() => window.cleanup.forEach(fn => fn()));
  await page.evaluate(() => { const key = 'karmolab.dash.mobile-cli.v1'; const value = JSON.parse(localStorage.getItem(key)); value.selected = 'deleted'; localStorage.setItem(key, JSON.stringify(value)); });
  await mount();
  await page.waitForFunction(() => document.querySelector('[data-list-error]').textContent.includes('찾을 수 없습니다'));
  assert.match(await page.locator('[data-network]').textContent(), /연결됨/);
  await page.waitForFunction(() => !document.querySelector('[data-new]').disabled);
  await page.evaluate(() => window.cleanup.forEach(fn => fn()));
  const windowed = { id: 'windowed', title: '긴 대화', project: 'memo', state: 'idle', updatedAt: new Date().toISOString(),
    messages: [{ role: 'user', text: '같은 질문' }, { role: 'assistant', text: '이전 답변\n'.repeat(80) }] };
  data.push(windowed);
  await page.evaluate(() => {
    const key = 'karmolab.dash.mobile-cli.v1';
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), selected: 'windowed' }));
  });
  await mount();
  await page.waitForFunction(() => document.querySelector('[data-output]').textContent.includes('이전 답변'));
  for (const [width, height] of [[320, 568], [390, 844], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    const fits = await page.evaluate(() => {
      const inView = s => { const r = document.querySelector(s).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.height >= 44; };
      return inView('[data-send]') && inView('[data-remote-launch]') && document.documentElement.scrollWidth <= innerWidth;
    });
    assert.ok(fits, 'conversation actions fit ' + width + 'px viewport');
  }
  await page.locator('[data-prompt]').fill('같은 질문');
  await page.locator('[data-send]').click();
  await page.waitForFunction(() => document.querySelector('[data-output]').textContent.includes('두 번째 답변'));
  await page.locator('[data-prompt]').fill('다음 작업');
  await page.waitForFunction(() => !document.querySelector('[data-send]').disabled);
  assert.equal(await page.locator('[data-output] [data-role=user]').count(), 1, 'acknowledged prompt occurs once after history truncation');
  await page.locator('[data-prompt]').fill('작업자 혼잡 시험');
  await page.locator('[data-send]').click();
  await page.waitForFunction(() => document.querySelector('[data-error]').textContent.includes('다시 전송'));
  const nextRead = page.waitForResponse(r => r.url().endsWith('/windowed') && r.request().method() === 'GET');
  await page.locator('[data-refresh]').click();
  await nextRead;
  assert.match(await page.locator('[data-error]').textContent(), /다시 전송/);
  assert.equal(await page.locator('[data-prompt]').inputValue(), '작업자 혼잡 시험');
  windowed.state = 'running';
  windowed.activity = 'tool';
  windowed.activityAt = new Date(Date.now() - 125000).toISOString();
  await page.locator('[data-refresh]').click();
  await page.waitForFunction(() => document.querySelector('[data-state]').textContent.includes('2분간 새 활동 없음'));
  windowed.activity = 'responding';
  windowed.activityAt = new Date().toISOString();
  await page.locator('[data-refresh]').click();
  await page.waitForFunction(() => document.querySelector('[data-state]').textContent.includes('답변 작성 중'));
  assert.doesNotMatch(await page.locator('[data-state]').textContent(), /새 활동 없음/);
  await page.evaluate(() => window.cleanup.forEach(fn => fn()));
  await checkSessionMessage(page, data, mount);
  assert.deepEqual(errors, []);
  console.log('PASS mobile sessions: message lifecycle, Markdown links, copy, remote and authenticated local images, preview focus, streaming, mobile widths and disposal');
} finally { await browser.close(); }
