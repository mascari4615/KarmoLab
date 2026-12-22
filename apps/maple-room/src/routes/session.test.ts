/**
 * 로그인 (표 확인과 쿠키) 과 롤토체스 권한 표. 계정 서버는 가짜 (한 번 쓰는 표, 받는 쪽 확인).
 * 표의 만료와 재사용 판정 자체는 봇 시험 (karmolab-ticket.test.ts)
 */
import { describe, it, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../app.ts';
import { MapleRoomStore } from '../store.ts';
import { NexonMapleClient, type Fetcher } from '../collect/nexon.ts';
import { listen } from '../test-listen.ts';
import { loadSessionSecret, Sessions, SESSION_COOKIE, SESSION_SECRET_FILE, SESSION_TTL_MS } from '../session.ts';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OWNER = 'open-sesame';

delete process.env.RIOT_API_KEY;
before(() => {
  process.env.TFT_FIXTURES = '1';
});

/** 표 이름 = 계정. 한 번 쓰면 사라짐 */
let tickets: Map<string, { accountId: string; handle: string; displayName: string; admin: boolean }>;
let asked: Array<{ ticket?: string; aud?: string }>;
let servers: Server[];
let base: string;
let dir: string;
let clock: number;

async function start(handler: http.RequestListener): Promise<string> {
  const server = http.createServer(handler);
  servers.push(server);
  return listen(server);
}

beforeEach(async () => {
  servers = [];
  asked = [];
  tickets = new Map([
    ['admin-ticket', { accountId: 'a1', handle: 'owner', displayName: '주인', admin: true }],
    ['friend-ticket', { accountId: 'a2', handle: 'friend', displayName: '친구', admin: false }],
  ]);
  clock = Date.parse('2026-12-20T03:00:00Z');
  const accountUrl = await start((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = JSON.parse(raw) as { ticket: string; aud: string };
      asked.push(body);
      const account = req.url === '/kl/auth/ticket/verify' && body.aud === 'karmogg' ? tickets.get(body.ticket) : undefined;
      tickets.delete(body.ticket);
      res.writeHead(account ? 200 : 401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(account ?? { error: 'bad_ticket' }));
    });
  });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-session-'));
  const nexon = new NexonMapleClient('k', (async () => ({ status: 404, json: async () => ({}) })) as Fetcher, 0);
  const store = new MapleRoomStore(nexon, path.join(dir, 's.json'), () => clock, { createsPerDay: 1000 });
  base = await start(
    createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), {
      ownerSecret: OWNER,
      sessionSecret: 'test-secret',
      accountUrl,
      trustProxy: true,
      accessLog: null,
      now: () => clock,
    }),
  );
});

afterEach(async () => {
  for (const s of servers) await new Promise<void>((r) => (s.closeAllConnections(), s.close(() => r())));
  fs.rmSync(dir, { recursive: true, force: true });
});

const call = (url: string, init: { method?: string; headers?: Record<string, string>; body?: unknown } = {}) =>
  fetch(base + url, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: { ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }), ...init.headers },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

async function login(ticket: string): Promise<Record<string, string>> {
  const res = await call('/api/session', { body: { ticket } });
  assert.equal(res.status, 200);
  return { Cookie: res.headers.get('set-cookie')!.split(';')[0] };
}

interface RoomView {
  code: string;
  editKey: string;
  error?: string;
  games: Array<{ id: string; ownerAdds?: boolean; needsLogin?: boolean }>;
}
let ip = 0;
/** 방 만들기. IP 하루 2개 상한을 피해 매번 새 IP */
async function make(game: string, headers: Record<string, string> = {}): Promise<{ status: number; room: RoomView }> {
  const res = await call('/api/rooms', { headers: { 'CF-Connecting-IP': `198.51.100.${(ip += 1)}`, ...headers }, body: { game } });
  return { status: res.status, room: (await res.json()) as RoomView };
}
let n = 0;
async function add(code: string, headers: Record<string, string>): Promise<number> {
  return (await call(`/api/rooms/${code}/members`, { headers, body: { nickname: `Friend${(n += 1)}#KR1`, game: 'tft' } })).status;
}
const tftOf = async (code: string, headers: Record<string, string>) =>
  ((await (await call(`/api/rooms/${code}?game=tft`, { headers })).json()) as RoomView).games.find((g) => g.id === 'tft')!;

describe('로그인', () => {
  it('표를 확인해 HttpOnly Secure Lax 쿠키를 주고, 같은 표는 다시 못 씀', async () => {
    const res = await call('/api/session', { body: { ticket: 'friend-ticket' } });
    const set = res.headers.get('set-cookie')!;
    for (const part of [SESSION_COOKIE + '=', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(set.includes(part), part);
    assert.deepEqual(asked, [{ ticket: 'friend-ticket', aud: 'karmogg' }]);
    const me = await (await call('/api/session', { headers: { Cookie: set.split(';')[0] } })).json();
    assert.deepEqual(me, { account: { handle: 'friend', displayName: '친구', admin: false } });
    const again = await call('/api/session', { body: { ticket: 'friend-ticket' } });
    assert.equal(again.status, 401);
    assert.equal(again.headers.get('set-cookie'), null);
  });

  it('JSON 이 아닌 쓰기는 거절, 로그아웃은 쿠키를 지움', async () => {
    const form = await fetch(`${base}/api/session`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"ticket":"admin-ticket"}' });
    assert.equal(form.status, 415);
    assert.equal(asked.length, 0);
    const out = await call('/api/session/logout', { body: {} });
    assert.match(out.headers.get('set-cookie')!, /Max-Age=0/);
  });

  it('계정 서버가 없으면 502 로 닫히고 나머지는 그대로', async () => {
    await new Promise<void>((r) => (servers[0].closeAllConnections(), servers[0].close(() => r())));
    const res = await call('/api/session', { body: { ticket: 'admin-ticket' } });
    assert.equal(res.status, 502);
    assert.equal(res.headers.get('set-cookie'), null);
    assert.equal((await make('maple')).status, 200);
  });

  it('위조, 다른 비밀, 만료 쿠키는 로그아웃으로', async () => {
    const good = (await login('friend-ticket')).Cookie;
    const [name, value] = good.split('=');
    const [body, mac] = value.split('.');
    const forgedBody = Buffer.from(JSON.stringify({ accountId: 'a2', handle: 'friend', displayName: '친구', admin: true, exp: clock + 1e9 })).toString('base64url');
    const otherSecret = new Sessions('other-secret', () => clock).issue({ accountId: 'x', handle: 'x', displayName: 'x', admin: true }).split(';')[0];
    for (const cookie of [`${name}=${forgedBody}.${mac}`, `${name}=${body}.`, `${name}=${body}`, `${name}=${forgedBody}`, otherSecret]) {
      assert.deepEqual(await (await call('/api/session', { headers: { Cookie: cookie } })).json(), { account: null }, cookie);
      assert.equal((await make('tft', { Cookie: cookie })).status, 403);
    }
    clock += SESSION_TTL_MS + 1;
    assert.deepEqual(await (await call('/api/session', { headers: { Cookie: good } })).json(), { account: null });
  });

  it('비밀은 데이터 폴더에 한 번 만들고 다시 읽음', () => {
    const first = loadSessionSecret(dir);
    assert.match(first, /^[0-9a-f]{64}$/);
    assert.equal(fs.readFileSync(path.join(dir, SESSION_SECRET_FILE), 'utf8'), first);
    assert.equal(loadSessionSecret(dir), first);
  });
});

describe('롤토체스 권한', () => {
  it('방 만들기: 운영자 계정과 소유자 값만', async () => {
    const admin = await login('admin-ticket');
    const friend = await login('friend-ticket');
    assert.equal((await make('tft')).status, 403);
    assert.equal((await make('tft', friend)).status, 403);
    assert.equal((await make('tft', admin)).status, 200);
    assert.equal((await make('tft', { 'X-Owner-Secret': OWNER })).status, 200);
    const soon = async (headers: Record<string, string>) => ((await (await call('/api/rooms', { headers })).json()) as { soon: string[] }).soon;
    assert.deepEqual([await soon({}), await soon(friend), await soon(admin)], [['tft'], ['tft'], []]);
  });

  it('소유자가 만든 방: 로그인 + 편집 키인 친구는 추가, 하나라도 없으면 거절', async () => {
    const admin = await login('admin-ticket');
    const friend = await login('friend-ticket');
    const { room } = await make('tft', admin);
    const key = { 'X-Edit-Key': room.editKey };
    assert.equal(await add(room.code, key), 403, '로그아웃');
    assert.equal(await add(room.code, friend), 403, '편집 키 없음');
    assert.equal(await add(room.code, { ...friend, ...key }), 200);
    assert.deepEqual([(await tftOf(room.code, key)).ownerAdds, (await tftOf(room.code, key)).needsLogin], [true, true]);
    assert.equal((await tftOf(room.code, { ...friend, ...key })).ownerAdds, undefined);
    assert.equal(await add(room.code, admin), 200, '운영자는 편집 키 없이도');
  });

  it('남이 만든 방: 로그인한 친구도 막힘, 운영자가 한 명 넣은 뒤에는 열림', async () => {
    const admin = await login('admin-ticket');
    const friend = await login('friend-ticket');
    const { room } = await make('maple');
    const mine = { ...friend, 'X-Edit-Key': room.editKey };
    assert.equal(await add(room.code, mine), 403);
    const gate = await tftOf(room.code, mine);
    assert.deepEqual([gate.ownerAdds, gate.needsLogin], [true, undefined]);
    assert.equal(await add(room.code, { ...admin, 'X-Edit-Key': room.editKey }), 200);
    assert.equal(await add(room.code, mine), 200);
  });

  it('소유자 값 길은 그대로이고 방 표시도 남김', async () => {
    const friend = await login('friend-ticket');
    const { room } = await make('maple');
    assert.equal(await add(room.code, { 'X-Owner-Secret': 'wrong' }), 403);
    assert.equal(await add(room.code, { 'X-Owner-Secret': OWNER }), 200);
    assert.equal(await add(room.code, { ...friend, 'X-Edit-Key': room.editKey }), 200);
  });
});
