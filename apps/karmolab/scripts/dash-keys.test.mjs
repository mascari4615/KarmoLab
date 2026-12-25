import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

/* Dash 키 방. 가짜 서버 다섯에 넣기, 바꾸기, 지우기. 계약 정본: memo changes/dash-service-keys.md */
const app = fileURLToPath(new URL('../', import.meta.url));
const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `import { renderKeys } from './src/widgets/mydash/keys';
      window.start = (root) => renderKeys({ root, isCurrent: () => true, ghToken: async () => window.token, onDispose() {} });`,
    resolveDir: app, loader: 'ts',
  },
  bundle: true, write: false, format: 'iife', platform: 'browser', target: ['es2020'], loader: { '.css': 'text' }, logLevel: 'silent',
});
const css = await readFile(join(app, 'src/widgets/mydash/keys.css'), 'utf8');
const browser = await chromium.launch({ ...(process.platform === 'win32' ? { channel: 'msedge' } : {}), headless: true });
test.after(() => browser.close());

const CUE = 'https://cuesheet.mascari4615.com/api/keys';
const M2 = 'https://laptop.mascari4615.com/dash/env';
async function open(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  const log = [];
  const cue = { 'chzzk-id': 0, 'chzzk-secret': 0 };
  const env = { RIOT_API_KEY: true, NEXON_API_KEY: false };
  const world = { log, down: new Set(['https://mois3.mascari4615.com/dash/env']), deny: '' };
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = req.url();
    if (url === 'https://dash.test/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><style>' + css + '</style><div id="r"></div>' });
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PUT,DELETE' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (world.down.has(url)) return route.abort();
    log.push([req.method(), url, req.postData(), req.headers().authorization]);
    if (world.deny && req.method() !== 'GET') return route.fulfill({ status: 403, headers, json: { error: world.deny } });
    if (url === CUE) {
      const b = req.postDataJSON();
      if (b) cue[b.name] = b.value === null ? 0 : 1798160396;
      return route.fulfill({ headers, json: { items: Object.entries(cue).map(([name, at]) => ({ name, label: name === 'chzzk-id' ? '치지직 Client ID' : '치지직 Client Secret', configured: !!at, updatedAt: at || null })) } });
    }
    if (url.startsWith(M2)) {
      const name = url.slice(M2.length + 1);
      if (name) { env[name] = req.method() === 'PUT'; return route.fulfill({ headers, json: { ok: true } }); }
      return route.fulfill({ headers, json: { vars: Object.entries(env).map(([k, set]) => ({ name: k, set, updatedAt: set ? '2026-12-24T00:00:00Z' : null })) } });
    }
    return route.fulfill({ headers, json: url.endsWith('/dash/env') ? { vars: [] } : { items: [] } });
  });
  const page = await context.newPage();
  await page.goto('https://dash.test/');
  await page.addScriptTag({ content: bundle.text });
  await page.evaluate(() => { window.token = 'tok'; window.start(document.getElementById('r')); });
  await page.waitForFunction(() => !document.body.innerText.includes('읽는 중'));
  const row = (label) => page.locator('.ky-row', { hasText: label });
  return { page, row, world };
}

test('앱 키를 넣으면 그 앱의 서버로만 가고, 화면에는 등록됨만', async (t) => {
  const { page, row, world } = await open(t);
  assert.match(await row('치지직 Client ID').innerText(), /없음/);
  await row('치지직 Client ID').getByRole('button', { name: '넣기' }).click();
  await page.keyboard.type('  my-client-id ');
  await page.keyboard.press('Enter');
  await row('치지직 Client ID').getByText('등록됨').waitFor();
  const sent = world.log.filter((x) => x[0] !== 'GET');
  assert.deepEqual(sent, [['POST', CUE, '{"name":"chzzk-id","value":"my-client-id"}', 'Bearer tok']]);
  assert.ok(!(await page.content()).includes('my-client-id'));
  assert.equal(await page.locator('.ky-form').count(), 0);
});

test('기계 환경 변수는 그 기계에 넣고, 지우기는 두 번 눌러야', async (t) => {
  const { row, world } = await open(t);
  await row('NEXON_API_KEY').getByRole('button', { name: '넣기' }).click();
  await row('NEXON_API_KEY').locator('input').fill('nxk');
  await row('NEXON_API_KEY').getByRole('button', { name: '저장' }).click();
  await row('NEXON_API_KEY').getByText('등록됨').waitFor();
  await row('RIOT_API_KEY').getByRole('button', { name: '바꾸기' }).click();
  await row('RIOT_API_KEY').getByRole('button', { name: '지우기' }).click();
  assert.equal(world.log.filter((x) => x[0] === 'DELETE').length, 0);
  await row('RIOT_API_KEY').getByRole('button', { name: '정말 지우기' }).click();
  await row('RIOT_API_KEY').getByText('없음').waitFor();
  assert.deepEqual(world.log.filter((x) => x[0] !== 'GET').map((x) => x.slice(0, 3)), [['PUT', M2 + '/NEXON_API_KEY', '{"value":"nxk"}'], ['DELETE', M2 + '/RIOT_API_KEY', null]]);
});

test('한 곳이 안 닿아도 나머지는 보이고, 다시 누르면 다시 읽음', async (t) => {
  const { page, row, world } = await open(t);
  const box = page.locator('[data-src="Mois3"]');
  assert.match(await box.innerText(), /못 닿음/);
  assert.equal(await row('RIOT_API_KEY').count(), 1);
  world.down.clear();
  await box.getByRole('button', { name: '다시' }).click();
  await box.getByText('받는 키 없음').waitFor();
});

test('거절되면 까닭이 남고 칸이 열려 있음', async (t) => {
  const { row, world } = await open(t);
  world.deny = '허용 목록 밖 로그인';
  await row('치지직 Client Secret').getByRole('button', { name: '넣기' }).click();
  await row('치지직 Client Secret').locator('input').fill('x');
  await row('치지직 Client Secret').getByRole('button', { name: '저장' }).click();
  await row('치지직 Client Secret').getByText('허용 목록 밖 로그인').waitFor();
  assert.equal(await row('치지직 Client Secret').locator('input').inputValue(), '');
});
