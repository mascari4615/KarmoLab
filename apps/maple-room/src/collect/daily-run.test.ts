/**
 * 매일 자동 수집 시험. 가짜 시계와 가짜 넥슨, 넥슨 호출 없음
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DailyCollector, type DailyRunner } from './daily-run.ts';
import { NexonMapleClient, type Fetcher } from './nexon.ts';
import { MapleRoomStore } from '../store.ts';

const DAY = 86400e3;
/** KST 2026-12-18 12:00 */
const START = Date.parse('2026-12-18T03:00:00Z');
/** 다음 날 KST 02:00, 02:15 */
const NEXT_0200 = Date.parse('2026-12-18T17:00:00Z');
const NEXT_0215 = Date.parse('2026-12-18T17:15:00Z');

function setup(dailyLimit = 900) {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    const u = new URL(url);
    calls.push(u.pathname.replace('/maplestory/v1', '') + (u.searchParams.get('date') ? `@${u.searchParams.get('date')}` : ''));
    const p = u.pathname;
    const name = u.searchParams.get('character_name');
    const ocid = u.searchParams.get('ocid') ?? '';
    const ok = (body: unknown) => ({ status: 200, json: async () => body });
    if (p.endsWith('/id')) return ok({ ocid: `${name}xxxxxxxx`.slice(0, 12) + 'rest' });
    if (p.endsWith('/character/basic'))
      return ok({ character_level: 260, character_exp_rate: '10.5', character_name: ocid.slice(0, 4), character_class: 'x', world_name: 'w', character_guild_name: '', character_date_create: '2026-12-15T00:00+09:00', access_flag: 'true' });
    if (p.endsWith('/character/stat')) return ok({ final_stat: [] });
    if (p.endsWith('/user/union')) return ok({ union_level: 8000 });
    if (p.endsWith('/symbol-equipment')) return ok({ symbol: [{ symbol_name: '아케인심볼 : 소멸의 여로', symbol_level: 5, symbol_growth_count: 10, symbol_require_growth_count: 36 }] });
    if (p.endsWith('/hexamatrix')) return ok({ character_hexa_core_equipment: [{ hexa_core_name: 'A', hexa_core_type: '스킬 코어', hexa_core_level: 3 }] });
    return ok({ item_equipment: [] });
  };
  let t = START;
  const client = new NexonMapleClient('k', fetcher, 0, dailyLimit, '');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-daily-'));
  const store = new MapleRoomStore(client, path.join(dir, 's.json'), () => t, { createsPerDay: 50, createsPerIpPerDay: 50 });
  const runFile = path.join(dir, 'daily.json');
  const logs: string[] = [];
  const collector = () => new DailyCollector(store, runFile, () => t, (line) => logs.push(line));
  return { store, calls, collector, logs, setNow: (ms: number) => (t = ms), runFile };
}

async function room(store: MapleRoomStore, names: string[]): Promise<string> {
  const made = store.createRoom('r');
  if (typeof made === 'string') throw new Error(made);
  for (const n of names) {
    assert.equal((await store.addMember(made.room.code, n)).ok, true);
    await store.idle(made.room.code);
  }
  return made.room.code;
}

describe('매일 자동 수집', () => {
  it('KST 02:10 전에는 안 돌고, 뒤에는 하루 한 번: 어제 확정값, 장비, 심볼, 헥사 (실시간 호출 없음)', async () => {
    const { store, calls, collector, setNow } = setup();
    const code = await room(store, ['aaaa', 'bbbb']);
    const daily = collector();
    setNow(NEXT_0200);
    assert.equal(daily.tick(), null);
    calls.length = 0;
    setNow(NEXT_0215);
    await daily.tick();
    const yesterday = '2026-12-18';
    for (const ep of ['/character/basic', '/character/stat', '/user/union', '/character/item-equipment', '/character/symbol-equipment', '/character/hexamatrix'])
      assert.equal(calls.filter((c) => c === `${ep}@${yesterday}`).length, 2, ep);
    assert.ok(!calls.some((c) => !c.includes('@')), `실시간 호출 ${calls.filter((c) => !c.includes('@')).join(',')}`);
    // 순서: 어제 확정값 -> 장비 -> 심볼, 헥사
    const firstEquip = calls.findIndex((c) => c.startsWith('/character/item-equipment'));
    const lastConfirmed = calls.findLastIndex((c) => c.startsWith('/user/union'));
    const firstSnap = calls.findIndex((c) => c.startsWith('/character/symbol-equipment'));
    assert.ok(lastConfirmed < firstEquip && firstEquip < firstSnap, calls.join(' '));
    const m = store.getRoom(code)!.members[0];
    assert.equal(m.snapshots?.list[0].d, yesterday);
    assert.equal(m.series.find((p) => p.d === yesterday)?.acc, true);
    // 같은 날 다시 확인해도 안 돎
    calls.length = 0;
    setNow(NEXT_0215 + 3 * 3600e3);
    assert.equal(daily.tick(), null);
    assert.equal(calls.length, 0);
    assert.equal(daily.lastDay, '2026-12-19');
  });

  it('재시작해도 같은 날 다시 돌지 않고, 다음 날 02:10 뒤에 돎', async () => {
    const { store, calls, collector, setNow } = setup();
    await room(store, ['aaaa']);
    setNow(NEXT_0215);
    await collector().tick();
    calls.length = 0;
    const restarted = collector();
    assert.equal(restarted.tick(), null);
    assert.equal(calls.length, 0);
    setNow(NEXT_0215 + DAY);
    await restarted.tick();
    assert.ok(calls.some((c) => c.startsWith('/character/symbol-equipment@2026-12-19')));
  });

  it('확인이 겹쳐도 실행은 하나', async () => {
    const { store, calls, collector, setNow } = setup();
    await room(store, ['aaaa']);
    setNow(NEXT_0215);
    const daily = collector();
    calls.length = 0;
    const a = daily.tick();
    const b = daily.tick();
    assert.equal(a, b);
    assert.equal(daily.isRunning, true);
    await a;
    assert.equal(calls.filter((c) => c.startsWith('/character/symbol-equipment')).length, 1);
  });

  it('전역 예산이 다하면 그날은 멈추고 남은 방은 안 부름', async () => {
    // 예산 45: 방 셋 추가 (추가 4 + 지난 사흘 9) = 39, 남은 6 = 두 방의 어제 확정값 (3) 뿐. 장비, 스냅샷은 예비 문턱 아래
    const { store, calls, collector, setNow, logs } = setup(45);
    const codes = [await room(store, ['aaaa']), await room(store, ['bbbb']), await room(store, ['cccc'])];
    setNow(NEXT_0215);
    calls.length = 0;
    const daily = collector();
    await daily.tick();
    assert.ok(calls.length <= 6, calls.join(' '));
    assert.match(logs.at(-1)!, /멈춤 budget/);
    // 같은 날 다시 안 돎
    assert.equal(daily.tick(), null);
    // 받은 방과 못 받은 방이 섞임 (예산 순서)
    const got = codes.filter((c) => store.getRoom(c)!.members[0].series.some((p) => p.d === '2026-12-18' && !p.live));
    assert.ok(got.length >= 1 && got.length < 3, `got ${got.length}`);
  });

  it('종료 신호로 멈추면 다음 방으로 안 넘어가고, 재시작 뒤 남은 방만 이어서', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-daily-stop-'));
    const runFile = path.join(dir, 'daily.json');
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const ran: string[] = [];
    const fake: DailyRunner = {
      dailyOrder: () => ['r1', 'r2', 'r3'],
      runDaily: async (code) => {
        ran.push(code);
        if (code === 'r1') await gate;
        return 'ok';
      },
      budgetLeft: 900,
    };
    const first = new DailyCollector(fake, runFile, () => NEXT_0215, () => {});
    const running = first.tick()!;
    const stopping = first.stop();
    release();
    await Promise.all([running, stopping]);
    assert.deepEqual(ran, ['r1']);
    const saved = JSON.parse(fs.readFileSync(runFile, 'utf8')) as { day: string; done: string[]; finished: boolean };
    assert.deepEqual(saved, { day: '2026-12-19', done: ['r1'], finished: false });
    const second = new DailyCollector(fake, runFile, () => NEXT_0215 + 60e3, () => {});
    await second.tick();
    assert.deepEqual(ran, ['r1', 'r2', 'r3']);
    assert.equal(second.tick(), null);
  });

  it('방 몫에서 오늘 기록 몫 (멤버당 3) 은 남겨 둠', async () => {
    const { store, collector, setNow } = setup();
    const code = await room(store, ['aaaa', 'bbbb', 'cccc']);
    setNow(NEXT_0215);
    await collector().tick();
    assert.ok(store.quotaLeft(code) >= 9, `left ${store.quotaLeft(code)}`);
    assert.equal(store.refresh(code).ok, true);
    await store.idle(code);
    for (const m of store.getRoom(code)!.members) assert.ok(m.series.some((p) => p.d === '2026-12-19' && p.live), m.name);
  });
});
