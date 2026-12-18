/**
 * 경쟁 놀이 묶음 API 시험. 저장소는 getRoom 하나만 쓰는 가짜.
 * - 모의 방 모양, 첫날 변형의 빈 상태, 공개 id, ocid 미노출, 숨긴 멤버 제외, 페이서 없는 실제 방, 404, 405
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { contestsRoute } from './contests.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'abcdefghij';
let room: Room;
let server: Server;
let base = '';

before(async () => {
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  room = {
    ...demo,
    code: CODE,
    editKeyHash: 'x',
    members: demo.members.map((m, i) => ({ ...m, pid: `pid${i}aaaaaaaa`, ocid: `ocid-${m.id}`, hidden: i === 5 }) as never),
  };
  const store = { getRoom: (c: string) => (c === CODE ? room : null) } as unknown as MapleRoomStore;
  const route = contestsRoute(store, demoPath);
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

describe('contests', () => {
  it('모의 방: 결투, 토너먼트, 리그, 페이서, 썬데이, 환산, 운세, 배경이 다 있다', async () => {
    const { status, body } = await get('/api/demo/contests');
    assert.equal(status, 200);
    assert.equal(body.today, '2026-12-17');
    assert.equal(body.duel.week.state, 'live');
    assert.equal(body.tournament.state, 'live');
    assert.equal(body.league.state, 'live');
    assert.ok(body.pacer && body.pacer.dates.length > 1);
    assert.ok(body.sunday.days.length > 0);
    assert.ok(body.convert.length > 0);
    assert.equal(body.fortune.todays.length, 6);
    assert.equal(body.backdrops.length, 6);
    assert.equal(body.rules.dayCap, 600);
  });

  it('첫날 변형: 점수와 판정은 비고 대진과 운세는 있음', async () => {
    const { body } = await get('/api/demo/contests?v=day1');
    assert.ok(body.duel.week.members.every((m: any) => m.played === 0), '첫 실제 점은 점수가 아님');
    assert.equal(body.duel.last, null);
    assert.equal(body.tournament.rounds[0].start, '2026-12-17');
    assert.equal(body.league.weekNo, 1);
    assert.deepEqual(body.league.moves, []);
    assert.deepEqual(body.sunday.days, []);
    assert.deepEqual(body.convert, []);
    assert.deepEqual(body.fortune.yesterday, []);
    assert.equal(body.fortune.todays.length, 6);
    assert.equal(body.pacer.dates.length, 1);
  });

  it('둘째 날 변형: 60일 원본이 아니라 이틀 기록과 그 시즌으로 계산 (리그 2주째, 페이서 2점)', async () => {
    const { body } = await get('/api/demo/contests?v=day2');
    // 12/16 (수) 와 12/17 (목) 이틀. 목요일에 새 주라 리그 2주째
    assert.equal(body.league.weekNo, 2);
    assert.equal(body.pacer.dates.length, 2);
    assert.equal(body.tournament.rounds[0].start, '2026-12-17');
    assert.ok(body.sunday.days.every((d: any) => d.d >= '2026-12-16'));
  });

  it('빈 변형: 멤버 없음', async () => {
    const { body } = await get('/api/demo/contests?v=empty');
    assert.deepEqual(body.members, []);
    assert.equal(body.tournament.state, 'none');
    assert.equal(body.league.state, 'small');
    assert.equal(body.pacer, null);
  });

  it('실제 방: 공개 id 만, ocid 없음, 숨긴 멤버 제외, 페이서 없음', async () => {
    const { status, body, text } = await get(`/api/rooms/${CODE}/contests`);
    assert.equal(status, 200);
    assert.equal(body.members.length, 5);
    assert.ok(body.members.every((m: any) => m.id.startsWith('pid')));
    assert.ok(!text.includes('ocid'));
    assert.ok(!text.includes('demo00000006'));
    assert.equal(body.pacer, null);
  });

  it('지정된 짝: 모의 방은 demo-duel-pin 짝이 맨 앞 pinned, 실제 방은 방 설정 짝 (순서 무관), 지정 없으면 모두 false', async () => {
    const demo = await get('/api/demo/contests');
    assert.deepEqual([demo.body.duel.pairs[0].a, demo.body.duel.pairs[0].b, demo.body.duel.pairs[0].pinned], ['demo00000002', 'demo00000005', true]);
    assert.ok(demo.body.duel.pairs.slice(1).every((p: any) => p.pinned === false));
    assert.ok(demo.body.duel.lastPairs.every((p: any) => p.pinned === false));
    const plain = await get(`/api/rooms/${CODE}/contests`);
    assert.ok(plain.body.duel.pairs.every((p: any) => p.pinned === false));
    room.settings = { rev: 1, duelPairs: [{ week: '2026-12-17', a: 'pid4aaaaaaaa', b: 'pid0aaaaaaaa' }] };
    const pinned = await get(`/api/rooms/${CODE}/contests`);
    room.settings = undefined;
    const first = pinned.body.duel.pairs[0];
    assert.deepEqual([first.a, first.b, first.pinned], ['pid4aaaaaaaa', 'pid0aaaaaaaa', true]);
  });

  it('없는 방 404, 쓰기 405', async () => {
    assert.equal((await get('/api/rooms/zzzzzzzzzz/contests')).status, 404);
    assert.equal((await get('/api/demo/contests', 'POST')).status, 405);
  });
});
