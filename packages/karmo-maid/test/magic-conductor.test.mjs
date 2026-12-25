import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Book, Conductor } from '../dist/index.js';

const GOOD = 'spell({ draw() {} });';
const draft = (o = {}) => ({ name: '눈이 쌓이는 마법', chant: '…차갑게.', after: '치우는 건 네가 해.', code: GOOD, ...o });
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const until = async (when, what) => {
  for (let i = 0; i < 200; i += 1) {
    if (when()) return;
    await tick();
  }
  assert.fail(`기다려도 안 왔다: ${what}`);
};

/** 가짜 붓과 가짜 화면. drafts 는 짓고 고칠 때마다 하나씩, tries 는 연습할 때마다 하나씩 나감 */
function setup({ drafts = [draft()], tries = [], stages = 1, ...o } = {}) {
  const log = { signals: [], said: [], orders: [], mends: [], closed: 0 };
  const book = new Book({ folder: mkdtempSync(join(tmpdir(), 'magic-')) });
  const queue = [...drafts];
  const next = async (hooks) => {
    const d = queue.length > 1 ? queue.shift() : queue[0];
    await tick();
    if (d instanceof Error) throw d;
    hooks?.head?.({ name: d.name, chant: d.chant, after: d.after });
    hooks?.ink?.(d.code);
    return d;
  };
  const pen = {
    model: 'fake', warm() {},
    write(order, hooks) {
      log.orders.push(order);
      return { draft: next(hooks), mend: (slip, more) => { log.mends.push(slip); return next(more); }, close: () => { log.closed += 1; } };
    },
  };
  const conductor = new Conductor({
    book, pen, stages: () => stages, afterMs: 15, callName: () => '욘',
    say: (text) => log.said.push(text),
    signal: (s) => {
      log.signals.push(s);
      if (s.at !== 'try' || o.silentPage) return;
      const result = tries.length > 0 ? tries.shift() : { ok: true, picture: Buffer.from('RIFF0000WEBP') };
      setTimeout(() => conductor.tried(s.job, s.round, result), 1);
    },
    ...o,
  });
  return { conductor, book, log, at: (kind) => log.signals.filter((s) => s.at === kind), kinds: () => log.signals.map((s) => s.at) };
}

test('말하면 짓고, 연습하고, 책에 적고, 걸고, 걸린 뒤에 뒷말을 한다', async () => {
  const { conductor, book, log, at, kinds } = setup();
  assert.notEqual(conductor.hear('눈 내리는 마법 걸어줘'), null);
  assert.deepEqual(log.said, [], '첫 대꾸는 돌려준 말로 나가고, 영창은 지은 뒤에');
  await until(() => log.said.length === 2, '뒷말');
  assert.deepEqual(kinds(), ['begin', 'head', 'ink', 'try', 'book', 'cast']);
  assert.deepEqual(log.said, ['…차갑게.', '치우는 건 네가 해.']);
  assert.equal(at('cast')[0].page.code, GOOD);
  assert.equal(book.list()[0].wish, '눈 내리는 마법');
  assert.equal(book.list()[0].casts, 1);
  assert.match(conductor.note(), /화면에 네가 건 마법이 떠 있다: "눈이 쌓이는 마법"/);
  assert.equal(log.closed, 1, '지은 자리는 닫는다');
});

test('마법 얘기가 아니면 두뇌에 넘긴다', () => {
  const { conductor, kinds } = setup();
  assert.equal(conductor.hear('안녕'), null);
  assert.equal(conductor.hear('그만해'), null);
  assert.deepEqual(kinds(), []);
});

test('같은 소원은 다시 안 짓고 바로 건다. 새로 해 달라면 짓는다', async () => {
  const { conductor, log, at } = setup();
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('cast').length === 1, '첫 마법');
  assert.equal(conductor.hear('눈이 내리는 마법 보여줘'), '…차갑게.', '전에 한 영창을 그대로');
  assert.equal(at('cast').length, 2);
  assert.equal(log.orders.length, 1);
  conductor.hear('새로운 눈 내리는 마법 걸어줘');
  await until(() => at('cast').length === 3, '새 마법');
  assert.equal(log.orders[1].wish, '눈 내리는 마법');
});

test('연습에서 깨지면 까닭을 들고 고친다', async () => {
  const { conductor, log, at, kinds } = setup({
    drafts: [draft({ code: 'const = ;' }), draft({ code: 'spell({ draw() { x(); } });' }), draft()],
    tries: [{ ok: false, where: '그리기', message: 'x is not defined', stack: '마법 1줄' }],
  });
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('cast').length === 1, '고친 뒤 걸기');
  assert.deepEqual(log.mends.map((m) => m.where), ['읽기', '그리기']);
  assert.equal(log.mends[1].message, 'x is not defined');
  assert.deepEqual(kinds().filter((k) => k !== 'ink'), ['begin', 'head', 'slip', 'try', 'slip', 'try', 'book', 'cast']);
  assert.equal(log.said.filter((s) => s === '…차갑게.').length, 1, '영창은 한 번만');
});

test('두 번 고쳐도 안 되면 안 됐다고 말하고 책에 안 적는다', async () => {
  const bad = { ok: false, where: '그리기', message: '또 틀림' };
  const { conductor, book, log, at } = setup({ tries: [bad, bad, bad, bad] });
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('fail').length === 1, '포기');
  assert.match(at('fail')[0].why, /또 틀림/);
  assert.equal(at('try').length, 3);
  assert.equal(at('cast').length, 0);
  assert.equal(book.list().length, 0);
  assert.equal(log.said.length, 2, '영창과, 안 됐다는 말');
  assert.equal(conductor.busy, false);
});

test('두뇌가 막히면 까닭이 화면에 뜬다', async () => {
  const { conductor, at, log } = setup({ drafts: [new Error('한도에 걸렸다')] });
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('fail').length === 1, '실패');
  assert.equal(at('fail')[0].why, '한도에 걸렸다');
  assert.equal(log.said.length, 1);
  assert.equal(conductor.busy, false);
});

test('화면이 대답을 안 하면 코드를 고치지 않고 그만둔다', async () => {
  const { conductor, at, log } = setup({ silentPage: true, tryMs: 20 });
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('fail').length === 1, '실패');
  assert.equal(log.mends.length, 0);
});

test('걸 화면이 없으면 짓지 않는다', () => {
  const { conductor, log, kinds } = setup({ stages: 0 });
  assert.match(conductor.hear('눈 내리는 마법 걸어줘'), /화면/);
  assert.equal(conductor.wish('눈').ok, false);
  assert.deepEqual([log.orders.length, kinds().length], [0, 0]);
});

test('그만하라면 적던 것도 걸린 것도 거둔다. 거둘 게 없으면 두뇌가 받는다', async () => {
  const { conductor, at } = setup();
  assert.equal(conductor.hear('마법 그만'), null);
  conductor.hear('눈 내리는 마법 걸어줘');
  assert.notEqual(conductor.hear('마법 그만'), null);
  await tick(40);
  assert.equal(at('cast').length, 0);
  assert.equal(at('fail')[0].why, '', '스스로 그만둔 것은 실패로 안 보인다');
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('cast').length === 1, '다시 걸기');
  assert.notEqual(conductor.hear('이제 그만'), null, '걸려 있는 동안은 짧은 말로도');
});

test('짓는 동안 온 소원은 온 차례로 다 짓는다. 못 받으면 못 받는다고 한다', async () => {
  const { conductor, log, at } = setup();
  conductor.hear('눈 내리는 마법 걸어줘');
  for (const what of ['비 오는', '별 뜨는', '꽃 피는']) assert.equal(conductor.hear(`${what} 마법 걸어줘`), '…하나씩. 이거 다음에.');
  assert.equal(conductor.hear('배 뜨는 마법 걸어줘'), '…잠깐. 적던 것부터.');
  await until(() => at('cast').length === 4, '넷째까지');
  await tick(40);
  assert.deepEqual(log.orders.map((o) => o.wish), ['눈 내리는 마법', '비 오는 마법', '별 뜨는 마법', '꽃 피는 마법']);
});

test('짓는 중에 고쳐 달라고 하면 짓고 있는 그것을 고친다. 전에 건 것이 아니라', async () => {
  const { conductor, book, log, at } = setup({ drafts: [draft({ name: '비 마법' }), draft({ name: '눈 마법' }), draft({ name: '눈 마법' })] });
  conductor.hear('비 오는 마법 걸어줘');
  await until(() => at('cast').length === 1, '비');
  conductor.hear('눈 내리는 마법 걸어줘');
  conductor.hear('더 크게 해줘');
  await until(() => at('cast').length === 3, '눈을 짓고 고치기까지');
  assert.equal(log.orders[2].base.id, '눈 마법');
  assert.equal(log.orders[2].how, '더 크게 해줘');
  assert.deepEqual(book.list().map((p) => p.id).sort(), ['눈 마법', '비 마법']);
});

test('고칠 것을 못 지었으면 고치기도 그만둔다', async () => {
  const { conductor, log } = setup({ drafts: [new Error('끊겼다')] });
  conductor.hear('눈 내리는 마법 걸어줘');
  conductor.hear('더 크게 해줘');
  await until(() => log.said.length === 1, '못 지었다는 말');
  await tick(30);
  assert.equal(log.orders.length, 1);
  assert.equal(conductor.busy, false);
});

test('건 지 오래되면 "더 크게" 는 마법 얘기가 아니다. "그만" 과 마법이라고 말한 것은 통한다', async () => {
  let now = 1000;
  const { conductor, at } = setup({ now: () => now });
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('cast').length === 1, '첫 마법');
  now += 10 * 60_000;
  assert.equal(conductor.hear('더 크게 해줘'), null);
  assert.equal(conductor.hear('조금 더 하다 잘게'), null);
  assert.notEqual(conductor.hear('마법 더 크게 해줘'), null, '아직 걸려 있음');
  await until(() => at('cast').length === 2, '고친 것');
  assert.equal(conductor.hear('그만'), '…응, 거둘게.');
  now += 60 * 60_000;
  assert.equal(conductor.hear('마법 좀 고쳐줘'), null, '끝난 지 한 시간 된 것은 안 고침');
});

test('거두라고 한 것이 스러지다 멎어도 고쳐서 다시 걸지 않는다', async () => {
  const { conductor, log, at } = setup();
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('cast').length === 1, '첫 마법');
  const { page } = at('cast')[0];
  conductor.hear('마법 그만');
  conductor.ended(page.id, 'broke', { where: 'draw', message: 'x' }, page.cast);
  await tick(30);
  assert.equal(log.orders.length, 1);
});

test('같은 장을 다시 걸면 옛것이 끝났다는 소식에 새것까지 끝난 것으로 치지 않는다', async () => {
  const { conductor, at } = setup();
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('cast').length === 1, '첫 마법');
  const { page } = at('cast')[0];
  conductor.cast(page.id);
  conductor.ended(page.id, 'stopped', null, page.cast);
  assert.match(conductor.note(), /떠 있다/);
  conductor.ended(page.id, 'done', null, at('cast')[1].page.cast);
  assert.match(conductor.note(), /조금 전까지/);
});

test('연습을 보내는 순간 화면이 새로 열렸으면 다시 보낸다', async () => {
  const { conductor, at } = setup({ silentPage: true });
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('try').length === 1, '첫 연습');
  conductor.stagesCame();
  assert.equal(at('try').length, 2);
  const { job, round } = at('try')[1];
  assert.equal(conductor.tried(job, round, { ok: true }), true);
  await until(() => at('cast').length === 1, '걸기');
});

test('방금 건 것을 고치면 그 장이 바뀌고 영창은 다시 안 한다', async () => {
  const { conductor, book, log, at } = setup({ drafts: [draft(), draft({ code: 'spell({ seconds: 9, draw() {} });' })] });
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('cast').length === 1, '첫 마법');
  conductor.hear('더 크게 해줘');
  await until(() => at('cast').length === 2, '고친 마법');
  assert.equal(log.orders[1].how, '더 크게 해줘');
  assert.equal(log.orders[1].base.code, GOOD);
  assert.equal(book.list().length, 1);
  assert.match(book.list()[0].code, /seconds: 9/);
  assert.equal(log.said.filter((s) => s === '…차갑게.').length, 1);
});

test('걸어 둔 것이 멈추면 한 번은 고쳐서 다시 건다', async () => {
  const { conductor, log, at } = setup();
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('cast').length === 1, '첫 마법');
  const { id } = at('cast')[0].page;
  conductor.ended(id, 'broke', { where: '그리기', message: '멈췄다', stack: '마법 7줄' });
  await until(() => at('cast').length === 2, '고쳐서 다시');
  assert.match(log.orders[1].how, /멈췄다\n마법 7줄/);
  conductor.ended(id, 'broke', { where: '그리기', message: '또 멈췄다' });
  await tick(40);
  assert.equal(at('cast').length, 2, '같은 장을 끝없이 고치지 않는다');
});

test('혼자 짓는 것은 조용하고, 사람 소원이 오면 물러난다', async () => {
  const { conductor, book, log, at, kinds } = setup();
  const page = await conductor.gift(['요즘 얘기: 고양이']);
  assert.equal(page.from, 'gift');
  assert.equal(at('try')[0].quiet, true);
  assert.deepEqual(kinds(), ['try', 'book'], '화면에 티를 안 낸다');
  assert.deepEqual(log.said, []);
  assert.ok(log.orders[0].notes.includes('요즘 얘기: 고양이'));
  const later = conductor.gift();
  conductor.hear('비 오는 마법 걸어줘');
  assert.equal(await later, null);
  await until(() => at('cast').length === 1, '사람 소원');
  assert.equal(book.list().length, 2);
});

test('다시 걸어 달라면 마지막 것, 이름을 대면 그것', async () => {
  const { conductor, at } = setup({ drafts: [draft(), draft({ name: '비가 새는 마법', chant: '똑.' })] });
  conductor.hear('눈 내리는 마법 걸어줘');
  await until(() => at('cast').length === 1, '눈');
  conductor.hear('비 새는 마법 걸어줘');
  await until(() => at('cast').length === 2, '비');
  conductor.hear('아까 마법 다시 걸어줘');
  assert.equal(at('cast')[2].page.name, '비가 새는 마법');
  assert.equal(conductor.hear('눈 마법 다시 보여줘'), '…차갑게.');
  assert.equal(at('cast')[3].page.name, '눈이 쌓이는 마법');
});

test('서버가 새로 켜졌으면 화면이 알려 준 것을 이어받고, 짓던 일은 없다고 한다', async () => {
  const { conductor, book, at } = setup();
  book.add({ name: '부엉이 마법', wish: '', chant: '', after: '', code: GOOD, from: 'her', took: 1 }, null);
  assert.equal(conductor.here([{ id: '부엉이 마법', cast: 7 }, { id: '없는 것', cast: 8 }]), null);
  assert.match(conductor.note(), /부엉이 마법/);
  assert.notEqual(conductor.hear('그만'), null, '이어받은 것도 거둘 수 있다');
  conductor.hear('눈 내리는 마법 걸어줘');
  assert.equal(conductor.here([]), at('begin')[0].job);
});
