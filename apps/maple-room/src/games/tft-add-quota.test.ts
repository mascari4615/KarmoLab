/**
 * TFT 멤버 추가와 갱신의 호출 몫 시험 (보안 점검: 방별 속도 제한이 메이플 추가와 같은 수준이어야 함).
 * 가짜 원본이 Riot 호출 수를 세어, 몫을 넘은 추가가 Riot 를 한 번도 안 부르는지 확인
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MapleRoomStore, MAX_MEMBERS_PER_ROOM, MISSING_CACHE_MAX_ENTRIES, ROOM_TFT_ADD_DAILY_ATTEMPTS, type StoreOptions, ROOM_TFT_DAILY_CALLS, TFT_KEEP_PER_MEMBER, TFT_KEEP_PER_OPEN_SEAT } from '../store.ts';
import { NexonMapleClient, type Fetcher } from '../collect/nexon.ts';
import { RiotMeter } from './riot-meter.ts';
import { createFakeTftSource } from './tft-fake-source.ts';
import type { TftSource } from './tft-source.ts';

// 키 없는 환경이 기본 (사용자 환경 변수에 영향받지 않게)
delete process.env.RIOT_API_KEY;
delete process.env.TFT_FIXTURES;

// 레지스트리가 TFT 를 열도록 (원본과 계량기는 시험이 직접 주입)
before(() => {
  process.env.TFT_FIXTURES = '1';
});

const DAY = 86_400_000;
const tmpState = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-tft-quota-')), 'state.json');
const nexonClient = () => new NexonMapleClient('k', (async () => ({ status: 404, json: async () => ({}) })) as Fetcher, 0);

/** 호출을 세는 가짜 원본. 'FakeNotFound' 로 시작하는 이름은 없는 계정 */
function countingSource() {
  const fake = createFakeTftSource();
  const calls = { getPuuid: 0, getLeague: 0, listMatchIds: 0, getMatch: 0, total: 0 };
  const bump = (k: keyof typeof calls) => {
    calls[k] += 1;
    calls.total += 1;
  };
  const source: TftSource = {
    getPuuid: (...a) => (bump('getPuuid'), fake.getPuuid(...a)),
    getLeague: (...a) => (bump('getLeague'), fake.getLeague(...a)),
    listMatchIds: (...a) => (bump('listMatchIds'), fake.listMatchIds(...a)),
    getMatch: (...a) => (bump('getMatch'), fake.getMatch(...a)),
  };
  return { source, calls };
}

function setup(options: StoreOptions = {}, start = Date.parse('2026-12-20T03:00:00Z')) {
  const clock = { t: start };
  const now = () => clock.t;
  const { source, calls } = countingSource();
  const meter = new RiotMeter(100000, now);
  const store = new MapleRoomStore(nexonClient(), tmpState(), now, { createsPerDay: 1000, tft: { source, meter, hasKey: true, now, fake: true }, ...options });
  const room = () => (store.createRoom('t', '', 'tft') as { room: { code: string } }).room.code;
  return { store, calls, clock, room };
}

describe('TFT 멤버 추가 몫', () => {
  it('방 몫을 넘은 추가는 Riot 를 한 번도 안 부르고 add_quota', async () => {
    const { store, calls, room } = setup({ roomTftAddDailyAttempts: 3 });
    const code = room();
    for (let i = 0; i < 3; i += 1) assert.equal((await store.addMember(code, `FakeNotFound${i}#KR1`)).ok, false);
    assert.equal(calls.total, 3, '없음 3번 = 계정 조회 3번');
    await assert.rejects(store.addMember(code, 'Brand New#KR1'), { message: 'add_quota' });
    await assert.rejects(store.addMember(code, 'FakeNotFound9#KR1'), { message: 'add_quota' });
    assert.equal(calls.total, 3, '몫 밖은 호출 0');
  });

  it('서비스 전체 몫을 넘으면 다른 방도 호출 0', async () => {
    const { store, calls, room } = setup({ tftAddDailyAttempts: 2 });
    const a = room();
    const b = room();
    await store.addMember(a, 'FakeNotFound1#KR1');
    await store.addMember(b, 'FakeNotFound2#KR1');
    const before = calls.total;
    await assert.rejects(store.addMember(b, 'Someone Else#KR1'), { message: 'add_quota' });
    assert.equal(calls.total, before);
  });

  it('없음 기억 열쇠는 대소문자, 앞뒤 공백, NFC 가 같으면 한 칸: 세 철자가 호출 1번', async () => {
    const { store, calls, room } = setup();
    const code = room();
    assert.equal((await store.addMember(code, 'FakeNotFoundMascari#KR1')).ok, false);
    assert.equal(calls.total, 1);
    for (const spelling of ['fakenotfoundmascari#kr1', '  FAKENOTFOUNDMASCARI#KR1 ']) {
      const r = await store.addMember(code, spelling);
      assert.deepEqual(r, { ok: false, error: 'not_found' });
    }
    assert.equal(calls.total, 1, '두 철자는 기억에서 막힘');
    // 같은 이름의 NFD 철자 (조합형 한글) 도 같은 칸
    const nfd = 'FakeNotFound한글#KR1';
    await store.addMember(code, nfd.normalize('NFC'));
    const n = calls.total;
    assert.deepEqual(await store.addMember(code, nfd.normalize('NFD')), { ok: false, error: 'not_found' });
    assert.equal(calls.total, n);
    // 기억에서 막힌 시도는 시도 몫을 안 씀
    assert.equal(store.getRoom(code)!.tftAddCalls?.count, 2);
  });

  it('이미 있는 멤버 (보이는 멤버, 철자만 다름) 는 호출 0, 몫도 안 씀', async () => {
    const { store, calls, room } = setup();
    const code = room();
    assert.equal((await store.addMember(code, 'Old Timer#KR1')).ok, true);
    await store.idle(code);
    const before = calls.total;
    const tries = store.getRoom(code)!.tftAddCalls!.count;
    for (const s of ['Old Timer#KR1', 'old timer#kr1', ' OLD TIMER#KR1']) {
      const r = await store.addMember(code, s);
      assert.equal(r.ok, false);
      assert.equal((r as { error: string }).error, 'duplicate');
      assert.equal((r as { member?: { riotId?: string } }).member?.riotId, 'Old Timer#KR1', '기존 멤버를 같이 돌려줌');
    }
    assert.equal(calls.total, before);
    assert.equal(store.getRoom(code)!.tftAddCalls!.count, tries);
  });

  it('보이는 멤버 상한 (12) 과 저장 상한 (24, 숨김 포함) 은 호출 0', async () => {
    const { store, calls, room } = setup();
    const code = room();
    for (let i = 0; i < MAX_MEMBERS_PER_ROOM; i += 1) assert.equal((await store.addMember(code, `Member${String(i).padStart(2, '0')}#KR1`)).ok, true, `추가 ${i}`);
    let before = calls.total;
    assert.deepEqual(await store.addMember(code, 'One More#KR1'), { ok: false, error: 'full' });
    assert.equal(calls.total, before);
    // 저장 상한: 숨긴 멤버를 24명까지 채운 방
    const room2 = store.getRoom(code)!;
    for (let i = 0; i < 12; i += 1) {
      const m = structuredClone(room2.members[i]);
      m.id = `hidden${i}`.padEnd(12, 'x');
      m.pid = `p${i}`.padEnd(12, 'x');
      m.riotId = `Hidden${i}#KR1`;
      m.hidden = true;
      room2.members.push(m);
    }
    for (let i = 0; i < 12; i += 1) room2.members[i].hidden = true;
    before = calls.total;
    assert.deepEqual(await store.addMember(code, 'Brand New#KR1'), { ok: false, error: 'full' });
    assert.equal(calls.total, before, '저장 상한 24 는 Riot 호출 전에 거절');
  });

  it('KST 다음 날 몫이 다시 열림', async () => {
    const { store, calls, clock, room } = setup({ roomTftAddDailyAttempts: 1 });
    const code = room();
    await store.addMember(code, 'FakeNotFound1#KR1');
    await assert.rejects(store.addMember(code, 'FakeNotFound2#KR1'), { message: 'add_quota' });
    assert.equal(calls.total, 1);
    clock.t += DAY;
    assert.deepEqual(await store.addMember(code, 'FakeNotFound2#KR1'), { ok: false, error: 'not_found' });
    assert.equal(calls.total, 2);
  });

  it('메이플 추가 몫과 따로 셈, 기본 몫은 방당 24', () => {
    assert.equal(ROOM_TFT_ADD_DAILY_ATTEMPTS, 24);
    const { store, room } = setup();
    const code = room();
    assert.equal(store.getRoom(code)!.addCalls, undefined);
  });
});

describe('TFT 방 Riot 호출 몫 (갱신)', () => {
  it('방 몫이 다하면 갱신이 거기서 멈추고 전역 계량기도 더는 안 줄어듦', async () => {
    const { source, calls } = countingSource();
    const clock = { t: Date.parse('2026-12-20T03:00:00Z') };
    const now = () => clock.t;
    const meter = new RiotMeter(100000, now);
    const store = new MapleRoomStore(nexonClient(), tmpState(), now, { createsPerDay: 1000, roomTftDailyCalls: 30, tft: { source, meter, hasKey: true, now, fake: true } });
    const code = (store.createRoom('t', '', 'tft') as { room: { code: string } }).room.code;
    // 추가도 같은 방 몫을 쓰므로 몫이 다하면 거기서 멈춤 (멈춰도 됨)
    for (let i = 0; i < 8; i += 1) await store.addMember(code, `Member${i}#KR1`).catch(() => undefined);
    const members = store.getRoom(code)!.members.length;
    assert.ok(members >= 1 && members < 8, `멤버 ${members}`);
    clock.t += DAY;
    calls.total = 0;
    const left0 = meter.left;
    await store.runDaily(code);
    await store.runDaily(code);
    assert.ok(calls.total <= 30, `방 몫 30 을 넘음: ${calls.total}`);
    assert.equal(left0 - meter.left, calls.total, '전역 차감 = 실제 호출');
    clock.t += DAY;
    calls.total = 0;
    await store.runDaily(code);
    assert.ok(calls.total > 0, '다음 날 다시 열림');
  });
});

describe('방 몫이 다했을 때 화면에 나가는 값', () => {
  it('남은 조회 = 방 몫과 전역 중 작은 쪽, 갱신은 quota, 멈춘 이유를 남김', async () => {
    const { source } = countingSource();
    const clock = { t: Date.parse('2026-12-20T03:00:00Z') };
    const now = () => clock.t;
    const meter = new RiotMeter(100000, now);
    const store = new MapleRoomStore(nexonClient(), tmpState(), now, { createsPerDay: 1000, roomTftDailyCalls: 12, tft: { source, meter, hasKey: true, now, fake: true } });
    const code = (store.createRoom('t', '', 'tft') as { room: { code: string } }).room.code;
    assert.equal(store.quotaLeft(code, 'tft'), 12);
    for (let i = 0; i < 4; i += 1) await store.addMember(code, `Member${i}#KR1`).catch(() => undefined);
    await store.runDaily(code);
    assert.equal(store.quotaLeft(code, 'tft'), 0);
    assert.ok(meter.left > 0);
    assert.equal(store.getRoom(code)!.runs!.tft!.lastRun!.stop, 'quota');
    clock.t += 3600e3;
    assert.deepEqual(store.refresh(code, 'tft'), { ok: false, error: 'quota' });
  });
  it('기본 방 몫: 8명이 최근 20판을 첫날에 받을 만큼', () => {
    const seats = (MAX_MEMBERS_PER_ROOM - 8) * TFT_KEEP_PER_OPEN_SEAT + 8 * TFT_KEEP_PER_MEMBER;
    assert.ok(ROOM_TFT_DAILY_CALLS - seats >= 8 * 23, `${ROOM_TFT_DAILY_CALLS} - ${seats}`);
  });
});

describe('없음 기억 상한', () => {
  it('서로 다른 없음이 상한을 넘어도 기억 수가 상한 안', async () => {
    const { store, room } = setup({ roomTftAddDailyAttempts: 1e9, tftAddDailyAttempts: 1e9, roomTftDailyCalls: 1e9 });
    const code = room();
    const n = MISSING_CACHE_MAX_ENTRIES + 50;
    for (let i = 0; i < n; i += 1) await store.addMember(code, `FakeNotFound${i}#KR1`);
    const size = (store as unknown as { missing: Map<string, number> }).missing.size;
    assert.ok(size <= MISSING_CACHE_MAX_ENTRIES, `기억 ${size}`);
  });
});
