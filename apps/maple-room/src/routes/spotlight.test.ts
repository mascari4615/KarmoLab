/**
 * 3차 묶음 API 시험. 저장소는 getRoom 만 쓰는 가짜.
 * - 모의 방 모양, 첫날과 빈 방 변형, 공개 id, ocid 미노출, 숨긴 멤버 제외, 구경만 멤버는 1등 판에서만 빠짐, 보는 사람 기간, 404, 405
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { spotlightRoute } from './spotlight.ts';
import { listen } from '../test-listen.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'abcdefghij';
let server: Server;
let base = '';

before(async () => {
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  const room = {
    ...demo,
    code: CODE,
    editKeyHash: 'x',
    // 시즌을 모의 기록 첫날로 (기본 시즌 12/17 이면 기록 하루뿐)
    settings: { seasonStart: '2026-10-19', prefs: { pid1aaaaaaaa: { spectator: true } } },
    members: demo.members.map((m, i) => ({ ...m, pid: `pid${i}aaaaaaaa`, ocid: `ocid-${m.id}`, hidden: i === 5 }) as never),
  } as unknown as Room;
  const store = { getRoom: (c: string) => (c === CODE ? room : null) } as unknown as MapleRoomStore;
  const route = spotlightRoute(store, demoPath);
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (!(await route(req, res, url, url.pathname.split('/').filter(Boolean)))) res.writeHead(404).end();
  });
  base = await listen(server);
});

after(() => new Promise<void>((r) => server.close(() => r())));

const get = async (p: string, method = 'GET') => {
  const res = await fetch(base + p, { method });
  const text = await res.text();
  return { status: res.status, body: JSON.parse(text) as any, text };
};

describe('spotlight', () => {
  it('모의 방: 묶음이 차 있고 기간이 실림, NaN 없음', async () => {
    const { status, body, text } = await get('/api/demo/spotlight');
    assert.equal(status, 200);
    assert.equal(body.members.length, 7);
    assert.equal(body.period.source, 'room');
    assert.ok(body.awards.awards.every((a: any) => a.ready));
    assert.ok(!text.includes('NaN'));
  });

  it('첫날과 빈 방 변형', async () => {
    const day1 = await get('/api/demo/spotlight?v=day1');
    assert.ok(day1.body.awards.awards.every((a: any) => !a.ready));
    const empty = await get('/api/demo/spotlight?v=empty');
    assert.equal(empty.status, 200);
    assert.equal(empty.body.members.length, 0);
  });

  it('실제 방: 공개 id, ocid 없음, 숨긴 멤버 제외, 구경만 멤버는 왕관에서 빠짐', async () => {
    const { status, body, text } = await get(`/api/rooms/${CODE}/spotlight`);
    assert.equal(status, 200);
    assert.equal(body.members.length, 5);
    assert.ok(body.members.every((m: any) => m.id.startsWith('pid')));
    assert.ok(!text.includes('ocid'));
    assert.ok(body.awards.counts.every((c: any) => c.id !== 'pid1aaaaaaaa'));
    assert.ok(body.awards.awards.every((a: any) => !a.leaders.includes('pid1aaaaaaaa')));
    assert.ok(!body.h2h.order.includes('pid1aaaaaaaa') && !body.h2h.waiting.includes('pid1aaaaaaaa'));
    assert.equal(body.h2h.order.length, 4);
  });

  it('보는 사람 기간: from, to 를 따르고 틀리면 방 기본', async () => {
    const v = await get(`/api/rooms/${CODE}/spotlight?from=2026-12-10&to=2026-12-16`);
    assert.deepEqual([v.body.period.from, v.body.period.to, v.body.period.source], ['2026-12-10', '2026-12-16', 'viewer']);
    assert.equal(v.body.awards.to, '2026-12-16');
    assert.equal(v.body.awards.from, '2026-12-10');
    // 지난 기간이라 게이지와 예보는 그날 기준
    assert.equal(v.body.past, true);
    assert.equal(v.body.gauge.today, '2026-12-16');
    const bad = await get(`/api/rooms/${CODE}/spotlight?from=2026-13-40`);
    assert.equal(bad.body.period.source, 'room');
  });

  it('없는 방 404, 쓰기 405', async () => {
    assert.equal((await get('/api/rooms/zzzzzzzzzz/spotlight')).status, 404);
    assert.equal((await get('/api/demo/spotlight', 'POST')).status, 405);
  });
});
