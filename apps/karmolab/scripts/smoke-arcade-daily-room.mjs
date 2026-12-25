/**
 * 매일 맞히기를 방에서. 방장이 고른 주제의 이름을 손님이 넣을 수 있나
 *
 * 창 둘을 실제 WebRTC 로 붙임. 신호만 검사용 릴레이 (`lib/nostr-test-relay.mjs`) 라 바깥 망은 안 씀
 * 네 갈래마다 방을 새로 열고, 방장은 명부의 첫 주제가 아닌 것을 고름. 손님은 화면의 입력칸으로만 답함
 * 채점은 방장 창에만 있는 답으로 하고, 방장 창의 판에서 손님 자리를 읽어 확인
 *
 * 마지막 하나는 한국 자정. 방장은 23:59 에 시작하고 손님 시계는 이미 다음 날
 * 표도 그날 바뀐 것으로 내줌. 방장 날의 정답은 새 표에 없어서 손님이 제 날짜의 표를 쓰면 못 넣음
 */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { smokeBase } from './lib/smoke-base.mjs';
import { nostrTestRelay } from './lib/nostr-test-relay.mjs';
import { WAIT } from './lib/waits.mjs';

const MODES = ['속성', '실루엣', '전부대기', '격자판'];
const table = (id) => JSON.parse(readFileSync(new URL(`../data/daily/${id}.json`, import.meta.url), 'utf8'));
/* 명부의 첫 주제는 뺌. 손님 창이 처음부터 그 표를 갖고 있어 틀려도 맞아 보임 */
const [, ...others] = JSON.parse(readFileSync(new URL('../data/daily/index.json', import.meta.url), 'utf8')).topics;

const fails = [];

const server = await smokeBase();
const browser = await chromium.launch();

/** 창 하나. 바깥 서버는 막고 방 신호는 검사용 릴레이로 */
async function open(relay, seat, url, tables) {
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'ko-KR' });
  await relay.attach(context, seat);
  await context.route((u) => !u.href.startsWith(server.base), (r) => r.abort());
  for (const [id, body] of Object.entries(tables)) await context.route(`**/data/daily/${id}.json`, (r) => r.fulfill({ json: body }));
  const page = await context.newPage();
  page.on('pageerror', (e) => fails.push(`창 ${seat} 에서 터짐. ${e.message}`));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForFunction(() => typeof Toolbox !== 'undefined' && !!Toolbox.switchPage, null, { timeout: 30000 });
  return page;
}

/** 그 창의 날짜만 옮김. 타이머와 `performance` 는 그대로 */
const setClock = (page, iso) => page.evaluate((to) => {
  const Real = Date;
  const shift = Real.parse(to) - Real.now();
  window.Date = class extends Real {
    constructor(...args) {
      super(...(args.length ? args : [Real.now() + shift]));
    }
    static now() {
      return Real.now() + shift;
    }
  };
}, iso);

/** 손님이 입력칸에 이름을 넣고 넣기를 누름. 방장의 판에 닿을 때까지 기다림 */
async function answer(host, guest, name) {
  const triesOf = () => host.evaluate(() => window.__arcade.state.lanes[1].tries);
  const before = await triesOf();
  await guest.fill('#acDyIn', name);
  await guest.click('#acDyForm button[type="submit"]');
  await host.waitForFunction((n) => window.__arcade.state.lanes[1].tries > n, before, { timeout: WAIT }).catch(() => {});
  return (await triesOf()) > before;
}

/** 칸마다 아직 안 쓴 이름 하나. 한 이름은 한 칸에만 들어감. 날에 따라 못 채우는 칸은 뺌 */
function fillGrid(cells) {
  const used = [];
  cells.flat().forEach((names, at) => {
    const name = names.find((n) => !used.some((u) => u.name === n));
    if (name) used.push({ at, name });
  });
  return used;
}

async function play(label, topicId, mode, { tables = {}, hostClock, guestClock } = {}) {
  /* 여러 방이 같이 돌아 줄이 섞이므로 방마다 모아 한 번에 적음 */
  const lines = [`[arcade-daily-room] ${label}`];
  const check = (name, cond, detail = '') => {
    lines.push(`  [${cond ? 'O' : 'X'}] ${name}${cond || !detail ? '' : '. ' + detail}`);
    if (!cond) fails.push(`${label}: ${name}`);
  };
  const relay = nostrTestRelay();
  const pages = [];
  try {
    const host = await open(relay, 0, `${server.base}/apps/karmolab/index.html?all=1`, tables);
    pages.push(host);
    await host.evaluate(() => Toolbox.switchPage('arcade', { stay: true }));
    await host.waitForSelector('[data-obj="daily"]', { timeout: 30000 });
    await host.click('[data-obj="daily"]');
    await host.click('[data-host="daily"]');
    const guest = await open(relay, 1, await host.locator('#acUrl').inputValue(), tables);
    pages.push(guest);
    await host.waitForFunction(() => document.querySelectorAll('#acWaitSeats .ac-seat').length >= 2, null, { timeout: 60000 });
    await host.click('#acStart');
    const topic = table(topicId);
    await host.locator('#acDyTopics button', { hasText: topic.title }).click();
    await host.waitForFunction(() => document.querySelector('#acDyMsg').textContent === '', null, { timeout: WAIT });
    await host.locator('#acDyModes button').nth(mode).click();
    /* 시작 직전에 옮김. 그 전에 옮기면 느린 기계에서 방장도 자정을 넘김 */
    if (guestClock) await setClock(guest, guestClock);
    if (hostClock) await setClock(host, hostClock);
    await host.click('#acDyStart');
    await guest.waitForSelector('#acDyPlay', { state: 'visible', timeout: 30000 });
    const s = await host.evaluate(() => window.__arcade.state);
    check('방장이 고른 주제와 갈래가 손님 창에 옴', (await guest.evaluate(() => [window.__arcade.mySeat, window.__arcade.state.topicId, window.__arcade.state.mode].join())) === `1,${topicId},${mode}`);

    const picks = mode === 3 ? fillGrid(s.grid.cells) : (mode === 2 ? s.question.answers : [s.answer.name]).map((name) => ({ name }));
    if (mode < 2) {
      /* 틀린 답 하나 먼저. 그 뒤 정답은 자동완성에서 눌러 넣음 */
      const right = picks[0].name;
      const wrong = topic.items.find((i) => i.name !== right).name;
      check('손님이 넣은 이름이 방장의 판에 닿음', await answer(host, guest, wrong), await guest.locator('#acDyLine').textContent());
      await guest.fill('#acDyIn', right);
      const hit = guest.locator('.ac-dysugb').getByText(right, { exact: true });
      const offered = await hit.waitFor({ timeout: WAIT }).then(() => true, () => false);
      check('자동완성에 정답이 뜸', offered);
      if (offered) await hit.click();
    } else {
      for (const { at, name } of picks) {
        if (mode === 3) await guest.locator('.ac-dycell').nth(at).click();
        if (!(await answer(host, guest, name))) break;
      }
    }
    const right = await host.waitForFunction(([m, n]) => {
      const lane = window.__arcade.state.lanes[1];
      return m < 2 ? lane.won : (m === 2 ? lane.found : lane.grid.flat().filter(Boolean)).length === n;
    }, [mode, picks.length], { timeout: WAIT }).then(() => true, () => false);
    check(`손님이 넣은 답이 다 맞음 (${picks.length}개)`, right && picks.length > 0, `손님 화면: ${await guest.locator('#acDyLine').textContent()}`);
    if (mode !== 2) {
      const numbers = await Promise.all(pages.map(async (p) => (await p.locator('#acDyHead').textContent()).match(/#\d+/)?.[0]));
      check('두 창의 문제 번호가 같음', !!numbers[0] && numbers[0] === numbers[1], numbers.join(', '));
    }
  } catch (e) {
    check('끝까지 돎', false, e.message);
  } finally {
    console.log(lines.join('\n'));
    await Promise.all(pages.map((p) => p.context().close()));
  }
}

const rooms = MODES.map((name, mode) => {
  const { id } = others[mode % others.length];
  return [`${name}, ${id}`, id, mode];
});
/* 30일부터 쓸 표에는 29일 이름이 하나도 없음 */
const old = table(others.at(-1).id);
const next = { ...old, items: old.items.map((i) => ({ ...i, name: `새 ${i.name}` })), held: [{ until: '2026-12-29', table: old }] };
rooms.push(['한국 자정, 손님은 다음 날', old.id, 0, { tables: { [old.id]: next }, hostClock: '2026-12-29T23:59:00+09:00', guestClock: '2026-12-30T00:00:30+09:00' }]);

try {
  /* 방 둘씩. 방마다 릴레이와 창이 따로라 서로 안 섞임 */
  await Promise.all([0, 1].map(async () => {
    for (let room; (room = rooms.shift()); ) await play(...room);
  }));
} finally {
  await browser.close();
  await server.close();
}

if (fails.length) {
  console.log(`[arcade-daily-room] 실패 ${fails.length}건\n${fails.join('\n')}`);
  process.exit(1);
}
console.log('[arcade-daily-room] 통과. 네 갈래와 자정에 손님이 방장의 주제로 답을 맞힘');
