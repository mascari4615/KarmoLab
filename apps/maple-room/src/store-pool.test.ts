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

  // 시험 도우미: 비공개 계량기와 정리를 직접 부름
  type Priv = { retire(r: unknown, now: number): boolean; addMeter(r: unknown): { spend(): void } };
  const ADD = 90;
  const DETAIL = 90;

  it('방이 중간에 정리돼도 쓴 호출이 풀에서 안 빠져 합이 예산 900 을 안 넘는다', () => {
    const { store, addRoom, codes, drain } = setup({ createsPerDay: 1000 });
    for (let i = 0; i < MAX_ROOMS; i += 1) addRoom();
    let spent = 0;
    for (const code of codes) spent += drain(code);
    assert.equal(spent, POOL);
    // 절반 정리 (같은 날). 이월이 없으면 남은 방이 최대 540 더 쓸 수 있던 경로
    const priv = store as unknown as Priv;
    for (const code of codes.slice(0, 10)) assert.ok(priv.retire(store.getRoom(code), START));
    for (const code of codes.slice(10)) spent += drain(code);
    assert.equal(spent, POOL, '정리된 방의 사용량이 남아 더 못 씀');
    assert.ok(spent + DETAIL + ADD <= 900);
  });

  it('정리 이월은 다음 날 초기화된다', () => {
    const { store, addRoom, codes, drain, advance } = setup();
    addRoom();
    addRoom();
    drain(codes[0]);
    drain(codes[1]);
    (store as unknown as Priv).retire(store.getRoom(codes[0]), START);
    assert.equal(store.quotaLeft(codes[1]), 0);
    advance(86400e3);
    // 새 날: 다른 방 0, 오늘 더 만들 수 있는 방 5 x 36
    assert.equal(store.quotaLeft(codes[1]), POOL - 5 * BASE);
  });

  it('무작위 생성, 사용, 정리 순서에서도 (모든 방 + 정리된 방 + 상세 + 추가) <= 900', () => {
    for (const seed of [1, 7, 42, 2026]) {
      let x = seed;
      const rnd = (n: number) => {
        x = (x * 1664525 + 1013904223) % 4294967296;
        return x % n;
      };
      const { store, addRoom, codes, drain } = setup({ createsPerDay: 8, createsPerIpPerDay: 1000 });
      const priv = store as unknown as Priv;
      const live = new Set<string>();
      let adds = 0;
      for (let step = 0; step < 200; step += 1) {
        const op = rnd(4);
        if (op === 0 && live.size < MAX_ROOMS) {
          const made = store.createRoom('x', `2.2.${seed}.${step}`);
          if (typeof made !== 'string') {
            codes.push(made.room.code);
            live.add(made.room.code);
          }
        } else if (op === 1 && live.size) {
          const code = [...live][rnd(live.size)];
          const room = store.getRoom(code)!;
          const meter = (store as unknown as { meter(r: unknown): { spend(): void } }).meter(room);
          for (let k = rnd(60); k > 0; k -= 1) {
            try {
              meter.spend();
            } catch {
              break;
            }
          }
        } else if (op === 2 && live.size) {
          const code = [...live][rnd(live.size)];
          const meter = priv.addMeter(store.getRoom(code));
          for (let k = rnd(60); k > 0; k -= 1) {
            try {
              meter.spend();
              adds += 1;
            } catch {
              break;
            }
          }
        } else if (op === 3 && live.size) {
          const code = [...live][rnd(live.size)];
          assert.ok(priv.retire(store.getRoom(code), START));
          live.delete(code);
        }
      }
      // 모든 방이 한도까지 더 쓴 최악 가정
      for (const code of live) drain(code);
      // 정리된 방은 저장된 이월값으로 합산
      const retired = store['state' as never] as { retiredSpentToday?: { count: number } };
      const nonAdd = [...live].reduce((n, c) => {
        const r = store.getRoom(c)!;
        return n + Math.max(BASE, (r.calls?.count ?? 0) - (r.addCalls?.count ?? 0));
      }, retired.retiredSpentToday?.count ?? 0);
      assert.ok(nonAdd <= POOL, `seed ${seed}: 방 합 ${nonAdd} <= ${POOL}`);
      assert.ok(adds <= ADD);
      assert.ok(nonAdd + DETAIL + adds <= 900, `seed ${seed}: 합 ${nonAdd + DETAIL + adds}`);
    }
  });

  it('멤버 추가 호출은 다른 방의 풀 여유를 깎지 않는다', () => {
    const { store, addRoom, codes } = setup({ createsPerDay: 1000 });
    for (let i = 0; i < 3; i += 1) addRoom();
    const before = store.quotaLeft(codes[1]);
    const meter = (store as unknown as Priv).addMeter(store.getRoom(codes[0]));
    let n = 0;
    for (;;) {
      try {
        meter.spend();
        n += 1;
      } catch {
        break;
      }
    }
    assert.ok(n > 0);
    assert.equal(store.quotaLeft(codes[1]), before, '추가 호출이 다른 방 한도를 안 줄임');
  });
});
