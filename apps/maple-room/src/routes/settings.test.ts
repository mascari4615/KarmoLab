/**
 * 방 설정 시험 (routes/settings.ts, room-settings.ts, store 설정 메서드, collect/pacer.ts). 넥슨은 가짜
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../app.ts';
import { MapleRoomStore } from '../store.ts';
import { NexonMapleClient, type Fetcher } from '../collect/nexon.ts';
import { runPacerPass } from '../collect/pacer.ts';
import { checkSeason, mergePacerPoint, nextDuelWeek, pruneDuelPairs } from '../room-settings.ts';
import { buildRoom } from '../derive/exp.ts';
import { featuredPairs } from '../derive/duel.ts';
import { backdrops } from '../derive/backdrops.ts';
import { seasonBadge } from '../derive/bundle.ts';
import { mk } from '../derive/test-helpers.ts';
import { listen } from '../test-listen.ts';

/** KST 2026-12-18 12:00 (확정값 = 12-17) */
const NOW = Date.parse('2026-12-18T03:00:00Z');
const CREATED = '2026-12-15';
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

let calls: string[] = [];
const fakeNexon: Fetcher = async (url) => {
  const u = new URL(url);
  calls.push(u.pathname.replace('/maplestory/v1', '') + (u.searchParams.get('date') ? `@${u.searchParams.get('date')}` : ''));
  const ok = (body: unknown) => ({ status: 200, json: async () => body });
  const name = u.searchParams.get('character_name');
  if (u.pathname.endsWith('/id')) return name === '없는닉' ? { status: 400, json: async () => ({}) } : ok({ ocid: `ocid-${name}-0000000000` });
  const ocid = u.searchParams.get('ocid') ?? '';
  const date = u.searchParams.get('date');
  if (date && date < CREATED) return ok({ character_level: null });
  const day = date ? Number(date.slice(8)) : 18;
  // 페이서 후보는 레벨 200 대
  const base = ocid.includes('페이스') ? 200 : ocid.includes('카모') ? 240 : 250;
  if (u.pathname.endsWith('/character/basic'))
    return ok({ character_name: ocid.split('-')[1], character_class: '메카닉', world_name: '챌린저스', character_guild_name: '', character_level: base + day, character_exp_rate: '10.5', character_date_create: `${CREATED}T00:00+09:00` });
  if (u.pathname.endsWith('/character/stat')) return ok({ final_stat: [] });
  return ok({ union_level: null });
};

let server: Server;
let base: string;
let store: MapleRoomStore;
let clock = NOW;
let ip = 0;

beforeEach(async () => {
  calls = [];
  clock = NOW;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-settings-'));
  store = new MapleRoomStore(new NexonMapleClient('k', fakeNexon, 0), path.join(dir, 'state.json'), () => clock, { createsPerDay: 1000 });
  server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), { trustProxy: true, accessLog: null, now: () => clock }));
  base = await listen(server);
});

afterEach(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

const post = (p: string, body: unknown, key: string) =>
  fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { 'X-Edit-Key': key } : {}) }, body: JSON.stringify(body) });
const getJson = async (p: string, key = '') => (await fetch(base + p, { headers: key ? { 'X-Edit-Key': key } : {} })).json() as Promise<any>;

async function roomWith(names: string[]): Promise<{ code: string; key: string }> {
  const res = await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `10.1.0.${++ip}` }, body: '{}' });
  const room = (await res.json()) as { code: string; editKey: string };
  for (const n of names) {
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: n }, room.editKey)).status, 200);
    await store.idle(room.code);
  }
  return { code: room.code, key: room.editKey };
}

describe('방 설정 검증 (순수)', () => {
  it('시작일은 오늘 이후 불가, 끝날은 시작일 뒤, 없는 날짜와 형식 밖은 거절', () => {
    const today = '2026-12-18';
    assert.equal(checkSeason('2026-12-17', null, today), null);
    assert.equal(checkSeason('2026-12-18', '2026-12-31', today), null);
    assert.equal(checkSeason('2026-12-19', null, today), 'start_future');
    assert.equal(checkSeason('2026-12-10', '2026-12-10', today), 'end_not_after_start');
    assert.equal(checkSeason('2026-12-10', '2026-12-09', today), 'end_not_after_start');
    // 하루짜리 시즌은 막음 (끝 = 시작), 이틀부터 됨
    assert.equal(checkSeason('2026-12-10', '2026-12-11', today), null);
    assert.equal(checkSeason('2026-02-30', null, today), 'bad_date');
    assert.equal(checkSeason('2026-12-10', '2026-13-01', today), 'bad_date');
    assert.equal(checkSeason('20261210', null, today), 'bad_date');
    assert.equal(checkSeason(20261210, null, today), 'bad_date');
    assert.equal(checkSeason('2026-12-10', '', today), 'bad_date');
    assert.equal(checkSeason('2024-01-01', null, today), 'start_too_old');
    assert.equal(checkSeason('2026-12-01', '2028-03-01', today), 'end_too_far');
  });

  it('시즌 배지: 며칠째, 남은 날 (오늘 포함), 끝', () => {
    assert.deepEqual(seasonBadge('2026-12-17', null, '2026-12-18'), { day: 2, left: null, over: false });
    assert.deepEqual(seasonBadge('2026-12-17', '2026-12-20', '2026-12-18'), { day: 2, left: 3, over: false });
    assert.deepEqual(seasonBadge('2026-12-17', '2026-12-18', '2026-12-18'), { day: 2, left: 1, over: false });
    // 끝난 시즌의 일수는 끝날에서 멈춤 (시즌 길이)
    assert.deepEqual(seasonBadge('2026-12-17', '2026-12-17', '2026-12-18'), { day: 1, left: null, over: true });
  });

  it('지정 결투 짝이 그 주 맨 앞, 나머지는 자동 이웃. 다른 주와 없는 멤버 지정은 무시', () => {
    const room = buildRoom({ members: [mk('a', [['2026-12-10', 260, 1], ['2026-12-17', 261, 1]]), mk('b', [['2026-12-10', 250, 1], ['2026-12-17', 251, 1]]), mk('c', [['2026-12-10', 240, 1], ['2026-12-17', 241, 1]]), mk('d', [['2026-12-10', 230, 1], ['2026-12-17', 231, 1]])] });
    const start = '2026-12-17';
    const end = '2026-12-23';
    assert.deepEqual(featuredPairs(room, start, end), [['id-a', 'id-b'], ['id-c', 'id-d']]);
    assert.deepEqual(featuredPairs(room, start, end, [{ week: start, a: 'id-a', b: 'id-d' }]), [['id-a', 'id-d'], ['id-b', 'id-c']]);
    assert.deepEqual(featuredPairs(room, start, end, [{ week: '2026-12-24', a: 'id-a', b: 'id-d' }]), [['id-a', 'id-b'], ['id-c', 'id-d']]);
    assert.deepEqual(featuredPairs(room, start, end, [{ week: start, a: 'id-a', b: 'id-x' }]), [['id-a', 'id-b'], ['id-c', 'id-d']]);
  });

  it('고른 배경은 열린 것일 때만, 아니면 가장 높은 것', () => {
    const room = buildRoom({ members: [mk('a', [['2026-12-17', 275, 1]])] });
    assert.equal(backdrops(room)[0].current, 'lv270');
    assert.equal(backdrops(room, room.today, { 'id-a': 'lv250' })[0].current, 'lv250');
    assert.equal(backdrops(room, room.today, { 'id-a': 'lv290' })[0].current, 'lv270');
  });

  it('결투 지정은 다음 주, 오래된 지정은 정리', () => {
    assert.equal(nextDuelWeek('2026-12-18'), '2026-12-24');
    assert.equal(nextDuelWeek('2026-12-17'), '2026-12-24');
    const kept = pruneDuelPairs([{ week: '2026-12-03', a: 'x', b: 'y' }, { week: '2026-12-10', a: 'x', b: 'y' }, { week: '2026-12-24', a: 'x', b: 'y' }], '2026-12-18');
    assert.deepEqual(kept.map((p) => p.week), ['2026-12-10', '2026-12-24']);
  });

  it('페이서 점: 같은 날은 확정값이 실시간 점을 교체', () => {
    const s = mergePacerPoint([{ d: '2026-12-18', lv: 210, rate: 1, power: null, union: null, live: true }], { d: '2026-12-17', lv: 209, rate: 1, power: null, union: null });
    const t = mergePacerPoint(s, { d: '2026-12-18', lv: 211, rate: 1, power: null, union: null });
    assert.deepEqual(t.map((p) => [p.d, p.lv, Boolean(p.live)]), [['2026-12-17', 209, false], ['2026-12-18', 211, false]]);
  });
});

describe('방 설정 API', () => {
  it('편집 키 없거나 틀리면 403, JSON 아니면 415, 보기 링크는 읽기만', async () => {
    const { code, key } = await roomWith(['티메토']);
    assert.equal((await post(`/api/rooms/${code}/settings/season`, { start: '2026-12-16', end: null }, '')).status, 403);
    assert.equal((await post(`/api/rooms/${code}/settings/season`, { start: '2026-12-16', end: null }, 'f'.repeat(32))).status, 403);
    assert.equal((await post(`/api/rooms/${code}/settings/pacer`, { nickname: '페이스' }, '')).status, 403);
    assert.equal((await post(`/api/rooms/${code}/settings/duel`, { a: null }, '')).status, 403);
    assert.equal((await post(`/api/rooms/${code}/settings/backdrop`, { member: 'x', key: null }, '')).status, 403);
    const form = await fetch(`${base}/api/rooms/${code}/settings/season`, { method: 'POST', headers: { 'Content-Type': 'text/plain', 'X-Edit-Key': key }, body: 'start=2026-12-16' });
    assert.equal(form.status, 415);
    const viewer = await getJson(`/api/rooms/${code}/settings`);
    assert.equal(viewer.canEdit, false);
    assert.equal(viewer.seasonStart, '2026-12-17');
    assert.equal(viewer.seasonEnd, null);
    assert.equal(JSON.stringify(viewer).includes('ocid'), false);
    assert.equal((await getJson(`/api/rooms/${code}/settings`, key)).canEdit, true);
    // 모의 방은 읽기만
    assert.equal((await post('/api/demo/settings', { start: '2026-12-16' }, key)).status, 403);
    assert.equal((await post('/api/demo/settings/season', { start: '2026-12-16' }, key)).status, 403);
    assert.equal((await getJson('/api/demo/settings')).demo, true);
    // 없는 방
    assert.equal((await post(`/api/rooms/zzzzzzzzzzzz/settings/season`, { start: '2026-12-16', end: null }, key)).status, 404);
  });

  it('날짜 검증은 400 이유 코드, 저장 안 됨', async () => {
    const { code, key } = await roomWith([]);
    for (const [body, err] of [
      [{ start: '2026-12-19', end: null }, 'start_future'],
      [{ start: '2026-12-10', end: '2026-12-10' }, 'end_not_after_start'],
      [{ start: '2026-02-30', end: null }, 'bad_date'],
      [{ start: '2026-12-10', end: 'x'.repeat(50) }, 'bad_date'],
      [{}, 'bad_date'],
    ] as const) {
      const res = await post(`/api/rooms/${code}/settings/season`, body, key);
      assert.equal(res.status, 400);
      assert.equal(((await res.json()) as { error: string }).error, err);
    }
    assert.equal(store.getRoom(code)!.settings, undefined);
  });

  it('같은 값 재저장은 방 활동 아님 (changed false, editedAt 그대로)', async () => {
    const { code, key } = await roomWith([]);
    const first = (await (await post(`/api/rooms/${code}/settings/season`, { start: '2026-12-16', end: '2027-03-01' }, key)).json()) as { changed: boolean };
    assert.equal(first.changed, true);
    const at = store.getRoom(code)!.editedAt;
    const rev = store.getRoom(code)!.settings!.rev;
    assert.ok(at);
    clock += 60_000;
    const again = (await (await post(`/api/rooms/${code}/settings/season`, { start: '2026-12-16', end: '2027-03-01' }, key)).json()) as { changed: boolean };
    assert.equal(again.changed, false);
    assert.equal(store.getRoom(code)!.editedAt, at);
    assert.equal(store.getRoom(code)!.settings!.rev, rev);
    // 결투 취소를 지정 없이 보내도 활동 아님
    assert.equal(((await (await post(`/api/rooms/${code}/settings/duel`, { a: null }, key)).json()) as { changed: boolean }).changed, false);
    assert.equal(store.getRoom(code)!.editedAt, at);
    // 실제로 바꾸면 활동
    assert.equal(((await (await post(`/api/rooms/${code}/settings/season`, { start: '2026-12-16', end: null }, key)).json()) as { changed: boolean }).changed, true);
    assert.equal(store.getRoom(code)!.editedAt, clock);
  });

  it('시즌 시작을 바꾸면 레이스 0점이 그날로 옮겨지고 캐시가 무효화된다', async () => {
    const { code, key } = await roomWith(['티메토']);
    const before = await getJson(`/api/rooms/${code}/derived`);
    assert.equal(before.seasonStart, '2026-12-17');
    assert.equal(before.race.start, '2026-12-17');
    assert.equal(before.race.lines[0].values[0], 0);
    assert.equal(before.race.dates[0], '2026-12-17');
    assert.equal((await post(`/api/rooms/${code}/settings/season`, { start: '2026-12-16', end: null }, key)).status, 200);
    const after = await getJson(`/api/rooms/${code}/derived`);
    assert.equal(after.seasonStart, '2026-12-16');
    assert.equal(after.race.start, '2026-12-16');
    assert.equal(after.race.dates[0], '2026-12-16');
    assert.equal(after.race.lines[0].values[0], 0);
    assert.ok(after.race.lines[0].values.at(-1) > before.race.lines[0].values.at(-1));
    assert.equal(after.season.day, 3);
    // 결산, 기록도 방 값
    assert.equal((await getJson(`/api/rooms/${code}/recap?kind=season`)).from, '2026-12-16');
    assert.equal((await getJson(`/api/rooms/${code}/records`)).seasonStart, '2026-12-16');
  });

  it('끝날이 지나면 배지는 시즌 끝, 결산과 레이스는 끝날에 고정', async () => {
    const { code, key } = await roomWith(['티메토']);
    assert.equal((await post(`/api/rooms/${code}/settings/season`, { start: '2026-12-16', end: '2026-12-17' }, key)).status, 200);
    const d = await getJson(`/api/rooms/${code}/derived`);
    // 끝날 뒤 기록은 잘라서 계산 (src/period.ts): 오늘 = 끝날, 일수는 시즌 길이
    assert.equal(d.today, '2026-12-17');
    assert.equal(d.seasonEnd, '2026-12-17');
    assert.deepEqual(d.season, { day: 2, left: null, over: true });
    assert.deepEqual(d.period, { from: '2026-12-16', to: '2026-12-17', days: 2, source: 'room' });
    assert.equal(d.race.dates.at(-1), '2026-12-17');
    const r = await getJson(`/api/rooms/${code}/recap?kind=season`);
    assert.equal(r.to, '2026-12-17');
    assert.equal(r.members[0].lvTo, 267);
    // 이번 주 결산도 끝날에서 멈춤
    assert.equal((await getJson(`/api/rooms/${code}/recap?kind=week`)).to, '2026-12-17');
    // 끝날이 첫 기록보다 앞이면 기록 없는 시즌 (from = 시작일, to = 끝날, 증가 0)
    await post(`/api/rooms/${code}/settings/season`, { start: '2026-11-01', end: '2026-11-30' }, key);
    const early = await getJson(`/api/rooms/${code}/recap?kind=season`);
    assert.equal(early.from, '2026-11-01');
    assert.equal(early.to, '2026-11-30');
    assert.equal(early.room.gain, '0');
    // 끝날을 앞으로 미루면 남은 날
    await post(`/api/rooms/${code}/settings/season`, { start: '2026-12-16', end: '2026-12-25' }, key);
    assert.deepEqual((await getJson(`/api/rooms/${code}/derived`)).season, { day: 3, left: 8, over: false });
  });

  it('페이서: 등록은 멤버 추가 몫 (ocid 1 + 실시간 2), 매일 수집은 방 몫 2회, 지우기', async () => {
    const { code, key } = await roomWith(['티메토']);
    const room = store.getRoom(code)!;
    const addBefore = room.addCalls!.count;
    calls = [];
    const res = await post(`/api/rooms/${code}/settings/pacer`, { nickname: '페이스' }, key);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { pacer: { name: string; days: number }; changed: boolean };
    assert.deepEqual(calls, ['/id', '/character/basic', '/character/stat']);
    assert.equal(room.addCalls!.count - addBefore, 3);
    assert.equal(body.pacer.name, '페이스');
    assert.equal(body.changed, true);
    assert.equal(JSON.stringify(body).includes('ocid'), false);
    // 같은 페이서 다시: 넥슨 안 부르고 활동 아님
    calls = [];
    assert.equal(((await (await post(`/api/rooms/${code}/settings/pacer`, { nickname: '페이스' }, key)).json()) as { changed: boolean }).changed, false);
    assert.deepEqual(calls, []);
    // 방 멤버는 페이서 불가 (넥슨 호출 전)
    assert.equal((await post(`/api/rooms/${code}/settings/pacer`, { nickname: '티메토' }, key)).status, 409);
    assert.deepEqual(calls, []);
    assert.equal((await post(`/api/rooms/${code}/settings/pacer`, { nickname: '없는닉' }, key)).status, 404);
    assert.equal((await post(`/api/rooms/${code}/settings/pacer`, { nickname: 'a b' }, key)).status, 400);
    // 매일 수집: 어제 확정값 basic, stat 를 방 몫으로
    calls = [];
    const roomBefore = room.calls!.count;
    const logs: string[] = [];
    assert.equal(await runPacerPass(store, clock, (l) => logs.push(l), () => false), 1);
    assert.deepEqual(calls, ['/character/basic@2026-12-17', '/character/stat@2026-12-17']);
    assert.equal(room.calls!.count - roomBefore, 2);
    assert.equal(room.settings!.pacer!.series.length, 2);
    assert.match(logs[0], /페이서 2026-12-17: 방 1개, 넥슨 호출 2회/);
    // 같은 날 다시 돌면 안 부름
    calls = [];
    assert.equal(await runPacerPass(store, clock, () => {}, () => false), 0);
    assert.deepEqual(calls, []);
    // 경쟁 묶음에 회색 선
    const c = await getJson(`/api/rooms/${code}/contests`);
    assert.equal(c.pacer.name, '페이스');
    assert.equal(c.members.length, 1);
    // 지우기
    assert.equal(((await (await post(`/api/rooms/${code}/settings/pacer`, { nickname: null }, key)).json()) as { pacer: unknown }).pacer, null);
    assert.equal((await getJson(`/api/rooms/${code}/contests`)).pacer, null);
  });

  it('페이서 매일 수집은 방 몫이 없으면 그 방만 건너뜀', async () => {
    const { code, key } = await roomWith(['티메토']);
    await post(`/api/rooms/${code}/settings/pacer`, { nickname: '페이스' }, key);
    const room = store.getRoom(code)!;
    room.calls = { day: '2026-12-18', count: 10_000 };
    calls = [];
    assert.equal(await runPacerPass(store, clock, () => {}, () => false), 0);
    assert.deepEqual(calls, []);
  });

  it('배경 고르기: 열린 것만, 고르면 경쟁 묶음 current 가 바뀜, null 이면 가장 높은 것', async () => {
    const { code, key } = await roomWith(['티메토']);
    const s = await getJson(`/api/rooms/${code}/settings`, key);
    const m = s.members[0];
    assert.deepEqual(m.unlocked, ['lv250', 'lv260']);
    assert.equal((await getJson(`/api/rooms/${code}/contests`)).backdrops[0].current, 'lv260');
    assert.equal((await post(`/api/rooms/${code}/settings/backdrop`, { member: m.id, key: 'lv290' }, key)).status, 409);
    assert.equal((await post(`/api/rooms/${code}/settings/backdrop`, { member: m.id, key: 'nope' }, key)).status, 400);
    assert.equal((await post(`/api/rooms/${code}/settings/backdrop`, { member: 'abcdef', key: 'lv250' }, key)).status, 404);
    assert.equal((await post(`/api/rooms/${code}/settings/backdrop`, { member: m.id, key: 'lv250' }, key)).status, 200);
    assert.equal((await getJson(`/api/rooms/${code}/contests`)).backdrops[0].current, 'lv250');
    assert.equal((await post(`/api/rooms/${code}/settings/backdrop`, { member: m.id, key: null }, key)).status, 200);
    assert.equal((await getJson(`/api/rooms/${code}/contests`)).backdrops[0].current, 'lv260');
  });

  it('결투 짝: 다음 주로 저장, 같은 사람과 없는 멤버 거절, 취소', async () => {
    const { code, key } = await roomWith(['티메토', '카모', '라라']);
    const s = await getJson(`/api/rooms/${code}/settings`, key);
    const [a, b] = s.members.map((m: { id: string }) => m.id);
    assert.equal((await post(`/api/rooms/${code}/settings/duel`, { a, b: a }, key)).status, 400);
    assert.equal((await post(`/api/rooms/${code}/settings/duel`, { a, b: 'abcdef' }, key)).status, 404);
    const ok = (await (await post(`/api/rooms/${code}/settings/duel`, { a, b }, key)).json()) as { duelPairs: Array<{ week: string; a: string; b: string }> };
    assert.deepEqual(ok.duelPairs, [{ week: '2026-12-24', a, b }]);
    // 숨긴 멤버의 공개 id 는 보기 링크 설정 응답에 안 나감
    assert.equal((await post(`/api/rooms/${code}/members/${a}/hidden`, { hidden: true }, key)).status, 200);
    assert.deepEqual((await getJson(`/api/rooms/${code}/settings`)).duelPairs, []);
    assert.equal((await getJson(`/api/rooms/${code}/settings`, key)).duelPairs.length, 1);
    const cancel = (await (await post(`/api/rooms/${code}/settings/duel`, { a: null }, key)).json()) as { duelPairs: unknown[]; changed: boolean };
    assert.deepEqual(cancel.duelPairs, []);
    assert.equal(cancel.changed, true);
  });

  it('설정은 저장본에 남아 다시 읽어도 같다 (옛 저장본은 설정 없음 = 기본값)', async () => {
    const { code, key } = await roomWith([]);
    await post(`/api/rooms/${code}/settings/season`, { start: '2026-12-16', end: '2027-01-31' }, key);
    store.persist();
    const again = new MapleRoomStore(new NexonMapleClient('k', fakeNexon, 0), (store as unknown as { statePath: string }).statePath, () => clock);
    assert.equal(again.getRoom(code)!.settings!.seasonEnd, '2027-01-31');
  });
});

describe('점검 8차 하1, 하2', () => {
  it('하1: 보관한 시즌이 있으면 시작일은 그 끝날 다음 날부터 (같은 기간을 다시 얼리지 못하게)', async () => {
    const { code, key } = await roomWith([]);
    assert.equal(checkSeason('2026-11-01', null, '2026-12-18', '2026-11-30'), 'before_archived');
    assert.equal(checkSeason('2026-11-30', null, '2026-12-18', '2026-11-30'), 'before_archived');
    assert.equal(checkSeason('2026-12-01', null, '2026-12-18', '2026-11-30'), null);
    store.getRoom(code)!.seasons = [{ no: 1, start: '2026-11-01', end: '2026-11-30' } as never];
    const back = await post(`/api/rooms/${code}/settings/season`, { start: '2026-11-01', end: null }, key);
    assert.equal(back.status, 400);
    assert.equal(((await back.json()) as { error: string }).error, 'before_archived');
    assert.equal(store.getRoom(code)!.settings?.seasonStart, undefined);
    assert.equal((await post(`/api/rooms/${code}/settings/season`, { start: '2026-12-01', end: null }, key)).status, 200);
  });

  it('하2: 페이서와 같은 캐릭터는 멤버로 못 넣음 (같은 닉네임은 넥슨 호출 전, 바뀐 닉네임은 ocid 로)', async () => {
    const { code, key } = await roomWith(['티메토']);
    assert.equal((await post(`/api/rooms/${code}/settings/pacer`, { nickname: '페이스' }, key)).status, 200);
    calls = [];
    const same = await post(`/api/rooms/${code}/members`, { nickname: '페이스' }, key);
    assert.equal(same.status, 409);
    assert.equal(((await same.json()) as { error: string }).error, 'pacer');
    assert.deepEqual(calls, []);
    // 닉네임 대소문자나 이름 바꾸기로 이름이 달라도 같은 ocid 면 막음
    store.getRoom(code)!.settings!.pacer!.name = '옛이름';
    const renamed = await post(`/api/rooms/${code}/members`, { nickname: '페이스' }, key);
    assert.equal(renamed.status, 409);
    assert.equal(((await renamed.json()) as { error: string }).error, 'pacer');
    assert.deepEqual(calls, ['/id']);
    assert.deepEqual(store.getRoom(code)!.members.map((m) => m.name), ['티메토']);
  });
});
