// 방 몫 풀: 방이 적은 날 남는 몫을 먼저 온 방이 더 쓰되, 어떤 방 수에서도 합이 풀 (방 상한 x 보장 몫) 을 안 넘음
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { NexonMapleClient, kstDate, type Fetcher } from './collect/nexon.ts';
import { MapleRoomStore, MAX_ROOMS, ROOM_DAILY_CALLS, type StoreOptions } from './store.ts';

const START = Date.parse('2026-12-18T03:00:00Z');
const BASE = ROOM_DAILY_CALLS;
const POOL = BASE * MAX_ROOMS;

// 저장 경로를 비우면 save 가 cwd 의 임시 파일을 rename 하다 ENOENT 를 쏟음 (시험 설정 탓). 임시 폴더를 쓰고 끝에 지움 (저장은 동기라 대기할 것 없음)
const tmpDirs: string[] = [];
after(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function setup(options: StoreOptions = {}, start = START) {
  const fetcher: Fetcher = async () => ({ status: 200, json: async () => ({}) });
  let t = start;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-pool-'));
  tmpDirs.push(dir);
  const store = new MapleRoomStore(new NexonMapleClient('k', fetcher, 0, 900, ''), path.join(dir, 's.json'), () => t, { roomPoolCalls: POOL, createsPerIpPerDay: 1000, ...options });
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
  return { store, addRoom, codes, drain, advance: (ms: number) => (t += ms), now: () => t };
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

  // 시험 도우미: 비공개 계량기와 정리를 직접 부름 (정리 경로는 sweep 과 같은 retire)
  type Priv = { retire(r: unknown, now: number): boolean; addMeter(r: unknown): { spend(): void }; meter(r: unknown): { spend(): void } };
  const ADD = 90;
  const DETAIL = 90;
  const DAY = 86400e3;
  const BUDGET = 900;

  /** 시험 쪽 장부: 저장소 내부 값과 무관하게 실제로 쓴 호출을 센다 (정리된 방 포함) */
  const newLedger = () => ({ room: 0, add: 0 });

  /** 저장소가 허용한다고 알린 만큼만 (quotaLeft > 0) 한 번 씀. 허용했는데 막으면 계약 위반이라 시험 실패 */
  const spendOne = (store: MapleRoomStore, code: string): boolean => {
    if (store.quotaLeft(code) <= 0) return false;
    const room = store.getRoom(code)!;
    (store as unknown as Priv).meter(room).spend();
    return true;
  };

  /** 방들이 번갈아 한 번씩, 아무도 더 못 쓸 때까지 */
  const spendAround = (store: MapleRoomStore, list: string[], onSpend: (code: string) => void): void => {
    for (let progress = true; progress; ) {
      progress = false;
      for (const code of list) {
        if (spendOne(store, code)) {
          onSpend(code);
          progress = true;
        }
      }
    }
  };

  it('결함 A: 방이 같은 날 정리돼도 쓴 호출은 풀에서 안 빠진다 (장부 합 + 상세 + 추가 <= 900)', () => {
    const KST_PREV_14 = START - DAY + 2 * 3600e3;
    const { store, addRoom, codes, advance } = setup({ createsPerDay: 10 }, KST_PREV_14);
    // 전날 14시에 만든 방 10개 (하루 + 1시간 뒤 정리 대상) 와 오늘 12시에 만든 방 10개
    for (let i = 0; i < 10; i += 1) addRoom();
    advance(DAY - 2 * 3600e3);
    for (let i = 0; i < 10; i += 1) addRoom();
    assert.equal(codes.length, MAX_ROOMS);
    const ledger = newLedger();
    spendAround(store, codes, () => (ledger.room += 1));
    assert.equal(ledger.room, POOL, '20개 방이 각자 보장 몫 36 을 다 씀');
    // 같은 날 15시: 전날 방 10개만 하루 넘음. 매시간 도는 sweep 과 같은 길
    advance(3 * 3600e3);
    assert.equal(store.sweep(), 10);
    for (const code of codes.slice(0, 10)) assert.equal(store.getRoom(code), null);
    const survivors = codes.slice(10);
    spendAround(store, survivors, () => (ledger.room += 1));
    assert.ok(ledger.room + DETAIL + ADD <= BUDGET, `장부 방 합 ${ledger.room} + 상세 ${DETAIL} + 추가 ${ADD} = ${ledger.room + DETAIL + ADD} > ${BUDGET}`);
    assert.equal(ledger.room, POOL);
  });

  it('결함 B: 멤버 추가 호출은 다른 방의 한도와 남은 몫을 안 바꾼다', () => {
    // 하루 생성 3 = 방 3개 -> 더 만들 방 몫 0, 풀 여유가 큼 (12 x 36 이 아니라 720 - 2 x 36)
    const { store, addRoom, codes } = setup({ createsPerDay: 3 });
    for (let i = 0; i < 3; i += 1) addRoom();
    const before = codes.map((c) => store.quotaLeft(c));
    assert.ok(before[1] > BASE, `풀 여유가 있어야 시험이 의미 있음: ${before[1]}`);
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
    assert.equal(store.quotaLeft(codes[1]), before[1], `방 2 남은 몫 ${before[1]} -> ${store.quotaLeft(codes[1])}`);
    assert.equal(store.quotaLeft(codes[2]), before[2], `방 3 남은 몫 ${before[2]} -> ${store.quotaLeft(codes[2])}`);
    // 추가를 한 방 자신은 그만큼 남은 몫이 줄지만, 풀 여유 (한도) 는 그대로
    assert.equal(store.quotaLeft(codes[0]), Math.max(0, before[0] - n));
  });

  it('정리 이월은 다음 날 초기화된다', () => {
    const { store, addRoom, codes, drain, advance } = setup();
    addRoom();
    addRoom();
    drain(codes[0]);
    drain(codes[1]);
    (store as unknown as Priv).retire(store.getRoom(codes[0]), START);
    // 같은 날: 정리된 방이 쓴 양이 풀에서 안 빠져 남은 방은 더 못 씀
    assert.equal(store.quotaLeft(codes[1]), 0);
    advance(DAY);
    // 새 날 (관찰값): 정리된 방 이월 없음. 다른 방 0, 오늘 더 만들 수 있는 방 5 x 36 만 뺌
    assert.equal(store.quotaLeft(codes[1]), POOL - 5 * BASE);
  });

  it('무작위 생성, 사용, 추가, 정리, 날 바뀜 순서에서도 시험 쪽 장부로 (방 합 + 상세 + 추가) <= 900', () => {
    for (const seed of [1, 7, 42, 2026, 31337, 99999]) {
      let x = seed;
      const rnd = (n: number) => {
        x = (x * 1664525 + 1013904223) % 4294967296;
        return Math.floor(x / 65536) % n;
      };
      const { store, addRoom, codes, advance, now } = setup({ createsPerDay: 8, createsPerIpPerDay: 1000 });
      const priv = store as unknown as Priv;
      /** 날짜별 장부와 방별 오늘 사용 (정리돼도 남음) */
      const byDay = new Map<string, { room: number; add: number }>();
      const spentBy = new Map<string, number>();
      let day = kstDate(now());
      let retiredAfterSpend = 0;
      const ledger = () => {
        if (!byDay.has(day)) byDay.set(day, newLedger());
        return byDay.get(day)!;
      };
      const live = () => codes.filter((c) => store.getRoom(c));
      for (let step = 0; step < 400; step += 1) {
        const op = rnd(100);
        const rooms = live();
        if (op < 15) {
          if (rooms.length < MAX_ROOMS) {
            const made = store.createRoom('x', `2.2.${seed}.${step}`);
            if (typeof made !== 'string') codes.push(made.room.code);
          }
        } else if (op < 60 && rooms.length) {
          const code = rooms[rnd(rooms.length)];
          for (let k = 1 + rnd(80); k > 0 && spendOne(store, code); k -= 1) {
            ledger().room += 1;
            spentBy.set(code, (spentBy.get(code) ?? 0) + 1);
          }
        } else if (op < 70 && rooms.length) {
          const meter = priv.addMeter(store.getRoom(rooms[rnd(rooms.length)]));
          for (let k = 1 + rnd(40); k > 0; k -= 1) {
            try {
              meter.spend();
              ledger().add += 1;
            } catch {
              break;
            }
          }
        } else if (op < 90 && rooms.length) {
          // 쓴 방을 우선 정리 (정리 뒤 남은 방이 더 쓰려는 경로)
          const used = rooms.filter((c) => (spentBy.get(c) ?? 0) > 0);
          const pool = used.length ? used : rooms;
          const code = pool[rnd(pool.length)];
          if ((spentBy.get(code) ?? 0) > 0) retiredAfterSpend += 1;
          assert.ok(priv.retire(store.getRoom(code), now()));
        } else if (op >= 95) {
          advance(DAY);
          day = kstDate(now());
          spentBy.clear();
        }
        for (const [d, l] of byDay) {
          assert.ok(l.room <= POOL, `seed ${seed} step ${step} ${d}: 방 합 ${l.room} > ${POOL}`);
          assert.ok(l.add <= ADD, `seed ${seed} step ${step} ${d}: 추가 ${l.add} > ${ADD}`);
          assert.ok(l.room + DETAIL + l.add <= BUDGET, `seed ${seed} step ${step} ${d}: 합 ${l.room + DETAIL + l.add} > ${BUDGET}`);
        }
      }
      assert.ok(retiredAfterSpend >= 5, `seed ${seed}: 쓴 뒤 정리 ${retiredAfterSpend} 번 (생성기가 약함)`);
    }
  });
});
