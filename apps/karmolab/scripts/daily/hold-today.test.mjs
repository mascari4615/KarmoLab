/**
 * 매일 맞히기 표가 바뀌어 나가도 그날 (KST) 문제는 그대로인가
 *
 * 배포가 붙이는 앞 표 (`hold-today.mjs`), 그날 표를 고르는 엔진 (`daily-engine.ts`), 화면까지 한 줄로 봄
 * 방의 손님도 방장이 고른 주제의 그날 표를 쓰는가까지. 실제 창 둘은 `smoke-arcade-daily-room.mjs`
 * 표는 실제 표 넷. 작은 가짜 표로는 전부대기와 격자판이 안 섬
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { holdTable } from './hold-today.mjs';
import { withOrder } from './lib-table.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const bundle = async (options) =>
  (await build({ absWorkingDir: root, bundle: true, write: false, logLevel: 'silent', ...options })).outputFiles[0].text;
const load = async (entry) =>
  import('data:text/javascript;base64,' + Buffer.from(await bundle({ entryPoints: [entry], format: 'esm' })).toString('base64'));
const engine = await load('src/widgets/arcade/games/daily-engine.ts');
const { daily } = await load('src/widgets/arcade/games/daily.ts');

const kst = (day, time) => new Date(`${day}T${time}:00+09:00`);
const table = (id) => JSON.parse(readFileSync(join(root, `data/daily/${id}.json`), 'utf8'));
/** 표를 새로 받아 저장한 때 */
const fetched = +kst('2026-12-29', '09:00');
/** 항목 하나가 늘어난 표. 맨 앞에 끼어 뒤가 다 밀림 */
const grown = (t, name = '새 항목') => withOrder({ ...t, items: [{ ...t.items[0], name }, ...t.items] }, t, fetched);
/** 항목 하나가 빠진 표 */
const without = (t, item) => withOrder({ ...t, items: t.items.filter((i) => i !== item) }, t, fetched);
/** 그 시각에 들어온 사람이 받는 문제. 네 갈래 다 */
const puzzles = (topic, at) => ({
  attr: engine.answerOf(topic, at),
  silhouette: engine.answerOf(topic, at, 'silhouette'),
  list: engine.listQuestionOf(topic, at),
  grid: engine.gridPuzzleOf(topic, at)
});

for (const id of ['pokemon', 'bluearchive', 'lol', 'genshin']) {
  test(`${id}: 항목 수가 다른 표가 낮에 나가도 그날 문제는 그대로, 다음 날부터 새 표`, () => {
    const live = table(id);
    const deployed = kst('2026-12-29', '14:00');
    const answer = engine.answerOf(live, deployed);
    /* 하나 늘어남, 오늘 정답이 빠짐, 늘면서 속성 칸도 하나 빠짐 */
    for (const next of [grown(live), without(live, answer), { ...grown(live), fields: live.fields.slice(1) }]) {
      const days = Array.from({ length: 10 }, (_, i) => new Date(+deployed + i * 86400_000));
      assert.ok(days.some((d) => JSON.stringify(puzzles(next, d)) !== JSON.stringify(puzzles(live, d))), '붙잡지 않으면 문제가 달라지는 표여야 잰 것');

      const site = holdTable(next, live, +deployed);
      for (const time of ['00:00', '14:00', '23:59']) {
        const at = kst('2026-12-29', time);
        assert.deepEqual(puzzles(site, at), puzzles(live, at), time);
      }
      assert.ok(engine.findItem(engine.topicOn(site, deployed).items, answer.name), '새 표에서 빠진 정답도 그날은 찾아짐');
      const tomorrow = kst('2026-12-30', '00:00');
      assert.deepEqual(puzzles(site, tomorrow), puzzles(next, tomorrow));
    }
  });
}

test('새 항목은 배포한 날에는 후보가 아니고 다음 날부터 한 주기 안에 정답으로 나옴', () => {
  const live = table('genshin');
  const site = holdTable(grown(live), live, +kst('2026-12-29', '14:00'));
  const has = (at) => engine.topicOn(site, at).items.some((i) => i.name === '새 항목');
  assert.equal(has(kst('2026-12-29', '23:59')), false);
  assert.equal(has(kst('2026-12-30', '00:00')), true);
  /* 순열이라 온전한 주기 하나에는 모든 항목이 한 번씩. 두 주기 길이를 보면 그 하나가 반드시 들어감 */
  const later = Array.from({ length: site.items.length * 2 }, (_, i) => new Date(+kst('2026-12-30', '12:00') + i * 86400_000));
  assert.ok(later.some((d) => engine.answerOf(site, d).name === '새 항목'));
});

/* [배포들, 마지막 표를 쓰는 첫날]. 배포 = [표를 붙인 시각, 사이트에 나간 시각, 저장소의 표]. A 가 나가 있던 표 */
const A = table('genshin');
const B = grown(A);
const C = grown(B, '더 새 항목');
const at = (text) => kst(...`2026-12-${text}`.split(' '));
const timelines = {
  '낮에 한 번': [[['29 14:00', '29 14:01', B]], '30'],
  '밤 11시 반': [[['29 23:30', '29 23:31', B]], '30'],
  '같은 날 표 그대로 또 배포': [[['29 14:00', '29 14:01', B], ['29 18:00', '29 18:01', B]], '30'],
  '같은 날 표가 또 바뀜': [[['29 14:00', '29 14:01', B], ['29 18:00', '29 18:01', C]], '30'],
  '같은 날 되돌림': [[['29 14:00', '29 14:01', B], ['29 18:00', '29 18:01', A]], '29'],
  '자정에 걸친 배포': [[['29 23:58', '30 00:05', B]], '31'],
  '낮에 바뀌고 자정에 걸쳐 또 바뀜': [[['29 14:00', '29 14:01', B], ['29 23:58', '30 00:05', C]], '31'],
  '자정 직전 배포 뒤 다음 날 낮에 또 바뀜': [[['29 23:55', '29 23:56', B], ['30 14:00', '30 14:01', C]], '31'],
  '이틀 이어 바뀜': [[['29 14:00', '29 14:01', B], ['30 14:00', '30 14:01', C]], '31']
};
for (const [name, [deploys, first]] of Object.entries(timelines)) {
  test(`하루에 정답은 하나: ${name}`, () => {
    let site = A;
    const versions = deploys.map(([made, out, next]) => [at(out), (site = holdTable(next, site, +at(made)))]);
    const last = deploys.at(-1)[2];
    const seen = {};
    for (let now = at('29 00:00'); now < at('31 23:59'); now = new Date(+now + 30 * 60_000)) {
      const file = versions.findLast(([out]) => out <= now)?.[1] ?? A;
      const got = puzzles(file, now);
      const day = engine.kstDayKey(now);
      seen[day] ??= got;
      assert.deepEqual(got, seen[day], now.toISOString());
      assert.equal(engine.topicOn(file, now).items === last.items, day >= `2026-12-${first}`, `${now.toISOString()} 마지막 표인가`);
    }
    /* 붙잡은 표가 눌러앉지 않음. 다음 배포에서 파일도 저장소 표 그대로로 돌아옴 */
    assert.equal(holdTable(last, site, +at('31 12:00')), last);
  });
}

test('문제에 영향 없는 변화는 붙잡지 않음', () => {
  const next = { ...A, fetchedAt: '2027-01-01' };
  assert.equal(holdTable(next, A, Date.now()), next);
});

test('항목이 그대로고 정답 순서만 바뀌어도 그날은 앞 표', () => {
  const now = kst('2026-12-29', '14:00');
  const [first, ...rest] = A.order.attr;
  const site = holdTable({ ...A, order: { ...A.order, attr: [...rest, first] } }, A, +now);
  assert.deepEqual(puzzles(site, now), puzzles(A, now));
  assert.notEqual(engine.answerOf(site, kst('2026-12-30', '00:00')).name, engine.answerOf(A, kst('2026-12-30', '00:00')).name);
});

test('고르는 식은 예전 그대로. 바뀌면 그 배포가 나가는 날 정답이 바뀜', () => {
  const day = engine.kstDayNumber(kst('2026-12-25', '12:00'));
  /* 앞 표를 붙이기 전 엔진 (2026-12-24) 으로 계산해 둔 자리. [속성, 실루엣, 전부대기] */
  const want = { pokemon: [1025, 624, 504, 556], bluearchive: [283, 266, 129, 119], lol: [173, 158, 41, 66], genshin: [124, 95, 8, 107] };
  for (const [id, [count, ...picks]] of Object.entries(want)) {
    assert.deepEqual(['', 'silhouette', 'list'].map((salt) => engine.dailyIndex(id, day, count, salt)), picks, id);
  }
});

test('배포가 부르는 명령: 바뀐 표에만 앞 표를 붙이고, 틀어진 표는 경고만 남김', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'daily-hold-'));
  const live = { 'genshin.json': A, 'lol.json': table('lol'), 'odd.json': { ...A, held: 'x' }, 'torn.json': A };
  /* 원신은 처음 한 번만, cut 은 끝까지 끊김 */
  let cuts = 1;
  const server = createServer((req, res) => {
    const name = req.url.replace('/daily/', '');
    if (name === 'cut.json' || (name === 'genshin.json' && cuts-- > 0)) return req.socket.destroy();
    const file = live[name];
    res.writeHead(file ? 200 : 404).end(file ? JSON.stringify(file) : '<html></html>');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => {
    server.close();
    rmSync(dir, { recursive: true });
  });
  const put = (files) => Object.entries(files).forEach(([f, j]) => writeFileSync(join(dir, f), `${JSON.stringify(j)}\n`));
  const read = (f) => readFileSync(join(dir, f), 'utf8');
  const run = async (url) => (await promisify(execFile)(process.execPath, ['scripts/daily/hold-today.mjs', dir, url], { cwd: root })).stdout;
  const base = `http://127.0.0.1:${server.address().port}`;

  put({ 'genshin.json': B, 'lol.json': live['lol.json'], 'brandnew.json': B, 'cut.json': B, 'odd.json': B, 'index.json': { topics: [] } });
  writeFileSync(join(dir, 'torn.json'), '{');
  const same = ['lol.json', 'brandnew.json', 'cut.json', 'odd.json', 'torn.json', 'index.json'].map((f) => [f, read(f)]);
  assert.deepEqual((await run(`${base}/daily`)).match(/^::warning::\S+/gm).sort(), ['cut', 'odd', 'torn'].map((f) => `::warning::${f}.json:`));
  const site = JSON.parse(read('genshin.json'));
  const now = new Date();
  assert.deepEqual(puzzles(site, now), puzzles(A, now));
  assert.deepEqual(site.items, B.items);
  for (const [f, before] of same) assert.equal(read(f), before, f);

  rmSync(join(dir, 'torn.json'));
  assert.match(await run(`${base}/moved`), /^::warning::.*하나도 못 찾음/m);
});

test('배포 워크플로가 나갈 폴더를 지은 뒤, 올리기 전에 이 명령을 부름', () => {
  const steps = readFileSync(join(root, '../../.github/workflows/deploy-arcade.yml'), 'utf8');
  const found = ['npm run build:arcade', 'run: node scripts/daily/hold-today.mjs', 'wrangler@4 deploy'].map((s) => steps.indexOf(s));
  assert.ok(found[0] > 0);
  assert.deepEqual(found, [...found].sort((a, b) => a - b));
  /* 견줄 주소가 실제로 올리는 그 사이트인가 */
  assert.match(steps, /hold-today\.mjs \.\.\/arcade\/dist\/apps\/karmolab\/data\/daily https:\/\/arcade\.mascari4615\.com\/apps\/karmolab\/data\/daily\n/);
  assert.match(readFileSync(join(root, '../arcade/wrangler.toml'), 'utf8'), /directory = "\.\/dist"/);
  assert.match(readFileSync(join(root, '../arcade/wrangler.toml'), 'utf8'), /pattern = "arcade\.mascari4615\.com"/);
});

/** 브라우저 흉내. 시계는 `clock.now` */
const browser = (t, clock) => {
  const { window } = new JSDOM('<main id="view"></main>', { url: 'http://localhost/', runScripts: 'outside-only' });
  t.after(() => window.close());
  window.Date = class extends Date {
    constructor(...args) {
      super(...(args.length ? args : [+clock.now]));
    }
  };
  return window;
};
const view = bundle({ stdin: { resolveDir: root, contents: "export { dailyView } from './src/widgets/arcade/games/daily-view'" }, format: 'iife', globalName: 'daily' });
/** 첫 화면을 띄움. `serve(id)` 가 표를 내줌 */
async function openView(t, clock, tables, serve) {
  const window = browser(t, clock);
  window.__KARMO_LOCALE = 'ko';
  window.__KARMO_I18N = { ko: { arcade: JSON.parse(readFileSync(join(root, 'i18n/ko/arcade.json'), 'utf8')) } };
  const topics = tables.map(({ id, title }) => ({ id, title, emoji: '', items: 1 }));
  window.fetch = async (url) => ({ ok: true, json: async () => (url.endsWith('index.json') ? { topics } : serve(url.match(/(\w+)\.json$/)[1])) });
  window.eval(await view);
  const acts = [];
  const el = window.document.getElementById('view');
  const render = window.daily.dailyView.mount(el, (a) => acts.push(a));
  const settle = () => new Promise((done) => setTimeout(done, 20));
  await settle();
  /** 입력칸에 이름을 넣고 넣기 */
  const type = (name) => {
    el.querySelector('#acDyIn').value = name;
    el.querySelector('#acDyForm').dispatchEvent(new window.Event('submit', { cancelable: true }));
    return settle();
  };
  return { window, el, acts, render, settle, type, start: () => (el.querySelector('#acDyStart').click(), settle()) };
}

const seats = [{ name: '방장' }, { name: '손님' }];
const ctx = { seats, now: 0 };
/** 방장이 낸 수들로 만든 판. [방장이 보는 것, 손님에게 가는 것]. 뒤쪽은 손님 자리의 수 */
function play(first, ...guest) {
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const state = guest.reduce((s, a) => daily.reduce(s, copy(a), 1, ctx), daily.reduce(daily.init(ctx), copy(first), 0, ctx));
  return [state, copy(daily.redact(state, 1))].map((s) => ({ state: s, seats }));
}

test('화면: 그날 표로 문제를 내고 이름도 거기서 찾음. 켜 둔 채 날이 바뀌면 표를 다시 받음', async (t) => {
  const clock = { now: kst('2026-12-29', '14:00') };
  /* 오늘 정답이 새 표에서 빠진 경우가 제일 나쁨. 새 표에서 이름을 찾으면 아무도 못 맞힘 */
  const answer = engine.answerOf(A, clock.now);
  let served = holdTable(without(A, answer), A, +clock.now);
  const day = await openView(t, clock, [A], () => served);
  await day.start();
  assert.deepEqual(JSON.parse(JSON.stringify(day.acts.at(-1).answer)), answer);
  /* 판이 시작돼야 이름을 넣을 수 있음 */
  const [host] = play(day.acts.at(-1));
  day.render(host, 0, 0);
  await day.type(answer.name);
  assert.equal(day.acts.at(-1).item?.name, answer.name);

  served = A;
  const night = await openView(t, clock, [A], () => served);
  const fresh = { ...B, items: B.items.map((i) => ({ ...i, fresh: 1 })) };
  served = holdTable(fresh, A, +clock.now);
  clock.now = kst('2026-12-30', '00:10');
  await night.start();
  assert.equal(night.acts.at(-1).answer.fresh, 1);
  assert.equal(night.acts.at(-1).answer.name, engine.answerOf(fresh, clock.now).name);
});

test('화면: 표를 받는 동안 다른 주제를 고르면 고른 주제로 시작함', async (t) => {
  const lol = table('lol');
  let arrive;
  const slow = new Promise((done) => (arrive = () => done(A)));
  const page = await openView(t, { now: kst('2026-12-29', '14:00') }, [A, lol], (id) => (id === A.id ? slow : lol));
  page.el.querySelectorAll('#acDyTopics button')[1].click();
  await page.settle();
  arrive();
  await page.settle();
  await page.start();
  assert.equal(page.acts.at(-1).topicId, lol.id);
});

for (const [mode, name] of ['속성', '실루엣', '전부대기', '격자판'].entries()) {
  test(`방: 방장이 첫 주제가 아닌 것을 골라도 손님이 이름을 넣어 맞힘 (${name})`, async (t) => {
    const clock = { now: kst('2026-12-29', '14:00') };
    const tables = [table('pokemon'), table('genshin')];
    const serve = (id) => tables.find((x) => x.id === id);
    const host = await openView(t, clock, tables, serve);
    host.el.querySelectorAll('#acDyTopics button')[1].click();
    await host.settle();
    host.el.querySelectorAll('#acDyModes button')[mode].click();
    await host.start();
    const first = host.acts.at(-1);
    assert.deepEqual([first.topicId, first.mode], ['genshin', mode]);

    const guest = await openView(t, clock, tables, serve);
    guest.render(play(first)[1], 1, 0);
    await guest.settle();
    const answer = first.answer?.name ?? first.question?.answers[0] ?? first.grid.cells[0][0][0];
    await guest.type(answer);
    assert.equal(guest.acts.length, 1, guest.el.querySelector('#acDyLine').textContent);
    const lane = play(first, guest.acts[0])[0].state.lanes[1];
    assert.ok([lane.won, lane.won, lane.found[0] === answer, lane.grid[0][0] === answer][mode], '방장의 판에서 맞은 답');
  });
}

test('방: 자정에 걸치면 손님도 방장이 시작한 날의 표와 문제 번호를 씀', async (t) => {
  const late = kst('2026-12-29', '23:59');
  const answer = engine.answerOf(A, late);
  /* 29일 정답이 새 표에는 없음. 손님이 제 날짜 (30일) 의 표를 쓰면 못 찾음 */
  const site = holdTable(without(A, answer), A, +kst('2026-12-29', '14:00'));
  const host = await openView(t, { now: late }, [A], () => site);
  await host.start();
  const [mine, sent] = play(host.acts.at(-1));
  assert.equal(mine.state.day, '2026-12-29');
  const guest = await openView(t, { now: kst('2026-12-30', '00:01') }, [A], () => site);
  host.render(mine, 0, 0);
  guest.render(sent, 1, 0);
  await guest.settle();
  assert.equal(guest.el.querySelector('#acDyHead').textContent, host.el.querySelector('#acDyHead').textContent);
  await guest.type(answer.name);
  assert.equal(guest.acts.at(-1)?.item.name, answer.name);

  /* 옛 판의 방장은 날짜를 안 보냄. 그때는 손님의 오늘 */
  const { day, ...old } = sent.state;
  const other = await openView(t, { now: late }, [A], () => site);
  other.render({ ...sent, state: old }, 1, 0);
  await other.settle();
  await other.type(answer.name);
  assert.equal(other.acts.at(-1)?.item.name, answer.name);
});

test('방: 손님이 표를 못 받으면 알리고, 다시 넣으면 다시 받음', async (t) => {
  const clock = { now: kst('2026-12-29', '14:00') };
  const lol = table('lol');
  const host = await openView(t, clock, [lol], () => lol);
  await host.start();
  const [, sent] = play(host.acts.at(-1));
  let asked = 0;
  let down = true;
  const guest = await openView(t, clock, [A, lol], (id) => {
    if (id !== 'lol') return A;
    asked += 1;
    if (down) throw new Error('끊김');
    return lol;
  });
  for (let frame = 0; frame < 5; frame += 1) guest.render(sent, 1, 0);
  await guest.settle();
  guest.render(sent, 1, 0);
  assert.equal(asked, 1, '화면을 그릴 때마다 다시 받지 않음');
  const line = () => guest.el.querySelector('#acDyLine').textContent;
  assert.match(line(), /표를 못 받았습니다/);
  const name = lol.items[0].name;
  await guest.type(name);
  assert.match(line(), /표를 못 받았습니다/);
  assert.equal(guest.acts.length, 0);
  down = false;
  await guest.type(name);
  assert.equal(line(), '');
  await guest.type(name);
  assert.equal(guest.acts.at(-1)?.item.name, name);
});

test('방: 표가 늦게 와도 답이 두 번 가거나 다른 칸, 다른 판에 안 들어감', async (t) => {
  const clock = { now: kst('2026-12-29', '14:00') };
  const lol = table('lol');
  const host = await openView(t, clock, [A, lol], (id) => (id === 'lol' ? lol : A));
  host.el.querySelectorAll('#acDyModes button')[3].click();
  await host.start();
  const first = host.acts.at(-1);
  let arrive;
  let slow = new Promise((done) => (arrive = done));
  const guest = await openView(t, clock, [table('pokemon'), A, lol], (id) => (id === 'pokemon' ? table(id) : slow));
  const line = () => guest.el.querySelector('#acDyLine').textContent;
  guest.render(play(first)[1], 1, 0);
  const answer = first.grid.cells[0][0][0];
  await guest.type(answer);
  await guest.type(answer);
  assert.match(line(), /표를 받는 중/);
  guest.el.querySelectorAll('.ac-dycell')[4].click();
  arrive(A);
  await guest.settle();
  assert.equal(guest.acts.length, 0);
  assert.ok(guest.el.querySelector('.ac-dysugb'), '그동안 친 글자의 자동완성');
  await guest.type(answer);
  assert.deepEqual(guest.acts.map(({ row, col, name }) => [row, col, name]), [[1, 1, answer]]);
  assert.equal(guest.el.querySelector('.ac-dysugb'), null);

  /* 같은 화면으로 다음 판. 방장이 다른 주제를 고름 */
  host.el.querySelectorAll('#acDyTopics button')[1].click();
  host.el.querySelectorAll('#acDyModes button')[0].click();
  await host.settle();
  await host.start();
  const second = host.acts.at(-1);
  assert.equal(second.topicId, lol.id);
  slow = lol;
  guest.render({ state: daily.init(ctx), seats }, 1, 0);
  guest.render(play(second)[1], 1, 0);
  await guest.settle();
  await guest.type(second.answer.name);
  assert.equal(guest.acts.at(-1).item?.name, second.answer.name);

  /* 받는 중에 방장이 다른 게임으로 갈아탐. 화면 자리는 같고 안이 바뀜 */
  slow = new Promise((done) => (arrive = done));
  guest.render({ state: daily.init(ctx), seats }, 1, 0);
  guest.render(play(first)[1], 1, 0);
  guest.el.innerHTML = '<p>다른 게임</p>';
  arrive(A);
  await guest.settle();
});

test('다시 온 사람도 이 판의 게임 코드를 받음. 옛 코드는 앞 표를 모름', async (t) => {
  /* 주소가 그대로면 서비스 워커가 지난번에 받아 둔 것을 먼저 내줌 (`sw.ts`). 규칙과 입체 화면이 같은 판이어야 함 */
  const window = browser(t, { now: new Date() });
  window.eval(await bundle({ stdin: { resolveDir: root, contents: "export * from './src/widgets/arcade/loader'" }, format: 'iife', globalName: 'loader', define: { __KARMOLAB_BUILD__: '"판1"' } }));
  void window.loader.ensureGame('daily');
  void window.loader.ensureView3d('gomoku');
  const asked = [...window.document.querySelectorAll('script')].map((el) => el.getAttribute('src'));
  const tag = `?v=${encodeURIComponent('판1')}`;
  assert.deepEqual(asked, [`/apps/karmolab/arcade/games/daily.js${tag}`, `/apps/karmolab/arcade/games3d/gomoku.js${tag}`]);
});
