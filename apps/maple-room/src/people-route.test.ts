/** 같은 사람 묶기와 같은 계정 후보 API: 편집 키만, 잘못된 값, 보기 링크에 나가는 것, 숨긴 멤버 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, it } from 'node:test';
import { createHandler } from './app.ts';
import { NexonMapleClient } from './collect/nexon.ts';
import { MapleRoomStore } from './store.ts';
import { listen } from './test-listen.ts';

let store: MapleRoomStore;
let server: http.Server;
let base = '';
let room: { code: string; editKey: string };
const [A, B, C] = ['a', 'b', 'c'].map((x) => x.repeat(12)) as [string, string, string];
const asked: string[] = [];

const post = async (url: string, body: unknown, key = room.editKey) => {
  const res = await fetch(`${base}/api/rooms/${room.code}/members/${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Edit-Key': key }, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as any };
};

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'people-'));
  const champions = { union_champion: [{ champion_name: '가', champion_class: '비숍' }, { champion_name: '나', champion_class: '메카닉' }, { champion_name: '밖', champion_class: '제로' }] };
  store = new MapleRoomStore(new NexonMapleClient('k', async (url) => (asked.push(String(url)), { status: 200, json: async () => champions }), 0), path.join(dir, 's.json'));
  server = http.createServer(createHandler(store, dir, path.join(dir, 'none.json')));
  base = await listen(server);
  const made = store.createRoom('시험방');
  assert.ok(typeof made === 'object');
  room = { code: made.room.code, editKey: made.editKey };
  const add = (pid: string, name: string) => store.getRoom(room.code)!.members.push({ id: pid, pid, ocid: 'o' + pid, name, cls: '비숍', world: '챌린저스', guild: '', created: '2026-12-17', image: '', game: 'maple', series: [] });
  add(A, '가'); add(B, '나'); add(C, '다');
});
after(async () => { await new Promise<void>((r) => server.close(() => r())); await store.shutdown(); });

it('묶기, 이름, 보기 링크, 숨김, 빼기', async () => {
  assert.equal((await post(`${B}/person`, { with: A }, 'x'.repeat(32))).status, 403);
  assert.equal((await post(`${B}/person`, { with: '!!' })).status, 400);
  assert.equal((await post(`${B}/person`, {})).status, 400);
  assert.equal((await post(`${B}/person`, { with: 'd'.repeat(12) })).status, 404);
  assert.equal((await post(`${B}/person`, { name: '철수' })).status, 400, '묶음이 없으면 이름도 없음');
  const joined = await post(`${B}/person`, { with: A });
  assert.deepEqual(joined.body.people.map((p: any) => [p.name, p.members]), [['가', [A, B]]]);
  assert.equal((await post(`${A}/person`, { name: ' 철수 ' })).body.people[0].name, '철수');
  const seen = await (await fetch(`${base}/api/rooms/${room.code}`)).json() as any;
  assert.equal(seen.people[0].name, '철수');
  assert.equal(seen.roster, undefined);
  await post(`${B}/hidden`, { hidden: true });
  assert.equal(((await (await fetch(`${base}/api/rooms/${room.code}`)).json()) as any).people, undefined, '보이는 멤버가 하나면 묶음도 안 보임');
  await post(`${B}/hidden`, { hidden: false });
  assert.equal((await post(`${B}/person`, { with: null })).body.people, undefined);
});

it('같은 계정 후보: 자기 자신은 빼고, 방에 있으면 id', async () => {
  assert.equal((await post(`${A}/alts`, {}, 'x'.repeat(32))).status, 403);
  asked.length = 0;
  assert.deepEqual((await post(`${A}/alts`, {})).body, { alts: [{ name: '나', cls: '메카닉', id: B }, { name: '밖', cls: '제로' }] });
  assert.equal(asked.filter((u) => u.includes('union-champion')).length, 1);
});
