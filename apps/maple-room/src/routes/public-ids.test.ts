/**
 * 실제 방 모양의 멤버 id 시험. 저장 id = ocid 앞 12자, 공개 id (pid) = 따로 뽑은 16진 12자.
 * - 모의 방은 id 와 pid 가 같아서 안 드러나던 것: 장비 소식이 피드에서 빠짐, /records 가 저장 id 를 내보냄
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { derivedRoute } from './derived.ts';
import { recordsRoute } from './records.ts';
import type { Route } from '../http.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'pidroom00001';
let server: Server;
let base = '';
const storedId = (i: number) => `0cd${String(i).padStart(9, '0')}`;
const pid = (i: number) => `a1b2c3d4e5f${i}`;

before(async () => {
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  const room = {
    ...demo,
    code: CODE,
    editKeyHash: 'x',
    members: demo.members.map((m, i) => ({
      ...m,
      id: storedId(i),
      pid: pid(i),
      ocid: `${storedId(i)}ffffffffffff`,
      equipment: i === 0 ? { v: 1, full: [], history: [], card: null, news: [{ d: '2026-12-17', text: `${m.name} 무기 22성`, score: 90, kind: 'star', slot: '무기' }] } : undefined,
    })),
  } as unknown as Room;
  const store = { getRoom: (c: string) => (c === CODE ? room : null) } as unknown as MapleRoomStore;
  const routes: Route[] = [derivedRoute(store, demoPath), recordsRoute(store, demoPath)];
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const parts = url.pathname.split('/').filter(Boolean);
    for (const r of routes) if (await r(req, res, url, parts)) return;
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const a = server.address();
  base = `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}`;
});

after(() => new Promise<void>((r) => server.close(() => r())));

const get = async (p: string) => {
  const res = await fetch(base + p);
  const text = await res.text();
  return { status: res.status, body: JSON.parse(text) as any, text };
};

describe('공개 멤버 id (실제 방 모양)', () => {
  it('장비 소식이 피드에 공개 id 로 들어온다', async () => {
    const { status, body, text } = await get(`/api/rooms/${CODE}/derived`);
    assert.equal(status, 200);
    const items = body.news.flatMap((g: { items: Array<{ memberId: string; text: string }> }) => g.items);
    const equip = items.find((n: { text: string }) => n.text.endsWith('무기 22성'));
    assert.ok(equip, '장비 소식이 빠짐');
    assert.equal(equip.memberId, pid(0));
    for (let i = 0; i < 6; i++) assert.ok(!text.includes(storedId(i)), `저장 id ${storedId(i)} 노출`);
  });

  it('/records 는 저장 id (ocid 앞 12자) 대신 공개 id', async () => {
    const { status, body, text } = await get(`/api/rooms/${CODE}/records`);
    assert.equal(status, 200);
    assert.deepEqual(body.members.map((m: { id: string }) => m.id), [0, 1, 2, 3, 4, 5].map(pid));
    for (let i = 0; i < 6; i++) assert.ok(!text.includes(storedId(i)), `저장 id ${storedId(i)} 노출`);
  });
});
