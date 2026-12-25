// 전체 한 번 돌리기. 지어낸 게임 폴더로: 멀쩡함, 접속 실패, 손 입력 오타, 손으로만 적는 게임
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { run, games } from '../run.mjs';
const NOW = Date.parse('2027-01-10T20:00+09:00'),
  base = `name: '가', short: '가', tone: 'blue', home: 'https://a.example', basis: '표'`,
  item = `{ id: 'a', kind: 'event', names: ['이름 a'], start: '2027-01-12', end: '2027-01-20' }`,
  reads = `export default { ${base}, read: async () => ({ items: [${item}] }) };`;
const world = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirae-'));
  for (const [f, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), body);
  }
  return pathToFileURL(dir + '/');
};

test('한 게임이 못 받거나 손 입력이 틀려도 나머지는 나가고, 무엇이 탈인지 적는다', async () => {
  const dir = world({
    'a/game.mjs': reads,
    'b/game.mjs': `export default { ${base}, read: async () => { throw Object.assign(new Error('접속 실패'), { net: true }); } };`,
    'b/records.json': `{"items":[${item.replaceAll("'", '"').replace(/(\w+):/g, '"$1":')}],"ahead":[]}`,
    'c/game.mjs': reads,
    'c/hand.json': `{ "items": [{ "id": "a", "start": "2027-1-13" }] }`,
  });
  const { data, changed } = await run({ live: null, now: NOW, dir });
  assert.deepEqual(changed, ['a', 'c']);
  assert.deepEqual(
    Object.values(data.games).map((g) => g.items.map((x) => x.start)),
    [['2027-01-12'], ['2027-01-12'], ['2027-01-12']],
  );
  assert.deepEqual(
    data.todo.map((t) => [t.game, t.id]),
    [
      ['b', 'net'],
      ['c', 'hand'],
    ],
  );
  assert.equal(data.games.b.ok, null);
});

test('원본을 읽을 수 없는 게임은 손으로 적은 것만으로 나온다', async () => {
  const dir = world({
    'a/game.json': JSON.stringify({ name: '가', short: '가', tone: 'blue', home: 'https://a.example', basis: '표' }),
    'a/hand.json': JSON.stringify({
      items: [{ id: 'x', kind: 'pickup', names: ['가나다'], start: '2027-01-14', end: '2027-01-28', src: 'https://a.example/1', quote: '1월 14일', why: '까닭', by: 'ai' }],
    }),
  });
  const { data, changed } = await run({ live: null, now: NOW, dir });
  assert.deepEqual(changed, []);
  assert.deepEqual([data.games.a.items[0].names, data.games.a.items[0].sure, data.todo], [[{ text: '가나다' }], true, []]);
  assert.equal(data.games.a.ok, data.at);
  const [x] = data.games.a.items;
  assert.deepEqual([x.by, x.quote, x.why], ['ai', undefined, undefined], '근거 문장과 까닭은 화면으로 안 나감');
});

test('못 받은 실행은 원본을 읽을 때만 나오는 손볼 것만 이어받는다. 고친 손 입력이나 멈춰 둔 게임을 또 알리지 않는다', async () => {
  const since = '2027-01-08T09:00+09:00',
    todo = [
      { game: 'b', id: 'line:1', text: '못 읽은 줄', since, read: true },
      { game: 'b', id: 'hand', text: '이미 고친 오타', since },
    ],
    go = (more) =>
      run({
        live: { at: since, games: { b: { ok: since } }, todo },
        now: NOW,
        dir: world({
          'b/game.mjs': `export default { ${base}, ${more} read: async () => { throw Object.assign(new Error('접속 실패'), { net: true }); } };`,
          'b/records.json': `{"items":[${item.replaceAll("'", '"').replace(/(\w+):/g, '"$1":')}],"ahead":[]}`,
        }),
      }),
    { data } = await go('');
  assert.deepEqual(
    data.todo.map((t) => [t.id, t.since]),
    [
      ['net', data.at],
      ['line:1', since],
    ],
  );
  assert.equal(data.games.b.ok, since);
  assert.deepEqual((await go(`hold: '까닭',`)).data.todo, []);
});

test('사라졌다는 말을 못 보냈으면 다음 실행이 이어서 알리고, 보냈으면 되풀이하지 않는다', async () => {
  const dir = world({ 'a/game.mjs': reads }),
    since = '2027-01-10T09:00+09:00',
    todo = [{ game: 'a', id: 'gone:items:z', text: '한국 원본에 있던 z 이 사라짐', since }],
    left = async (told) => (await run({ live: { at: since, told, games: {}, todo }, now: NOW, dir })).data.todo;
  for (const told of [null, '2027-01-09T09:00+09:00']) assert.deepEqual(await left(told), todo, `마지막으로 보낸 때 ${told}`);
  assert.deepEqual(await left(since), []);
});

test('화면 차례는 place, 없는 게임은 뒤에 폴더 이름순. 없는 게임을 accept 에 적으면 멈춘다', async () => {
  const dir = world({ 'a/game.mjs': reads, 'b/game.mjs': reads, 'c/game.mjs': reads.replace('name:', 'place: 1, name:') });
  assert.deepEqual(
    (await games(dir)).map(([id]) => id),
    ['c', 'a', 'b'],
  );
  await assert.rejects(run({ live: null, now: NOW, dir, accept: ['zz'] }), /accept 에 없는 게임: zz. 쓸 수 있는 것: c a b/);
});
