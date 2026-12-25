/**
 * 매일 수집, 여러 게임 섞인 방 모음 시험 (점검 지적 3건)
 * - 어제 마감 점: 지난 날을 못 받는 TFT 가 새벽 수집에서 어제 마지막 값을 잃지 않음
 * - 게임별 멈춤: 넥슨 예산이 다해도 TFT 방은 수집 (Riot 한도가 다해도 메이플 방은 수집)
 * - TFT 일부만 받음: failed 가 올라가고 방을 끝낸 것으로 안 치며 같은 날 다시. 키 거절은 끝낸 것으로 안 치되 실패로도 안 셈
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DailyCollector } from './daily-run.ts';
import { NexonMapleClient, type Fetcher } from './nexon.ts';
import { MapleRoomStore } from '../store.ts';
import { RiotMeter } from '../games/riot-meter.ts';
import { createFakeTftSource } from '../games/tft-fake-source.ts';
import { TftError } from '../games/tft/client.ts';
import type { TftSource } from '../games/tft-source.ts';
import type { TftPoint } from '../games/tft.ts';

delete process.env.RIOT_API_KEY;
before(() => {
  process.env.TFT_FIXTURES = '1';
});

/** 다시 도는 간격 (daily-run.ts DAILY_RETRY_MS 와 같은 30분. 값을 따로 둬서 간격을 고치면 이 시험이 알림) */
const DAILY_RETRY_MS = 30 * 60e3;
/** KST 2026-12-16 12:00 (방을 만드는 날) */
const D16_12 = Date.parse('2026-12-16T03:00:00Z');
/** KST 2026-12-17 12:00 */
const D17_12 = Date.parse('2026-12-17T03:00:00Z');
/** KST 2026-12-18 02:15 (매일 수집 직후) 와 15:00 (늦게 돈 날) */
const D18_0215 = Date.parse('2026-12-17T17:15:00Z');
const D18_1500 = Date.parse('2026-12-18T06:00:00Z');

type Mode = { kind: 'ok' } | { kind: 'quota'; after: number } | { kind: 'bad_key' };

function setup(nexonLimit = 900) {
  const fetcher: Fetcher = async (url) => {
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
  let t = D16_12;
  const now = () => t;
  const fake = createFakeTftSource({ now });
  const mode: { current: Mode; leagueCalls: number } = { current: { kind: 'ok' }, leagueCalls: 0 };
  const source: TftSource = {
    ...fake,
    getPuuid: (...a) => fake.getPuuid(...a),
    getMatch: (...a) => fake.getMatch(...a),
    listMatchIds: (...a) => fake.listMatchIds(...a),
    getLeague: async (...a) => {
      if (mode.current.kind === 'bad_key') throw new TftError('bad_key', 'x', 403);
      if (mode.current.kind === 'quota') {
        mode.leagueCalls += 1;
        if (mode.leagueCalls > mode.current.after) throw new TftError('rate_limited', 'x', 429);
      }
      return fake.getLeague(...a);
    },
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-daily-games-'));
  const client = new NexonMapleClient('k', fetcher, 0, nexonLimit, '');
  const store = new MapleRoomStore(client, path.join(dir, 's.json'), now, { createsPerDay: 1000, tft: { source, meter: new RiotMeter(100000, now), hasKey: true, now, fake: true } });
  const logs: string[] = [];
  const collector = () => new DailyCollector(store, path.join(dir, 'daily.json'), now, (line) => logs.push(line));
  let n = 0;
  const makeRoom = async (names: string[]): Promise<string> => {
    n += 1;
    const made = store.createRoom(`r${n}`, `1.1.1.${n}`);
    if (typeof made === 'string') throw new Error(made);
    for (const name of names) {
      assert.equal((await store.addMember(made.room.code, name)).ok, true, name);
      await store.idle(made.room.code);
    }
    return made.room.code;
  };
  return { store, client, mode, logs, collector, makeRoom, setNow: (ms: number) => (t = ms), dir };
}

const tftSeries = (store: MapleRoomStore, code: string, i = 0): TftPoint[] => store.getRoom(code)!.members[i].series as TftPoint[];
const doneOf = (dir: string): string[] => (JSON.parse(fs.readFileSync(path.join(dir, 'daily.json'), 'utf8')) as { done: string[] }).done;

describe('TFT 어제 마감 점 (KST 날짜 경계)', () => {
  it('아무도 안 연 어제의 값을 새벽 수집이 어제 점으로도 남김, 열었던 날의 점과 새 멤버는 그대로', async () => {
    const { store, collector, makeRoom, setNow } = setup();
    // 12-16 에 방과 멤버 A, 12-17 낮에 멤버 B 추가 (12-17 에 A 는 안 열림)
    const code = await makeRoom(['Alpha#KR1']);
    setNow(D17_12);
    assert.equal((await store.addMember(code, 'Beta#KR1')).ok, true);
    await store.idle(code);
    const beforeB = structuredClone(tftSeries(store, code, 1));
    assert.deepEqual(tftSeries(store, code, 0).map((p) => p.d), ['2026-12-16']);
    setNow(D18_0215);
    await collector().tick();
    const a = tftSeries(store, code, 0);
    assert.deepEqual(a.map((p) => p.d), ['2026-12-16', '2026-12-17', '2026-12-18']);
    const close = a[1];
    assert.equal(close.rankScore, a[2].rankScore, '어제 마감 = 새벽 수집 값');
    assert.equal(close.tierLabel, a[2].tierLabel);
    assert.equal(close.games, 0);
    assert.equal(close.avgPlacement, null);
    assert.ok(!('placements' in close) && !('lastGameAt' in close), '어제 마감 점은 판별 등수를 모름 (오늘 것을 베끼지 않음)');
    // B: 12-17 점이 이미 있어 덮지 않음
    const b = tftSeries(store, code, 1);
    assert.deepEqual(b.map((p) => p.d), ['2026-12-17', '2026-12-18']);
    assert.deepEqual(b[0], beforeB[0]);
  });

  it('새벽 창을 벗어나 늦게 돈 날과 어제 이후에 들어온 멤버에는 안 씀', async () => {
    const { store, collector, makeRoom, setNow } = setup();
    const code = await makeRoom(['Alpha#KR1']);
    setNow(D18_1500);
    await collector().tick();
    assert.deepEqual(tftSeries(store, code).map((p) => p.d), ['2026-12-16', '2026-12-18']);
  });
});

describe('게임별 멈춤 (매일 수집 한 번에 여러 게임)', () => {
  it('넥슨 예산이 다한 날에도 뒤에 있는 TFT 방은 수집, 메이플 방은 멈춤', async () => {
    const { store, client, logs, collector, makeRoom, setNow } = setup(60);
    const mapleA = await makeRoom(['aaaa']);
    const tft = await makeRoom(['Alpha#KR1']);
    const mapleB = await makeRoom(['bbbb']);
    // 방 순서 = 오늘 기록이 오래된 순: 메이플 방이 TFT 방보다 앞 (넥슨 예산 소진 방이 먼저 돎)
    for (const code of [mapleA, mapleB]) store.getRoom(code)!.members[0].liveAt = 0;
    setNow(D18_0215);
    for (let i = 0; i < 2000 && store.budgetLeft > 0; i += 1) await client.get('/id', { character_name: `zz${i}` }).catch(() => undefined);
    assert.equal(store.budgetLeft, 0);
    const before = tftSeries(store, tft).length;
    await collector().tick();
    assert.ok(store.getRoom(tft)!.members[0].series.some((p) => p.d === '2026-12-18'), 'TFT 방이 수집됨');
    assert.ok(tftSeries(store, tft).length > before);
    assert.match(logs.at(-1)!, /멈춤 budget/);
    // 멈춘 날의 메이플 방은 오늘 기록 없음
    assert.ok(!store.getRoom(mapleB)!.members[0].series.some((p) => p.d === '2026-12-18'));
  });

  it('Riot 한도가 다해도 메이플 방은 수집', async () => {
    const { store, mode, collector, makeRoom, setNow } = setup();
    const tft = await makeRoom(['Alpha#KR1', 'Beta#KR1']);
    const maple = await makeRoom(['aaaa']);
    store.getRoom(tft)!.members.forEach((m) => (m.liveAt = 0));
    setNow(D18_0215);
    mode.current = { kind: 'quota', after: 0 };
    await collector().tick();
    assert.ok(store.getRoom(maple)!.members[0].series.some((p) => p.d === '2026-12-17' && !p.live), '메이플 어제 확정값');
  });
});

describe('TFT 일부만 받음과 키 거절', () => {
  it('5명 중 2명 뒤 한도: failed 3, 방은 끝낸 것으로 안 치고 간격 뒤 같은 날 다시 받아 끝냄', async () => {
    const { store, mode, dir, logs, collector, makeRoom, setNow } = setup();
    const code = await makeRoom(['A#KR1', 'B#KR1', 'C#KR1', 'D#KR1', 'E#KR1']);
    setNow(D18_0215);
    mode.current = { kind: 'quota', after: 2 };
    const daily = collector();
    await daily.tick();
    assert.equal(store.getRoom(code)!.runs?.tft?.lastRun?.failed, 3);
    assert.deepEqual(doneOf(dir), [], '일부만 받은 방은 끝낸 것이 아님');
    assert.match(logs.at(-1)!, /다시 돌 방 1개/);
    // 간격 전에는 안 돎
    assert.equal(daily.due(), false);
    // 간격 뒤 한도 풀림: 남은 멤버를 받고 끝냄
    setNow(D18_0215 + DAILY_RETRY_MS + 1);
    mode.current = { kind: 'ok' };
    assert.equal(daily.due(), true);
    await daily.tick();
    assert.equal(store.getRoom(code)!.runs?.tft?.lastRun?.failed, 0);
    assert.deepEqual(doneOf(dir), [code]);
    assert.equal(daily.due(), false);
  });

  it('계속 못 받아도 방당 3번까지만 (한도 소진 낭비 없음)', async () => {
    const { store, mode, collector, makeRoom, setNow } = setup();
    const code = await makeRoom(['A#KR1', 'B#KR1']);
    setNow(D18_0215);
    mode.current = { kind: 'quota', after: 0 };
    const daily = collector();
    let runs = 0;
    for (let i = 0; i < 6; i += 1) {
      if (!daily.due()) {
        setNow(D18_0215 + (i + 1) * (DAILY_RETRY_MS + 1));
        continue;
      }
      runs += 1;
      await daily.tick();
      setNow(D18_0215 + (i + 1) * (DAILY_RETRY_MS + 1));
    }
    assert.equal(runs, 3);
    assert.equal(store.getRoom(code)!.runs?.tft?.lastRun?.failed, 2);
  });

  it('키 거절 (no_key): 방을 끝낸 것으로 안 치고 실패로 세지도 않고 다시 돌지도 않음, 다른 방은 계속', async () => {
    const { store, mode, dir, logs, collector, makeRoom, setNow } = setup();
    const tft = await makeRoom(['A#KR1', 'B#KR1']);
    const maple = await makeRoom(['aaaa']);
    store.getRoom(tft)!.members.forEach((m) => (m.liveAt = 0));
    setNow(D18_0215);
    mode.current = { kind: 'bad_key' };
    const daily = collector();
    const errors: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => void errors.push(args.join(' '));
    try {
      await daily.tick();
      // 키 거절 알림은 어댑터당 한 번 (다른 방에서 또 거절돼도 반복 안 함)
      await store.runDaily(tft);
    } finally {
      console.error = original;
    }
    assert.deepEqual(errors.filter((e) => e.includes('키가 거절됨')), ['[maple-room] TFT: 키가 거절됨 (만료 확인)']);
    assert.equal(store.getRoom(tft)!.runs?.tft?.lastRun?.failed ?? 0, 0);
    assert.deepEqual(doneOf(dir), [maple]);
    assert.equal(daily.due(), false, '그날은 끝 (재시도 없음)');
    assert.match(logs.at(-1)!, /TFT 멈춤/);
    assert.equal(store.getRoom(tft)!.runs?.tft?.lastRun?.stop, 'no_key');
  });

  it('새 키가 들어오면 멈춘 방만 바로 다시 받음. 그 키도 거절되면 호출 하나로 멈춤', async () => {
    const { store, mode, makeRoom, setNow } = setup();
    const [one, two] = [await makeRoom(['A#KR1', 'B#KR1']), await makeRoom(['C#KR1'])];
    const last = (code: string) => store.getRoom(code)!.runs?.tft?.lastRun;
    const settle = async () => { for (const code of [one, two]) await store.idle(code); };
    setNow(D17_12);
    mode.current = { kind: 'bad_key' };
    for (const code of [one, two]) assert.equal(store.refresh(code, 'tft').ok, true);
    await settle();
    assert.deepEqual([last(one)?.stop, last(two)?.stop], ['no_key', 'no_key']);
    assert.equal(store.autoRefreshAfter(one, 'tft'), 30 * 60e3, '키가 그대로여도 방을 열면 30분마다 다시 봄');

    setNow(D17_12 + 10_000);
    const before = store.callsLeftFor('tft');
    await store.resumeStopped();
    assert.equal(before - store.callsLeftFor('tft'), 1, '다른 방까지 되풀이하지 않음');
    assert.equal(last(one)?.stop, 'no_key');

    mode.current = { kind: 'ok' };
    setNow(D17_12 + 20_000);
    await store.resumeStopped();
    await settle();
    for (const code of [one, two]) {
      assert.deepEqual([last(code)?.stop, last(code)?.failed], [undefined, 0]);
      assert.ok(store.getRoom(code)!.members.every((m) => m.liveAt === D17_12 + 20_000));
    }
    assert.ok(store.autoRefreshAfter(one, 'tft') >= 6 * 3600e3);

    const ranAt = last(one)!.at;
    setNow(D17_12 + 30_000);
    await store.resumeStopped();
    assert.equal(last(one)!.at, ranAt, '안 멈춘 방은 안 건드림');
  });
});
