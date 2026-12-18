/**
 * 기록 해설 묶음 API 시험. 저장소는 getRoom, dailyOrder 만 쓰는 가짜.
 * - 모의 방 모양, 첫날과 빈 방 변형, 공개 id, ocid 미노출, 숨긴 멤버 제외, 전 방 전투력 표본 (이름 없음), 404, 405
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { insightsRoute, roomSamples } from './insights.ts';
import { listen } from '../test-listen.ts';
import { PeriodCache } from '../period-cache.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'abcdefghij';
const OTHER = 'klmnopqrst';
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
    // 시즌은 모의 기록 첫날부터 (단계 칭호가 쌓이게). 두 배 도전 (2차 B26): 늦깎이 (pid3) 12/03 주, 뉴비샛별 (pid4) 와 주말전사 (pid1) 12/10 주. 모의 방 demo-prefs.json 과 같은 주
    settings: { seasonStart: '2026-10-19', challenges: [
      { member: 'pid3aaaaaaaa', week: '2026-12-03', at: 0 },
      { member: 'pid4aaaaaaaa', week: '2026-12-10', at: 0 },
      { member: 'pid1aaaaaaaa', week: '2026-12-10', at: 0 },
    ] },
  };
  // 다른 방: 같은 캐릭터 하나 (ocid 같음) + 레벨 260 대 40명 (표본)
  const other = {
    ...demo,
    code: OTHER,
    members: [
      { ...demo.members[0], ocid: `ocid-${demo.members[0].id}` },
      ...Array.from({ length: 40 }, (_, i) => ({ id: `x${i}`, name: `남${i}`, ocid: `o${i}`, series: [{ d: '2026-12-17', lv: 260 + (i % 5), rate: 1, power: (i + 1) * 3e6, union: null }] })),
    ],
  } as unknown as Room;
  const rooms: Record<string, Room> = { [CODE]: room, [OTHER]: other };
  const store = { getRoom: (c: string) => rooms[c] ?? null, dailyOrder: () => [CODE, OTHER] } as unknown as MapleRoomStore;
  // 시계 고정 (전투력 표본 14일 창이 모의 기록 날짜 기준이 되게)
  const route = insightsRoute(store, demoPath, { now: () => Date.parse('2026-12-17T12:00:00Z') });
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

describe('insights', () => {
  it('모의 방: 열 가지 묶음이 다 차 있다', async () => {
    const { status, body } = await get('/api/demo/insights');
    assert.equal(status, 200);
    assert.equal(body.today, '2026-12-17');
    assert.equal(body.members.length, 7);
    assert.ok(body.tiers.members.some((m: any) => m.items.some((i: any) => i.tier === 'rainbow')));
    assert.ok(body.scoreParts.rows.some((r: any) => r.next && r.next.hints.length));
    assert.ok(body.chemistry.ready > 0);
    assert.ok(body.runs.members[0].runs[3].best);
    assert.equal(body.notes.length, 7);
    assert.ok(body.ladder.rows[0].rungs.length === 4);
    assert.ok(body.rings.members.some((m: any) => m.stars > 0));
    assert.ok(body.markers.members.some((m: any) => m.markers.length > 0));
    // 가상 표본으로 레벨대 백분위, 오늘시작 (Lv.10) 은 표본 모자람
    assert.ok(body.powerRank.rows.filter((r: any) => r.top != null).length >= 4);
    assert.equal(body.powerRank.rows.find((r: any) => r.memberId === 'demo00000006').top, null);
    assert.equal(body.boundary.collectText, '2시 10분');
  });

  it('첫날 변형: 비교 계열은 비고 한 줄 해설은 기록 첫날, 빈 방은 멤버 0', async () => {
    const { body } = await get('/api/demo/insights?v=day1');
    assert.equal(body.chemistry.ready, 0);
    assert.ok(body.runs.members.every((m: any) => m.runs.every((r: any) => r.best == null)));
    assert.ok(body.notes.every((n: any) => n.kind === 'first'));
    assert.equal(body.scoreParts.hidden, true);
    const empty = await get('/api/demo/insights?v=empty');
    assert.equal(empty.status, 200);
    assert.equal(empty.body.members.length, 0);
    assert.equal(empty.body.boundary.confirmedThrough, null);
  });

  it('실제 방: 공개 id, ocid 없음, 숨긴 멤버 제외, 표본은 모든 방 (같은 캐릭터 한 번)', async () => {
    const { status, body, text } = await get(`/api/rooms/${CODE}/insights`);
    assert.equal(status, 200);
    assert.equal(body.members.length, 5);
    assert.ok(body.members.every((m: any) => m.id.startsWith('pid')));
    assert.ok(!text.includes('ocid'));
    assert.ok(!text.includes('남0'), '다른 방 이름이 안 나감');
    // 5명 + 다른 방 40명 (꾸준토끼 중복 1 빼고)
    assert.equal(body.powerRank.total, 45);
    const rabbit = body.powerRank.rows.find((r: any) => r.memberId === 'pid0aaaaaaaa');
    assert.ok(rabbit.top != null && rabbit.sample >= 30);
  });

  it('표본: 숨긴 멤버와 전투력 없는 멤버, 오늘 기준 14일 넘은 값은 뺌', () => {
    const s = roomSamples([
      { id: 'a', name: 'a', hidden: true, series: [{ d: '2026-12-17', lv: 260, rate: 1, power: 1e8, union: null }] },
      { id: 'b', name: 'b', series: [{ d: '2026-12-01', lv: 260, rate: 1, power: 1e8, union: null }, { d: '2026-12-17', lv: 260, rate: 1, power: null, union: null }] },
      { id: 'c', name: 'c', series: [{ d: '2026-12-10', lv: 260, rate: 1, power: 1e8, union: null }, { d: '2026-12-17', lv: 261, rate: 1, power: null, union: null }] },
    ] as never, '2026-12-17');
    assert.deepEqual(s, [{ key: 'c', lv: 260, power: 1e8 }]);
    assert.deepEqual(roomSamples([{ id: 'c', name: 'c', series: [{ d: '2026-12-10', lv: 260, rate: 1, power: 1e8, union: null }] }] as never, '2026-12-24'), [], '오늘 기준 14일 밖');
  });

  it('단계 칭호 표에 두 배 도전 건너뛰기 반영 (실제 방은 방 설정, 모의 방은 demo-prefs.json, /prefs 와 같은 셈)', async () => {
    const skippedOf = (body: any, id: string) => body.tiers.members.find((m: any) => m.memberId === id).items.filter((x: any) => x.skipped).length;
    const real = (await get(`/api/rooms/${CODE}/insights`)).body;
    assert.ok(skippedOf(real, 'pid3aaaaaaaa') >= 1, '성공한 늦깎이');
    assert.ok(skippedOf(real, 'pid4aaaaaaaa') >= 1, '성공한 뉴비샛별');
    assert.equal(skippedOf(real, 'pid1aaaaaaaa'), 0, '실패한 주말전사');
    assert.equal(skippedOf(real, 'pid0aaaaaaaa'), 0, '도전 없음');
    const demo = (await get('/api/demo/insights')).body;
    const prefs = await import('./member-prefs.ts');
    const { demoPrefs, demoSource } = await import('./demo.ts');
    const src = demoSource(demoPath, '');
    // /prefs 경로와 같은 파생 방 (심볼, 헥사 스냅샷 포함. 없으면 심볼 칭호 수가 달라 건너뛸 칭호가 갈림)
    const droom = prefs.prefsRoomOf(src.room, src.seasonStart);
    const p = prefs.prefsBody(droom, src.seasonStart, demoPrefs(demoPath, src.from), droom.today) as any;
    assert.ok(Object.keys(p.challenge.wins).length >= 2);
    assert.ok(Object.keys(p.challenge.wins).every((id) => skippedOf(demo, id) >= 1), '모의 방 성공 멤버는 건너뜀');
    for (const m of p.members) {
      // 전시대 후보의 단계 = 업적 탭 표의 단계
      const row = demo.tiers.members.find((x: any) => x.memberId === m.id);
      for (const o of m.options.filter((o: any) => o.key.startsWith('t:'))) {
        assert.equal(row.items.find((x: any) => 't:' + x.key === o.key)?.tier, o.tier, `${m.id} ${o.key}`);
      }
      if (!p.challenge.wins[m.id]) assert.ok(!row.items.some((x: any) => x.skipped), m.id);
    }
  });

  it('없는 방 404, 쓰기 405', async () => {
    assert.equal((await get('/api/rooms/zzzzzzzzzz/insights')).status, 404);
    assert.equal((await get('/api/demo/insights', 'POST')).status, 405);
  });
});

describe('insights 보는 사람 기간 (점검 7차 하6 남은 것, 중2)', () => {
  it('응답 seasonStart 는 보는 사람 기간이어도 방 시즌 시작일, 기간 시작은 period.from', async () => {
    const { status, body } = await get(`/api/rooms/${CODE}/insights?from=2026-12-11`);
    assert.equal(status, 200);
    assert.equal(body.period.source, 'viewer');
    assert.equal(body.period.from, '2026-12-11');
    assert.equal(body.seasonStart, '2026-10-19');
    assert.equal((await get(`/api/rooms/${CODE}/insights`)).body.seasonStart, '2026-10-19');
  });

  it('보는 사람 기간을 여러 번 바꿔 불러도 방 기본 결과는 캐시에 남음 (기간은 8칸)', async () => {
    const cache = new PeriodCache<unknown>();
    const store = { getRoom: (c: string) => (c === CODE ? room : null), dailyOrder: () => [CODE] } as unknown as MapleRoomStore;
    const route = insightsRoute(store, demoPath, { now: () => Date.parse('2026-12-17T12:00:00Z'), cache });
    const srv = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://local');
      if (!(await route(req, res, url, url.pathname.split('/').filter(Boolean)))) res.writeHead(404).end();
    });
    const b = await listen(srv);
    try {
      assert.equal((await fetch(`${b}/api/rooms/${CODE}/insights`)).status, 200);
      assert.equal((await fetch(`${b}/api/demo/insights`)).status, 200);
      for (let i = 1; i <= 20; i++) {
        const from = `2026-11-${String(i).padStart(2, '0')}`;
        const body = (await (await fetch(`${b}/api/demo/insights?from=${from}`)).json()) as any;
        assert.equal(body.period.source, 'viewer', from);
      }
      assert.deepEqual(cache.sizes, { room: 2, viewer: 8 });
    } finally {
      await new Promise<void>((r) => srv.close(() => r()));
    }
  });
});
