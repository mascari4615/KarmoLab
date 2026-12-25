/**
 * AI 위젯에서 고른 설정이 정말 쓰이나
 *
 * 왜 화면 검사인가: 모험과 챗봇이 셸을 `globalThis.Toolbox` 로 찾고 있었음. 셸은 전역 `const` 라 거기에 없어
 * 고른 것이 저장도, 다시 읽기도 안 되는데 화면은 멀쩡했음. 흉내 셸을 창에 붙여 재면 늘 초록.
 * 그래서 진짜 셸로 열어 고르고, 다시 열고, 어디로 묻는지까지 봄
 *
 * 밖으로는 안 나감. 모델 주소로 가는 요청은 끊고 주소만 적음
 *
 * 사용: node scripts/smoke-ai-settings.mjs
 */
import { chromium } from 'playwright';
import { serveRepo } from './lib/serve-static.mjs';
import { untilBooted } from './lib/hydrated.mjs';
import { untilRead, untilTrue } from './lib/settle.mjs';
import { WAIT } from './lib/waits.mjs';

const problems = [];
const { base, close } = await serveRepo();
const browser = await chromium.launch();

/** 빈 저장소의 새 창. `asked` = 모델에게 나간 주소 */
async function openTab() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', locale: 'ko-KR' });
  const asked = [];
  await context.route((url) => url.origin !== base, (route) => {
    const url = route.request().url();
    if (/googleapis\.com/.test(url)) asked.push(url);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`페이지 스크립트가 죽었다: ${e.message}`));
  return { page, asked };
}

/* ── ① 모험 ── */
{
  const { page, asked } = await openTab();
  const provider = page.locator('#page-adventure select[aria-label="Provider"]');
  const model = page.locator('#page-adventure select[aria-label="Vertex 모델 고르기"]');
  const key = page.locator('#page-adventure input[placeholder="Vertex API key"]');
  const project = page.locator('#page-adventure input[placeholder="GCP project ID"]');
  const openAdventure = async () => {
    await page.goto(`${base}/#adventure`, { waitUntil: 'load', timeout: 30000 });
    await untilBooted(page);
    await provider.waitFor({ timeout: WAIT });
  };
  const start = async () => {
    await page.getByRole('button', { name: '모험 시작' }).click();
    return untilRead(page, () => page.locator('#kl-adv-narrative').innerText(), (text) => /에러/.test(text));
  };

  await openAdventure();
  if ((await provider.inputValue()) !== 'claude') problems.push(`아무것도 안 골랐는데 제공자가 ${await provider.inputValue()} 다`);
  await start();
  if (asked.length) problems.push(`고르지 않은 Vertex 로 물었다: ${asked[0]}`);

  await page.reload({ waitUntil: 'load' });
  await provider.waitFor({ timeout: WAIT });
  await provider.selectOption('vertex');
  await page.getByRole('button', { name: '설정', exact: false }).filter({ hasText: '⚙' }).first().click();
  await model.selectOption('gemini-2.5-flash');
  await key.fill('test-key');
  await project.fill('test-project');
  await project.press('Tab');

  await page.reload({ waitUntil: 'load' });
  await provider.waitFor({ timeout: WAIT });
  const kept = { provider: await provider.inputValue(), model: await model.inputValue(), key: await key.inputValue(), project: await project.inputValue() };
  const want = { provider: 'vertex', model: 'gemini-2.5-flash', key: 'test-key', project: 'test-project' };
  if (JSON.stringify(kept) !== JSON.stringify(want)) problems.push(`모험에서 고른 설정이 다시 열면 사라진다: ${JSON.stringify(kept)}`);
  if (asked.length) problems.push(`열기만 했는데 모델에게 물었다: ${asked[0]}`);

  const line = await start();
  if (!asked.some((url) => /projects\/test-project\/.*gemini-2\.5-flash:generateContent/.test(url))) {
    problems.push(`고른 Vertex 모델로 안 묻는다. 화면: ${line.slice(0, 80)}`);
  }
  await page.context().close();
}

/* ── ② 챗봇의 API 표면 ── */
for (const surface of ['studio', 'vertex']) {
  const { page } = await openTab();
  const select = page.locator('#cbApiSurfaceSelect');
  await page.goto(`${base}/#chatbot`, { waitUntil: 'load', timeout: 30000 });
  await untilBooted(page);
  await select.waitFor({ state: 'attached', timeout: WAIT });
  await untilTrue(page, () => typeof window._cb?.send === 'function');
  if (surface === 'vertex') {
    await page.evaluate(() => {
      const el = document.getElementById('cbApiSurfaceSelect');
      el.value = 'vertex';
      el.dispatchEvent(new Event('change'));
    });
  }
  // 보내기 직전의 열쇠 확인이 어느 쪽인지로 갈림. 거기서 멈춰 밖으로 안 나감
  const checked = await page.evaluate(async () => {
    const keys = [];
    Gemini.requireVertexApiKey = () => { keys.push('vertex'); return ''; };
    Gemini.requireApiKey = () => { keys.push('studio'); return ''; };
    document.getElementById('cbInput').value = '안녕';
    await window._cb.send();
    return keys.join();
  });
  if (checked !== surface) problems.push(`챗봇에서 ${surface} 를 골랐는데 ${checked || '아무 데도 아닌 곳'} 의 열쇠를 찾는다`);
  await page.context().close();
}

await browser.close();
close();

if (problems.length) {
  console.error('[smoke-ai-settings] 문제 ' + problems.length + '건');
  problems.forEach((p) => console.error('  - ' + p));
  process.exit(1);
}
console.log('[smoke-ai-settings] 모험 기본값, 저장, 다시 읽기, 고른 모델로 묻기, 챗봇 표면 둘 OK');
