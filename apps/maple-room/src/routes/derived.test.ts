/**
 * 파생 묶음 API 시험. 저장소는 getRoom 하나만 쓰는 가짜.
 * - 모의 방 묶음의 모양, 숨긴 멤버 제외, ocid 미노출, 캐시 무효화, 없는 방 404
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { derivedRoute } from './derived.ts';
import { listen } from '../test-listen.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'abcdefghij';
let room: Room;
let tftRoom: Room;
let server: Server;
let base = '';

before(async () => {
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  room = { ...demo, code: CODE, editKeyHash: 'x', members: demo.members.map((m) => ({ ...m, ocid: `ocid-${m.id}` }) as never) };
  // TFT 방: 키 없이 재시작한 서버처럼 어댑터를 못 받음
  const TFT_CODE = 'tftroomabc';
  tftRoom = { ...room, code: TFT_CODE, game: 'tft', members: room.members.map((m) => ({ ...m, game: 'tft' }) as never) };
  const store = {
    getRoom: (c: string) => (c === CODE ? room : c === TFT_CODE ? tftRoom : null),
    adapter: () => {
      throw new Error('game_unavailable');
    },
  } as unknown as MapleRoomStore;
  const route = derivedRoute(store, demoPath);
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (!(await route(req, res, url, url.pathname.split('/').filter(Boolean)))) res.writeHead(404).end();
  });
  base = await listen(server);
});

after(() => new Promise<void>((r) => server.close(() => r())));

const get = async (p: string) => {
  const res = await fetch(base + p);
  return { status: res.status, body: (await res.json()) as any, text: '' };
};

describe('derived', () => {
  it('모의 방 묶음에 구역별 값이 다 있다', async () => {
    const { status, body } = await get('/api/demo/derived');
    assert.equal(status, 200);
    for (const k of ['exp', 'todayLine', 'titles', 'medals', 'rankSeries', 'overtakes', 'milestones', 'segmentRecords', 'personalBest', 'relay', 'weeklyBoss', 'reachForecast', 'hexagon', 'score', 'news', 'race', 'rivals'])
      assert.ok(k in body, k);
    assert.equal(body.today, '2026-12-17');
    assert.equal(body.members.length, 7); // 여섯 + 구경만 한 명 (demo-spectator.json)
    // 총 경험치는 10진 문자열, 표시용 글자 같이
    const e = body.exp.demo00000003;
    assert.match(e.totalExp, /^\d+$/);
    assert.match(e.formatExp, /[조억만]$/);
    assert.equal(typeof body.todayLine.text, 'string');
    assert.ok(body.score.members.every((m: any) => ['새싹', '풀잎', '단풍', '황금단풍', '별단풍', '무지개단풍'].includes(m.grade)));
    assert.equal(body.race.lines.length, 7); // 레이스 선은 구경만 멤버도 (기록 구역)
  });

  it('숨긴 멤버는 빠지고 ocid 는 안 나간다. 기록이 바뀌면 다시 계산', async () => {
    const first = await get(`/api/rooms/${CODE}/derived`);
    assert.equal(first.status, 200);
    assert.ok(!JSON.stringify(first.body).includes('ocid'));
    assert.equal(first.body.members.length, 6);
    room = { ...room, refreshedAt: room.refreshedAt + 1, members: room.members.map((m, i) => (i === 0 ? { ...m, hidden: true } : m)) };
    const second = await get(`/api/rooms/${CODE}/derived`);
    assert.equal(second.body.members.length, 5);
    assert.ok(!('demo00000001' in second.body.exp));
  });

  it('모의 방 소식 피드에 장비 소식이 섞인다', async () => {
    const { body } = await get('/api/demo/derived');
    const texts = body.news.flatMap((g: any) => g.items.map((n: any) => n.text));
    assert.ok(texts.includes('꾸준토끼 무기 22성'), texts.join(' / '));
    const today = body.news.find((g: any) => g.d === '2026-12-17');
    assert.ok(today.items.some((n: any) => n.kind.startsWith('equip:') && n.memberId === 'demo00000001'));
  });

  it('저장된 방의 장비 소식도 피드에 섞인다', async () => {
    room = { ...room, refreshedAt: room.refreshedAt + 1, members: room.members.map((m, i) => (i === 1 ? { ...m, equipment: { v: 1, full: [], history: [], card: null, news: [{ d: '2026-12-17', text: '주말전사 무기 25성', score: 90, kind: 'star', slot: '무기' }] } } : m)) as never };
    const { body } = await get(`/api/rooms/${CODE}/derived`);
    assert.ok(body.news.flatMap((g: any) => g.items.map((n: any) => n.text)).includes('주말전사 무기 25성'));
  });

  it('모의 방 변형: 첫날 (멤버마다 점 하나) 과 빈 방', async () => {
    const day1 = (await get('/api/demo/derived?v=day1')).body;
    assert.equal(day1.firstDay, true);
    assert.equal(day1.members.length, 7);
    const empty = (await get('/api/demo/derived?v=empty')).body;
    assert.equal(empty.members.length, 0);
  });

  it('없는 방은 404, 쓰기는 405', async () => {
    assert.equal((await get('/api/rooms/zzzzzzzzzz/derived')).status, 404);
    assert.equal((await get('/api/rooms/BAD/derived')).status, 404);
    assert.equal((await fetch(`${base}/api/demo/derived`, { method: 'POST' })).status, 405);
  });

  it('TFT 방은 어댑터를 못 받으면 메이플 모양이 아니라 game_unavailable (503)', async () => {
    const warn = console.warn;
    const logged: string[] = [];
    console.warn = (...a: unknown[]) => void logged.push(a.join(' '));
    try {
      const { status, body } = await get('/api/rooms/tftroomabc/derived');
      assert.equal(status, 503);
      assert.equal(body.error, 'game_unavailable');
      assert.ok(!('exp' in body) && !('members' in body));
    } finally {
      console.warn = warn;
    }
    assert.equal(logged.length, 1);
    assert.match(logged[0], /tft/);
  });

  it('스포트라이트도 같은 응답', async () => {
    const { spotlightRoute } = await import('./spotlight.ts');
    const route = spotlightRoute({ getRoom: (c: string) => (c === 'tftroomabc' ? tftRoom : null), adapter: () => { throw new Error('game_unavailable'); } } as never, demoPath);
    const srv = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://local');
      if (!(await route(req, res, url, url.pathname.split('/').filter(Boolean)))) res.writeHead(404).end();
    });
    const b = await listen(srv);
    const w = console.warn;
    console.warn = () => {};
    try {
      const res = await fetch(b + '/api/rooms/tftroomabc/spotlight');
      assert.equal(res.status, 503);
      assert.equal(((await res.json()) as any).error, 'game_unavailable');
    } finally {
      console.warn = w;
      await new Promise<void>((r) => srv.close(() => r()));
    }
  });
});
