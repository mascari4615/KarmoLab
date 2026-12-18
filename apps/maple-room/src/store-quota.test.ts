/**
 * 방 몫 분배 시험 (리뷰 2 재현 스크립트 repro-quota, repro-starve 를 옮김).
 * - 가짜 넥슨, 넥슨 호출 없음. store.ts 를 직접 돌림
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NexonMapleClient, confirmedUntil, detailDailyCallsFor, kstDate, type Fetcher } from './collect/nexon.ts';
import { MapleRoomStore, ADD_FAILS_PER_DAY, DATE_RETRY_LIMIT, ROOM_ADD_FAILS_PER_DAY, type StoreOptions, MAX_ROOMS, roomDailyCallsFor, ROOM_ADD_DAILY_CALLS, ROOM_DAILY_CALLS, type Member } from './store.ts';

const DAY = 86400e3;
/** KST 12:00 */
const START = Date.parse('2026-12-18T03:00:00Z');
const NAMES = ['aaaa', 'bbbb', 'cccc', 'dddd', 'eeee', 'ffff', 'gggg', 'hhhh', 'iiii', 'jjjj', 'kkkk', 'llll'];

function setup(opts: { failDates?: Set<string>; roomDailyCalls?: number; store?: StoreOptions } = {}) {
  let calls = 0;
  const dates: string[] = [];
  const fetcher: Fetcher = async (url) => {
    calls += 1;
    const u = new URL(url);
    if (u.searchParams.get('date')) dates.push(u.searchParams.get('date')!);
    const p = u.pathname;
    const name = u.searchParams.get('character_name');
    const ocid = u.searchParams.get('ocid') ?? '';
    const ok = (body: unknown) => ({ status: 200, json: async () => body });
    if (opts.failDates?.has(u.searchParams.get('date') ?? '')) return { status: 500, json: async () => ({}) };
    // zz 로 시작하는 닉네임은 없는 캐릭터
    if (p.endsWith('/id') && name === 'zzKey') return { status: 400, json: async () => ({ error: { name: 'OPENAPI00005', message: 'key' } }) };
    if (p.endsWith('/id') && name === 'zzMaint') return { status: 400, json: async () => ({ error: { name: 'OPENAPI00010', message: 'maint' } }) };
    if (p.endsWith('/id') && name === 'zz500') return { status: 500, json: async () => ({}) };
    if (p.endsWith('/id') && name?.startsWith('zz')) return { status: 400, json: async () => ({ error: { name: 'OPENAPI00004', message: 'Please input valid parameter' } }) };
    if (p.endsWith('/id')) return ok({ ocid: `${name}xxxxxxxx`.slice(0, 12) + 'rest' });
    if (p.endsWith('/character/basic')) return ok({ character_level: 250, character_exp_rate: '10.5', character_name: ocid.slice(0, 4), character_class: 'x', world_name: 'w', character_guild_name: '', character_date_create: '2020-01-01T00:00+09:00' });
    if (p.endsWith('/character/stat')) return ok({ final_stat: [] });
    if (p.endsWith('/user/union')) return ok({ union_level: 8000 });
    return ok({ item_equipment: [] });
  };
  let t = START;
  const client = new NexonMapleClient('k', fetcher, 0, 900, '');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-quota-'));
  const store = new MapleRoomStore(client, path.join(dir, 's.json'), () => t, { roomDailyCalls: opts.roomDailyCalls, ...opts.store });
  const made = store.createRoom('x', '1.1.1.1');
  if (typeof made === 'string') throw new Error(made);
  return {
    store,
    code: made.room.code,
    calls: () => calls,
    /** 날짜를 붙여 부른 넥슨 호출의 date 목록 */
    dates,
    advance: (ms: number) => (t += ms),
    now: () => t,
  };
}

const members = (store: MapleRoomStore, code: string): Member[] => store.getRoom(code)!.members;
/** 날짜별 확정값으로 받은 점 수 (실시간 점 제외) */
const confirmed = (m: Member): number => m.series.filter((p) => !p.live).length;

describe('방 몫 분배 (리뷰 2)', () => {
  it('같은 날 멤버 8명을 차례로 넣어도 전부 성공 (과거 채우기가 몫을 먹어도 추가는 막히지 않음)', async () => {
    const { store, code } = setup();
    for (const n of NAMES.slice(0, 8)) {
      await store.idle(code);
      const res = await store.addMember(code, n);
      assert.equal(res.ok, true, `${n} ${res.ok ? '' : res.error}`);
    }
    await store.idle(code);
    assert.equal(members(store, code).length, 8);
    // 모두 오늘 기록은 있음
    assert.ok(members(store, code).every((m) => m.series.length >= 1));
  });

  it('과거 채우기는 멤버 사이를 돌아가며: 다음 날 몫은 아직 못 받은 멤버들에 고르게', async () => {
    const { store, code, advance } = setup();
    for (const n of NAMES.slice(0, 4)) {
      await store.idle(code);
      assert.equal((await store.addMember(code, n)).ok, true);
    }
    await store.idle(code);
    // 첫 멤버는 혼자일 때 그날 몫을 받음. 나머지 셋은 다음 날부터 돌아가며
    const before = members(store, code).map(confirmed);
    for (let day = 1; day <= 3; day += 1) {
      advance(DAY);
      assert.equal(store.refresh(code).ok, true);
      await store.idle(code);
    }
    const gained = members(store, code).map((m, i) => confirmed(m) - before[i]).slice(1);
    assert.ok(Math.min(...gained) > 0, `gained ${gained.join(',')}`);
    assert.ok(Math.max(...gained) - Math.min(...gained) <= 1, `gained ${gained.join(',')}`);
  });

  it('12명 방을 매일 갱신하면 모든 멤버가 매일 오늘 기록을 받고, 뒤 멤버도 과거가 채워진다', async () => {
    // 기본 몫 38 은 12명 오늘 기록 (36) 으로 거의 다 씀. 과거 채우기의 공평함은 몫 60 으로 봄
    const { store, code, advance, now } = setup({ roomDailyCalls: 60 });
    for (const n of NAMES) {
      await store.idle(code);
      assert.equal((await store.addMember(code, n)).ok, true);
    }
    await store.idle(code);
    const startPending = members(store, code).map((m) => m.pending?.length ?? 0);
    for (let day = 1; day <= 4; day += 1) {
      advance(DAY);
      const res = store.refresh(code);
      assert.equal(res.ok, true, `day ${day} ${res.ok ? '' : res.error}`);
      await store.idle(code);
      const today = kstDate(now());
      for (const m of members(store, code)) assert.ok(m.series.some((p) => p.d === today), `day ${day} ${m.name} 오늘 기록 없음`);
    }
    const endPending = members(store, code).map((m) => m.pending?.length ?? 0);
    // 맨 뒤 멤버까지 모두 과거 채우기가 진행됨 (굶는 멤버 없음). 나흘 동안 새로 생긴 어제 4일보다 덜 남음
    members(store, code).forEach((m, i) => assert.ok(endPending[i] < startPending[i] + 4, `${m.name} 시작 ${startPending[i]} 끝 ${endPending[i]}`));
    // 첫 멤버 (추가 날 혼자 몫을 받음) 빼고 확정값 수 차이 1 이내
    const got = members(store, code).map(confirmed).slice(1);
    assert.ok(Math.max(...got) - Math.min(...got) <= 1, `confirmed ${got.join(',')}`);
  });

  it('몫이 오늘 기록에도 모자라면 다음 회차는 못 받은 멤버부터 (저장 순서 뒤 멤버가 굶지 않음)', async () => {
    // 몫 18 = 그날 첫 갱신에 6명분 (실시간 2 + union 1)
    const { store, code, advance, now } = setup({ roomDailyCalls: 18 });
    for (const n of NAMES) {
      await store.idle(code);
      assert.equal((await store.addMember(code, n)).ok, true);
    }
    await store.idle(code);
    const got = new Map<string, number>();
    for (let day = 1; day <= 2; day += 1) {
      advance(DAY);
      assert.equal(store.refresh(code).ok, true);
      await store.idle(code);
      const today = kstDate(now());
      for (const m of members(store, code)) if (m.series.some((p) => p.d === today && p.live)) got.set(m.name, (got.get(m.name) ?? 0) + 1);
    }
    // 이틀이면 12명 모두 한 번씩
    assert.deepEqual(members(store, code).map((m) => got.get(m.name) ?? 0), Array(12).fill(1));
  });

  it('없는 닉네임 반복 추가는 추가 전용 몫에서 멈추고, 다른 방 갱신은 계속된다', async () => {
    // 실패 상한을 풀고 추가 몫만 봄 (실패 상한은 아래 M3 시험)
    const { store, code, calls, advance } = setup({ store: { roomAddFailsPerDay: 1000, addFailsPerDay: 1000 } });
    const other = store.createRoom('other', '2.2.2.2');
    if (typeof other === 'string') throw new Error(other);
    assert.equal((await store.addMember(other.room.code, 'aaaa')).ok, true);
    await store.idle(other.room.code);
    advance(DAY);
    const before = calls();
    let stopped = '';
    for (let i = 0; i < 200; i += 1) {
      try {
        const res = await store.addMember(code, `zz${i}`);
        assert.equal(res.ok, false);
      } catch (error) {
        stopped = (error as Error).message;
        break;
      }
    }
    assert.equal(stopped, 'add_quota');
    assert.equal(calls() - before, ROOM_ADD_DAILY_CALLS, '방 추가 몫만큼만 넥슨 호출');
    // 다른 방은 영향 없이 갱신
    assert.equal(store.refresh(other.room.code).ok, true);
    await store.idle(other.room.code);
    assert.ok(store.getRoom(other.room.code)!.members[0].series.length >= 2);
  });

  it('확정 없음 (400 OPENAPI00004) 만 방마다 1시간 기억: 같은 방 같은 닉네임 재조회 0회, 대소문자 다른 닉네임과 다른 방은 영향 없음 (보안 리뷰 3 M3)', async () => {
    const { store, code, calls, advance } = setup();
    const other = store.createRoom('other', '2.2.2.2');
    if (typeof other === 'string') throw new Error(other);
    assert.deepEqual(await store.addMember(code, 'zzGhost'), { ok: false, error: 'not_found' });
    const before = calls();
    for (let i = 0; i < 20; i += 1) assert.deepEqual(await store.addMember(code, ' zzGhost '), { ok: false, error: 'not_found' });
    assert.equal(calls() - before, 0, '같은 방 같은 닉네임은 넥슨 0회');
    // 대소문자만 다른 닉네임은 따로 물음 (일부러 없는 쪽을 만들어 실제 캐릭터 추가를 막지 못함)
    await store.addMember(code, 'zzghost');
    assert.equal(calls() - before, 1);
    // 다른 방은 영향 없음
    await store.addMember(other.room.code, 'zzGhost');
    assert.equal(calls() - before, 2);
    advance(3600e3);
    await store.addMember(code, 'zzGhost');
    assert.equal(calls() - before, 3, '1시간 뒤에는 다시 물음');
  });

  it('「없음」 으로 끝난 추가는 방마다 하루 10회, 넘으면 넥슨 호출 전에 add_fail_limit, 다음 날 풀림 (보안 리뷰 3 M3)', async () => {
    const { store, code, calls, advance } = setup();
    const before = calls();
    for (let i = 0; i < ROOM_ADD_FAILS_PER_DAY; i += 1) assert.deepEqual(await store.addMember(code, `zzMiss${i}`), { ok: false, error: 'not_found' });
    assert.equal(calls() - before, ROOM_ADD_FAILS_PER_DAY);
    // 11번째는 실제 닉네임이어도 막힘 (넥슨 0회)
    assert.deepEqual(await store.addMember(code, 'aaaa'), { ok: false, error: 'add_fail_limit' });
    assert.deepEqual(await store.addMember(code, 'zzMiss99'), { ok: false, error: 'add_fail_limit' });
    assert.equal(calls() - before, ROOM_ADD_FAILS_PER_DAY);
    advance(DAY);
    assert.equal((await store.addMember(code, 'aaaa')).ok, true);
  });

  it('코드 없는 400 같은 확정 아닌 「못 찾음」 도 실패 상한에 셈 (보안 리뷰 3 R5 의 가짜 넥슨 모양)', async () => {
    const { store, code, calls } = setup();
    const before = calls();
    for (let i = 0; i < ROOM_ADD_FAILS_PER_DAY; i += 1) assert.deepEqual(await store.addMember(code, 'zzKey'), { ok: false, error: 'not_found' });
    assert.deepEqual(await store.addMember(code, 'zzKey'), { ok: false, error: 'add_fail_limit' });
    assert.equal(calls() - before, ROOM_ADD_FAILS_PER_DAY);
  });

  it('실패 상한 아래의 「없음」 은 성공 추가를 막지 않음 (「없음」 4회 + 11명 = 추가 몫 48)', async () => {
    const { store, code } = setup();
    for (let i = 0; i < 4; i += 1) await store.addMember(code, `zzMiss${i}`);
    for (const n of NAMES.slice(0, 11)) {
      await store.idle(code);
      assert.equal((await store.addMember(code, n)).ok, true, n);
    }
  });

  it('전역 「없음」 60회 뒤에는 오늘 실패가 3회 이상인 방만 막고, 오타 한두 번인 방과 깨끗한 방의 추가는 계속', async () => {
    const { store, calls } = setup({ store: { createsPerDay: 100 } });
    const rooms: string[] = [];
    for (let n = 0; n < 8; n += 1) {
      const made = store.createRoom(`r${n}`, `3.3.${n}.1`);
      if (typeof made === 'string') throw new Error(made);
      rooms.push(made.room.code);
    }
    const before = calls();
    // 방 6개 x 10 = 60
    for (const code of rooms.slice(0, 6)) for (let i = 0; i < ROOM_ADD_FAILS_PER_DAY; i += 1) await store.addMember(code, `zzG${i}`);
    assert.equal(calls() - before, ADD_FAILS_PER_DAY);
    // 일곱째 방: 「없음」 3회까지는 물음, 그 뒤는 막힘
    for (let i = 0; i < 3; i += 1) assert.deepEqual(await store.addMember(rooms[6], `zzH${i}`), { ok: false, error: 'not_found' });
    assert.deepEqual(await store.addMember(rooms[6], 'zzH9'), { ok: false, error: 'add_fail_limit' });
    assert.equal(calls() - before, ADD_FAILS_PER_DAY + 3);
    // 오타 한 번 난 방도 바른 닉네임은 됨
    await store.addMember(rooms[7], 'zzTypo');
    await store.idle(rooms[7]);
    // 여덟째 방 (실패 없음) 은 정상 추가
    assert.equal((await store.addMember(rooms[7], 'aaaa')).ok, true);
  });

  it('보안 리뷰 3 R5 재현: 방 4개가 서로 다른 없는 닉네임 50개씩이어도 전역 추가 몫을 못 다 쓰고 다른 방 추가는 성공', async () => {
    const { store, code: victim, calls } = setup();
    const attackers: string[] = [];
    for (let n = 0; n < 4; n += 1) {
      const made = store.createRoom(`a${n}`, `4.4.${n}.1`);
      if (typeof made === 'string') throw new Error(made);
      attackers.push(made.room.code);
    }
    const before = calls();
    let notFound = 0;
    let limited = 0;
    for (const code of attackers)
      for (let i = 0; i < 50; i += 1) {
        const r = await store.addMember(code, `zzR5n${i}`);
        if (!r.ok && r.error === 'not_found') notFound += 1;
        if (!r.ok && r.error === 'add_fail_limit') limited += 1;
      }
    assert.equal(notFound, 4 * ROOM_ADD_FAILS_PER_DAY);
    assert.equal(limited, 4 * (50 - ROOM_ADD_FAILS_PER_DAY));
    assert.equal(calls() - before, 4 * ROOM_ADD_FAILS_PER_DAY, '넥슨 호출 40 (예전 180)');
    assert.equal((await store.addMember(victim, 'aaaa')).ok, true);
  });

  it('실패 수와 전역 추가 수는 재시작해도 이어짐', async () => {
    const { store, code, calls } = setup();
    for (let i = 0; i < ROOM_ADD_FAILS_PER_DAY; i += 1) await store.addMember(code, `zzP${i}`);
    const file = (store as unknown as { statePath: string }).statePath;
    await store.shutdown(0);
    const again = new MapleRoomStore(new NexonMapleClient('k', async () => { throw new Error('넥슨 호출 없어야 함'); }, 0, 900, ''), file, () => START);
    assert.deepEqual(await again.addMember(code, 'aaaa'), { ok: false, error: 'add_fail_limit' });
    assert.ok(calls() >= ROOM_ADD_FAILS_PER_DAY);
  });

  it('확정 없음이 아닌 4xx (키 오류, 점검, 준비 중) 와 5xx 는 기억하지 않음', async () => {
    const { store, code, calls } = setup();
    for (const nick of ['zzKey', 'zzMaint', 'zz500']) {
      await store.addMember(code, nick).catch(() => null);
      const before = calls();
      await store.addMember(code, nick).catch(() => null);
      assert.ok(calls() - before >= 1, nick);
    }
  });

  it('안 크는 캐릭터는 지난 날 채우기와 매일 갱신을 해도 방 활동 시각이 안 생김 (보안 리뷰 3 H1)', async () => {
    const { store, code, advance } = setup();
    assert.equal((await store.addMember(code, 'aaaa')).ok, true);
    await store.idle(code);
    for (let day = 1; day <= 3; day += 1) {
      advance(DAY);
      assert.equal(store.refresh(code).ok, true);
      await store.idle(code);
    }
    assert.ok(members(store, code)[0].series.length >= 4, '과거와 오늘 점은 들어옴');
    assert.equal(store.getRoom(code)!.lastChangedAt, undefined);
  });

  it('맨 앞에 붙은 점이 앞 점과 다를 때만 활동 시각, 과거 날짜 끼워 넣기는 안 셈', () => {
    const upsert = (MapleRoomStore as unknown as { upsert: (m: unknown, p: unknown, r: unknown, now: number) => void }).upsert;
    const pt = (d: string, lv: number) => ({ d, lv, rate: 1, power: null, union: null });
    const room = {} as { lastChangedAt?: number };
    const m = { series: [pt('2026-12-10', 200), pt('2026-12-15', 200)] };
    upsert(m, pt('2026-12-12', 199), room, 1);
    assert.equal(room.lastChangedAt, undefined, '과거 끼워 넣기');
    upsert(m, pt('2026-12-16', 200), room, 2);
    assert.equal(room.lastChangedAt, undefined, '값 그대로');
    upsert(m, pt('2026-12-17', 201), room, 3);
    assert.equal(room.lastChangedAt, 3);
  });

  it('이미 있는 닉네임은 넥슨 호출 없이 duplicate', async () => {
    const { store, code, calls } = setup();
    assert.equal((await store.addMember(code, 'aaaa')).ok, true);
    await store.idle(code);
    const before = calls();
    const again = await store.addMember(code, 'AAAA');
    assert.deepEqual(again, { ok: false, error: 'duplicate' });
    assert.equal(calls(), before);
  });

  it('확정값을 부를 수 있는 마지막 날: KST 2시 전이면 그제, 이후면 어제', () => {
    assert.equal(confirmedUntil(Date.parse('2026-12-18T16:59:00Z')), '2026-12-17'); // KST 12-19 01:59
    assert.equal(confirmedUntil(Date.parse('2026-12-18T17:00:00Z')), '2026-12-18'); // KST 12-19 02:00
  });

  it('KST 2시 전에는 어제 날짜를 부르지 않고, 2시 뒤 갱신이 받는다', async () => {
    // 몫이 넉넉한 방 (몫 탓에 미뤄지는 경우와 구분)
    const { store, code, advance, dates } = setup({ roomDailyCalls: 1000 });
    advance(13 * 3600e3); // KST 12-19 01:00
    assert.equal((await store.addMember(code, 'aaaa')).ok, true);
    await store.idle(code);
    assert.ok(!dates.includes('2026-12-18'), '2시 전 어제 호출');
    assert.ok(dates.includes('2026-12-17'));
    advance(2 * 3600e3); // KST 03:00
    assert.equal(store.refresh(code).ok, true);
    await store.idle(code);
    assert.ok(dates.includes('2026-12-18'), '2시 뒤 어제 받음');
  });

  it('과거 날짜 5xx 는 받은 날로 치지 않고 다음 갱신에 다시, 횟수 상한에서 포기', async () => {
    const failDates = new Set(['2026-12-15']);
    const { store, code, advance, dates } = setup({ roomDailyCalls: 1000, failDates });
    assert.equal((await store.addMember(code, 'aaaa')).ok, true);
    await store.idle(code);
    const member = () => members(store, code)[0];
    assert.ok(member().pending?.includes('2026-12-15'), '실패한 날은 목록에 남음');
    assert.equal(member().retries?.['2026-12-15'], 1);
    assert.ok(!member().series.some((p) => p.d === '2026-12-15'));
    for (let i = 2; i <= DATE_RETRY_LIMIT; i += 1) {
      advance(DAY);
      assert.equal(store.refresh(code).ok, true);
      await store.idle(code);
    }
    // 다섯 번 부르고 포기
    assert.equal(dates.filter((d) => d === '2026-12-15').length, DATE_RETRY_LIMIT);
    assert.ok(!member().pending?.includes('2026-12-15'));
    assert.equal(member().retries, undefined);
  });

  it('일시 오류 뒤 넥슨이 돌아오면 그 날을 받는다', async () => {
    const failDates = new Set(['2026-12-15']);
    const { store, code, advance } = setup({ roomDailyCalls: 1000, failDates });
    assert.equal((await store.addMember(code, 'aaaa')).ok, true);
    await store.idle(code);
    failDates.clear();
    advance(DAY);
    assert.equal(store.refresh(code).ok, true);
    await store.idle(code);
    const m = members(store, code)[0];
    assert.ok(m.series.some((p) => p.d === '2026-12-15' && !p.live));
    assert.equal(m.retries, undefined);
  });

  it('기본 몫 (38) 으로도 12명 방은 매일 전원 오늘 기록을 받는다', async () => {
    const { store, code, advance, now } = setup();
    for (const n of NAMES) {
      await store.idle(code);
      assert.equal((await store.addMember(code, n)).ok, true);
    }
    await store.idle(code);
    for (let day = 1; day <= 3; day += 1) {
      advance(DAY);
      assert.equal(store.refresh(code).ok, true);
      await store.idle(code);
      const today = kstDate(now());
      for (const m of members(store, code)) assert.ok(m.series.some((p) => p.d === today), `day ${day} ${m.name}`);
    }
  });

  it('상세 몫은 하루 예산 안의 일부: 방 몫 합 + 상세 몫 <= 예산', () => {
    for (const budget of [900, 2000, 9000]) {
      assert.ok(roomDailyCallsFor(budget) * MAX_ROOMS + detailDailyCallsFor(budget) <= budget, String(budget));
    }
  });

  it('상세 몫 사용 수는 호출 수 파일에 남아 재시작해도 이어진다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-pool-'));
    const budgetPath = path.join(dir, 'nexon-budget.json');
    const ok: Fetcher = async () => ({ status: 200, json: async () => ({ ocid: 'x' }) });
    const day = kstDate(Date.now());
    const first = new NexonMapleClient('k', ok, 0, 900, budgetPath);
    const meter = () => first.poolMeter(day, [['detail', 3]], 'detail_quota');
    await first.ocid('a', meter());
    await first.ocid('b', meter());
    const restarted = new NexonMapleClient('k', ok, 0, 900, budgetPath);
    assert.equal(restarted.poolUsed('detail'), 2);
    await restarted.ocid('c', restarted.poolMeter(day, [['detail', 3]], 'detail_quota'));
    await assert.rejects(restarted.ocid('d', restarted.poolMeter(day, [['detail', 3]], 'detail_quota')), /detail_quota/);
    // 몫에 막힌 호출은 전역 예산도 안 씀
    assert.equal(restarted.callsLeft, 900 - 3);
  });

  it('방 몫은 12명 오늘 기록 (실시간 2 + union 1) 을 담는다', () => {
    assert.ok(ROOM_DAILY_CALLS >= 12 * 3, `ROOM_DAILY_CALLS ${ROOM_DAILY_CALLS}`);
  });
});
