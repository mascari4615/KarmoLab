/**
 * 3차 둘째 묶음 (C10~C30) 을 /spotlight 경로로 본 시험. 저장소는 getRoom 만 쓰는 가짜 (spotlight.test.ts 와 같은 모양).
 * - 모의 방에 키가 다 있고 NaN 없음, 첫날 변형은 빈 상태, 숨긴 멤버 제외, 구경만 멤버는 겨루는 판에서만 빠짐, 보는 사람 기간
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
const CODE = 'abcdefghik';
const WATCH = 'pid1aaaaaaaa';
const HIDDEN = 'pid5aaaaaaaa';
let server: Server;
let base = '';

before(async () => {
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  const room = {
    ...demo,
    code: CODE,
    editKeyHash: 'x',
    settings: { seasonStart: '2026-10-19', prefs: { [WATCH]: { spectator: true } } },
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

const get = async (p: string) => {
  const res = await fetch(base + p);
  const text = await res.text();
  return { status: res.status, body: JSON.parse(text) as any, text };
};

describe('spotlight 둘째 묶음', () => {
  it('모의 방: 키가 다 있고 NaN 없음', async () => {
    const { body, text } = await get('/api/demo/spotlight');
    assert.ok(body.gap.ready && body.moments.ready && body.types.ready);
    for (const k of ['meter', 'festival', 'perfect', 'age', 'stripes', 'box', 'ranks', 'weeksplit', 'effort', 'condition', 'power', 'lvrace', 'eta', 'symbols', 'hexa', 'only']) assert.ok(k in body, k);
    assert.ok(body.meter.ready && body.stripes.ready && body.ranks.ready && body.lvrace.ready && body.eta.ready);
    assert.ok(!text.includes('NaN'));
  });

  it('첫날 변형은 빈 상태', async () => {
    const { body } = await get('/api/demo/spotlight?v=day1');
    assert.equal(body.gap.ready, false);
    assert.equal(body.moments.ready, false);
    assert.equal(body.types.ready, false);
    for (const k of ['meter', 'stripes', 'ranks', 'weeksplit', 'lvrace', 'eta', 'perfect', 'only']) assert.equal(body[k].ready, false, k);
    assert.equal(body.box.rows.some((r: any) => r.ready), false);
    assert.equal(body.condition.members.some((m: any) => m.ready), false);
  });

  it('숨긴 멤버는 어디에도 없고, 구경만 멤버는 겨루는 판 (거리, 명장면의 붙은 날) 에서만 빠짐', async () => {
    const { body, text } = await get(`/api/rooms/${CODE}/spotlight`);
    assert.ok(!text.includes(HIDDEN));
    assert.ok(!body.gap.rows.some((r: any) => r.id === WATCH));
    assert.ok(!(body.moments.cards.find((c: any) => c.key === 'close')?.ids ?? []).includes(WATCH));
    assert.ok(body.types.members.some((m: any) => m.id === WATCH));
    // 등수 분포는 겨루는 판이라 빠지고, 함께 쌓는 계기판과 줄무늬에는 남음
    assert.ok(!body.ranks.rows.some((r: any) => r.id === WATCH) && !body.ranks.waiting.includes(WATCH));
    assert.ok(body.stripes.rows.some((r: any) => r.id === WATCH));
    assert.equal(body.meter.members, 5);
    // 너만 있는 것은 서로 비교라 구경만 멤버도 짝에 있음, 숨긴 멤버는 없음
    assert.ok(body.only.order.includes(WATCH) && !body.only.order.includes(HIDDEN));
  });

  it('보는 사람 기간을 따름', async () => {
    const { body } = await get(`/api/rooms/${CODE}/spotlight?from=2026-12-10&to=2026-12-16`);
    assert.deepEqual([body.gap.from, body.gap.to], ['2026-12-10', '2026-12-16']);
    assert.ok(body.moments.cards.every((c: any) => c.d >= '2026-12-10' && c.d <= '2026-12-16'));
    assert.equal(body.types.to, '2026-12-16');
    for (const k of ['meter', 'stripes', 'ranks', 'weeksplit', 'condition', 'power', 'lvrace', 'eta', 'box']) assert.equal(body[k].to, '2026-12-16', k);
    assert.ok(body.festival.days.every((x: any) => x.d >= '2026-12-10' && x.d <= '2026-12-16'));
  });
});

describe('방 합계 한 규칙 (점검 8차 하3)', () => {
  it('구경만 멤버가 있어도 점유율 도넛 방 합계 = 방 누적 계기판 합계, 구경만은 회색 조각으로만', async () => {
    for (const p of ['/api/demo/spotlight', `/api/rooms/${CODE}/spotlight`]) {
      const { body } = await get(p);
      assert.equal(body.share.totalText, body.meter.totalText, p);
      const watch = body.share.donut.filter((x: any) => x.watch);
      assert.equal(watch.length, 1, p);
      // 날 막대와 왕관은 겨루는 판이라 구경만이 없음
      assert.ok(body.share.days.every((d: any) => d.leader !== watch[0].id && d.parts.every((x: any) => x.id !== watch[0].id)), p);
      assert.ok(body.share.crowns.every((c: any) => c.id !== watch[0].id), p);
    }
  });
});
