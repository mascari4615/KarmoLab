// 닫은 방과 안 보낼 말. 멀쩡한 말이 걸리면 대화가 조용히 사라짐
import test from 'node:test';
import assert from 'node:assert/strict';
import { closed, foul, VIDEOS, ROOMS } from '../worker/blocked.mjs';
import { Hall } from '../worker/hall.mjs';
import { readRoom, HOME } from '../src/lib/room.mjs';

test('심한 말만 걸리고 멀쩡한 말은 지나감', () => {
  for (const bad of ['강간', '야 창녀야', 'KYS', 'go kill yourself', 'ｎｉｇｇｅｒ']) assert.ok(foul(bad), bad);
  for (const ok of ['한강 간다', '건강간식', '그러니 거기', 'skyscraper', 'skys', '새해 복', 'Snigger', '', null]) assert.ok(!foul(ok), String(ok));
});

test('영상을 닫으면 시간이 달라도 닫히고, 방을 닫으면 그 방만', () => {
  const now = Date.now();
  const soon = Math.round(now / 60000) + 5;
  const a = readRoom('ny.yt~AW5_k_Cf4wM~670', now);
  const b = readRoom(`${soon}.yt~AW5_k_Cf4wM~670`, now);
  assert.ok(closed(a, { videos: new Set(['AW5_k_Cf4wM']) }) && closed(b, { videos: new Set(['AW5_k_Cf4wM']) }));
  assert.ok(closed(a, { rooms: new Set([a.key]) }) && !closed(b, { rooms: new Set([a.key]) }));
  assert.ok(!closed(readRoom(HOME, now)), '모두의 방은 열려 있음');
});

test('적힌 값이 모양에 맞음', () => {
  for (const id of VIDEOS) assert.match(id, /^[\w-]{11}$/);
  for (const key of ROOMS) assert.match(key, /^(ny|\d{1,9})\.[\w~-]{1,40}$/);
});

test('심한 말은 보낸 사람에게만 보임', () => {
  const box = () => { const got = []; return { got, send: (x) => got.push(JSON.parse(x)), close() {} }; };
  const hall = new Hall({ later: () => {} });
  const me = box(), you = box();
  hall.join(me, { id: 1, ip: 'a' });
  hall.join(you, { id: 2, ip: 'b' });
  hall.message(me, JSON.stringify({ t: 'c', text: '강간' }));
  hall.message(me, JSON.stringify({ t: 'c', text: '새해 복' }));
  const said = (x) => x.got.filter((m) => m.t === 'c').map((m) => m.text);
  assert.deepEqual(said(me), ['강간', '새해 복']);
  assert.deepEqual(said(you), ['새해 복']);
});
