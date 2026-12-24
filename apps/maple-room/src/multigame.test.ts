/**
 * 한 방 여러 게임 시험 (멤버마다 game, 방 보기, 게임별 몫과 어댑터).
 * - 옛 저장본 3종 (메이플, TFT 방, 빈 방) 이 새 모양으로 읽힘
 * - roomView: 메이플 2 + TFT 2 방에서 보기마다 자기 멤버 (투표 저장 키도 보기별)
 * - 추가: '#' 있으면 TFT 자동 판정, 게임마다 따로 상한과 몫
 * - 매일 수집: TFT 멤버만 있는 방은 넥슨 호출 0, 메이플 멤버만 있는 방은 Riot 호출 0
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MapleRoomStore, detectGame, type StoreOptions } from './store.ts';
import { NexonMapleClient, type Fetcher } from './collect/nexon.ts';
import { RiotMeter } from './games/riot-meter.ts';
import { createFakeTftSource } from './games/tft-fake-source.ts';
import type { TftSource } from './games/tft-source.ts';
import { roomView, roomGames, defaultGameOf, scopeKey, codeOfKey } from './room-view.ts';
import { roomsRoute } from './routes/rooms.ts';
import { derivedRoute } from './routes/derived.ts';
import { listen } from './test-listen.ts';

delete process.env.RIOT_API_KEY;
before(() => {
  process.env.TFT_FIXTURES = '1';
});

const START = Date.parse('2026-12-18T03:00:00Z');

function setup(options: StoreOptions = {}, file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mr-multi-')), 's.json')) {
  const calls = { nexon: 0, riot: 0 };
  const fetcher: Fetcher = async (url) => {
    calls.nexon += 1;
    const u = new URL(url);
    const p = u.pathname;
    const name = u.searchParams.get('character_name');
    const ocid = u.searchParams.get('ocid') ?? '';
    const ok = (body: unknown) => ({ status: 200, json: async () => body });
    if (p.endsWith('/id')) return ok({ ocid: `${name}xxxxxxxx`.slice(0, 12) + 'rest' });
    if (p.endsWith('/character/basic')) return ok({ character_level: 250, character_exp_rate: '10.5', character_name: ocid.slice(0, 4), character_class: 'x', world_name: 'w', character_guild_name: '', character_date_create: '2020-01-01T00:00+09:00' });
    if (p.endsWith('/character/stat')) return ok({ final_stat: [] });
    if (p.endsWith('/user/union')) return ok({ union_level: 8000 });
    return ok({ item_equipment: [] });
  };
  const fake = createFakeTftSource();
  const bump = <T>(v: T): T => ((calls.riot += 1), v);
  const source: TftSource = {
    getPuuid: (...a) => fake.getPuuid(...a).then(bump),
    getLeague: (...a) => fake.getLeague(...a).then(bump),
    listMatchIds: (...a) => fake.listMatchIds(...a).then(bump),
    getMatch: (...a) => fake.getMatch(...a).then(bump),
  };
  let t = START;
  const now = () => t;
  const store = new MapleRoomStore(new NexonMapleClient('k', fetcher, 0, 900, ''), file, now, { createsPerDay: 1000, tft: { source, meter: new RiotMeter(100000, now), hasKey: true, now, fake: true }, ...options });
  const made = store.createRoom('x', '1.1.1.1');
  if (typeof made === 'string') throw new Error(made);
  return { store, calls, code: made.room.code, editKey: made.editKey, file, advance: (ms: number) => (t += ms) };
}

const names = (room: { members: Array<{ name: string }> }) => room.members.map((m) => m.name).sort();

describe('옛 저장본 읽기 (migrate)', () => {
  const stateWith = (rooms: unknown) => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mr-migrate-')), 's.json');
    fs.writeFileSync(file, JSON.stringify({ version: 1, rooms }));
    return new MapleRoomStore(new NexonMapleClient('k', (async () => ({ status: 404, json: async () => ({}) })) as Fetcher, 0, 900, ''), file, () => START, { tft: null });
  };
  const point = { d: '2026-12-17', lv: 250, rate: 1 };
  const member = (id: string, extra: object = {}) => ({ id, name: id, cls: 'x', created: '2020-01-01', series: [point], ...extra });
  const room = (code: string, extra: object) => ({ code, name: 'r', createdAt: START, refreshedAt: 0, editKeyHash: 'x', members: [], ...extra });

  it('game 칸 없는 옛 메이플 방: 멤버가 maple, 방 보기는 같은 멤버', () => {
    const store = stateWith({ aaaaaaaaaa: room('aaaaaaaaaa', { refreshedAt: 5, members: [member('m1'), member('m2')] }) });
    const r = store.getRoom('aaaaaaaaaa')!;
    assert.equal(r.game, 'maple');
    assert.deepEqual(r.members.map((m) => m.game), ['maple', 'maple']);
    assert.equal(r.refreshedAt, 5);
    assert.deepEqual(roomGames(r), ['maple']);
    assert.deepEqual(names(roomView(r, 'maple')), ['m1', 'm2']);
  });

  it('옛 TFT 방: 멤버가 tft, 갱신 시각은 TFT 칸으로 옮겨져 TFT 보기가 읽음', () => {
    const store = stateWith({ bbbbbbbbbb: room('bbbbbbbbbb', { game: 'tft', refreshedAt: 77, lastRun: { at: 80, failed: 1 }, members: [member('t1', { puuid: 'p'.repeat(20), riotId: 'Aaa#KR1' })] }) });
    const r = store.getRoom('bbbbbbbbbb')!;
    assert.equal(r.members[0].game, 'tft');
    assert.equal(defaultGameOf(r), 'tft');
    const v = roomView(r, 'tft');
    assert.equal(v.refreshedAt, 77);
    assert.deepEqual(v.lastRun, { at: 80, failed: 1 });
    assert.equal(roomView(r, 'maple').members.length, 0);
    assert.equal(roomView(r, 'maple').refreshedAt, 0);
  });

  it('빈 방: 기본 게임은 만들 때 힌트 (없으면 메이플), 보기는 빈 멤버', () => {
    const store = stateWith({ cccccccccc: room('cccccccccc', {}), dddddddddd: room('dddddddddd', { game: 'tft' }) });
    assert.equal(defaultGameOf(store.getRoom('cccccccccc')!), 'maple');
    assert.equal(defaultGameOf(store.getRoom('dddddddddd')!), 'tft');
    assert.deepEqual(roomGames(store.getRoom('cccccccccc')!), []);
  });
});

describe('방 보기와 추가', () => {
  it("'#' 이 있으면 tft, 없으면 maple 로 자동 판정", () => {
    assert.equal(detectGame('Alpha#KR1'), 'tft');
    assert.equal(detectGame('메이플닉'), 'maple');
  });

  it('메이플 2 + TFT 2 방: 보기마다 자기 멤버만, 기본은 메이플, 멤버마다 game', async () => {
    const { store, code } = setup();
    for (const n of ['aaaa', 'bbbb', 'Alpha#KR1', 'Beta#KR1']) {
      assert.equal((await store.addMember(code, n)).ok, true, n);
      await store.idle(code);
    }
    const room = store.getRoom(code)!;
    assert.deepEqual(roomGames(room), ['maple', 'tft']);
    assert.deepEqual(names(roomView(room, 'maple')), ['aaaa', 'bbbb']);
    assert.deepEqual(names(roomView(room, 'tft')), ['Alpha', 'Beta']);
    assert.equal(defaultGameOf(room), 'maple');
    // 같은 멤버 객체 (보기에서 고친 값이 원본에 닿음), 방 이름과 설정은 같은 참조
    assert.equal(roomView(room, 'tft').members[0], room.members.find((m) => m.name === 'Alpha'));
    assert.equal(roomView(room, 'tft').name, room.name);
  });

  it('파생 API: 게임마다 자기 멤버만 (default = 메이플), 옛 모양 유지', async () => {
    const { store, code } = setup();
    for (const n of ['aaaa', 'bbbb', 'Alpha#KR1', 'Beta#KR1']) {
      await store.addMember(code, n);
      await store.idle(code);
    }
    const route = derivedRoute(store, path.resolve(import.meta.dirname, '..', 'fixtures', 'demo-room.json'));
    const server: Server = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://local');
      if (!(await route(req, res, url, url.pathname.split('/').filter(Boolean)))) res.writeHead(404).end();
    });
    const base = await listen(server);
    try {
      const get = async (q: string) => ((await (await fetch(`${base}/api/rooms/${code}/derived${q}`)).json()) as any).members.map((m: any) => m.name).sort();
      assert.deepEqual(await get(''), ['aaaa', 'bbbb']);
      assert.deepEqual(await get('?game=maple'), ['aaaa', 'bbbb']);
      assert.deepEqual(await get('?game=tft'), ['Alpha', 'Beta']);
      assert.deepEqual(await get('?game=nope'), ['aaaa', 'bbbb']);
    } finally {
      server.close();
    }
  });

  it('투표 저장 키: 메이플은 방 코드 그대로, TFT 는 코드~tft, 지울 때 방 코드로 환원', () => {
    assert.equal(scopeKey('abcdefghij', 'maple'), 'abcdefghij');
    assert.equal(scopeKey('abcdefghij', 'tft'), 'abcdefghij~tft');
    assert.equal(codeOfKey('abcdefghij~tft'), 'abcdefghij');
  });

  it('게임마다 따로 추가 몫: TFT 몫이 다해도 메이플 추가는 됨', async () => {
    const { store, code } = setup({ roomTftAddDailyAttempts: 2 });
    for (const n of ['FakeNotFound1#KR1', 'FakeNotFound2#KR1']) assert.equal((await store.addMember(code, n)).ok, false);
    await assert.rejects(store.addMember(code, 'Gamma#KR1'), { message: 'add_quota' });
    assert.equal((await store.addMember(code, 'aaaa')).ok, true);
    await store.idle(code);
  });

  it('게임마다 따로 멤버 상한과 중복 판정', async () => {
    const { store, code } = setup();
    assert.equal((await store.addMember(code, 'Abcd#KR1')).ok, true);
    const dup = await store.addMember(code, 'abcd#kr1');
    assert.equal(dup.ok, false);
    assert.equal((dup as { error: string }).error, 'duplicate');
    // 같은 이름의 메이플 멤버는 다른 게임이라 중복 아님
    assert.equal((await store.addMember(code, 'Abcd')).ok, true);
    await store.idle(code);
    assert.deepEqual(await store.addMember(code, 'abcd'), { ok: false, error: 'duplicate' });
    assert.equal(store.getRoom(code)!.members.length, 2);
  });
});

describe('방 API', () => {
  async function api() {
    const s = setup();
    const server: Server = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://local');
      if (!(await roomsRoute(s.store)(req, res, url, url.pathname.split('/').filter(Boolean)))) res.writeHead(404).end();
    });
    const base = await listen(server);
    const post = async (p: string, body: unknown) => {
      const res = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Edit-Key': s.editKey }, body: JSON.stringify(body) });
      return { status: res.status, body: (await res.json()) as any };
    };
    const get = async (p: string) => ((await (await fetch(base + p)).json()) as any);
    return { ...s, post, get, close: () => server.close() };
  }

  it('game 없이 추가하면 모양으로 판정하고 넣은 게임 보기를 돌려줌, games 목록이 생김', async () => {
    const a = await api();
    try {
      const first = await a.post(`/api/rooms/${a.code}/members`, { nickname: 'aaaa' });
      await a.store.idle(a.code);
      assert.equal(first.status, 200);
      assert.equal(first.body.game, 'maple');
      // 편집 키는 등록된 게임 전부 (멤버 없는 게임은 count 0)
      assert.deepEqual(first.body.games.map((g: any) => [g.id, g.count]), [['maple', 1], ['tft', 0], ['lol', 0], ['steam', 0], ['loa', 0]]);
      const second = await a.post(`/api/rooms/${a.code}/members`, { nickname: 'Alpha#KR1' });
      assert.equal(second.status, 200);
      assert.equal(second.body.game, 'tft');
      assert.deepEqual(second.body.members.map((m: any) => m.name), ['Alpha']);
      assert.deepEqual(second.body.games.map((g: any) => [g.id, g.count, g.available]), [['maple', 1, true], ['tft', 1, true], ['lol', 0, false], ['steam', 0, false], ['loa', 0, false]]);
      // 읽기: 기본 = 메이플, ?game=tft = TFT
      assert.deepEqual((await a.get(`/api/rooms/${a.code}`)).members.map((m: any) => m.name), ['aaaa']);
      assert.deepEqual((await a.get(`/api/rooms/${a.code}?game=tft`)).members.map((m: any) => m.name), ['Alpha']);
    } finally {
      a.close();
    }
  });

  it('입력 모양이 게임과 안 맞으면 400, 모르는 game 도 400', async () => {
    const a = await api();
    try {
      assert.equal((await a.post(`/api/rooms/${a.code}/members`, { nickname: 'bad name' })).status, 400);
      assert.equal((await a.post(`/api/rooms/${a.code}/members`, { nickname: 'aaaa', game: 'tft' })).status, 400);
      assert.equal((await a.post(`/api/rooms/${a.code}/members`, { nickname: 'aaaa', game: 'zzz' })).status, 400);
    } finally {
      a.close();
    }
  });
});

describe('매일 수집은 멤버 게임의 어댑터만', () => {
  it('TFT 멤버만 있는 방은 넥슨 호출 0, 메이플 멤버만 있는 방은 Riot 호출 0, 섞인 방은 둘 다', async () => {
    const { store, calls, code } = setup();
    const only = (store.createRoom('t', '1.1.1.2') as { room: { code: string } }).room.code;
    const mixed = (store.createRoom('m', '1.1.1.3') as { room: { code: string } }).room.code;
    await store.addMember(code, 'aaaa');
    await store.addMember(only, 'Alpha#KR1');
    await store.addMember(mixed, 'cccc');
    await store.idle(mixed);
    await store.addMember(mixed, 'Beta#KR1');
    // 최근 판 채우기는 잠금 밖에서 돌므로 방마다 끝나기를 기다린 뒤 셈
    for (const c of [code, only, mixed]) await store.idle(c);

    let n0 = calls.nexon;
    let r0 = calls.riot;
    assert.equal(await store.runDaily(only), 'ok');
    await store.idle(only);
    assert.equal(calls.nexon, n0, 'TFT 방은 넥슨 0');
    assert.ok(calls.riot > r0);

    n0 = calls.nexon;
    r0 = calls.riot;
    await store.runDaily(code);
    assert.equal(calls.riot, r0, '메이플 방은 Riot 0');
    assert.ok(calls.nexon > n0);

    n0 = calls.nexon;
    r0 = calls.riot;
    await store.runDaily(mixed);
    assert.ok(calls.nexon > n0 && calls.riot > r0, '섞인 방은 둘 다');
  });

  it('수동 갱신은 고른 게임만, 갱신 시각은 게임마다 따로', async () => {
    const { store, calls, code, advance } = setup();
    await store.addMember(code, 'aaaa');
    await store.idle(code);
    await store.addMember(code, 'Alpha#KR1');
    advance(3600e3);
    const n0 = calls.nexon;
    assert.equal(store.refresh(code, 'tft').ok, true);
    await store.idle(code);
    assert.equal(calls.nexon, n0, 'TFT 갱신은 넥슨 0');
    const room = store.getRoom(code)!;
    assert.ok((room.runs?.tft?.refreshedAt ?? 0) > 0);
    assert.equal(room.refreshedAt, 0, '메이플 갱신 시각은 그대로');
    // 메이플은 TFT 갱신의 쿨다운에 안 걸림
    assert.equal(store.refresh(code, 'maple').ok, true);
    await store.idle(code);
  });
});
