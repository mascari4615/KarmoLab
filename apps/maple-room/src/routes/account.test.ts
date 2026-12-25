/**
 * 계정 묶음 API 시험. 저장소는 getRoom 하나만 쓰는 가짜.
 * - 모의 방 모양 (숙제, 서버 순위, 전당), 숨긴 멤버 제외, ocid 미노출, 공개 id, 없는 방 404, 쓰기 405
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { accountRoute } from './account.ts';
import { listen } from '../test-listen.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'abcdefghij';
let room: Room;
let server: Server;
let base = '';

before(async () => {
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  const weekly = { list: [{ w: '2026-12-17', d: '2026-12-16', world: '루나', worldRank: 77, unionRank: null, unionLevel: null, unionPower: null, trophyRank: null, trophyGrade: '골드', trophyScore: 100, seedRank: null, seedFloor: null, seedTime: null, popularity: 3, ability: null }], fetchedWeek: '2026-12-17' };
  room = {
    ...demo,
    code: CODE,
    editKeyHash: 'x',
    members: demo.members.map((m, i) => ({ ...m, pid: `p${i}`, ocid: `ocid-secret-${m.id}`, hidden: i === 5, weekly }) as never),
  };
  const store = { getRoom: (c: string) => (c === CODE ? room : null) } as unknown as MapleRoomStore;
  const route = accountRoute(store, demoPath);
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

describe('계정 묶음 API', () => {
  it('모의 방: 숙제 격자, 주간 카드 (이번 주와 지난 기록), 장비 전당', async () => {
    const { status, body } = await get('/api/demo/account');
    assert.equal(status, 200);
    assert.equal(body.today, '2026-12-17');
    assert.equal(body.homework.day, '2026-12-16');
    assert.ok(body.homework.rows.length >= 4);
    assert.ok(body.homework.rows.some((r: any) => Object.values(r.cells).includes('done')));
    assert.ok(body.homework.rows.some((r: any) => Object.values(r.cells).includes('max')));
    const cards = new Map(body.weekly.cards.map((c: any) => [c.name, c]));
    assert.equal((cards.get('잠수함') as any).thisWeek, true);
    assert.equal((cards.get('주말전사') as any).thisWeek, false);
    assert.equal((cards.get('오늘시작') as any).none, true);
    assert.ok(body.hall.members >= 1);
  });

  it('모의 방 8c 나머지: 직업 순위 (빈 응답 주는 지난 값), 부캐, 패션왕, 연무장, 리플레이 id 없음', async () => {
    const { body, text } = await get('/api/demo/account');
    const byName = (rows: any[]) => new Map(rows.map((r) => [r.name, r]));
    const job = byName(body.extra.jobRank.rows);
    assert.equal(job.get('꾸준토끼').rank, 9);
    assert.match(job.get('꾸준토끼').news, /10위 안 진입/);
    assert.deepEqual([job.get('뉴비샛별').rank, job.get('뉴비샛별').stale], [180, true]);
    const alts = byName(body.extra.alts.rows);
    assert.deepEqual([alts.get('늦깎이').role, alts.get('늦깎이').main.cls], ['alt', '아크']);
    assert.equal(alts.get('잠수함').growing, true);
    assert.deepEqual(body.extra.fashion.kings.length, 1);
    assert.equal(byName(body.extra.fashion.rows).get('주말전사').changes, 2);
    assert.equal(body.extra.practice.rows[0].name, '잠수함');
    assert.ok(!text.includes('demo-rp-'));
  });

  it('첫날 변형: 숙제 칸은 비교 못 함이고 주간 기록은 기록 범위 안 것만', async () => {
    const { body } = await get('/api/demo/account?v=day1');
    assert.ok(body.homework.rows.every((r: any) => !r.compared));
    assert.ok(body.weekly.cards.every((c: any) => c.none || c.entry.d >= '2026-12-17'));
  });

  it('실제 방: 공개 id, 숨긴 멤버 제외, ocid 없음', async () => {
    const { status, body, text } = await get(`/api/rooms/${CODE}/account`);
    assert.equal(status, 200);
    assert.deepEqual(body.members.map((m: any) => m.id), ['p0', 'p1', 'p2', 'p3', 'p4']);
    assert.ok(!text.includes('ocid'));
    assert.equal(body.weekly.cards[0].entry.worldRank, 77);
    // 순위 기준일: 옛 기록 (rd 없음) 은 d 의 전날로 채움 (순위 API 를 그날로 불렀음)
    assert.equal(body.weekly.cards[0].entry.rd, '2026-12-15');
  });

  it('끝난 시즌: 본캐와 부캐는 끝날 뒤에 오른 레벨까지 봄 (자기 자신의 부캐가 되지 않게)', async () => {
    const was = room, m = room.members[0]!, last = m.series.at(-1)!, end = m.series.at(-5)!;
    const series = m.series.map((p) => (p.d <= end.d ? { ...p, lv: 250 } : { ...p, lv: 260 }));
    const raid = { n: 3, sum: 700, classes: [m.cls], top: { cls: m.cls, lv: 260 } };
    room = { ...room, settings: { ...room.settings, seasonStart: m.series[0]!.d, seasonEnd: end.d }, members: [{ ...m, series, weekly: { list: [{ w: last.d, d: last.d, world: '루나', raid }] } } as never, ...room.members.slice(1)] };
    try {
      const { body } = await get(`/api/rooms/${CODE}/account`);
      assert.equal(body.today, end.d, '다른 칸은 끝날까지');
      assert.equal(body.extra.alts.rows.find((r: any) => r.memberId === 'p0').role, 'main');
    } finally { room = was; }
  });

  it('없는 방 404, 쓰기 405', async () => {
    assert.equal((await get('/api/rooms/zzzzzzzzzz/account')).status, 404);
    assert.equal((await get(`/api/rooms/${CODE}/account`, 'POST')).status, 405);
  });
});
