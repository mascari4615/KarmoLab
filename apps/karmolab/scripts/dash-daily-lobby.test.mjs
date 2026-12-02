import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
const app = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: { contents: `import './src/widgets/mydash/home'; import './src/widgets/mydash/appearance'; export * from './src/widgets/mydash/daily'; export * from './src/widgets/mydash/room-alias'; export * from './src/widgets/mydash/lobby-look';`, resolveDir: app },
  bundle: true, write: false, format: 'iife', globalName: 'Look', logLevel: 'silent', loader: { '.css': 'text' },
  plugins: [{ name: 'test-google', setup(context) { context.onLoad({ filter: /[\\/]planner[\\/]gauth\.ts$/ }, () => ({ contents: 'export async function ensureToken(){return null} export function notificationRefreshToken(){return null}', loader: 'js' })); } }],
});
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
async function screen(t, panel, { tasks = [], reportTasks = [], reportEvents = [] } = {}) {
  const dom = new JSDOM('<html data-theme="light"><main></main></html>', { url: 'https://fixture.invalid/', runScripts: 'outside-only' });
  const { window } = dom;
  window.__KARMO_LOCALE = 'ko';
  window.__KARMO_I18N = { ko: { mydash: JSON.parse(readFileSync(join(app, 'i18n/ko/mydash.json'), 'utf8')) } };
  window.localStorage.setItem('karmolab_planner_tasks', JSON.stringify(tasks));
  window.fetch = async () => ({ ok: true, json: async () => ({ collectedAt: new Date().toISOString(), connected: true, errors: [], settings: { enabled: false, hour: 9, minute: 0, reminderMinutes: 30, animeIds: [] }, events: reportEvents, tasks: reportTasks, anime: [] }) });
  window.eval(bundle.outputFiles[0].text);
  const disposers = [], opened = [];
  const root = window.document.querySelector('main');
  let current = true;
  const ctx = { root, repo: { readJson: async () => ({}), list: async () => [] }, repoInfo: { owner: 'fixture', repo: 'fixture', branch: 'main' }, ghToken: async () => 'fixture-only', status() {}, setCount() {}, isCurrent: () => current, onDispose: fn => disposers.push(fn), openItem: item => opened.push(item) };
  /* 오늘 방은 플래너의 보기로 합쳐져 패널 등록이 없다. 보기를 직접 그리고, 머리 줄이 여는 플래너 보기는 opened 에 모은다 */
  if (panel === 'daily') window.Look.mountDaily(ctx, { open: target => opened.push('planner:' + target) });
  else await window.KarmoDash.panels.find(item => item.id === panel).render(ctx);
  await tick(); await tick();
  const dispose = () => { current = false; disposers.forEach(fn => fn()); };
  t.after(() => { dispose(); dom.window.close(); });
  return { window, root, get: selector => root.querySelector(selector), opened, dispose };
}

test('home is navigation and character only, without capture or notification panels', async t => {
  const ui = await screen(t, 'home');
  assert.equal(ui.get('.mydq'), null);
  assert.equal(ui.get('.pl-notifications'), null);
  ui.get('[data-open="planner"]').click();
  ui.get('[data-open="appearance"]').click();
  assert.deepEqual(ui.opened, ['planner', 'appearance']);
  /* 오늘과 목표는 플래너의 보기로 합쳐져 홈 칸이 없다 (2026-12-02) */
  assert.equal(ui.get('[data-open="daily"]'), null);
  assert.equal(ui.get('[data-open="goals"]'), null);
  /* 카톡 정리는 북마크 방에 병합돼 홈 칸이 없다 (2026-12-02) */
  assert.equal(ui.get('[data-open="kakao-daily"]'), null);
  assert.ok(ui.get('[data-open="bookmarks"]'));
  assert.ok(ui.get('.mydh-yawn'));
});

test('today plus the next seven days includes day seven but excludes day eight', async t => {
  const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const date = offset => new Date(Date.parse(day + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
  const ui = await screen(t, 'daily', { reportEvents: [
    { id: 'google-day-seven', title: '7일 뒤 일정', start: date(7), end: date(8), allDay: true },
    { id: 'google-day-eight', title: '8일 뒤 일정', start: date(8), end: date(9), allDay: true },
  ] });
  assert.match(ui.get('.mydd-agenda').textContent, /7일 뒤 일정/);
  assert.doesNotMatch(ui.get('.mydd-agenda').textContent, /8일 뒤 일정/);
});

test('daily page saves into existing diary and opens notification controls in one page', async t => {
  const ui = await screen(t, 'daily');
  assert.ok(ui.get('.mydq'));
  assert.ok(ui.get('.mydd-agenda'));
  assert.ok(ui.get('.pl-notifications--compact'));
  assert.equal(ui.get('.pl-notify-report').hidden, true);
  ui.get('textarea').value = '오늘 기록 테스트';
  ui.get('form').dispatchEvent(new ui.window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(JSON.parse(ui.window.localStorage.getItem('karmolab_planner_diary'))[0].text, '오늘 기록 테스트');
});

test('daily agenda uses current local tasks once and includes remote tasks', async t => {
  const task = { id: 'local__fixture', title: '로컬 할 일', column: 'inProgress' };
  const ui = await screen(t, 'daily', { tasks: [task], reportTasks: [{ ...task, status: 'needsAction' }, { id: 'google-task', title: '구글 할 일', status: 'needsAction' }] });
  const text = ui.get('.mydd-agenda').textContent;
  assert.equal(text.split('로컬 할 일').length - 1, 1);
  assert.match(text, /구글 할 일/);
  ui.get('[data-complete]').click();
  assert.equal(JSON.parse(ui.window.localStorage.getItem('karmolab_planner_tasks'))[0].column, 'done');
  ui.get('[data-undo]').click();
  assert.equal(JSON.parse(ui.window.localStorage.getItem('karmolab_planner_tasks'))[0].column, 'inProgress');
});

test('today view heads open the planner views and the compact capture drops explanatory text', async t => {
  const ui = await screen(t, 'daily');
  assert.deepEqual([...ui.root.querySelectorAll('.mydd-section-head')].map(item => item.dataset.open), ['kanban', 'calendar', 'anime']);
  for (const head of ui.root.querySelectorAll('.mydd-section-head')) { assert.ok(head.getAttribute('aria-label'), 'icon-first heads keep an accessible name'); head.click(); }
  assert.deepEqual(ui.opened, ['planner:kanban', 'planner:calendar', 'planner:anime']);
  assert.equal(ui.get('.mydq-open'), null);
  assert.equal(ui.get('.mydq-head'), null);
  assert.equal(ui.get('.mydq-save').textContent, '+');
  assert.equal(ui.get('.mydq-save').getAttribute('aria-label'), '일기에 추가');
  assert.equal(ui.get('textarea').placeholder, '');
  assert.doesNotMatch(ui.get('.mydd-agenda').textContent, /바로 남겨보세요|정해진 약속|확인해요|전체 보기|캘린더 보기/);
});

test('old room names resolve to planner views from one alias table', async t => {
  const ui = await screen(t, 'daily');
  const { resolveRoom, roomUrlName, aliasesToView, ROOM_ALIASES } = ui.window.Look;
  assert.deepEqual({ ...resolveRoom('daily') }, { room: 'planner', to: 'planner/today' });
  assert.deepEqual({ ...resolveRoom('goals') }, { room: 'planner', to: 'planner/goals' });
  assert.equal(resolveRoom('goals/anything').to, 'planner/goals');
  assert.equal(roomUrlName('daily', 'planner'), 'planner/today');
  assert.equal(roomUrlName('goals', 'planner'), 'planner/goals');
  assert.equal(roomUrlName('planner', 'planner'), 'planner');
  assert.equal(roomUrlName('calendar', 'planner'), 'planner');
  assert.equal(aliasesToView('daily'), true);
  assert.equal(aliasesToView('calendar'), false);
  assert.equal(resolveRoom('machines/Mois2').room, 'machines');
  assert.equal(resolveRoom('judge').room, 'bookmarks');
  assert.equal(resolveRoom('me').room, 'today');
  assert.equal(resolveRoom('constructor').room, 'constructor');
  assert.equal(ROOM_ALIASES.daily, 'planner/today');
  assert.equal(ROOM_ALIASES.goals, 'planner/goals');
});

test('old kakao report addresses keep working: room and date survive in the bookmarks address', async t => {
  const ui = await screen(t, 'daily');
  const { resolveRoom, roomUrlName, aliasesToView, isAliasName } = ui.window.Look;
  assert.deepEqual({ ...resolveRoom('kakao-daily') }, { room: 'bookmarks', to: 'bookmarks' });
  assert.deepEqual({ ...resolveRoom('kakao-daily/2026-12-02') }, { room: 'bookmarks', to: 'bookmarks/2026-12-02' });
  assert.deepEqual({ ...resolveRoom('kakao-daily/not-a-date') }, { room: 'bookmarks', to: 'bookmarks' });
  assert.equal(roomUrlName('kakao-daily/2026-12-02', 'bookmarks'), 'bookmarks/2026-12-02');
  assert.equal(roomUrlName('kakao-daily', 'bookmarks'), 'bookmarks');
  assert.equal(aliasesToView('kakao-daily/2026-12-02'), true);
  assert.equal(isAliasName('kakao-daily'), true);
});

test('character, outfit and background choices persist and update the home sprite', async t => {
  const ui = await screen(t, 'appearance');
  ui.get('[data-character="alisa"]').click();
  assert.equal(ui.window.localStorage.getItem('dash.lobby.outfit'), 'alisa-original');
  assert.match(ui.get('.mydl-character').src, /alisa\.webp$/);
  ui.get('[data-background="dusk"]').click();
  assert.equal(ui.window.localStorage.getItem('toolbox_home_bg'), 'dusk');
  assert.equal(ui.window.document.documentElement.dataset.homeBg, 'dusk');
  const image = ui.window.document.createElement('img');
  image.className = 'mydh-yawn'; ui.root.appendChild(image);
  ui.window.Look.applyLobbyLook();
  assert.match(image.src, /alisa\.webp$/);
  ui.get('[data-outfit="none"]').click();
  assert.equal(image.hidden, true);
  ui.window.localStorage.setItem('dash.lobby.outfit', 'not-a-script');
  assert.equal(ui.window.Look.lobbyLook().outfit, 'random');
  assert.throws(() => ui.window.Look.saveLobbyLook('outfit', 'javascript:alert(1)'));
});

test('failed appearance save preserves the previous selection', async t => {
  const ui = await screen(t, 'appearance');
  ui.window.Storage.prototype.setItem = () => { throw new Error('quota'); };
  ui.get('[data-character="alisa"]').click();
  assert.equal(ui.window.Look.lobbyLook().outfit, 'random');
  assert.match(ui.get('.mydl-status').textContent, /저장하지 못했어요/);
});

test('every selectable built-in image exists in the app', async t => {
  const ui = await screen(t, 'appearance');
  assert.equal(ui.window.Look.LOBBY_CHARACTERS.length, 12);
  /* 세계관 셋은 의상 둘 이상, 무릎 구도 (티메토, 마스코트) 는 half */
  for (const character of ui.window.Look.LOBBY_CHARACTERS.slice(0, 3)) assert.ok(character.outfits.length >= 2, character.id);
  for (const character of ui.window.Look.LOBBY_CHARACTERS.slice(3)) assert.ok(character.outfits.every(o => o.half), character.id);
  const files = [...ui.window.Look.LOBBY_BACKGROUNDS.map(item => item.image), ...ui.window.Look.LOBBY_CHARACTERS.flatMap(character => character.outfits.filter(outfit => outfit.image).map(outfit => outfit.image))];
  for (const file of files) assert.ok(existsSync(join(app, file.replace('/apps/karmolab/', ''))), file);
  ui.window.Look.saveLobbyLook('background', 'winter');
  assert.match(ui.window.document.documentElement.style.getPropertyValue('--dash-photo'), /winter-meadow/);
  ui.window.Look.saveLobbyLook('background', 'auto');
  assert.equal(ui.window.document.documentElement.style.getPropertyValue('--dash-photo'), '');
});

test('random is the default and keeps one pick per home sprite until the choice changes', async t => {
  const ui = await screen(t, 'appearance');
  assert.equal(ui.window.Look.lobbyLook().outfit, 'random');
  const home = ui.window.document.createElement('div'); home.className = 'mydh';
  home.innerHTML = '<img class="mydh-yawn"><div class="mydh-plate" hidden><b></b><span></span></div>';
  ui.root.appendChild(home);
  ui.window.Look.applyLobbyLook();
  const image = home.querySelector('.mydh-yawn');
  const first = image.dataset.outfit;
  assert.ok(ui.window.Look.findOutfit(first), first);
  assert.equal(home.querySelector('.mydh-plate').hidden, false);
  assert.equal(home.querySelector('.mydh-plate b').textContent, ui.window.Look.findOutfit(first).character.name);
  assert.equal(image.classList.contains('mydh-yawn--half'), !!ui.window.Look.findOutfit(first).outfit.half);
  for (let i = 0; i < 5; i++) ui.window.Look.applyLobbyLook();
  assert.equal(image.dataset.outfit, first);
  ui.get('[data-outfit="random"]').click();
  assert.equal(ui.window.localStorage.getItem('dash.lobby.outfit'), 'random');
  ui.window.Look.saveLobbyLook('outfit', 'alisa-coat');
  assert.equal(image.dataset.outfit, 'alisa-coat');
  assert.equal(image.classList.contains('mydh-yawn--half'), false);
});

test('memo characters load from the private repo, never from io paths', async t => {
  const ui = await screen(t, 'appearance');
  const memo = ui.window.Look.LOBBY_CHARACTERS.flatMap(c => c.outfits).filter(o => o.memo);
  assert.equal(memo.length, 10);
  for (const o of memo) assert.equal(o.image, undefined, o.id);
  const asked = [];
  ui.window.Look.setLobbyRepo({ readBlob: async path => { asked.push(path); return new ui.window.Blob(['x'], { type: 'image/webp' }); } });
  const home = ui.window.document.createElement('div'); home.className = 'mydh';
  home.innerHTML = '<img class="mydh-yawn"><div class="mydh-plate" hidden><b></b><span></span></div>';
  ui.root.appendChild(home);
  ui.window.Look.saveLobbyLook('outfit', 'caretaker-launcher');
  const image = home.querySelector('.mydh-yawn');
  await new Promise((resolve, reject) => {
    if (image.getAttribute('src') !== null) { resolve(); return; }
    const observer = new ui.window.MutationObserver(() => {
      if (image.getAttribute('src') === null) return;
      clearTimeout(timeout); observer.disconnect(); resolve();
    });
    const timeout = setTimeout(() => { observer.disconnect(); reject(new Error('Private character image did not load')); }, 5000);
    observer.observe(image, { attributes: true, attributeFilter: ['src'] });
  });
  assert.ok(asked.includes('data/dash/lobby/launcher.webp'), asked.join());
  assert.ok(asked.every(p => p.startsWith('data/dash/lobby/')));
  assert.equal(new Set(asked).size, asked.length);
  assert.equal(image.getAttribute('src'), 'data:image/webp;base64,eA==');
  assert.equal(home.querySelector('.mydh-plate b').textContent, '관리인');
});
