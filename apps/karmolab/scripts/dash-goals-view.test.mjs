import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

/* 목표 보기 (플래너 보기 하나, 옛 목표 방). 읽는 경로, 이벤트 형식, 아이콘만 있는 버튼의 이름, 움직임 설정 연결 */
const app = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: { contents: `export { mountGoals, GOALS_PATHS } from './src/widgets/mydash/goals'; export { setEffectOn, setMotionLevel } from './src/widgets/mydash/motion';`, resolveDir: app },
  bundle: true, write: false, format: 'iife', globalName: 'Goals', logLevel: 'silent', loader: { '.css': 'text' },
});
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const base = {
  schema: 'goals/1',
  branches: [
    { id: 'game', name: '내 게임', icon: 'game', color: 'o', step: '알파 10/30', due: '2099-01-01' },
    { id: 'job', name: '입사', icon: 'job', color: 'b', step: '', due: '2099-02-01' },
  ],
  weeks: {}, done: [{ date: '2026-11-01', branch: 'game', text: '지난 일' }],
};

async function open(t, { events = [] } = {}) {
  const dom = new JSDOM('<html data-theme="light"><main></main></html>', { url: 'https://fixture.invalid/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  window.__KARMO_LOCALE = 'ko';
  window.__KARMO_I18N = { ko: { mydash: JSON.parse(readFileSync(join(app, 'i18n/ko/mydash.json'), 'utf8')) } };
  window.eval(bundle.outputFiles[0].text);
  /* 5초 타이머는 잡아 두고 시험이 직접 한 번 돌린다 */
  const ticks = [];
  window.setInterval = fn => { ticks.push(fn); return ticks.length; };
  window.clearInterval = () => {};
  const sent = [], counts = {}, disposers = [], asked = [];
  let current = true, fresh;
  const next = {};
  const repo = {
    eventsBranch: 'events', deviceId: 'dev123', nonce: 'abcd',
    readJson: async (path, opts) => { asked.push(path); if (opts?.ref) return events.find(e => e.path === path)?.value; return next.base || base; },
    tree: async () => events.map(e => ({ type: 'file', path: e.path, name: e.path.split('/').pop() })),
    putNewJson: async (path, value, message) => { sent.push({ path, value, message }); },
    enqueueJson() {},
  };
  const root = window.document.querySelector('main');
  const ctx = { root, repo, repoInfo: { owner: 'f', repo: 'f', branch: 'main' }, status() {}, setCount: (id, value) => { counts[id] = value; }, isCurrent: () => current, onFresh: fn => { fresh = fn; }, onDispose: fn => disposers.push(fn), openItem() {}, ghToken: async () => 'x' };
  await window.Goals.mountGoals(ctx);
  await tick();
  t.after(() => { current = false; disposers.forEach(fn => fn()); dom.window.close(); });
  return { window, root, next, fresh: () => fresh(), sent, counts, asked, ticks, get: s => root.querySelector(s), all: s => [...root.querySelectorAll(s)] };
}

test('goals paths are the same data and event folder as the old room', async t => {
  const ui = await open(t);
  assert.deepEqual([...ui.window.Goals.GOALS_PATHS], ['data/goals/goals.json', 'goals/events']);
  assert.ok(ui.asked.includes('data/goals/goals.json'));
});

test('lobby buttons are icon-only and keep an accessible name', async t => {
  const ui = await open(t);
  for (const button of ui.all('.gl button')) assert.ok(button.getAttribute('aria-label') || button.textContent.trim(), button.className);
  for (const selector of ['.gl-r', '.gl-qb', '.gl-rest', '.gl-nv']) for (const button of ui.all(selector)) assert.equal(button.textContent.replace(/[\d\s/]/g, ''), '', selector + ' has no letters');
  assert.equal(ui.get('.gl-rest').getAttribute('aria-pressed'), 'false');
  assert.deepEqual(ui.all('.gl-nv').map(item => item.getAttribute('title')), ['내 게임', '입사']);
  assert.doesNotMatch(ui.get('.gl').textContent, /Lv|이번 주 임무|진행 중/);
});

test('mission window writes the same event shapes', async t => {
  const ui = await open(t);
  ui.get('.gl-quest').click();
  assert.ok(ui.get('.gl-win'));
  ui.get('.gl-tab[data-tab="st"]').click();
  ui.get('[data-add-of="wk"]').value = '할 일 하나';
  ui.get('[data-add="wk"]').click();
  await tick();
  const add = ui.sent.at(-1);
  assert.match(add.path, /^goals\/events\/\d{4}-\d{2}\/\d+-dev123-abcd\.json$/);
  assert.equal(add.value.v, 1);
  assert.equal(add.value.type, 'todo.add');
  assert.deepEqual({ ...add.value.value }, { branch: 'game', text: '할 일 하나' });
  assert.match(add.value.week, /^\d{4}-\d{2}-\d{2}$/);
  ui.get('.gl-pane.on .gl-td input').click();
  await tick();
  assert.deepEqual([ui.sent.at(-1).value.type, ui.sent.at(-1).value.value, ui.sent.at(-1).value.target], ['todo.check', true, add.value.target]);
  assert.equal(ui.counts.goals, '1/1');
  ui.get('.gl-tab[data-tab="wa"]').click();
  ui.get('[data-want-in]').value = '하고 싶은 것';
  ui.get('[data-want-add]').click();
  await tick();
  assert.deepEqual([ui.sent.at(-1).value.type, ui.sent.at(-1).value.value], ['want.add', '하고 싶은 것']);
  ui.get('[data-close]').click();
  ui.get('[data-rest]').click();
  await tick();
  assert.deepEqual([ui.sent.at(-1).value.type, ui.sent.at(-1).value.value], ['rest', true]);
  assert.equal(ui.get('[data-rest]').getAttribute('aria-pressed'), 'true');
});

test('mission window drops explanatory sentences and empty-state notes', async t => {
  const ui = await open(t);
  ui.get('.gl-quest').click();
  for (const tab of ['wk', 'br', 'wa', 'lo', 'st', 'en']) {
    ui.get(`.gl-tab[data-tab="${tab}"]`).click();
    assert.doesNotMatch(ui.get('.gl-pane.on').textContent, /아직 없음|없음|저장|벌 없음|더함|남은 것/, tab);
  }
});

test('banner rotation follows the goals-banner-rotate motion switch', async t => {
  const ui = await open(t);
  const on = () => ui.all('.gl-bn').findIndex(item => item.classList.contains('on'));
  assert.equal(ui.all('.gl-bn').length, 2);
  assert.equal(on(), 0);
  ui.ticks.at(-1)();
  assert.equal(on(), 1, 'rotates while the effect is on');
  ui.window.Goals.setEffectOn('goals-banner-rotate', false);
  ui.ticks.at(-1)();
  assert.equal(on(), 1, 'stays put when the effect is off');
  ui.window.Goals.setEffectOn('goals-banner-rotate', true);
  ui.ticks.at(-1)();
  assert.equal(on(), 0, 'rotates again when switched back on');
  ui.window.Goals.setMotionLevel('off');
  ui.ticks.at(-1)();
  assert.equal(on(), 0, 'motion level off stops it too');
});

test('new goals replace the old ones in place, keep the open window, and wait while typing', async t => {
  const ui = await open(t);
  ui.get('.gl-quest').click();
  ui.get('.gl-tab[data-tab="st"]').click();
  ui.next.base = { ...base, branches: [...base.branches, { id: 'home', name: '새 갈래', icon: 'game', color: 'g', step: '' }] };
  const box = ui.get('[data-add-of="wk"]');
  box.focus();
  box.value = '쓰는 중';
  assert.equal(ui.fresh(), false);
  assert.equal(ui.get('[data-add-of="wk"]').value, '쓰는 중');
  box.value = '';
  box.blur();
  assert.equal(ui.fresh(), true);
  await tick(); await tick();
  assert.ok(ui.get('.gl-win'), 'the window stays open');
  assert.match(ui.get('.gl').textContent + ui.all('.gl-nv').map(n => n.title).join(), /새 갈래/);
});
