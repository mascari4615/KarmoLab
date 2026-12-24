/**
 * 게임 이음새 시험. 어댑터 위임, 레지스트리 규칙, 옛 저장본 호환, 방 생성과 GET /api/games.
 * 하루 호출 예산 동작은 기존 시험 (budget-fairness, store-quota 등) 이 그대로 통과해야 함
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { createHandler } from '../app.ts';
import { MapleRoomStore } from '../store.ts';
import { NexonMapleClient, type CallMeter, type Fetcher } from '../collect/nexon.ts';
import { listen } from '../test-listen.ts';
import { createMapleAdapter } from './maple.ts';
import { DEFAULT_GAME, GAMES, gameIds, gameList, getAdapter, isAvailableGame } from './registry.ts';

// 이 파일은 키 없는 환경이 기본 (사용자 환경 변수에 RIOT_API_KEY 가 있어도 영향 없게). 프로세스마다 따로 도는 파일이라 되돌릴 필요 없음
delete process.env.RIOT_API_KEY;
delete process.env.TFT_FIXTURES;

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const publicDir = path.join(appRoot, 'public');
const demoPath = path.join(appRoot, 'fixtures', 'demo-room.json');

/** 호출 기록을 남기는 가짜 클라이언트 (넥슨 클라이언트의 필요한 면만) */
function spyClient() {
  const log: unknown[][] = [];
  const point = { point: { d: '2026-12-18', lv: 280, rate: 12.5, power: 1, union: null }, meta: { name: 'a', cls: 'c', world: 'w', guild: '', created: '2026-01-01' }, unionFetched: false };
  const client = {
    hasKey: true,
    callsLeft: 123,
    async ocidOrMissing(...args: unknown[]) {
      log.push(['ocidOrMissing', ...args]);
      return args[0] === '없는닉' ? 'missing' : args[0] === '모름' ? null : 'ocid-abcdefghijklmnop';
    },
    async point(...args: unknown[]) {
      log.push(['point', ...args]);
      return point;
    },
  };
  return { client: client as unknown as NexonMapleClient, log, point };
}

describe('maple adapter', () => {
  it('클라이언트에 같은 인자로 위임한다', async () => {
    const { client, log, point } = spyClient();
    const adapter = createMapleAdapter(client);
    const meter: CallMeter = { spend() {} };
    assert.deepEqual(await adapter.resolveId('닉', meter), { id: 'ocid-abcdefghijklmnop', display: 'ocid-abcdefg' });
    assert.equal(await adapter.resolveId('없는닉'), 'missing');
    assert.equal(await adapter.resolveId('모름'), null);
    assert.equal(await adapter.snapshot('o', '2026-12-17', meter, true), point);
    await adapter.snapshot('o');
    assert.deepEqual(log[0], ['ocidOrMissing', '닉', meter]);
    assert.deepEqual(log[3], ['point', 'o', '2026-12-17', meter, true]);
    assert.deepEqual(log[4], ['point', 'o', undefined, undefined, undefined]);
  });

  it('호출 수와 키는 클라이언트 값을 그대로 읽는다', () => {
    const { client } = spyClient();
    const adapter = createMapleAdapter(client);
    assert.equal(adapter.callsLeft, 123);
    assert.equal(adapter.hasKey, true);
    assert.equal(adapter.id, 'maple');
    assert.equal(adapter.supportsBackfill, true);
  });

  it('표시 훅: 순위 숫자와 글자', () => {
    const adapter = createMapleAdapter(spyClient().client);
    assert.equal(adapter.progress({ lv: 280, rate: 50 }), 280.5);
    assert.equal(adapter.progress({ lv: 280, rate: null }), 280);
    assert.equal(adapter.formatProgress({ lv: 280, rate: 12.5 }), 'Lv.280 12.5%');
    assert.equal(adapter.formatProgress({ lv: 280, rate: null }), 'Lv.280');
    assert.equal(adapter.levelLabel({ lv: 280, rate: null }), 'Lv.280');
  });
});

describe('game registry', () => {
  it('메이플은 늘 열림, TFT 는 환경에 따라 (키 없으면 닫힘)', () => {
    assert.deepEqual(gameIds(), ['maple', 'tft', 'lol', 'steam', 'loa']);
    assert.equal(DEFAULT_GAME, 'maple');
    assert.equal(isAvailableGame('maple'), true);
    assert.equal(isAvailableGame('tft'), false);
    assert.equal(isAvailableGame('nope'), false);
    assert.equal(isAvailableGame(undefined), false);
    assert.equal(GAMES.tft.status, 'env');
    assert.equal(isAvailableGame('tft', { RIOT_API_KEY: 'x' }), true);
    assert.equal(isAvailableGame('tft', { TFT_FIXTURES: '1' }), true);
    assert.equal(isAvailableGame('tft', { RIOT_API_KEY: '  ' }), false);
    assert.equal(isAvailableGame('tft', { TFT_FIXTURES: '0' }), false);
    // 롤은 롤토체스 키로 열리지 않음 (라이엇은 앱마다 키가 다름)
    assert.deepEqual([isAvailableGame('lol', { RIOT_API_KEY: 'x' }), isAvailableGame('lol', { RIOT_LOL_API_KEY: 'x' }), isAvailableGame('steam', { STEAM_API_KEY: 'x' }), isAvailableGame('loa', { STEAM_API_KEY: 'x' }), isAvailableGame('loa', { LOSTARK_API_KEY: 'x' })], [false, true, true, false, true]);
  });

  it('getAdapter: 열린 게임은 어댑터, 아니면 game_unavailable', () => {
    const { client } = spyClient();
    assert.equal(getAdapter('maple', { nexon: client }).id, 'maple');
    assert.throws(() => getAdapter('tft', { nexon: client }), { message: 'game_unavailable' });
    assert.throws(() => getAdapter('nope', { nexon: client }), { message: 'game_unavailable' });
  });

  it('gameList 모양', () => {
    assert.deepEqual(gameList(), [
      { id: 'maple', name: '메이플스토리', available: true },
      { id: 'tft', name: '전략적 팀 전투', available: false, reason: 'no_key' },
      { id: 'lol', name: '롤', available: false, reason: 'no_key' },
      { id: 'steam', name: '스팀', available: false, reason: 'no_key' },
      { id: 'loa', name: '로스트아크', available: false, reason: 'no_key' },
    ]);
    assert.equal(gameList({ TFT_FIXTURES: '1' })[1].available, true);
    assert.equal('reason' in gameList({ RIOT_API_KEY: 'k' })[1], false);
  });
});

const noNexon: Fetcher = async () => ({ status: 404, json: async () => ({}) });
const tmpState = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-game-')), 'state.json');

describe('room game field', () => {
  it('game 칸이 없는 옛 저장본은 maple 로 읽고 다음 저장에 칸이 써진다 (버전 그대로)', () => {
    const statePath = tmpState();
    const old = { code: 'ABCDEFGHJK', name: '옛방', createdAt: 1, refreshedAt: 0, editKeyHash: 'x', members: [] };
    fs.writeFileSync(statePath, JSON.stringify({ version: 1, rooms: { ABCDEFGHJK: old } }));
    const store = new MapleRoomStore(new NexonMapleClient('k', noNexon, 0), statePath);
    assert.equal(store.getRoom('ABCDEFGHJK')?.game, 'maple');
    store.persist();
    const saved = JSON.parse(fs.readFileSync(statePath, 'utf8')) as { version: number; rooms: Record<string, { game?: string }> };
    assert.equal(saved.version, 1);
    assert.equal(saved.rooms.ABCDEFGHJK.game, 'maple');
  });
});

describe('POST /api/rooms game, GET /api/games', () => {
  async function withServer(run: (base: string) => Promise<void>) {
    const store = new MapleRoomStore(new NexonMapleClient('k', noNexon, 0), tmpState(), undefined, { createsPerDay: 1000 });
    const server = http.createServer(createHandler(store, publicDir, demoPath, { accessLog: null }));
    const base = await listen(server);
    try {
      await run(base);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
  const create = (base: string, body: unknown) => fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  it('game 생략과 maple 은 maple 방, tft 와 알 수 없는 값은 400 game_unavailable', async () => {
    await withServer(async (base) => {
      const a = await create(base, { name: 'a' });
      assert.equal(a.status, 200);
      assert.equal(((await a.json()) as { game: string }).game, 'maple');
      const b = await create(base, { name: 'b', game: 'maple' });
      assert.equal(b.status, 200);
      assert.equal(((await b.json()) as { game: string }).game, 'maple');
      for (const game of ['tft', 'nope', 7, '']) {
        const bad = await create(base, { name: 'c', game });
        assert.equal(bad.status, 400);
        assert.deepEqual(await bad.json(), { error: 'game_unavailable' });
      }
    });
  });

  it('GET /api/games', async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/api/games`);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), [
        { id: 'maple', name: '메이플스토리', available: true },
        { id: 'tft', name: '전략적 팀 전투', available: false, reason: 'no_key' },
        { id: 'lol', name: '롤', available: false, reason: 'no_key' },
        { id: 'steam', name: '스팀', available: false, reason: 'no_key' },
        { id: 'loa', name: '로스트아크', available: false, reason: 'no_key' },
      ]);
      assert.equal((await fetch(`${base}/api/games`, { method: 'POST' })).status, 405);
    });
  });
});
