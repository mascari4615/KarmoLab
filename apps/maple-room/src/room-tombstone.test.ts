/**
 * 정리된 방 묘비 시험. 없는 방 404 의 이유 (retired, unknown), 존재 확인 (?check=1), 저장과 옛 저장본 읽기, 90일 500개 상한
 */
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from './app.ts';
import { MapleRoomStore, TOMBSTONE_MAX, TOMBSTONE_TTL_MS } from './store.ts';
import { NexonMapleClient, type Fetcher } from './collect/nexon.ts';
import { listen } from './test-listen.ts';

const DAY = 86400e3;
const T0 = Date.parse('2026-12-18T03:00:00Z');
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirs: string[] = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const fetcher: Fetcher = async () => ({ status: 200, json: async () => ({}) });
function setup(statePath?: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-tomb-'));
  dirs.push(dir);
  const file = statePath ?? path.join(dir, 's.json');
  let t = T0;
  const store = new MapleRoomStore(new NexonMapleClient('k', fetcher, 0, 900, ''), file, () => t, { createsPerIpPerDay: 1000, createsPerDay: 1000 });
  return { store, file, advance: (ms: number) => (t += ms) };
}
const make = (store: MapleRoomStore, i: number): string => {
  const made = store.createRoom('x', `1.1.1.${i % 250}`);
  if (typeof made === 'string') throw new Error(made);
  return made.room.code;
};

describe('정리된 방 묘비', () => {
  it('정리된 방은 시각이 남고, 처음 보는 코드는 null', () => {
    const { store, advance } = setup();
    const code = make(store, 1);
    assert.equal(store.retiredAt(code), null);
    advance(2 * DAY);
    assert.equal(store.sweep(), 1);
    assert.equal(store.retiredAt(code), T0 + 2 * DAY);
    assert.equal(store.retiredAt('abcdefghijkl'), null);
  });

  it('저장하고 다시 읽어도 남음, 묘비 칸이 없던 옛 저장본도 읽힘', () => {
    const { store, file, advance } = setup();
    const code = make(store, 1);
    advance(2 * DAY);
    store.sweep();
    const again = new MapleRoomStore(new NexonMapleClient('k', fetcher, 0, 900, ''), file, () => T0 + 2 * DAY, {});
    assert.equal(again.retiredAt(code), T0 + 2 * DAY);
    const old = JSON.parse(fs.readFileSync(file, 'utf-8'));
    delete old.retired;
    fs.writeFileSync(file, JSON.stringify(old));
    const legacy = new MapleRoomStore(new NexonMapleClient('k', fetcher, 0, 900, ''), file, () => T0 + 2 * DAY, {});
    assert.equal(legacy.retiredAt(code), null);
  });

  it('90일이 지나면 없는 셈, 다음 정리 때 비움', () => {
    const { store, file, advance } = setup();
    const first = make(store, 1);
    advance(2 * DAY);
    store.sweep();
    advance(TOMBSTONE_TTL_MS + DAY);
    assert.equal(store.retiredAt(first), null);
    const second = make(store, 2);
    advance(2 * DAY);
    store.sweep();
    assert.notEqual(store.retiredAt(second), null);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf-8')).retired[first], undefined);
  });

  it('500개 넘으면 오래된 것부터 버림', () => {
    const { store, advance } = setup();
    // 상태에 직접 채움 (방 500개를 만들 수는 없음)
    const priv = store as unknown as { bury(code: string, now: number): void };
    for (let i = 0; i < TOMBSTONE_MAX + 5; i++) priv.bury(`c${String(i).padStart(11, '0')}`, T0 + i);
    advance(0);
    assert.equal(store.retiredAt('c' + '0'.repeat(11)), null);
    assert.notEqual(store.retiredAt(`c${String(TOMBSTONE_MAX + 4).padStart(11, '0')}`), null);
    assert.notEqual(store.retiredAt(`c${String(5).padStart(11, '0')}`), null);
  });
});

describe('GET /api/rooms/:code 404 이유', () => {
  it('정리된 방은 retired + retiredAt, 모르는 코드는 unknown, 방 정보는 그 밖에 없음', async () => {
    const { store, advance } = setup();
    const code = make(store, 1);
    advance(2 * DAY);
    store.sweep();
    const server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), { accessLog: null }));
    const base = await listen(server);
    try {
      const gone = await fetch(`${base}/api/rooms/${code}`);
      assert.equal(gone.status, 404);
      assert.deepEqual(await gone.json(), { error: 'no_room', reason: 'retired', retiredAt: T0 + 2 * DAY });
      const none = await fetch(`${base}/api/rooms/zzzzzzzzzzzz`);
      assert.equal(none.status, 404);
      assert.deepEqual(await none.json(), { error: 'no_room', reason: 'unknown' });
      // 존재 확인도 같은 이유를 줌, 있는 방은 열람 시각을 건드리지 않고 exists 만
      assert.equal((await fetch(`${base}/api/rooms/${code}?check=1`)).status, 404);
      const live = make(store, 2);
      const ok = await fetch(`${base}/api/rooms/${live}?check=1`);
      assert.equal(ok.status, 200);
      assert.deepEqual(await ok.json(), { exists: true });
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});
