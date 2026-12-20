/**
 * 방 수 상한을 설정값 (MAPLE_ROOM_MAX_ROOMS -> StoreOptions.maxRooms) 으로 (사용자 2026-12-21, 운영 100)
 * - 방 몫은 예산을 그 상한으로 나눈 값이라 예산과 같이 움직임
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { NexonMapleClient } from './collect/nexon.ts';
import { MAX_ROOMS, MapleRoomStore, roomDailyCallsFor } from './store.ts';

const store = (maxRooms?: number) =>
  new MapleRoomStore(new NexonMapleClient('k', async () => new Response('{}'), 0), path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mr-max-')), 's.json'), undefined, { maxRooms, createsPerDay: 1000, createsPerIpPerDay: 1000 });

describe('방 수 상한 설정', () => {
  it('운영 값 (예산 20,000, 방 100) 의 방 몫은 개발 키 값 (900, 20) 보다 큼', () => {
    assert.equal(roomDailyCallsFor(20_000, 100), 160);
    assert.equal(roomDailyCallsFor(900), roomDailyCallsFor(900, MAX_ROOMS));
    assert.ok(roomDailyCallsFor(20_000, 100) > roomDailyCallsFor(900));
  });

  it('준 상한까지만 만듦, 생략하면 기본 상한', () => {
    const small = store(3);
    for (let i = 0; i < 3; i += 1) assert.equal(typeof small.createRoom('방', '', 'maple', false), 'object');
    assert.equal(small.createRoom('방', '', 'maple', false), 'full');
    const plain = store();
    for (let i = 0; i < MAX_ROOMS; i += 1) assert.equal(typeof plain.createRoom('방', '', 'maple', false), 'object');
    assert.equal(plain.createRoom('방', '', 'maple', false), 'full');
  });
});
