// 방 몫 풀: 방이 적은 날 남는 몫을 먼저 온 방이 더 쓰되, 어떤 방 수에서도 합이 풀 (방 상한 x 보장 몫) 을 안 넘음
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NexonMapleClient, type Fetcher } from './collect/nexon.ts';
import { MapleRoomStore, MAX_ROOMS, ROOM_DAILY_CALLS, type StoreOptions } from './store.ts';

const START = Date.parse('2026-12-18T03:00:00Z');
const BASE = ROOM_DAILY_CALLS;
const POOL = BASE * MAX_ROOMS;

function setup(options: StoreOptions = {}) {
  const fetcher: Fetcher = async () => ({ status: 200, json: async () => ({}) });
  let t = START;
  const store = new MapleRoomStore(new NexonMapleClient('k', fetcher, 0, 900, ''), '', () => t, { roomPoolCalls: POOL, createsPerIpPerDay: 1000, ...options });
  const codes: string[] = [];
  const addRoom = (): string => {
    const made = store.createRoom('x', `1.1.1.${codes.length}`);
    if (typeof made === 'string') throw new Error(made);
    codes.push(made.room.code);
    return made.room.code;
  };
  /** 방 몫이 다할 때까지 쓴 호출 수 (방 계량기와 같은 길) */
  const drain = (code: string): number => {
    const room = store.getRoom(code)!;
    const meter = (store as unknown as { meter(r: unknown): { spend(): void } }).meter(room);
    let n = 0;
    for (;;) {
      try {
        meter.spend();
        n += 1;
      } catch {
        return n;
      }
    }
  };
  return { store, addRoom, codes, drain, advance: (ms: number) => (t += ms) };
}

describe('방 몫 풀', () => {
  it('방이 하나면 보장 몫보다 많이 쓴다 (과거 채우기가 빨라짐), 단 오늘 더 생길 방 몫은 남김', () => {
    const { store, addRoom, drain } = setup();
    const code = addRoom();
    // 풀 720 - 오늘 더 만들 수 있는 방 4 (하루 생성 5 - 1) x 36 = 576
    assert.equal(store.quotaLeft(code), POOL - 4 * BASE);
    assert.equal(drain(code), POOL - 4 * BASE);
    assert.equal(store.quotaLeft(code), 0);
  });

  it('방 20개가 모두 한도까지 써도 합이 풀 이하, 방마다 보장 몫은 받는다', () => {
    const { store, addRoom, codes, drain } = setup({ createsPerDay: 1000 });
    for (let i = 0; i < MAX_ROOMS; i += 1) addRoom();
    let total = 0;
    for (const code of codes) {
      assert.equal(store.quotaLeft(code), BASE, '방 상한이 차면 한도는 보장 몫');
      const used = drain(code);
      assert.equal(used, BASE);
      total += used;
    }
    assert.ok(total <= POOL, `합 ${total} <= ${POOL}`);
  });

  it('방 하나가 크게 쓴 뒤 방이 열 개까지 늘어도 새 방은 보장 몫을 받고, 합은 풀을 안 넘는다', () => {
    const { addRoom, codes, drain } = setup({ createsPerDay: 10 });
    const first = addRoom();
    const big = drain(first);
    assert.ok(big > BASE);
    let total = big;
    for (let i = 1; i < 10; i += 1) {
      const code = addRoom();
      const used = drain(code);
      assert.ok(used >= BASE, `방 ${i} 사용 ${used}`);
      total += used;
    }
    assert.equal(codes.length, 10);
    assert.ok(total <= POOL, `합 ${total} <= ${POOL}`);
  });

  it('하루 생성 상한 안의 방이 중간에 생겨도 먼저 쓴 방 때문에 보장 몫을 못 받는 일이 없다', () => {
    const { addRoom, drain } = setup();
    const first = addRoom();
    let total = drain(first);
    for (let i = 0; i < 4; i += 1) {
      const used = drain(addRoom());
      assert.ok(used >= BASE, `방 ${i + 1} 사용 ${used}`);
      total += used;
    }
    assert.ok(total <= POOL, `합 ${total} <= ${POOL}`);
  });

  it('다음 날은 다시 처음부터', () => {
    const { store, addRoom, drain, advance } = setup();
    const code = addRoom();
    drain(code);
    advance(86400e3);
    assert.ok(store.quotaLeft(code) >= BASE);
  });

  it('풀을 안 주면 (방 몫만 준 시험) 한도는 방 몫 그대로', () => {
    const { store, addRoom } = setup({ roomDailyCalls: 10, roomPoolCalls: undefined });
    assert.equal(store.quotaLeft(addRoom()), 10);
  });
});
