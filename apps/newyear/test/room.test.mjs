import test from 'node:test';
import assert from 'node:assert/strict';
import { HOME, readRoom, roomKey, ownScene, videoIdOf, secondsOf, openRoom } from '../src/lib/room.mjs';
import { SCENES } from '../src/scenes.mjs';
import { Lobby } from '../worker/lobby.mjs';

const now = Date.UTC(2026, 11, 25);

test('방 이름은 시간과 영상으로 정해지고 되읽힌다', () => {
  assert.equal(readRoom(HOME, now).at, null);
  const at = now + 3600000;
  for (const scene of [SCENES[3], ownScene('AW5_k_Cf4wM', 47.04)]) {
    const room = readRoom(roomKey(at, scene), now);
    assert.equal(room.at, at);
    assert.equal(room.scene.id, scene.id);
    assert.equal(room.key, roomKey(at, scene));
  }
  assert.equal(readRoom(roomKey(at, ownScene('AW5_k_Cf4wM', 47.04)), now).scene.hit, 47);
});

test('없는 영상, 끝난 방, 너무 먼 방, 이상한 이름은 방이 아니다', () => {
  const id = SCENES[0].id;
  for (const key of [null, '', 'ny', 'ny.nothing', `ny.${id}.x`, `abc.${id}`, roomKey(now - 2 * 3600000, SCENES[0]), roomKey(now + 400 * 86400000, SCENES[0]), 'ny.yt~short~10', 'ny.yt~AW5_k_Cf4wM~999999']) {
    assert.equal(readRoom(key, now), null, String(key));
  }
  assert.ok(readRoom(roomKey(now - 600000, SCENES[0]), now));
});

test('유튜브 주소와 시각을 읽는다', () => {
  for (const ok of ['AW5_k_Cf4wM', 'https://www.youtube.com/watch?v=AW5_k_Cf4wM&t=3', 'https://youtu.be/AW5_k_Cf4wM?si=x', 'https://youtube.com/shorts/AW5_k_Cf4wM']) assert.equal(videoIdOf(ok), 'AW5_k_Cf4wM', ok);
  for (const bad of ['', '안녕', 'https://example.com/watch?v=AW5_k_Cf4wM', 'https://youtube.com/']) assert.equal(videoIdOf(bad), null, bad);
  assert.equal(secondsOf('1:23.4'), 83.4);
  assert.equal(secondsOf('1:00:05'), 3605);
  assert.equal(secondsOf('47'), 47);
  for (const bad of ['', '가', '1:2:3:4', '-3']) assert.equal(secondsOf(bad), null, bad);
});

test('방 목록은 같은 방을 합치고 빈 방을 지운다', async () => {
  let clock = now;
  const people = { [`${HOME}#1`]: 300, [`${HOME}#2`]: 5, 'ny.kick-back#1': 7, 'ny.idol#1': 0 };
  let asked = 0;
  const lobby = new Lobby({ now: () => clock, count: async (name) => ((asked += 1), people[name] ?? 0) });
  for (const name of Object.keys(people)) lobby.add(name);
  assert.deepEqual(await lobby.list(), [{ key: HOME, n: 305 }, { key: 'ny.kick-back', n: 7 }]);
  await lobby.list();
  assert.equal(asked, 4);
  clock += 10000;
  await lobby.list();
  assert.equal(asked, 7);
});

test('방이 아주 많아도 모두의 방은 목록에 있고, 나머지는 돌아가며 물음', async () => {
  let clock = now;
  const crowd = Array.from({ length: 100 }, (_, i) => `r${String(i).padStart(3, '0')}#1`);
  const seen = new Set();
  const lobby = new Lobby({ now: () => clock, first: [HOME], names: [...crowd, `${HOME}#1`], count: async (name) => (seen.add(name), name.startsWith(HOME) ? 250 : 1) });
  assert.deepEqual((await lobby.list())[0], { key: HOME, n: 250 });
  clock += 10000;
  assert.deepEqual((await lobby.list())[0], { key: HOME, n: 250 });
  assert.equal(seen.size, 101);
});

test('한 번 못 센 방은 안 잊음', async () => {
  let clock = now, down = true;
  const lobby = new Lobby({ now: () => clock, names: [`${HOME}#1`], count: async () => { if (down) throw new Error('잠깐'); return 3; } });
  assert.deepEqual(await lobby.list(), []);
  down = false;
  clock += 10000;
  assert.deepEqual(await lobby.list(), [{ key: HOME, n: 3 }]);
});

test('닫힌 방은 같은 영상의 새해 방으로 열린다', () => {
  const now = 30000000 * 60000;
  const old = 30000000 - 61;
  assert.equal(readRoom(`${old}.kick-back`, now), null);
  assert.equal(openRoom(`${old}.kick-back`, now).key, 'ny.kick-back');
  assert.equal(openRoom(`${old}.yt~AW5_k_Cf4wM~670`, now).key, 'ny.yt~AW5_k_Cf4wM~670');
  assert.equal(openRoom('30000000.kick-back', now).key, '30000000.kick-back');
  for (const bad of [null, '', 'ny.nothing', `${old}.nothing`]) assert.equal(openRoom(bad, now), null);
});
