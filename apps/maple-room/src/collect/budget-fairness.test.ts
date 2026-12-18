/**
 * 하루 예산 공정성 시험 (리뷰 4 상1, 중2). 가짜 넥슨, 가짜 시계, 넥슨 호출 0
 * - 주간 수집은 오늘 남은 방 몫, 오늘 더 생길 방 몫, 남은 상세 몫을 건드리지 않음 (주간이 있는 날에도 낮 갱신이 굶지 않음)
 * - 방이 적으면 주간이 실제로 돎
 * - 매일 새벽 수집은 어제 확정값이 먼저. 12명 방도 새벽에 12명 확정값을 받음
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NexonMapleClient, detailDailyCallsFor, kstDate, type Fetcher } from './nexon.ts';
import { MapleRoomStore, roomDailyCallsFor } from '../store.ts';
import { DailyCollector } from './daily-run.ts';

const DAY = 86400e3;
/** KST 날짜와 시, 분 -> epoch ms */
const kst = (d: string, h: number, min = 0) => Date.parse(`${d}T00:00:00+09:00`) + h * 3600e3 + min * 60e3;

const fetcher: Fetcher = async (url) => {
  const u = new URL(url);
  const p = u.pathname;
  const name = u.searchParams.get('character_name');
  const ocid = u.searchParams.get('ocid') ?? '';
  const ok = (body: unknown) => ({ status: 200, json: async () => body });
  if (p.endsWith('/id')) return ok({ ocid: `${name}xxxxxxxxxxxx`.slice(0, 12) + 'rest' });
  if (p.endsWith('/character/basic'))
    return ok({ character_level: 260, character_exp_rate: '10.5', character_name: ocid.slice(0, 6), character_class: 'x', world_name: 'w', character_guild_name: '', character_date_create: '2020-01-01T00:00+09:00', access_flag: 'true' });
  if (p.endsWith('/character/stat')) return ok({ final_stat: [] });
  if (p.endsWith('/user/union')) return ok({ union_level: 8000 });
  if (p.includes('/ranking/')) return ok({ ranking: [] });
  if (p.endsWith('/popularity')) return ok({ popularity: 3 });
  if (p.endsWith('/ability')) return ok({ ability_grade: '에픽' });
  if (p.endsWith('/symbol-equipment')) return ok({ symbol: [] });
  if (p.endsWith('/hexamatrix')) return ok({ character_hexa_core_equipment: [] });
  return ok({ item_equipment: [] });
};

const templates = new Map<string, string>();

/**
 * 방 rooms 개 x 멤버 members 명을 사흘 전에 만든 저장본, 그리고 수집일의 새 클라이언트 (하루 예산 budget)
 * 방 몫과 상세 몫은 운영과 같은 식 (roomDailyCallsFor, detailDailyCallsFor)
 */
async function world(rooms: number, members: number, budget: number, day: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-fair-'));
  const statePath = path.join(dir, 's.json');
  let t = kst(day, 12) - 3 * DAY;
  // 같은 모양의 저장본은 한 번만 만들고 복사 (멤버 추가마다 저장이라 느림)
  const key = `${rooms}x${members}@${day}`;
  const cached = templates.get(key);
  if (cached) fs.copyFileSync(cached, statePath);
  else {
    const big = new NexonMapleClient('k', fetcher, 0, 100000, '');
    const prep = new MapleRoomStore(big, statePath, () => t, { createsPerDay: 100, createsPerIpPerDay: 100, addDailyCalls: 100000, roomAddDailyCalls: 1000 });
    for (let r = 0; r < rooms; r++) {
      const made = prep.createRoom('r' + r, '');
      if (typeof made === 'string') throw new Error(made);
      for (let m = 0; m < members; m++) {
        await prep.idle(made.room.code);
        const res = await prep.addMember(made.room.code, `n${r}x${m}`.padEnd(6, 'q'));
        if (!res.ok) throw new Error(res.error);
      }
      await prep.idle(made.room.code);
    }
    await prep.shutdown();
    templates.set(key, statePath + '.template');
    fs.copyFileSync(statePath, statePath + '.template');
  }
  const client = new NexonMapleClient('k', fetcher, 0, budget, '');
  const store = new MapleRoomStore(client, statePath, () => t, { roomDailyCalls: roomDailyCallsFor(budget), detailDailyCalls: detailDailyCallsFor(budget) });
  const logs: string[] = [];
  const daily = new DailyCollector(store, path.join(dir, 'daily.json'), () => t, (l) => logs.push(l));
  return { client, store, logs, daily, setNow: (ms: number) => (t = ms) };
}

const liveToday = (store: MapleRoomStore, code: string, today: string) => store.getRoom(code)!.members.filter((m) => m.series.some((p) => p.d === today && p.live)).length;
const confirmed = (store: MapleRoomStore, code: string, d: string) => store.getRoom(code)!.members.filter((m) => m.series.some((p) => p.d === d && !p.live)).length;
const weeklyCount = (store: MapleRoomStore) => store.dailyOrder().reduce((n, c) => n + store.getRoom(c)!.members.filter((m) => m.weekly?.list.length).length, 0);

describe('하루 예산 공정성', () => {
  it('주간 수집이 있는 날 (수요일) 에도 방 20개 x 12명 모두 낮 갱신으로 12/12 오늘 기록 (방 몫이 확정값과 오늘 기록을 다 담는 예산)', async () => {
    const day = '2026-12-23';
    const w = await world(20, 12, 1800, day);
    w.setNow(kst(day, 2, 15));
    await w.daily.tick();
    w.setNow(kst(day, 12));
    for (const code of w.store.dailyOrder()) {
      const r = w.store.refresh(code);
      assert.equal(r.ok, true, JSON.stringify(r));
      await w.store.idle(code);
      assert.equal(liveToday(w.store, code, day), 12, `${w.logs.join(' / ')}`);
    }
  });

  it('하루 예산 900, 방 20개 x 12명: 주간 수집이 끝난 뒤에도 남은 예산 >= 오늘 남은 방 몫 합 + 남은 상세 몫', async () => {
    const day = '2026-12-23';
    const w = await world(20, 12, 900, day);
    w.setNow(kst(day, 2, 15));
    await w.daily.tick();
    const roomLeft = w.store.dailyOrder().reduce((n, c) => n + w.store.quotaLeft(c), 0);
    assert.ok(w.client.callsLeft >= roomLeft + detailDailyCallsFor(900), `left ${w.client.callsLeft}, room ${roomLeft}, ${w.logs.join(' / ')}`);
    // 낮 갱신은 어느 방도 전역 예산 (budget) 으로 거절되지 않음
    w.setNow(kst(day, 12));
    for (const code of w.store.dailyOrder()) {
      const r = w.store.refresh(code);
      assert.ok(r.ok || r.error === 'quota', JSON.stringify(r));
      await w.store.idle(code);
    }
  });

  it('방 1개 (지금 운영) 면 주간 수집이 실제로 돎: 수요일에 12명 모두 주간 기록', async () => {
    const day = '2026-12-23';
    const w = await world(1, 12, 900, day);
    w.setNow(kst(day, 2, 15));
    await w.daily.tick();
    assert.equal(weeklyCount(w.store), 12, w.logs.join(' / '));
  });

  it('12명 방은 새벽 수집에서 12명 모두 어제 확정값을 받음 (하루 예산 900, 방 몫 36)', async () => {
    const day = '2026-12-17';
    const w = await world(1, 12, 900, day);
    w.setNow(kst(day, 2, 15));
    await w.daily.tick();
    const code = w.store.dailyOrder()[0];
    assert.equal(confirmed(w.store, code, kstDate(kst(day, 2, 15) - DAY)), 12, w.logs.join(' / '));
  });

  it('6명 방은 새벽에 확정값 6명을 받고도 오늘 기록 6명분을 남김', async () => {
    const day = '2026-12-17';
    const w = await world(1, 6, 900, day);
    w.setNow(kst(day, 2, 15));
    await w.daily.tick();
    const code = w.store.dailyOrder()[0];
    assert.equal(confirmed(w.store, code, '2026-12-16'), 6);
    w.setNow(kst(day, 12));
    assert.equal(w.store.refresh(code).ok, true);
    await w.store.idle(code);
    assert.equal(liveToday(w.store, code, day), 6);
  });
});

describe('호출 수 파일 (점검 7차 하5)', () => {
  const ok: Fetcher = async () => ({ status: 200, json: async () => ({ ocid: 'x' }) });

  it('저장에 실패하면 그 호출부터 그날 멈춤 (재시작 뒤 옛 수로 한도를 넘지 않게)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-budget-'));
    // 부모 자리가 파일이라 저장 폴더를 못 만듦
    fs.writeFileSync(path.join(dir, 'blocker'), 'x');
    let fetches = 0;
    const client = new NexonMapleClient('k', async (u, h) => { fetches += 1; return ok(u, h); }, 0, 900, path.join(dir, 'blocker', 'budget.json'));
    await assert.rejects(client.get('/id', { character_name: 'a' }), /budget/);
    assert.equal(fetches, 0);
    assert.equal(client.callsLeft, 0);
    await assert.rejects(client.get('/id', { character_name: 'b' }), /budget/);
    assert.equal(fetches, 0);
  });

  it('파일이 깨졌고 오늘 고친 것이면 오늘은 다 쓴 것으로, 지난 날 파일이면 0 부터', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-budget-'));
    const file = path.join(dir, 'budget.json');
    fs.writeFileSync(file, '{ broken');
    assert.equal(new NexonMapleClient('k', ok, 0, 900, file).callsLeft, 0);
    const old = new Date(Date.now() - 3 * 86400e3);
    fs.utimesSync(file, old, old);
    assert.equal(new NexonMapleClient('k', ok, 0, 900, file).callsLeft, 900);
    // 파일 없음은 0 부터
    assert.equal(new NexonMapleClient('k', ok, 0, 900, path.join(dir, 'none.json')).callsLeft, 900);
  });
});
