/**
 * 개인 기록 API 시험. 저장소는 getRoom 하나만 쓰는 가짜.
 * - 모의 방 모양, 숨긴 멤버 제외, ocid 미노출, 캐시 무효화, 없는 방 404, 쓰기 405
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { recordsRoute } from './records.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'abcdefghij';
let room: Room;
let server: Server;
let base = '';

before(async () => {
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  room = { ...demo, code: CODE, editKeyHash: 'x', members: demo.members.map((m) => ({ ...m, ocid: `ocid-${m.id}` }) as never) };
  const store = { getRoom: (c: string) => (c === CODE ? room : null) } as unknown as MapleRoomStore;
  const route = recordsRoute(store, demoPath);
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (!(await route(req, res, url, url.pathname.split('/').filter(Boolean)))) res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const a = server.address();
  base = `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}`;
});

after(() => new Promise<void>((r) => server.close(() => r())));

const get = async (p: string, method = 'GET') => {
  const res = await fetch(base + p, { method });
  const text = await res.text();
  return { status: res.status, body: JSON.parse(text) as any, text };
};

describe('records', () => {
  it('모의 방에 네 구역 값이 다 있다', async () => {
    const { status, body } = await get('/api/demo/records');
    assert.equal(status, 200);
    for (const k of ['veteran', 'streaks', 'pairs', 'handicap', 'climb', 'grass', 'ghost', 'thenNow']) assert.ok(k in body, k);
    assert.equal(body.today, '2026-12-17');
    assert.equal(body.members.length, 6);
    assert.equal(body.thenNow.demo00000006, null);
    assert.equal(body.ghost.demo00000006, null);
    assert.equal(body.grass.demo00000006.hasData, true); // 가상 출발점 다음 날 (오늘) 한 칸
    assert.equal(typeof body.veteran.rows[0].total, 'string');
    assert.ok(body.pairs.length > 0 && body.pairs.length <= 10);
  });

  it('숨긴 멤버는 빠지고 ocid 는 안 나간다. 기록이 바뀌면 다시 계산', async () => {
    const first = await get(`/api/rooms/${CODE}/records`);
    assert.equal(first.status, 200);
    assert.ok(!first.text.includes('ocid'));
    assert.equal(first.body.members.length, 6);
    room.members[1].hidden = true;
    const second = await get(`/api/rooms/${CODE}/records`);
    assert.equal(second.body.members.length, 5);
    assert.ok(!('demo00000002' in second.body.streaks));
    assert.ok(!second.body.pairs.some((p: any) => p.a === 'demo00000002' || p.b === 'demo00000002'));
  });

  it('없는 방 404, 쓰기 405', async () => {
    assert.equal((await get('/api/rooms/zzzzzzzzzz/records')).status, 404);
    assert.equal((await get('/api/demo/records', 'POST')).status, 405);
  });
});
