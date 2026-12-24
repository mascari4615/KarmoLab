/**
 * KarmoGG 시험. 넥슨은 가짜로 교체.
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
import crypto from 'node:crypto';
import { createHandler, redactPath, DEFAULT_PORT } from './app.ts';
import { DailyHmac } from './daily-hmac.ts';
import { MapleRoomStore, MAX_ROOMS, OWNER_CREATES_PER_DAY, OWNER_ROOMS, ROOM_CREATES_PER_DAY, ROOM_DAILY_CALLS, cleanRoomName, isValidRoomCode, roomDailyCallsFor } from './store.ts';
import { normalizeIp } from './http.ts';
import { NexonMapleClient, kstDate, type Fetcher } from './collect/nexon.ts';
import { listen as listenLocal } from './test-listen.ts';

const NOW = Date.parse('2026-12-18T03:00:00+09:00');
const CREATED = '2026-12-15';
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(appRoot, 'public');
const demoPath = path.join(appRoot, 'fixtures', 'demo-room.json');

let calls: string[] = [];
/** 닉네임 -> ocid 덮어쓰기 (닉네임 재사용 흉내) */
let idOverride: Record<string, string> = {};
/** ocid -> 지금 닉네임 (닉네임 변경 흉내). 없으면 ocid 안의 이름 */
let nameOf: Record<string, string> = {};
/** 이 날짜의 basic 은 500 (넥슨 일시 오류 흉내) */
let failDates = new Set<string>();
/** 동시에 넥슨에 가 있는 호출 수와 최댓값 (직렬 큐 확인) */
let inflight = 0;
let maxInflight = 0;
let fetchDelayMs = 0;
const fakeNexon: Fetcher = async (url) => {
  inflight += 1;
  maxInflight = Math.max(maxInflight, inflight);
  try {
    if (fetchDelayMs) await new Promise((r) => setTimeout(r, fetchDelayMs));
    return await fakeAnswer(url);
  } finally {
    inflight -= 1;
  }
};
const fakeAnswer = async (url: string) => {
  const u = new URL(url);
  calls.push(u.pathname + u.search);
  const ok = (body: unknown) => ({ status: 200, json: async () => body });
  if (u.pathname.endsWith('/character/basic') && failDates.has(u.searchParams.get('date') ?? '')) return { status: 500, json: async () => ({}) };
  const name = u.searchParams.get('character_name');
  if (u.pathname.endsWith('/id')) {
    if (name && Object.hasOwn(idOverride, name)) return ok({ ocid: idOverride[name] });
    return name === '없는닉' ? { status: 400, json: async () => ({}) } : ok({ ocid: `ocid-${name}-0000000000` });
  }
  const ocid = u.searchParams.get('ocid') ?? '';
  const date = u.searchParams.get('date');
  if (date && date < CREATED) return ok({ character_level: null });
  const day = date ? Number(date.slice(8)) : 18;
  // 남의 캐릭터는 레벨 10 대라 섞이면 바로 보임
  const base = ocid.startsWith('ocid-남의') ? 0 : 250;
  if (u.pathname.endsWith('/character/basic'))
    return ok({ character_name: nameOf[ocid] ?? ocid.split('-')[1], character_class: '메카닉', world_name: '챌린저스', character_guild_name: '', character_level: base + day, character_exp_rate: '10.5', character_date_create: `${CREATED}T00:00+09:00` });
  if (u.pathname.endsWith('/character/stat')) return ok({ final_stat: [{ stat_name: '전투력', stat_value: String(day * 1000) }] });
  return ok({ union_level: null });
};

async function listen(handler: http.RequestListener): Promise<{ server: Server; base: string }> {
  const server = http.createServer(handler);
  return { server, base: await listenLocal(server) };
}

let server: Server;
let baseUrl: string;
let store: MapleRoomStore;
let statePath: string;
let clock = NOW;

beforeEach(async () => {
  calls = [];
  idOverride = {};
  nameOf = {};
  failDates = new Set();
  maxInflight = 0;
  fetchDelayMs = 0;
  clock = NOW;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-room-'));
  statePath = path.join(dir, 'state.json');
  // 전역 하루 생성 상한은 따로 시험. 여기서는 넉넉히
  store = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), statePath, () => clock, { createsPerDay: 1000 });
  // 시험 서버는 루프백. 방마다 다른 CF-Connecting-IP 로 IP 제한을 피함
  ({ server, base: baseUrl } = await listen(createHandler(store, publicDir, demoPath, { trustProxy: true, accessLog: null })));
});

let ipSeq = 0;
const nextIp = () => `10.0.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}`;

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

/** 마지막으로 만든 방의 편집 키. post 기본값 */
let lastKey = '';
const post = (p: string, body: unknown, key = lastKey) =>
  fetch(baseUrl + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { 'X-Edit-Key': key } : {}) }, body: JSON.stringify(body) });

const createReq = (body: unknown, headers: Record<string, string> = {}) =>
  fetch(baseUrl + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': nextIp(), ...headers }, body: JSON.stringify(body) });

const makeRoom = async (name?: string) => {
  const room = (await (await createReq(name ? { name } : {})).json()) as { code: string; name: string; editKey: string };
  lastKey = room.editKey;
  return room;
};

/** 방 하나 + 멤버 한 명 (편집 키는 lastKey) */
const roomWithMember = async () => {
  const room = await makeRoom();
  assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' })).status, 200);
  await store.idle(room.code);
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
    assert.equal(huge.headers.get('connection'), 'close');
    assert.equal((await fetch(`${baseUrl}/../../etc/passwd`)).status, 404);
  });

  it('방 생성은 JSON Content-Type 만 (다른 사이트 form POST 차단), 다른 쓰기도 JSON 아닌 본문은 415', async () => {
    // 보안 리뷰 3 L2 / H1: text/plain + 남의 Origin 단순 요청으로 방이 만들어지던 것
    const plain = await fetch(`${baseUrl}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: 'https://evil.example', 'CF-Connecting-IP': nextIp() }, body: '{"name":"csrf"}' });
    assert.equal(plain.status, 415);
    const form = await fetch(`${baseUrl}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': nextIp() }, body: 'name=x' });
    assert.equal(form.status, 415);
    const empty = await fetch(`${baseUrl}/api/rooms`, { method: 'POST', headers: { 'CF-Connecting-IP': nextIp() } });
    assert.equal(empty.status, 415);
    assert.equal((await createReq({ name: 'ok' }, { 'Content-Type': 'application/json; charset=utf-8' })).status, 200);
    const room = await makeRoom();
    const wrong = await fetch(`${baseUrl}/api/rooms/${room.code}/members`, { method: 'POST', headers: { 'Content-Type': 'text/plain', 'X-Edit-Key': room.editKey }, body: '{"nickname":"티메토"}' });
    assert.equal(wrong.status, 415);
  });

  it('응답에 HSTS (1년, 하위 도메인 없음)', async () => {
    for (const p of ['/', '/healthz', '/api/rooms/zzzzzzzzzz']) {
      const res = await fetch(baseUrl + p);
      assert.equal(res.headers.get('strict-transport-security'), 'max-age=31536000', p);
    }
  });

  it('키가 없으면 503', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-room-nokey-'));
    const keyless = new MapleRoomStore(new NexonMapleClient('', fakeNexon, 0), path.join(dir, 's.json'), () => NOW);
    const { server: s, base } = await listen(createHandler(keyless, publicDir, demoPath));
    const created = keyless.createRoom('x');
    if (typeof created === 'string') throw new Error('unexpected');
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
    assert.match(res.headers.get('content-security-policy') ?? '', /script-src 'self';/, '인라인 스크립트 없음');
    assert.match(await res.text(), /KarmoGG/);
  });

  it('화면 모듈은 public/js, css 아래 파일만', async () => {
    const js = await fetch(`${baseUrl}/js/core.js`);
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
      // 경험치 감소 (사망 추정) 는 잠수함 10/28 하루뿐
      const drops = m.series.slice(1).filter((p, i) => prog(p) - prog(m.series[i]) < -1e-9).map((p) => p.d);
      assert.deepEqual(drops, m.name === '잠수함' ? ['2026-10-28'] : [], `${m.name} 경험치 감소한 날`);
    }
    // 마지막 두 날 순위 변동 (첫 화면 순위 화살표): 소수 레벨 순서 = 총 경험치 순서
    const both = demo.members.filter((m) => m.series.length >= 2);
    const order = (at: number) => [...both].sort((a, b) => prog(b.series.at(at)!) - prog(a.series.at(at)!)).map((m) => m.name);
    assert.notDeepEqual(order(-1), order(-2), '어제와 오늘 순위가 다름');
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
    assert.equal(body.members.length, demo.members.length + 1); // + 일곱째 구경만 멤버 (fixtures/demo-spectator.json)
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
    // 화면이 받는 id (무작위 공개 id) 로 지칭
    const id = ((await (await get(room.code, room.editKey)).json()) as View).members[0].id;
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
    for (let i = 0; i < MAX_ROOMS; i += 1) assert.equal((await createReq({})).status, 200);
    const over = await createReq({});
    assert.equal(over.status, 429);
    assert.equal(((await over.json()) as { error: string }).error, 'rooms_full');
  });

  it('가득 차면 생성은 rooms_full (남의 방을 회수하지 않음), 활동과 열람이 둘 다 14일 없는 방만 정리 (보안 리뷰 3 H1)', async () => {
    const DAY = 86400e3;
    const codes: string[] = [];
    for (let i = 0; i < MAX_ROOMS; i += 1) codes.push(((await (await createReq({})).json()) as { code: string; editKey: string }).code);
    const point = (d: string, lv: number) => ({ d, lv, rate: 1, power: null, union: null });
    const fake = () => ({ id: 'aaaaaaaaaaaa', pid: 'bbbbbbbbbbbb', name: 'x', cls: '', world: '', guild: '', created: '2026-01-01', series: [point('2026-11-27', 200), point('2026-12-17', 200)] }) as never;
    // 모두 오래 안 큰 캐릭터 (과거 기록만)
    for (const c of codes) store.getRoom(c)!.members.push(fake());
    assert.equal(((await (await createReq({})).json()) as { error: string }).error, 'rooms_full');
    // 0번은 매일 열림, 1번은 아무도 안 봄, 나머지는 13일째에 열림. 기록은 모두 멈춤
    for (let d = 1; d <= 15; d += 1) {
      clock = NOW + d * DAY;
      store.touch(codes[0]);
      if (d === 13) for (const c of codes.slice(2)) store.touch(c);
      store.sweep();
    }
    assert.ok(store.getRoom(codes[0]), '매일 열리는 방은 기록이 14일 멈춰도 유지');
    assert.equal(store.getRoom(codes[1]), null, '활동도 열람도 14일 없는 방은 정리');
    assert.ok(fs.readdirSync(path.join(path.dirname(statePath), 'archive')).some((f) => f.startsWith(codes[1])));
    for (const c of codes.slice(2)) assert.ok(store.getRoom(c));
    // 자리가 하나 났으니 생성 1개, 그 뒤는 다시 full (회수 없음)
    assert.equal((await createReq({})).status, 200);
    assert.equal(((await (await createReq({})).json()) as { error: string }).error, 'rooms_full');
  });

  it('넥슨 기록 변화가 60일 없으면 열람과 편집이 있어도 정리, 매일 크는 방은 계속 유지 (보안 리뷰 3 H1)', async () => {
    const DAY = 86400e3;
    const viewed = await roomWithMember();
    const growing = await roomWithMember();
    for (let d = 1; d <= 90; d += 1) {
      clock = NOW + d * DAY;
      // 멈춘 방: 매일 열고 편집 키로 찔러도 (편집 활동) 60일까지
      store.touch(viewed.code);
      store.markActive(viewed.code);
      // 크는 방: 갱신 때 기록이 바뀐 것과 같게, 열람은 주 1회
      store.getRoom(growing.code)!.lastChangedAt = clock;
      if (d % 7 === 0) store.touch(growing.code);
      store.sweep();
      if (d === 59) assert.ok(store.getRoom(viewed.code), '59일째는 유지');
    }
    assert.equal(store.getRoom(viewed.code), null, '열람과 편집만으로는 60일까지');
    assert.ok(store.getRoom(growing.code));
  });

  it('검증을 통과해 상태가 실제로 바뀐 편집만 활동 (잘못된 요청, 404, 키 틀림, 같은 값 재저장은 아님). 옛 방은 마지막 갱신 시각으로 시작', async () => {
    const DAY = 86400e3;
    const room = await roomWithMember();
    assert.equal(store.getRoom(room.code)!.editedAt, NOW, '멤버 추가 성공은 활동');
    clock = NOW + 3 * DAY;
    const pid = ((await (await fetch(`${baseUrl}/api/rooms/${room.code}`)).json()) as { members: Array<{ id: string }> }).members[0].id;
    assert.equal((await post(`/api/rooms/${room.code}/members/zzzzzzzzzzzz/hidden`, { hidden: true }, room.editKey)).status, 404);
    assert.equal((await post(`/api/rooms/${room.code}/members/${pid}/hidden`, { hidden: 'yes' }, room.editKey)).status, 400);
    assert.equal((await post(`/api/rooms/${room.code}/members/${pid}/hidden`, { hidden: true }, 'f'.repeat(32))).status, 403);
    assert.equal((await post(`/api/rooms/${room.code}/members/${pid}/hidden`, { hidden: false }, room.editKey)).status, 200, '이미 보이는 멤버를 보이게');
    assert.equal(store.getRoom(room.code)!.editedAt, NOW, '실패하거나 바뀐 것 없는 요청은 활동 아님');
    assert.equal((await post(`/api/rooms/${room.code}/members/${pid}/hidden`, { hidden: true }, room.editKey)).status, 200);
    assert.equal(store.getRoom(room.code)!.editedAt, clock);
    // 옛 저장본: lastChangedAt 없음 -> 읽을 때 refreshedAt (없으면 createdAt)
    const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    const r = saved.rooms[room.code];
    delete r.lastChangedAt;
    r.refreshedAt = NOW + DAY;
    fs.writeFileSync(statePath, JSON.stringify(saved));
    const reloaded = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), statePath, () => clock);
    assert.equal(reloaded.getRoom(room.code)!.lastChangedAt, NOW + DAY);
  });

  it('한 사람이 가진 방 수 상한 없음 (사용자 2026-12-18): 날마다 2개씩 사흘이면 6개, 만든 사람 표시 저장 안 함', async () => {
    const DAY = 86400e3;
    const ip = { 'CF-Connecting-IP': '198.51.100.9' };
    const fake = () => ({ id: 'aaaaaaaaaaaa', pid: 'bbbbbbbbbbbb', name: 'x', cls: '', world: '', guild: '', created: '2026-01-01', series: [] }) as never;
    const mine: string[] = [];
    for (let day = 0; day < 3; day += 1) {
      clock = NOW + day * DAY;
      for (let k = 0; k < 2; k += 1) {
        const r = await createReq({}, ip);
        assert.equal(r.status, 200);
        const code = ((await r.json()) as { code: string }).code;
        store.getRoom(code)!.members.push(fake()); // 빈 방 하루 정리를 피함
        mine.push(code);
      }
    }
    assert.equal(mine.length, 6);
    const saved = fs.readFileSync(statePath, 'utf8');
    assert.ok(!saved.includes('198.51.100.9') && !saved.includes('"creator'), 'IP 도 만든 사람 가명도 안 남김');
  });

  it('검색 제외: 모든 응답에 noindex, 방 목록 없음', async () => {
    assert.match((await fetch(`${baseUrl}/`)).headers.get('x-robots-tag') ?? '', /noindex/);
    assert.match((await fetch(`${baseUrl}/api/demo`)).headers.get('x-robots-tag') ?? '', /noindex/);
    assert.equal((await fetch(`${baseUrl}/api/rooms`, { method: 'PUT' })).status, 405);
    // soon 값은 이 PC 에 Riot 키가 있는지에 따라 다름
    assert.deepEqual(Object.keys((await (await fetch(`${baseUrl}/api/rooms`)).json()) as object), ['create', 'soon'], '방 목록은 안 냄');
    assert.match(await (await fetch(`${baseUrl}/robots.txt`)).text(), /Disallow: \//);
  });

  it('하루 넥슨 호출 예산을 넘으면 budget', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-room-budget-'));
    const tight = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0, 2), path.join(dir, 's.json'), () => NOW);
    const { server: s, base } = await listen(createHandler(tight, publicDir, demoPath));
    const created = tight.createRoom('x');
    if (typeof created === 'string') throw new Error('unexpected');
    const headers = { 'Content-Type': 'application/json', 'X-Edit-Key': created.editKey };
    const first = await fetch(`${base}/api/rooms/${created.room.code}/members`, { method: 'POST', headers, body: JSON.stringify({ nickname: '티메토' }) });
    assert.equal(first.status, 503);
    assert.equal(((await first.json()) as { error: string }).error, 'budget');
    await new Promise<void>((r) => s.close(() => r()));
  });
});

describe('보안 리뷰 (신원, 자원 고갈, 운영)', () => {
  const DAY = 86400e3;
  const addTimeto = async () => {
    const room = await makeRoom();
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' })).status, 200);
    await store.idle(room.code);
    return room;
  };
  const refreshNextDay = async (code: string, days = 1) => {
    clock = NOW + days * DAY;
    assert.equal((await post(`/api/rooms/${code}/refresh`, {})).status, 200);
    await store.idle(code);
  };

  it('닉네임이 바뀌거나 남이 옛 닉네임을 써도 ocid 로 갱신하고 이름을 따라간다', async () => {
    const room = await addTimeto();
    const ocid = 'ocid-티메토-0000000000';
    nameOf[ocid] = '새이름';
    idOverride['티메토'] = 'ocid-남의캐릭-0000000000';
    calls = [];
    await refreshNextDay(room.code);
    const member = store.getRoom(room.code)!.members[0];
    assert.equal(member.name, '새이름');
    assert.ok(!calls.some((c) => c.startsWith('/maplestory/v1/id')), '갱신은 닉네임 조회 없이 ocid 로');
    assert.ok(member.series.every((p) => p.lv > 200), '남의 캐릭터 값이 안 섞임');
  });

  it('옛 저장본 (ocid 없음) 은 이름으로 찾되 앞 12자가 다르면 건너뛰고 경고, 같으면 ocid 저장', async () => {
    const room = await addTimeto();
    const member = store.getRoom(room.code)!.members[0];
    delete member.ocid;
    const before = member.series.length;
    idOverride['티메토'] = 'ocid-남의캐릭-0000000000';
    await refreshNextDay(room.code);
    assert.equal(member.warning, 'identity');
    assert.equal(member.ocid, undefined);
    assert.equal(member.series.length, before);
    const view = (await (await fetch(`${baseUrl}/api/rooms/${room.code}`, { headers: { 'X-Edit-Key': lastKey } })).json()) as { members: Array<{ warning?: string }>; roster: Array<{ warning?: string }> };
    assert.deepEqual([view.members[0].warning, view.roster[0].warning], ['identity', 'identity'], '순위 줄과 방 편집 창 둘 다');
    // 바뀐 닉네임으로 다시 넣으면 같은 사람으로 이어짐 (경고 글이 시키는 대로)
    idOverride['새이름'] = 'ocid-티메토-0000000000';
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '새이름' })).status, 200);
    await store.idle(room.code);
    assert.deepEqual([store.getRoom(room.code)!.members.length, member.name, member.warning], [1, '새이름', undefined]);
    // 자리가 다 찬 방에서도 이을 수 있고, 다른 사람은 여전히 못 넣음
    const full = store.getRoom(room.code)!, seats = full.members;
    full.members = [member, ...Array.from({ length: 11 }, (_, i) => ({ ...member, id: `자리${i}`, pid: `seat${i}`, name: `자리${i}`, ocid: `ocid-자리${i}` }))];
    assert.deepEqual(await store.addMember(room.code, '티메토'), { ok: false, error: 'full' });
    member.warning = 'identity';
    member.name = '티메토';
    assert.equal((await store.addMember(room.code, '모르는사람')).ok, false);
    assert.equal(full.members.length, 12, '다른 사람은 안 들어옴');
    // 뺀 친구도 자리가 없으면 못 돌아옴
    const [away] = full.members.splice(1, 1, { ...member, id: '자리x', pid: 'seatx', name: '자리x', ocid: 'ocid-자리x', warning: undefined });
    idOverride['뺀사람'] = 'ocid-뺀사람-00000000000';
    full.members.push({ ...away!, id: 'ocid-뺀사람-000', name: '뺀사람', hidden: true });
    assert.deepEqual(await store.addMember(room.code, '뺀사람'), { ok: false, error: 'full' });
    full.members.pop();
    delete idOverride['뺀사람'];
    assert.equal((await store.addMember(room.code, '새이름')).ok, true);
    assert.deepEqual([full.members.length, member.name, member.warning], [12, '새이름', undefined]);
    full.members = seats;
    member.name = '티메토';
    delete member.ocid;
    delete idOverride['새이름'];
    delete idOverride['티메토'];
    await refreshNextDay(room.code, 2);
    assert.equal(member.warning, undefined);
    assert.equal(member.ocid, 'ocid-티메토-0000000000');
  });

  it('API 응답에는 ocid 전체와 못 받은 날짜 목록이 안 나간다', async () => {
    const room = await addTimeto();
    const text = await (await fetch(`${baseUrl}/api/rooms/${room.code}`, { headers: { 'X-Edit-Key': room.editKey } })).text();
    assert.ok(!text.includes('ocid-티메토-0000000000'));
    assert.ok(!text.includes('"pending"'));
    assert.ok(!text.includes('"ocid"'));
  });

  it('방 생성은 IP 당 하루 2개, 다음 날 다시', async () => {
    const ip = { 'CF-Connecting-IP': '203.0.113.7' };
    assert.equal((await createReq({}, ip)).status, 200);
    assert.equal((await createReq({}, ip)).status, 200);
    const third = await createReq({}, ip);
    assert.equal(third.status, 429);
    assert.equal(((await third.json()) as { error: string }).error, 'ip_limit');
    assert.equal((await createReq({}, { 'CF-Connecting-IP': '203.0.113.8' })).status, 200);
    clock = NOW + DAY;
    assert.equal((await createReq({}, ip)).status, 200);
    assert.ok(!fs.readFileSync(statePath, 'utf8').includes('203.0.113.7'), 'IP 는 해시로만 저장');
  });

  it('IP 정규화: IPv4-mapped 는 IPv4, IPv6 는 /64 접두', () => {
    assert.equal(normalizeIp('::ffff:203.0.113.7'), '203.0.113.7');
    assert.equal(normalizeIp('0:0:0:0:0:ffff:203.0.113.7'), '203.0.113.7');
    assert.equal(normalizeIp('203.0.113.7'), '203.0.113.7');
    assert.equal(normalizeIp('2001:db8:1:2:aaaa::1'), '2001:db8:1:2::/64');
    assert.equal(normalizeIp('2001:0DB8:0001:0002:ffff:ffff:ffff:ffff'), '2001:db8:1:2::/64');
    assert.equal(normalizeIp('2001:db8::1'), '2001:db8:0:0::/64');
    assert.equal(normalizeIp('fe80::1%eth0'), 'fe80:0:0:0::/64');
    assert.equal(normalizeIp('::1'), '0:0:0:0::/64');
  });

  it('IPv6 는 같은 /64 안에서 주소를 바꿔도 같은 제한, IPv4-mapped 는 IPv4 와 같은 제한', async () => {
    assert.equal((await createReq({}, { 'CF-Connecting-IP': '2001:db8:1:2::1' })).status, 200);
    assert.equal((await createReq({}, { 'CF-Connecting-IP': '2001:db8:1:2::2' })).status, 200);
    assert.equal((await createReq({}, { 'CF-Connecting-IP': '2001:db8:1:2:ffff::3' })).status, 429);
    assert.equal((await createReq({}, { 'CF-Connecting-IP': '2001:db8:1:3::1' })).status, 200, '다른 /64 는 따로');
    assert.equal((await createReq({}, { 'CF-Connecting-IP': '198.51.100.9' })).status, 200);
    assert.equal((await createReq({}, { 'CF-Connecting-IP': '::ffff:198.51.100.9' })).status, 200);
    assert.equal((await createReq({}, { 'CF-Connecting-IP': '198.51.100.9' })).status, 429);
  });

  it('서비스 전체 하루 방 생성 상한 (기본 5), 다음 날 다시', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-room-day-'));
    const capped = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), path.join(dir, 's.json'), () => clock);
    const { server: s, base } = await listen(createHandler(capped, publicDir, demoPath, { trustProxy: true }));
    const make = () => fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': nextIp() }, body: '{}' });
    for (let i = 0; i < ROOM_CREATES_PER_DAY; i += 1) assert.equal((await make()).status, 200);
    const over = await make();
    assert.equal(over.status, 429);
    assert.equal(((await over.json()) as { error: string }).error, 'day_limit');
    clock = NOW + DAY;
    assert.equal((await make()).status, 200);
    await new Promise<void>((r) => s.close(() => r()));
  });

  it('CF-Connecting-IP 는 루프백으로 듣는 서버에서만 믿는다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-room-ip-'));
    const open = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), path.join(dir, 's.json'), () => NOW);
    const { server: s, base } = await listen(createHandler(open, publicDir, demoPath, { trustProxy: false }));
    const make = (ip: string) => fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip }, body: '{}' });
    assert.equal((await make('198.51.100.1')).status, 200);
    assert.equal((await make('198.51.100.2')).status, 200);
    assert.equal((await make('198.51.100.3')).status, 429, '위조한 머리글로 제한을 못 피함');
    await new Promise<void>((r) => s.close(() => r()));
  });

  it('운영: 메이플 방은 누구나 (IP 하루 2개), 소유자 몫은 남기고, 롤토체스 방은 소유자만', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-room-secret-'));
    const now = NOW;
    const guarded = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), path.join(dir, 's.json'), () => now);
    const { server: s, base } = await listen(createHandler(guarded, publicDir, demoPath, { ownerSecret: 'open-sesame', trustProxy: true }));
    const make = async (ip: string, secret?: string, body = '{}') => {
      const res = await fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...(secret ? { 'X-Owner-Secret': secret } : {}) }, body });
      return [res.status, ((await res.json()) as { error?: string }).error];
    };
    assert.deepEqual(await (await fetch(`${base}/api/rooms`)).json(), { create: 'open', soon: ['tft', 'lol', 'steam', 'loa'] });
    assert.deepEqual(await make('198.51.100.1', undefined, '{"game":"tft"}'), [403, 'owner_only']);
    assert.deepEqual(await make('198.51.100.1', 'wrong', '{"game":"tft"}'), [403, 'owner_only']);
    assert.equal((await make('198.51.100.1'))[0], 200);
    assert.equal((await make('198.51.100.1', 'wrong'))[0], 200, '틀린 값은 보통 사람으로');
    assert.deepEqual(await make('198.51.100.1'), [429, 'ip_limit']);
    for (let i = 2; i < ROOM_CREATES_PER_DAY - OWNER_CREATES_PER_DAY; i += 1) assert.equal((await make(`198.51.100.${i}`))[0], 200);
    assert.deepEqual(await make('198.51.100.99'), [429, 'day_limit']);
    assert.equal((await make('198.51.100.1', 'open-sesame'))[0], 200, '남이 하루치를 다 써도 소유자는 하나 더, IP 상한도 안 봄');
    assert.deepEqual(await make('198.51.100.1', 'open-sesame'), [429, 'day_limit'], '서비스 하루 상한은 그대로');
    await new Promise<void>((r) => s.close(() => r()));
    // 스위치를 켜면 (Riot 운영용 키 승인 뒤) 롤토체스도 같은 한도로 누구나
    process.env.TFT_FIXTURES = '1';
    const opened = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), path.join(dir, 'o.json'), () => now);
    const on = await listen(createHandler(opened, publicDir, demoPath, { ownerSecret: 'open-sesame', trustProxy: true, tftOpen: true }));
    assert.deepEqual(await (await fetch(`${on.base}/api/rooms`)).json(), { create: 'open', soon: ['lol', 'steam', 'loa'] });
    const tft = () => fetch(`${on.base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.1' }, body: '{"game":"tft"}' });
    const first = (await (await tft()).json()) as { game: string; games: Array<{ id: string; ownerAdds?: boolean }> };
    assert.equal(first.game, 'tft');
    assert.ok(first.games.every((g) => !g.ownerAdds));
    assert.equal((await tft()).status, 200);
    assert.equal((await tft()).status, 429);
    await new Promise<void>((r) => on.server.close(() => r()));
    delete process.env.TFT_FIXTURES;
    // 방 자리도 소유자 몫을 남김
    const many = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), path.join(dir, 'm.json'), () => now, { createsPerDay: 1000 });
    for (let i = 0; i < MAX_ROOMS - OWNER_ROOMS; i += 1) assert.equal(typeof many.createRoom('방', '', 'maple', true), 'object');
    assert.equal(many.createRoom('방', '', 'maple', true), 'full');
    for (let i = 0; i < OWNER_ROOMS; i += 1) assert.equal(typeof many.createRoom('방'), 'object');
    assert.equal(many.createRoom('방'), 'full');
  });

  it('빈 방은 열어 두어도 생성 뒤 하루, 안 열린 방은 30일 뒤 정리하고 기록 있는 방은 보관 파일로', async () => {
    const empty = await makeRoom();
    const kept = await addTimeto();
    // 보안 리뷰 3 H1: 열람 (GET) 으로 빈 방을 살려 두지 못함
    clock = NOW + 23 * 3600e3;
    assert.equal((await fetch(`${baseUrl}/api/rooms/${empty.code}`)).status, 200);
    store.sweep();
    assert.ok(store.getRoom(empty.code), '하루 전은 유지');
    clock = NOW + 25 * 3600e3;
    assert.equal((await fetch(`${baseUrl}/api/rooms/${empty.code}`)).status, 200);
    store.sweep();
    assert.equal(store.getRoom(empty.code), null);
    assert.ok(store.getRoom(kept.code));
    clock = NOW + 31 * DAY;
    store.sweep();
    assert.equal(store.getRoom(kept.code), null);
    const archived = fs.readdirSync(path.join(path.dirname(statePath), 'archive'));
    assert.equal(archived.length, 1);
    assert.ok(archived[0].startsWith(kept.code));
  });

  it('보관 파일은 정리한 날부터 30일에 완전 삭제, 그 전 것과 이름이 다른 파일은 그대로', async () => {
    const room = await addTimeto();
    const dir = path.join(path.dirname(statePath), 'archive');
    const mine = () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.startsWith(room.code)) : []);
    const retiredAt = NOW + 31 * DAY;
    clock = retiredAt;
    store.sweep();
    assert.equal(mine().length, 1);
    fs.writeFileSync(path.join(dir, 'note.json'), '{}');
    clock = retiredAt + 29 * DAY;
    store.sweep();
    assert.equal(mine().length, 1, '29일째는 유지');
    clock = retiredAt + 30 * DAY;
    store.sweep();
    assert.equal(mine().length, 0, '30일째 삭제');
    assert.ok(fs.existsSync(path.join(dir, 'note.json')));
  });

  it('방마다 하루 넥슨 몫, 넘으면 남은 날은 다음 날 이어서 받는다', async () => {
    store = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), statePath, () => clock, { roomDailyCalls: 10, createsPerDay: 1000 });
    await new Promise<void>((r) => server.close(() => r()));
    ({ server, base: baseUrl } = await listen(createHandler(store, publicDir, demoPath, { trustProxy: true, accessLog: null })));
    const room = await addTimeto();
    const member = () => store.getRoom(room.code)!.members[0];
    // 추가 (ocid 1 + 실시간 3) 뒤 과거는 남은 몫으로 하루 3씩: 12-17, 12-16 = 10. 12-15 는 미룸
    assert.deepEqual(member().pending, ['2026-12-15']);
    const view = (await (await fetch(`${baseUrl}/api/rooms/${room.code}`)).json()) as { deferred: boolean; quotaLeft: number };
    assert.equal(view.deferred, true);
    assert.equal(view.quotaLeft, 0);
    clock = NOW + 2 * 60_000;
    const blocked = await post(`/api/rooms/${room.code}/refresh`, {});
    assert.equal(blocked.status, 429);
    assert.equal(((await blocked.json()) as { error: string }).error, 'quota');
    await refreshNextDay(room.code);
    await refreshNextDay(room.code, 2);
    assert.equal(member().pending, undefined);
    for (const d of ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']) assert.ok(member().series.some((p) => p.d === d && !p.live), d);
  });

  it('하루 호출 수는 파일에 남아 재시작해도 이어진다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-room-budget-file-'));
    const budgetPath = path.join(dir, 'nexon-budget.json');
    const first = new NexonMapleClient('test-key', fakeNexon, 0, 10, budgetPath);
    await first.ocid('티메토');
    await first.ocid('농끈배메');
    assert.equal(first.callsLeft, 8);
    const restarted = new NexonMapleClient('test-key', fakeNexon, 0, 10, budgetPath);
    assert.equal(restarted.callsLeft, 8);
    assert.equal((JSON.parse(fs.readFileSync(budgetPath, 'utf8')) as { day: string }).day, kstDate(Date.now()));
  });

  it('healthz 는 200 과 버전, 넥슨 호출 없음, noindex', async () => {
    const res = await fetch(`${baseUrl}/healthz`);
    assert.equal(res.status, 200);
    const pkg = JSON.parse(fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8')) as { version: string };
    const body = (await res.json()) as { ok: boolean; version: string; build: string };
    assert.deepEqual({ ok: body.ok, version: body.version }, { ok: true, version: pkg.version });
    // 화면 파일 빌드 id (셸의 /v/<id>/ 경로와 같은 값)
    assert.match(body.build, /^[a-f0-9]{12}$/);
    assert.match(res.headers.get('x-robots-tag') ?? '', /noindex/);
    assert.deepEqual(calls, []);
  });

  it('종료 (SIGTERM, SIGINT) 때 shutdown 은 진행 중 작업을 기다리고 저장한 뒤 새 작업을 거절', async () => {
    const room = await makeRoom();
    assert.equal((await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' })).status, 200);
    await store.shutdown(5_000);
    const saved = JSON.parse(fs.readFileSync(statePath, 'utf8')) as { rooms: Record<string, { members: Array<{ series: unknown[] }> }> };
    assert.equal(saved.rooms[room.code].members[0].series.length, 4);
    assert.equal(store.refresh(room.code).ok, false);
  });
});

describe('넥슨 호출 안정화 (리뷰 1)', () => {
  const DAY = 86400e3;
  type RoomView = { code: string; members: Array<{ id: string }>; lastRun: { failed: number } | null; quotaLeft: number; budgetLeft: number };
  const view = async (code: string, key = '') => (await (await fetch(`${baseUrl}/api/rooms/${code}`, { headers: key ? { 'X-Edit-Key': key } : {} })).json()) as RoomView;

  it('갱신은 저장된 ocid 로 실시간 basic + stat 만, union 은 하루 한 번', async () => {
    const room = await makeRoom();
    await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' });
    await store.idle(room.code);
    calls = [];
    clock = NOW + 2 * 60_000;
    assert.equal((await post(`/api/rooms/${room.code}/refresh`, {})).status, 200);
    await store.idle(room.code);
    // 장비, 심볼, 헥사 (하루 1회, collect/equipment.ts, snapshot.ts) 는 따로 셈
    assert.deepEqual(calls.map((c) => c.split('?')[0]).filter((p) => !/\/(item-equipment|symbol-equipment|hexamatrix)$/.test(p)),['/maplestory/v1/character/basic', '/maplestory/v1/character/stat']);
    // 같은 날 union 값은 그대로 이어 씀 (null 로 덮지 않음)
    const today = store.getRoom(room.code)!.members[0].series.at(-1)!;
    assert.equal(today.d, kstDate(NOW));
    calls = [];
    await refreshNext(room.code, DAY);
    assert.ok(calls.some((c) => c.startsWith('/maplestory/v1/user/union') && !c.includes('date=')), '다음 날 첫 갱신은 union 받음');
  });

  const refreshNext = async (code: string, at: number) => {
    clock = NOW + at;
    assert.equal((await post(`/api/rooms/${code}/refresh`, {})).status, 200);
    await store.idle(code);
  };

  it('넥슨 5xx 는 일시 오류: 그 날은 못 받은 목록에 남고 다음 갱신에 다시, 결과에 실패 수와 남은 몫', async () => {
    failDates = new Set(['2026-12-16']);
    const room = await makeRoom();
    await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' });
    await store.idle(room.code);
    const member = store.getRoom(room.code)!.members[0];
    assert.deepEqual(member.pending, ['2026-12-16']);
    assert.ok(!member.series.some((p) => p.d === '2026-12-16'));
    assert.ok(member.series.some((p) => p.d === '2026-12-15'), '실패한 날 뒤 날짜도 계속 받음');
    const v = await view(room.code, room.editKey);
    assert.equal(v.lastRun?.failed, 1);
    assert.ok(v.quotaLeft > 0 && v.budgetLeft > 0);
    failDates = new Set();
    await refreshNext(room.code, DAY);
    assert.equal(member.pending, undefined);
    assert.ok(member.series.some((p) => p.d === '2026-12-16' && !p.live));
    assert.equal((await view(room.code, room.editKey)).lastRun?.failed, 0);
  });

  it('전역 직렬 큐: 여러 방이 동시에 받아도 넥슨에는 한 번에 하나', async () => {
    fetchDelayMs = 3;
    const a = await makeRoom();
    const aKey = lastKey;
    const b = await makeRoom();
    const bKey = lastKey;
    await Promise.all([post(`/api/rooms/${a.code}/members`, { nickname: '티메토' }, aKey), post(`/api/rooms/${b.code}/members`, { nickname: '농끈배메' }, bKey)]);
    await Promise.all([store.idle(a.code), store.idle(b.code)]);
    assert.equal(maxInflight, 1);
    assert.equal(store.getRoom(a.code)!.members.length + store.getRoom(b.code)!.members.length, 2);
  });

  it('429 는 Retry-After 만큼 기다려 다시, 다 실패하면 일시 오류', async () => {
    let n = 0;
    const waits: number[] = [];
    let last = Date.now();
    const flaky: Fetcher = async () => {
      n += 1;
      waits.push(Date.now() - last);
      last = Date.now();
      return { status: 429, json: async () => ({}), headers: { get: (h: string) => (h === 'retry-after' ? '0.05' : null) } };
    };
    const client = new NexonMapleClient('test-key', flaky, 0);
    await assert.rejects(client.ocid('티메토'), (e: Error) => e.message === 'transient');
    assert.equal(n, 4);
    assert.ok(waits.slice(1).every((w) => w >= 40), `대기 ${waits.join(',')}`);
  });

  it('API 의 멤버 id 는 ocid 와 무관한 무작위 값, 그 id 로 빼기', async () => {
    const room = await makeRoom();
    await post(`/api/rooms/${room.code}/members`, { nickname: '티메토' });
    await store.idle(room.code);
    const id = (await view(room.code, room.editKey)).members[0].id;
    assert.match(id, /^[a-f0-9]{12}$/);
    assert.ok(!'ocid-티메토-0000000000'.startsWith(id));
    // 파생 묶음과 상세 주소도 같은 공개 id
    const derived = (await (await fetch(`${baseUrl}/api/rooms/${room.code}/derived`)).json()) as { members: Array<{ id: string }> };
    assert.deepEqual(derived.members.map((m) => m.id), [id]);
    assert.equal((await fetch(`${baseUrl}/api/rooms/${room.code}/members/${id}/detail/history`)).status, 200);
    assert.equal((await post(`/api/rooms/${room.code}/members/${id}/hidden`, { hidden: true })).status, 200);
    assert.equal((await post(`/api/rooms/${room.code}/members/ocid-티메토-000/hidden`, { hidden: false })).status, 404);
  });

  it('새 방 코드는 36진 12자, 옛 10자 코드도 유효', async () => {
    const room = await makeRoom();
    assert.match(room.code, /^[a-z0-9]{12}$/);
    assert.equal(isValidRoomCode('abcdefghij'), true);
    assert.equal(isValidRoomCode('abcdefghijk'), false);
  });

  it('방 이름의 양방향 제어 문자를 지우고 글자 단위로 30자', () => {
    assert.equal(cleanRoomName('‮abc'), 'abc');
    const emoji = '😀'.repeat(31);
    assert.equal(Array.from(cleanRoomName(emoji)).length, 30);
  });

  it('접근 로그에는 편집 키, 닉네임, IP 원문이 없다', async () => {
    const lines: string[] = [];
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-room-log-'));
    const logged = new MapleRoomStore(new NexonMapleClient('test-key', fakeNexon, 0), path.join(dir, 's.json'), () => NOW);
    const { server: s, base } = await listen(createHandler(logged, publicDir, demoPath, { trustProxy: true, accessLog: (l) => lines.push(l) }));
    const made = (await (await fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.50' }, body: '{}' })).json()) as { code: string; editKey: string };
    await fetch(`${base}/api/rooms/${made.code}/members`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Edit-Key': made.editKey }, body: JSON.stringify({ nickname: '티메토' }) });
    await logged.idle(made.code);
    await fetch(`${base}/healthz`);
    await new Promise((r) => setTimeout(r, 20));
    await new Promise<void>((r) => s.close(() => r()));
    const all = lines.join('\n');
    // 방 API 둘. healthz 는 안 남김. 방 코드는 :code 로 가림
    assert.deepEqual(lines.map((l) => l.split(' ')[3]), ['/api/rooms', '/api/rooms/:code/members'], all);
    assert.ok(!all.includes(made.code), '방 코드 (보기 링크 비밀) 없음');
    assert.ok(!all.includes(made.editKey) && !all.includes('티메토') && !all.includes('203.0.113.50'));
    // IP 가명은 평범한 sha256 앞자리가 아님 (전수 대입으로 못 되돌림)
    const plain = crypto.createHash('sha256').update('203.0.113.50').digest('hex').slice(0, 8);
    assert.match(lines[0], /POST \/api\/rooms 200 \d+ms ip=[a-f0-9]{8}$/);
    assert.ok(!lines[0].endsWith(`ip=${plain}`));
  });

  it('로그 경로 가리기: 방 코드, 멤버 id, 코드처럼 생긴 조각', () => {
    assert.equal(redactPath('/api/rooms/abcdefghijkl'), '/api/rooms/:code');
    assert.equal(redactPath('/api/rooms/abcdefghijkl/members/0123456789ab/hidden'), '/api/rooms/:code/members/:id/hidden');
    assert.equal(redactPath('/api/rooms/abcdefghijkl/derived'), '/api/rooms/:code/derived');
    assert.equal(redactPath('/abcdefghijkl'), '/:x');
    assert.equal(redactPath('/api/rooms'), '/api/rooms');
    assert.equal(redactPath('/api/demo'), '/api/demo');
  });

  it('IP 가명은 같은 날 같은 값, 날이 바뀌거나 재시작하면 다른 값', () => {
    let t = NOW;
    const a = new DailyHmac(() => t);
    const first = a.tag('203.0.113.50');
    assert.equal(a.tag('203.0.113.50'), first);
    assert.notEqual(new DailyHmac(() => t).tag('203.0.113.50'), first, '열쇠는 프로세스마다 새로');
    t += 86400e3;
    assert.notEqual(a.tag('203.0.113.50'), first, '날이 바뀌면 새 열쇠');
  });

  it('방 생성 IP 제한의 저장본에 되돌릴 수 있는 IP 해시가 없다', async () => {
    // makeRoom 이 다음에 쓸 IP (nextIp 와 같은 식)
    const ip = `10.0.${Math.floor(ipSeq / 250)}.${(ipSeq % 250) + 1}`;
    await makeRoom();
    const saved = fs.readFileSync(statePath, 'utf8');
    assert.match(saved, /"creations":\{"[a-f0-9]{16}"/);
    const plain = crypto.createHash('sha256').update(ip).digest('hex').slice(0, 16);
    assert.ok(!saved.includes(plain));
  });

  it('하루 예산에 맞춘 방별 몫 (MAPLE_ROOM_DAILY_BUDGET)', () => {
    // (예산 - 상세 10% - 멤버 추가 10%, 최소 48) / 방 20
    assert.equal(roomDailyCallsFor(900), 36);
    assert.equal(roomDailyCallsFor(9000), 360);
    assert.equal(roomDailyCallsFor(5), 1);
    assert.equal(ROOM_DAILY_CALLS, 36);
  });
});