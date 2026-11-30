import { build } from 'esbuild';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const compiled = await build({ entryPoints: ['src/widgets/mydash/work-sessions.ts'], bundle: true, format: 'iife', globalName: 'WorkSessions', write: false });
const browser = await chromium.launch({ ...(process.platform === 'win32' ? { channel: 'msedge' } : {}), headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
let data = [];
let lost = true;
const requests = [];
await page.route('http://127.0.0.1:8839/**', route => route.fulfill({ contentType: 'text/html', body: '<html><body style="margin:10px"><main id="root"></main></body></html>' }));
await page.route('https://sessions.mascari4615.com/dash/mobile-cli/sessions**', async route => {
  const req = route.request();
  assert.equal(req.headers().authorization, 'Bearer fixture-owner');
  const tail = new URL(req.url()).pathname.split('/sessions')[1];
  const body = req.postDataJSON();
  if (req.method() === 'POST') {
    requests.push({ tail, body });
    if (!tail && lost) { lost = false; await route.abort('connectionfailed'); return; }
    if (!tail) data.push({ id: 's' + (data.length + 1), title: body.prompt, project: body.project, state: 'idle', updatedAt: '2026-11-30T07:00:00Z', messages: [{ role: 'user', text: body.prompt }, { role: 'assistant', text: '응답 <script>safe</script>' }] });
    const target = tail ? data.find(s => s.id === tail.split('/')[1]) : data.at(-1);
    if (tail.endsWith('/turn')) { target.messages.push({ role: 'user', text: body.prompt }); target.state = 'approval'; target.approval = { id: 'approval-1', title: '실행 승인', detail: '명령 확인' }; }
    if (tail.endsWith('/decision')) { target.state = 'running'; delete target.approval; }
    if (tail.endsWith('/stop')) target.state = 'stopped';
    await route.fulfill({ json: target }); return;
  }
  const found = tail ? data.find(s => s.id === tail.slice(1)) : { sessions: data };
  await route.fulfill({ status: found ? 200 : 404, json: found || { error: 'not found' } });
});
async function mount() {
  await page.goto('http://127.0.0.1:8839/');
  await page.addScriptTag({ content: compiled.outputFiles[0].text });
  await page.evaluate(() => { window.cleanup = []; WorkSessions.buildWorkSessions({ root: document.querySelector('#root'), ghToken: async () => 'fixture-owner', onDispose: fn => window.cleanup.push(fn), isCurrent: () => true }); });
  await page.waitForFunction(() => document.querySelector('[data-network]').textContent.includes('연결됨'));
}
try {
  await mount();
  assert.equal(await page.locator('[data-prompt]').getAttribute('maxlength'), '16000');
  await page.locator('[data-prompt]').fill('첫 작업');
  await page.locator('[data-send]').click();
  await page.locator('[data-retry]').waitFor({ state: 'visible' });
  await page.waitForFunction(() => !document.querySelector('[data-new]').disabled);
  await page.reload();
  await page.addScriptTag({ content: compiled.outputFiles[0].text });
  await page.evaluate(() => { window.cleanup = []; WorkSessions.buildWorkSessions({ root: document.querySelector('#root'), ghToken: async () => 'fixture-owner', onDispose: fn => window.cleanup.push(fn), isCurrent: () => true }); });
  assert.equal(await page.locator('[data-prompt]').inputValue(), '첫 작업');
  await page.locator('[data-retry]').click();
  await page.waitForFunction(() => document.querySelector('[data-output]').textContent.includes('safe'));
  assert.equal(requests[0].body.requestId, requests[1].body.requestId);
  assert.equal(await page.locator('[data-output] script').count(), 0);
  await page.locator('[data-prompt]').fill('이어서');
  await page.locator('[data-send]').click();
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
  await page.locator('[data-session=s1]').click();
  await page.waitForFunction(() => document.querySelector('[data-title]').textContent === '첫 작업');
  assert.equal(data.length, 2);
  await page.locator('summary').click();
  await page.locator('[data-remote]').fill('https://antigravity.google.com.evil.test/a');
  await page.locator('[data-remote-form] button').click();
  assert.match(await page.locator('[data-remote-error]').textContent(), /공식 링크만/);
  await page.locator('[data-remote]').fill('https://antigravity.google.com/session/test');
  await page.locator('[data-remote-form] button').click();
  assert.equal(await page.locator('[data-remote-link]').getAttribute('href'), 'https://antigravity.google.com/session/test');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.evaluate(() => window.cleanup.forEach(fn => fn()));
  await page.evaluate(() => { const key = 'karmolab.dash.mobile-cli.v1'; const value = JSON.parse(localStorage.getItem(key)); value.selected = 'deleted'; localStorage.setItem(key, JSON.stringify(value)); });
  await mount();
  await page.waitForFunction(() => document.querySelector('[data-list-error]').textContent.includes('찾을 수 없습니다'));
  assert.match(await page.locator('[data-network]').textContent(), /연결됨/);
  await page.waitForFunction(() => !document.querySelector('[data-new]').disabled);
  await page.evaluate(() => window.cleanup.forEach(fn => fn()));
  assert.deepEqual(errors, []);
  console.log('PASS mobile sessions: reconnect with same requestId, draft recovery, new/reopen isolation, escaped output, deny, stop, official URL host restriction, 390px overflow and disposal');
} finally { await browser.close(); }
