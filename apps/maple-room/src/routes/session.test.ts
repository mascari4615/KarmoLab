/**
 * 로그인 (표 확인, 세션, 변경 목록으로 끊기) 과 롤토체스 권한 표. 계정 서버는 가짜 (한 번 쓰는 표, 변경 목록).
 * 표의 만료와 받는 쪽 판정 자체는 apps/auth 시험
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
import { DiscordPlays } from '../discord-plays.ts';
import { Sessions, SESSION_COOKIE, SESSIONS_FILE, SESSION_TTL_MS, STALE_AFTER_MS } from '../session.ts';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OWNER = 'open-sesame';
const KEY = 'g'.repeat(40);

delete process.env.RIOT_API_KEY;
before(() => {
  process.env.TFT_FIXTURES = '1';
});

/** 표 이름 = 계정. 한 번 쓰면 사라짐 */
let tickets: Map<string, { accountId: string; sessionId: string; handle: string; displayName: string; admin: boolean }>;
/** 가짜 계정 서버의 장부. 변경 번호 = 배열 순서 + 1 */
let feed: { epoch: string; changes: Array<Record<string, unknown>> };
let asked: string[];
let onVerify: (() => Promise<unknown>) | null;
let servers: Server[];
let base: string;
let authUrl: string;
let sessions: Sessions;
let dir: string;
let clock: number;

async function start(handler: http.RequestListener): Promise<string> {
  const server = http.createServer(handler);
  servers.push(server);
  return listen(server);
}

const stop = (server: Server) => new Promise<void>((r) => (server.closeAllConnections(), server.close(() => r())));

const fakeAuth: http.RequestListener = (req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', async () => {
    const answer = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const url = new URL(req.url!, 'http://auth.local');
    asked.push(url.pathname);
    if (req.headers.authorization !== `Bearer ${KEY}`) return answer(401, { error: 'bad_key' });
    const latest = feed.changes.length;
    if (url.pathname === '/internal/snapshot') return answer(200, { epoch: feed.epoch, cursor: latest, accounts: [], aliases: [], tombstones: [] });
    if (url.pathname === '/internal/changes') {
      const since = Number(url.searchParams.get('since'));
      if (since > latest || url.searchParams.get('epoch') !== feed.epoch) return answer(409, { error: 'reset_required', epoch: feed.epoch });
      // 한 칸씩 나눠 줘서 more 이어 읽기도 지남
      const changes = feed.changes.slice(since, since + 1).map((c, i) => ({ cursor: since + i + 1, at: 'now', ...c }));
      const cursor = since + changes.length;
      return answer(200, { epoch: feed.epoch, cursor, more: cursor < latest, changes });
    }
    const { ticket } = JSON.parse(raw) as { ticket: string };
    const account = tickets.get(ticket);
    tickets.delete(ticket);
    await onVerify?.();
    answer(account ? 200 : 401, account ?? { error: 'bad_ticket' });
  });
};

const savedSessions = () => new Sessions({ authUrl, key: KEY, file: path.join(dir, SESSIONS_FILE), now: () => clock });

async function app(): Promise<string> {
  const nexon = new NexonMapleClient('k', (async () => ({ status: 404, json: async () => ({}) })) as Fetcher, 0);
  const store = new MapleRoomStore(nexon, path.join(dir, 's.json'), () => clock, { createsPerDay: 1000 });
  return start(
    createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), {
      ownerSecret: OWNER,
      sessions,
      discord: new DiscordPlays(path.join(dir, 'discord'), () => clock),
      trustProxy: true,
      accessLog: null,
      now: () => clock,
    }),
  );
}

beforeEach(async () => {
  servers = [];
  asked = [];
  onVerify = null;
  feed = { epoch: 'e1', changes: [] };
  tickets = new Map([
    ['admin-ticket', { accountId: 'a1', sessionId: 's1', handle: 'owner', displayName: '주인', admin: true }],
    ['friend-ticket', { accountId: 'a2', sessionId: 's2', handle: 'friend', displayName: '친구', admin: false }],
    ['friend-again', { accountId: 'a2', sessionId: 's3', handle: 'friend', displayName: '친구', admin: false }],
  ]);
  clock = Date.parse('2026-12-20T03:00:00Z');
  authUrl = await start(fakeAuth);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-session-'));
  sessions = savedSessions();
  base = await app();
});

afterEach(async () => {
  for (const s of servers) await stop(s);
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

const viewerOf = async (headers: Record<string, string>, at = base) =>
  ((await (await fetch(`${at}/api/session`, { headers })).json()) as { account: { handle: string; displayName: string; admin: boolean } | null }).account?.handle ?? null;

describe('로그인', () => {
  it('표를 확인해 HttpOnly Secure Lax 쿠키를 주고, 같은 표는 다시 못 씀', async () => {
    const res = await call('/api/session', { body: { ticket: 'friend-ticket' } });
    const set = res.headers.get('set-cookie')!;
    for (const part of [SESSION_COOKIE + '=', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(set.includes(part), part);
    const me = await (await call('/api/session', { headers: { Cookie: set.split(';')[0] } })).json();
    assert.deepEqual(me, { account: { handle: 'friend', displayName: '친구', admin: false }, available: true });
    const saved = fs.readFileSync(path.join(dir, SESSIONS_FILE), 'utf8');
    assert.ok(!saved.includes(set.split(';')[0].split('=')[1]), '쿠키 값은 저장 안 함');
    const again = await call('/api/session', { body: { ticket: 'friend-ticket' } });
    assert.equal(again.status, 401);
    assert.equal(again.headers.get('set-cookie'), null);
  });

  it('JSON 이 아닌 쓰기는 거절, 로그아웃은 이 세션만 버림', async () => {
    const form = await fetch(`${base}/api/session`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"ticket":"admin-ticket"}' });
    assert.equal(form.status, 415);
    assert.equal(asked.length, 0);
    const mine = await login('friend-ticket');
    const other = await login('friend-again');
    const out = await call('/api/session/logout', { headers: mine, body: {} });
    assert.match(out.headers.get('set-cookie')!, /Max-Age=0/);
    assert.deepEqual([await viewerOf(mine), await viewerOf(other)], [null, 'friend']);
  });

  it('열쇠가 없거나 틀리면 로그인만 닫히고 나머지는 그대로', async () => {
    for (const key of [undefined, 'short', 'x'.repeat(40)]) {
      sessions = new Sessions({ authUrl, key, now: () => clock });
      base = await app();
      const res = await call('/api/session', { body: { ticket: 'admin-ticket' } });
      assert.equal(res.status, 503);
      assert.equal(res.headers.get('set-cookie'), null);
      assert.deepEqual(await (await call('/api/session')).json(), { account: null, available: false });
      assert.equal((await make('maple')).status, 200);
    }
    assert.equal(tickets.size, 3);
  });

  it('계정 서버가 1분 넘게 안 되면 로그인 상태도 닫힘', async () => {
    const admin = await login('admin-ticket');
    await stop(servers[0]);
    assert.equal(await sessions.sync(), false);
    assert.equal(await viewerOf(admin), 'owner');
    clock += STALE_AFTER_MS;
    assert.equal(await viewerOf(admin), null);
    assert.equal((await make('tft', admin)).status, 403);
    assert.equal((await call('/api/session', { body: { ticket: 'friend-ticket' } })).status, 503);
    assert.equal((await make('maple')).status, 200);
  });

  it('위조 값과 만료 쿠키는 로그아웃으로', async () => {
    const good = await login('friend-ticket');
    assert.equal(await viewerOf({ Cookie: `${SESSION_COOKIE}=${'A'.repeat(43)}` }), null);
    clock += SESSION_TTL_MS + 1;
    await sessions.sync();
    assert.equal(await viewerOf(good), null);
  });
});

describe('변경 목록', () => {
  const both = async () => {
    const admin = await login('admin-ticket');
    const friend = await login('friend-ticket');
    const state = async () => {
      assert.equal(await sessions.sync(), true);
      return [await viewerOf(admin), await viewerOf(friend)];
    };
    return { admin, friend, state };
  };

  it('session.revoked, account.deleted, account.merged 는 해당 세션만 끊고 account.updated 는 값을 바꿈', async () => {
    for (const change of [
      { type: 'session.revoked', accountId: 'a2', sessionIds: ['s2'] },
      { type: 'account.deleted', accountId: 'a2', handles: ['friend'] },
      { type: 'account.merged', keepId: 'a1', mergedId: 'a2', keepHandle: 'owner', mergedHandle: 'friend' },
    ]) {
      tickets.set('friend-ticket', { accountId: 'a2', sessionId: 's2', handle: 'friend', displayName: '친구', admin: false });
      tickets.set('admin-ticket', { accountId: 'a1', sessionId: 's1', handle: 'owner', displayName: '주인', admin: true });
      const { state } = await both();
      feed.changes.push(change);
      assert.deepEqual(await state(), ['owner', null], change.type);
    }
    tickets.set('admin-ticket', { accountId: 'a1', sessionId: 's1', handle: 'owner', displayName: '주인', admin: true });
    const admin = await login('admin-ticket');
    feed.changes.push({ type: 'account.updated', accountId: 'a1', account: { id: 'a1', handle: 'renamed', displayName: '새 이름', admin: false } });
    await sessions.sync();
    assert.equal(await viewerOf(admin), 'renamed');
    assert.equal((await make('tft', admin)).status, 403);
  });

  it('account.updated 의 admin (ADMIN_IDS 변경) 을 따라 운영자 권한을 거두고 줌, 재시작 뒤에도', async () => {
    const { admin, friend, state } = await both();
    const flip = (accountId: string, handle: string, isAdmin: boolean) =>
      feed.changes.push({ type: 'account.updated', accountId, account: { id: accountId, handle, displayName: handle, admin: isAdmin } });
    flip('a1', 'owner', false);
    flip('a2', 'friend', true);
    await state();
    assert.deepEqual([(await make('tft', admin)).status, (await make('tft', friend)).status], [403, 200]);
    sessions = savedSessions();
    base = await app();
    await sessions.sync();
    assert.deepEqual([(await make('tft', admin)).status, (await make('tft', friend)).status], [403, 200]);
  });

  it('읽은 자리를 저장해 재시작 뒤 이어 읽고, 꺼져 있던 동안의 끊김도 반영', async () => {
    const { admin, friend, state } = await both();
    feed.changes.push({ type: 'account.updated', accountId: 'zz', account: null });
    assert.deepEqual(await state(), ['owner', 'friend']);
    feed.changes.push({ type: 'session.revoked', accountId: 'a2', sessionIds: ['s2'] });
    asked = [];
    sessions = savedSessions();
    const after = await app();
    assert.equal(await viewerOf(admin, after), null, '읽기 전에는 닫힘');
    await sessions.sync();
    assert.deepEqual([await viewerOf(admin, after), await viewerOf(friend, after)], ['owner', null]);
    assert.deepEqual(asked, ['/internal/changes']);
  });

  it('409 reset_required 면 세션을 전부 버리고 snapshot 부터', async () => {
    const { state } = await both();
    feed = { epoch: 'e2', changes: [] };
    asked = [];
    assert.deepEqual(await state(), [null, null]);
    assert.deepEqual(asked, ['/internal/changes', '/internal/snapshot', '/internal/changes']);
    tickets.set('friend-ticket', { accountId: 'a2', sessionId: 's2', handle: 'friend', displayName: '친구', admin: false });
    assert.equal(await viewerOf(await login('friend-ticket')), 'friend');
  });

  it('표 확인과 세션 저장 사이에 읽힌 끊김도 반영', async () => {
    await sessions.sync();
    onVerify = async () => {
      feed.changes.push({ type: 'session.revoked', accountId: 'a2', sessionIds: ['s2'] });
      await sessions.sync();
    };
    const res = await call('/api/session', { body: { ticket: 'friend-ticket' } });
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('set-cookie'), null);
  });
});

describe('로그인으로 편집', () => {
  const roomOf = async (code: string, headers: Record<string, string>) => (await (await call(`/api/rooms/${code}`, { headers })).json()) as { canEdit: boolean; linked?: boolean };
  const mine = async (headers: Record<string, string>) => ((await (await call('/api/my-rooms', { headers })).json()) as { rooms: Array<{ code: string }> }).rooms.map((r) => r.code);
  const rename = (code: string, headers: Record<string, string>) => call(`/api/rooms/${code}/settings/season`, { headers, body: { start: '2026-12-01', end: null } });

  it('편집 링크를 한 번 연 계정은 다른 기기에서 키 없이 편집, 빼면 다시 보기만', async () => {
    const { room } = await make('maple');
    const friend = await login('friend-ticket'), phone = await login('friend-again');
    assert.deepEqual([(await roomOf(room.code, friend)).canEdit, (await roomOf(room.code, friend)).linked], [false, false], '보기 링크로는 연결 안 됨');
    assert.equal((await rename(room.code, friend)).status, 403);
    assert.equal((await roomOf(room.code, { ...friend, 'X-Edit-Key': 'f'.repeat(32) })).canEdit, false, '틀린 키');
    assert.equal((await roomOf(room.code, { ...friend, 'X-Edit-Key': room.editKey })).linked, true);
    assert.equal((await roomOf(room.code, phone)).canEdit, true);
    assert.equal((await rename(room.code, phone)).status, 200);
    assert.deepEqual([await mine(phone), await mine({}), (await roomOf(room.code, {})).canEdit], [[room.code], [], false]);
    assert.equal((await rename(room.code, await login('admin-ticket'))).status, 403, '다른 계정');
    assert.equal((await call('/api/my-rooms', { headers: phone, body: { forget: room.code } })).status, 200);
    assert.deepEqual([await mine(phone), (await roomOf(room.code, phone)).canEdit], [[], false]);
  });

  it('첫 화면의 확인 (check=1) 은 연결 안 함. 계정이 합쳐지면 연결도 옮기고, 지우면 사라짐', async () => {
    const { room } = await make('maple');
    const friend = { ...(await login('friend-ticket')), 'X-Edit-Key': room.editKey };
    await call(`/api/rooms/${room.code}?check=1`, { headers: friend });
    assert.deepEqual(await mine(friend), []);
    await roomOf(room.code, friend);
    const admin = await login('admin-ticket');
    feed.changes.push({ type: 'account.merged', keepId: 'a1', mergedId: 'a2', keepHandle: 'owner', mergedHandle: 'friend' });
    await sessions.sync();
    assert.deepEqual(await mine(admin), [room.code]);
    tickets.set('back', { accountId: 'a1', sessionId: 's9', handle: 'owner', displayName: '주인', admin: true });
    feed.changes.push({ type: 'account.deleted', accountId: 'a1', handles: ['owner'] });
    await sessions.sync();
    assert.deepEqual(await mine(await login('back')), []);
  });

  it('로그인한 채 만든 방은 바로 내 방. 형제 주소에서 온 쓰기와 로그아웃한 쿠키는 거절, 계정 id 는 안 나감', async () => {
    const friend = await login('friend-ticket');
    const { room } = await make('maple', friend);
    assert.deepEqual(await mine(friend), [room.code]);
    assert.equal((await rename(room.code, { ...friend, 'Sec-Fetch-Site': 'same-site' })).status, 403);
    assert.equal((await rename(room.code, { ...friend, 'Sec-Fetch-Site': 'same-origin' })).status, 200);
    assert.ok(!(await (await call(`/api/rooms/${room.code}`, { headers: friend })).text()).includes('"a2"'));
    await call('/api/session/logout', { headers: friend, body: {} });
    assert.equal((await rename(room.code, friend)).status, 403);
  });
});

describe('이게 나', () => {
  type Seen = { roster?: Array<{ id: string; mine?: true }>; members: Array<{ id: string; mine?: true }> };
  const see = async (code: string, headers: Record<string, string>) => (await (await call(`/api/rooms/${code}`, { headers })).json()) as Seen;

  it('보기 링크로도 로그인하면 고름. 고른 본인에게만 보이고, 로그아웃과 형제 주소는 거절', async () => {
    const friend = await login('friend-ticket'), admin = await login('admin-ticket');
    const { room } = await make('tft', admin);
    const key = { 'X-Edit-Key': room.editKey };
    assert.equal(await add(room.code, admin), 200);
    const id = (await see(room.code, {})).members[0]!.id;
    const pick = async (headers: Record<string, string>, body: unknown = { on: true }, who = id) => (await call(`/api/rooms/${room.code}/members/${who}/me`, { headers, body })).status;
    assert.deepEqual([await pick({}), await pick(key), await pick({ ...friend, 'Sec-Fetch-Site': 'same-site' }), await pick(friend, { on: 1 }), await pick(friend)], [401, 401, 401, 400, 200]);
    const mine = async (headers: Record<string, string>) => { const r = await see(room.code, headers); return [r.members[0]!.mine, r.roster?.[0]?.mine]; };
    assert.deepEqual([await mine(friend), await mine(admin), await mine({})], [[true, true], [undefined, undefined], [undefined, undefined]]);
    assert.equal((await see(room.code, {})).roster, undefined);
    assert.equal(await pick(friend, { on: false }), 200);
    assert.deepEqual(await mine(friend), [undefined, undefined]);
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
    assert.deepEqual([await soon({}), await soon(friend), await soon(admin)], [['tft', 'lol', 'steam', 'loa'], ['tft', 'lol', 'steam', 'loa'], ['lol', 'steam', 'loa']]);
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

describe('디스코드 게임 기록 설정', () => {
  const HOUR = 3600e3;
  const file = (name: string) => path.join(dir, 'discord', name);
  const bot = (done: unknown[]) => {
    const { accounts } = JSON.parse(fs.readFileSync(file('settings.json'), 'utf8')) as { accounts: Record<string, { at: number }> };
    fs.writeFileSync(file('plays.json'), JSON.stringify({ version: 1, at: clock, on: true, accounts: Object.fromEntries(Object.entries(accounts).map(([id, { at }]) => [id, { since: at, member: true, done }])) }));
  };
  const body = async (res: Response) => (await res.json()) as Record<string, any>;

  it('로그인한 본인만, 같은 출처에서만, 정해진 값만', async () => {
    assert.equal((await call('/api/discord')).status, 401);
    const me = await login('friend-ticket');
    assert.deepEqual(await body(await call('/api/discord', { headers: me })), { mode: 'off' });
    assert.equal((await call('/api/discord', { headers: { ...me, 'Sec-Fetch-Site': 'same-site' }, body: { mode: 'friends' } })).status, 401);
    assert.equal((await call('/api/discord', { headers: me, body: { mode: 'all' } })).status, 400);
    assert.deepEqual(await body(await call('/api/discord', { headers: me })), { mode: 'off' });
  });

  it('친구에게 공개하고 「이게 나」 를 고른 방의 우리 화면에만 나오고, 나만 보기나 끔이면 사라짐', async () => {
    const owner = await login('admin-ticket'), me = await login('friend-ticket');
    const { room } = await make('tft', owner);
    assert.equal(await add(room.code, owner), 200);
    const crewOf = async () => body(await call(`/api/rooms/${room.code}/crew`));
    await call('/api/discord', { headers: me, body: { mode: 'friends' } });
    bot([{ g: 'Celeste', from: clock - 2 * HOUR, to: clock - HOUR }]);
    assert.equal((await crewOf()).discord, undefined, '나를 안 고른 방');
    const pid = Object.keys((await crewOf()).members)[0]!;
    assert.equal((await call(`/api/rooms/${room.code}/members/${pid}/me`, { headers: me, body: { on: true } })).status, 200);
    const seen = (await crewOf()).discord;
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0].top, [{ g: 'Celeste', min: 60 }]);
    await call(`/api/rooms/${room.code}/members/${pid}/me`, { headers: owner, body: { on: true } });
    assert.equal((await crewOf()).discord, undefined, '확인 없이 둘이 고른 사람');
    await call(`/api/rooms/${room.code}/members/${pid}/me`, { headers: owner, body: { on: false } });
    assert.equal((await crewOf()).discord.length, 1);
    // 무작위 16진수 사람 id 안에 우연히 든 a2 는 빼고, 따로 떨어진 값만 봄
    assert.doesNotMatch(JSON.stringify(await crewOf()), /(?<![0-9a-z])a2(?![0-9a-z])/i, '계정 구별 값은 안 나감');
    assert.equal((await body(await call('/api/discord', { headers: me, body: { mode: 'me' } }))).week.min, 60);
    assert.equal((await crewOf()).discord, undefined);
    assert.deepEqual(await body(await call('/api/discord', { headers: me, body: { mode: 'off' } })), { mode: 'off' });
    assert.deepEqual(JSON.parse(fs.readFileSync(file('settings.json'), 'utf8')).accounts, {});
  });
});
