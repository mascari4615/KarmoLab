/**
 * 메이플 친구방 시험. 넥슨은 가짜로 교체.
 * - 봇에서 옮겨 온 5개: 방 만들기와 과거 채우기, 없는 닉과 중복, 갱신 간격, 이상한 요청, 키 없음
 * - 추가: 동시 추가 경합, 저장 파일 원자적 쓰기, 지난 실시간 점 교체, 화면 제공, 모의 방 분리
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler, DEFAULT_PORT } from './app.ts';
import { MapleRoomStore, MAX_ROOMS } from './store.ts';
import { NexonMapleClient, kstDate, type Fetcher } from './collect/nexon.ts';

const NOW = Date.parse('2026-12-18T03:00:00+09:00');
const CREATED = '2026-12-15';
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(appRoot, 'public');
const demoPath = path.join(appRoot, 'fixtures', 'demo-room.json');

let calls: string[] = [];
const fakeNexon: Fetcher = async (url) => {
  const u = new URL(url);
  calls.push(u.pathname + u.search);
  const ok = (body: unknown) => ({ status: 200, json: async () => body });
  const name = u.searchParams.get('character_name');
  if (u.pathname.endsWith('/id')) return name === '없는닉' ? { status: 400, json: async () => ({}) } : ok({ ocid: `ocid-${name}-0000000000` });
  const date = u.searchParams.get('date');
  if (date && date < CREATED) return ok({ character_level: null });
  const day = date ? Number(date.slice(8)) : 18;
  if (u.pathname.endsWith('/character/basic'))
    return ok({ character_name: '티메토', character_class: '메카닉', world_name: '챌린저스', character_guild_name: '', character_level: 250 + day, character_exp_rate: '10.5', character_date_create: `${CREATED}T00:00+09:00` });
  if (u.pathname.endsWith('/character/stat')) return ok({ final_stat: [{ stat_name: '전투력', stat_value: String(day * 1000) }] });
  return ok({ union_level: null });
};

async function listen(handler: http.RequestListener): Promise<{ server: Server; base: string }> {
  // fetch 가 막는 포트 (bad port) 를 받으면 다시
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const server = http.createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address !== 'object') throw new Error('Missing test server port');
    const base = `http://127.0.0.1:${address.port}`;
    try {
      await fetch(`${base}/__probe__`);
      return { server, base };
    } catch (error) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      if ((error as { cause?: { message?: string } }).cause?.message !== 'bad port') throw error;
    }
  }
  throw new Error('no usable port');
}

let server: Server;
let baseUrl: string;
let store: MapleRoomStore;
let statePath: string;
let clock = NOW;

beforeEach(async () => {
  calls = [];
  clock = NOW;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-room-'));
  statePath = path.join(dir, 'state.json');
  store = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), statePath, () => clock);
  ({ server, base: baseUrl } = await listen(createHandler(store, publicDir, demoPath)));
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

/** 마지막으로 만든 방의 편집 키. post 기본값 */
let lastKey = '';
const post = (p: string, body: unknown, key = lastKey) =>
  fetch(baseUrl + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { 'X-Edit-Key': key } : {}) }, body: JSON.stringify(body) });

const makeRoom = async (name?: string) => {
  const room = (await (await post('/api/rooms', name ? { name } : {}, '')).json()) as { code: string; name: string; editKey: string };
  lastKey = room.editKey;
  return room;
};

describe('maple room', () => {
  it('방을 만들고 닉네임을 넣으면 과거가 채워진다', async () => {
    const room = await makeRoom('시즌방');
    const added = await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' });
    assert.equal(added.status, 200);
    await store.idle(room.code);
    const got = (await (await fetch(`${baseUrl}/api/rooms/${room.code}`)).json()) as { members: Array<{ series: Array<{ d: string }> }> };
    // 생성일 12-15 부터 어제 12-17 까지 3일 + 오늘 실시간 1점
    assert.deepEqual(got.members[0].series.map((p) => p.d), ['2026-12-15', '2026-12-16', '2026-12-17', kstDate(NOW)]);
  });

  it('없는 닉네임은 404, 같은 닉네임은 409', async () => {
    const room = await makeRoom();
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '없는닉' })).status, 404);
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' })).status, 200);
    await store.idle(room.code);
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' })).status, 409);
  });

  it('갱신은 방마다 간격을 둔다', async () => {
    const room = await makeRoom();
    await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' });
    await store.idle(room.code);
    assert.equal((await post(`/api/rooms/${room.code}/refresh`, {})).status, 200);
    await store.idle(room.code);
    const again = await post(`/api/rooms/${room.code}/refresh`, {});
    assert.equal(again.status, 409);
    assert.equal(((await again.json()) as { error: string }).error, 'cooldown');
  });

  it('이상한 요청은 거절한다', async () => {
    assert.equal((await fetch(`${baseUrl}/api/rooms/zzzz`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/api/rooms/__proto__`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/api/rooms/constructo`)).status, 404);
    const room = await makeRoom();
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '' })).status, 400);
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '<img>' })).status, 400);
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: 'a b' })).status, 400);
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: 'x'.repeat(13) })).status, 400);
    const broken = await fetch(`${baseUrl}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{nope' });
    assert.equal(broken.status, 400);
    const huge = await post('/api/rooms', { name: 'x'.repeat(10_000) });
    assert.equal(huge.status, 413);
    assert.equal((await fetch(`${baseUrl}/../../etc/passwd`)).status, 404);
  });

  it('키가 없으면 503', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-room-nokey-'));
    const keyless = new MapleRoomStore(new NexonMapleClient('', fakeNexon, 0), path.join(dir, 's.json'), () => NOW);
    const { server: s, base } = await listen(createHandler(keyless, publicDir, demoPath));
    const created = keyless.createRoom('x');
    if (created === 'full') throw new Error('unexpected');
    const res = await fetch(`${base}/api/rooms/${created.room.code}/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Edit-Key': created.editKey }, body: '{}' });
    assert.equal(res.status, 503);
    await new Promise<void>((r) => s.close(() => r()));
  });

  it('같은 방에 동시에 넣어도 한 명만 들어가고 나머지는 busy', async () => {
    const room = await makeRoom();
    const results = await Promise.all(['티메토', '농끈배메', '마보갓맛'].map((n) => post(`/api/rooms/${room.code}/members`, { nickname: n })));
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [200, 409, 409]);
    await store.idle(room.code);
    assert.equal(store.getRoom(room.code)!.members.length, 1);
  });

  it('저장은 임시 파일 뒤 rename, 다시 읽으면 같은 방', async () => {
    const room = await makeRoom('<b>방</b>');
    assert.ok(!fs.readFileSync(statePath, 'utf8').includes(room.editKey), '편집 키 평문 저장 금지');
    await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' });
    await store.idle(room.code);
    const leftovers = fs.readdirSync(path.dirname(statePath)).filter((f) => f.endsWith('.tmp'));
    assert.deepEqual(leftovers, []);
    const reloaded = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), statePath, () => NOW);
    assert.equal(reloaded.getRoom(room.code)!.name, '<b>방</b>');
    assert.equal(reloaded.getRoom(room.code)!.members[0].series.length, 4);
  });

  it('깨진 저장본은 옆으로 보존하고 빈 상태로 시작', async () => {
    fs.writeFileSync(statePath, '{broken');
    const fresh = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), statePath, () => NOW);
    assert.equal(fresh.getRoom('abcdefghij'), null);
    assert.ok(fs.readdirSync(path.dirname(statePath)).some((f) => f.includes('.corrupt-')));
  });

  it('다음 날 갱신하면 어제 실시간 점을 확정값으로 교체', async () => {
    const room = await makeRoom();
    await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' });
    await store.idle(room.code);
    clock = NOW + 86400e3;
    calls = [];
    assert.equal((await post(`/api/rooms/${room.code}/refresh`, {})).status, 200);
    await store.idle(room.code);
    const series = store.getRoom(room.code)!.members[0].series;
    const yesterday = series.find((p) => p.d === kstDate(NOW))!;
    assert.equal(yesterday.live, undefined);
    assert.ok(calls.some((c) => c.includes(`date=${kstDate(NOW)}`)));
    assert.equal(series.at(-1)!.d, kstDate(clock));
    assert.equal(series.at(-1)!.live, true);
  });

  it('화면은 같은 주소에서 CSP 와 함께', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/);
    assert.match(res.headers.get('content-security-policy') ?? '', /connect-src 'self'/);
    assert.match(await res.text(), /메이플 친구방/);
  });

  it('화면 모듈은 public/js, css 아래 파일만', async () => {
    const js = await fetch(`${baseUrl}/js/sections/index.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type') ?? '', /text\/javascript/);
    assert.match(js.headers.get('x-robots-tag') ?? '', /noindex/);
    assert.equal((await fetch(`${baseUrl}/css/app.css`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/js/nope.js`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/js/%2e%2e%2fsrc%2fapp.ts`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/js/..%5c..%5cpackage.json`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/css/app.js`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/index.html/x.js`)).status, 404);
  });
});

describe('모의 방', () => {
  type DemoMember = { name: string; series: Array<{ d: string; lv: number; rate: number | null; power: number | null; union: number | null }> };
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as { code: string; members: DemoMember[] };
  const prog = (p: { lv: number; rate: number | null }) => p.lv + (p.rate ?? 0) / 100;
  const gains = (m: DemoMember) => m.series.slice(1).map((p, i) => prog(p) - prog(m.series[i]));

  it('고정 파일이 화면 판정에 필요한 패턴을 다 가진다', () => {
    assert.ok(demo.members.length >= 4 && demo.members.length <= 6);
    const longest = Math.max(...demo.members.map((m) => m.series.length));
    assert.equal(longest, 60);
    for (const m of demo.members) {
      const days = m.series.map((p) => p.d);
      assert.deepEqual(days, [...days].sort(), `${m.name} 날짜 정렬`);
      assert.ok(gains(m).every((g) => g >= -1e-9), `${m.name} 성장은 음수 없음`);
    }
    assert.ok(demo.members.some((m) => m.series.length === 1), '기록 하루뿐인 사람');
    assert.ok(demo.members.some((m) => m.series.every((p) => p.union == null)), '유니온 null 인 사람');
    assert.ok(demo.members.some((m) => m.series.some((p) => p.union != null)), '유니온 있는 사람');
    assert.ok(demo.members.some((m) => m.series.some((p) => p.power == null)), '전투력 빈 날');
    const lvs = demo.members.map((m) => m.series.at(-1)!.lv);
    assert.ok(Math.max(...lvs) - Math.min(...lvs) > 100, '레벨 차이 큰 사람');
    // 중간 잠수 = 연속 10일 이상 성장 0 뒤 다시 성장
    assert.ok(demo.members.some((m) => {
      const g = gains(m);
      const zeroRun = g.findIndex((_, i) => g.slice(i, i + 10).length === 10 && g.slice(i, i + 10).every((x) => x === 0));
      return zeroRun > 0 && g.slice(zeroRun + 10).some((x) => x > 0);
    }), '중간 잠수');
    // 주말 몰아치기 = 주말 성장 합이 평일 합보다 큼
    assert.ok(demo.members.some((m) => {
      const g = gains(m);
      let weekend = 0, weekday = 0;
      g.forEach((x, i) => ([0, 6].includes(new Date(m.series[i + 1].d + 'T00:00:00Z').getUTCDay()) ? (weekend += x) : (weekday += x)));
      return weekend > weekday * 2;
    }), '주말 몰아치기');
    // 후반 역전 = 앞 2/3 성장 하위였다가 마지막 1/3 성장 1위
    assert.ok(demo.members.some((m) => {
      if (m.series.length < 60) return false;
      const late = gains(m).slice(40).reduce((a, b) => a + b, 0);
      return demo.members.filter((o) => o !== m && o.series.length >= 60).every((o) => gains(o).slice(40).reduce((a, b) => a + b, 0) < late);
    }), '후반 역전');
  });

  it('모의 방은 넥슨을 안 부르고 저장소에 안 쓰고 바꿀 수 없다', async () => {
    const res = await fetch(`${baseUrl}/api/demo`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { demo: boolean; members: unknown[] };
    assert.equal(body.demo, true);
    assert.equal(body.members.length, demo.members.length);
    assert.equal((await post('/api/demo', {})).status, 405);
    assert.equal((await post('/api/rooms/demo/members', { nickname: '티메토' })).status, 400);
    assert.equal((await post('/api/rooms/demo/refresh', {})).status, 400);
    assert.deepEqual(calls, []);
    assert.equal(fs.existsSync(statePath), false);
  });

  it('기본 포트는 4630 (4620 은 런처 컴패니언)', () => {
    assert.equal(DEFAULT_PORT, 4630);
  });
});

describe('방 정책 (사용자 결정 2026-12-18)', () => {
  type View = { canEdit: boolean; members: Array<{ id: string; name: string; hidden?: boolean; series: unknown[] }>; editKey?: string };
  const get = (code: string, key = '') => fetch(`${baseUrl}/api/rooms/${code}`, { headers: key ? { 'X-Edit-Key': key } : {} });

  it('보기 링크는 조회만, 편집 키가 있어야 추가와 갱신', async () => {
    const room = await makeRoom();
    assert.match(room.editKey, /^[a-f0-9]{32}$/);
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' }, '')).status, 403);
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' }, 'f'.repeat(32))).status, 403);
    assert.equal((await post(`/api/rooms/${room.code}/refresh`, {}, '')).status, 403);
    assert.equal(((await (await get(room.code)).json()) as View).canEdit, false);
    assert.equal(((await (await get(room.code, room.editKey)).json()) as View).canEdit, true);
    assert.equal(((await (await get(room.code)).json()) as View).editKey, undefined);
  });

  it('멤버 빼기는 숨김, 기록은 남고 보기 링크에서만 사라진다', async () => {
    const room = await makeRoom();
    await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' });
    await store.idle(room.code);
    const id = store.getRoom(room.code)!.members[0].id;
    assert.equal((await post(`/api/rooms/${room.code}/members/${id}/hidden`, { hidden: true }, '')).status, 403);
    assert.equal((await post(`/api/rooms/${room.code}/members/${id}/hidden`, { hidden: true })).status, 200);
    assert.equal(((await (await get(room.code)).json()) as View).members.length, 0);
    const editorView = (await (await get(room.code, room.editKey)).json()) as View;
    assert.equal(editorView.members[0].hidden, true);
    assert.equal(editorView.members[0].series.length, 4);
    // 숨긴 멤버는 갱신에서 제외 (넥슨 호출 없음)
    calls = [];
    assert.equal((await post(`/api/rooms/${room.code}/refresh`, {})).status, 200);
    await store.idle(room.code);
    assert.deepEqual(calls, []);
    // 같은 닉네임을 다시 넣으면 복귀
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' })).status, 200);
    assert.equal(((await (await get(room.code)).json()) as View).members.length, 1);
  });

  it('멤버를 막 넣은 방은 열어도 자동 갱신 안 함 (같은 값 재조회 방지)', async () => {
    const room = await makeRoom();
    await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' });
    await store.idle(room.code);
    calls = [];
    await get(room.code);
    assert.equal(store.isBusy(room.code), false);
    assert.deepEqual(calls, []);
  });

  it('6시간 지난 방은 보기 링크로 열어도 자동 갱신, 그 안이면 안 함', async () => {
    const room = await makeRoom();
    await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' });
    await store.idle(room.code);
    assert.equal((await post(`/api/rooms/${room.code}/refresh`, {})).status, 200);
    await store.idle(room.code);
    calls = [];
    clock = NOW + 5 * 3600e3;
    await get(room.code);
    assert.equal(store.isBusy(room.code), false);
    assert.deepEqual(calls, []);
    clock = NOW + 7 * 3600e3;
    const opened = (await (await get(room.code)).json()) as { busy: boolean };
    assert.equal(opened.busy, true);
    await store.idle(room.code);
    assert.ok(calls.length > 0);
  });

  it(`방은 ${MAX_ROOMS}개까지`, async () => {
    for (let i = 0; i < MAX_ROOMS; i += 1) assert.equal((await post('/api/rooms', {}, '')).status, 200);
    assert.equal((await post('/api/rooms', {}, '')).status, 429);
  });

  it('검색 제외: 모든 응답에 noindex, 방 목록 없음', async () => {
    assert.match((await fetch(`${baseUrl}/`)).headers.get('x-robots-tag') ?? '', /noindex/);
    assert.match((await fetch(`${baseUrl}/api/demo`)).headers.get('x-robots-tag') ?? '', /noindex/);
    assert.equal((await fetch(`${baseUrl}/api/rooms`)).status, 405);
    assert.match(await (await fetch(`${baseUrl}/robots.txt`)).text(), /Disallow: \//);
  });

  it('하루 넥슨 호출 예산을 넘으면 budget', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-room-budget-'));
    const tight = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0, 2), path.join(dir, 's.json'), () => NOW);
    const { server: s, base } = await listen(createHandler(tight, publicDir, demoPath));
    const created = tight.createRoom('x');
    if (created === 'full') throw new Error('unexpected');
    const headers = { 'Content-Type': 'application/json', 'X-Edit-Key': created.editKey };
    const first = await fetch(`${base}/api/rooms/${created.room.code}/members`, { method: 'POST', headers, body: JSON.stringify({ nickname: '티메토' }) });
    assert.equal(first.status, 503);
    assert.equal(((await first.json()) as { error: string }).error, 'budget');
    await new Promise<void>((r) => s.close(() => r()));
  });
});