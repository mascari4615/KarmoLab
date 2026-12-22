/**
 * 계정 서버의 변경을 봇이 어떻게 반영하는가, 그리고 표로 봇 로그인을 만드는 길.
 * 계정 서버는 내부 API 모양을 흉내 낸 것. 진짜 서버와의 연결은 `karmolab-auth-e2e.test.ts`.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import type { Server } from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { KarmolabAccountStore, emptyRecords } from './karmolab-accounts';
import { AccountSync } from './karmolab-account-sync';
import { AuthClient, type AuthAccount, type AuthChange, type AuthSnapshot } from './karmolab-auth-client';
import { KarmolabTraceStore } from './karmolab-traces';
import { registerKarmolabApi } from '../bot/karmolab-api';

const BLOG = 'https://blog.mascari4615.com';
const person = (id: string, handle: string): AuthAccount => ({
  id,
  handle,
  displayName: handle,
  avatarUrl: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  discordId: `d-${id}`,
  discordUsername: handle,
  admin: false,
});

/** 내부 API 흉내: 사본 한 벌, 변경 목록, 표 */
function fakeAuth() {
  const state = {
    snapshot: { epoch: 'e1', cursor: 0, accounts: [], aliases: [], tombstones: [] } as AuthSnapshot,
    changes: [] as AuthChange[],
    tickets: new Map<string, { accountId: string; sessionId: string }>(),
    events: [] as unknown[],
  };
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === '/internal/snapshot') return Response.json(state.snapshot);
    if (url.pathname === '/internal/changes') {
      if (url.searchParams.get('epoch') !== state.snapshot.epoch) return Response.json({ error: 'reset_required' }, { status: 409 });
      const since = Number(url.searchParams.get('since'));
      const changes = state.changes.filter((c) => c.cursor > since);
      return Response.json({ epoch: state.snapshot.epoch, cursor: changes.at(-1)?.cursor ?? since, more: false, changes });
    }
    if (url.pathname === '/internal/events') {
      state.events.push(JSON.parse(String(init?.body)));
      return Response.json({ ok: true });
    }
    const { ticket } = JSON.parse(String(init?.body));
    const found = state.tickets.get(ticket);
    state.tickets.delete(ticket);
    const account = found && state.snapshot.accounts.find((a) => a.id === found.accountId);
    if (!found || !account) return Response.json({ error: 'bad_ticket' }, { status: 401 });
    const { id, ...view } = account;
    return Response.json({ accountId: id, ...view, sessionId: found.sessionId });
  }) as typeof fetch;
  let cursor = 0;
  const push = (change: Record<string, unknown>) => {
    state.changes.push({ cursor: (cursor += 1), at: '2026-01-01T00:00:00.000Z', ...change } as AuthChange);
  };
  return { state, push, client: new AuthClient('http://auth.test', 'k'.repeat(40), fetcher) };
}

let tmpDir: string;
let store: KarmolabAccountStore;
let traces: KarmolabTraceStore;
let auth: ReturnType<typeof fakeAuth>;
let sync: AccountSync;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kl-sync-'));
  store = new KarmolabAccountStore(tmpDir);
  traces = new KarmolabTraceStore(path.join(tmpDir, 'traces.json'));
  auth = fakeAuth();
  sync = new AccountSync(auth.client, store, traces);
  auth.state.snapshot.accounts = [person('a', 'kar'), person('b', 'ring'), person('c', 'yon')];
});
afterEach(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const postBy = (id: string, handle: string) =>
  traces.addPost({ board: 'free', accountId: id, handle, title: '글', text: '내용' } as never);

describe('계정 변경 반영', () => {
  it('처음은 사본, 그 뒤는 변경 목록. 읽은 자리가 다시 켜도 남는다', async () => {
    await sync.catchUp();
    expect(store.byHandle('kar')?.id).toBe('a');
    auth.push({ type: 'account.updated', accountId: 'a', account: { ...person('a', 'kar'), displayName: '새 이름' } });
    await sync.catchUp();
    const reopened = new KarmolabAccountStore(tmpDir);
    expect(reopened.byId('a')?.displayName).toBe('새 이름');
    expect(reopened.mirror.cursor).toBe(1);
  });

  it('지운 계정: 사회 데이터, 남의 따라가기, 흔적의 글쓴이, 봇 로그인이 사라진다', async () => {
    await sync.catchUp();
    store.mergeRecordsForAccount('a', { ...emptyRecords(), achievements: ['x'] });
    store.setFollowing('b', 'kar', true);
    const post = postBy('a', 'kar');
    const session = store.createSession('a', 's1')!;

    auth.push({ type: 'account.deleted', accountId: 'a', handles: ['kar'] });
    await sync.catchUp();
    expect(store.byId('a')).toBeNull();
    expect(store.followingOf('b')).toEqual([]);
    expect(store.accountForSession(session.token)).toBeNull();
    expect(JSON.stringify(traces.publicPost(post.id, null))).not.toContain('"kar"');
    const raw = fs.readFileSync(path.join(tmpDir, 'karmolab-social-state.json'), 'utf-8');
    expect(Object.keys(JSON.parse(raw).accounts)).not.toContain('a');
  });

  it('합친 계정: 같은 변경을 두 번 받아도 발자국이 한 번만 더해지고 글은 받는 쪽 것', async () => {
    await sync.catchUp();
    store.noteFootprint('a', { toolId: 'pet' });
    store.noteFootprint('b', { toolId: 'pet' });
    const post = postBy('b', 'ring');
    auth.push({ type: 'account.merged', keepId: 'a', mergedId: 'b', keepHandle: 'kar', mergedHandle: 'ring' });
    await sync.catchUp();
    // 반영은 됐는데 cursor 를 못 적고 죽은 상황
    auth.state.changes.push({ ...auth.state.changes[0]!, cursor: 2 });
    await sync.catchUp();
    expect(store.footprintFor('a').tools.pet).toBe(2);
    expect(store.byHandle('ring')?.id).toBe('a');
    expect(traces.publicPost(post.id, 'a')).toMatchObject({ authorHandle: 'kar', mine: true });
  });

  it('409 reset: 사본부터 다시. 확인된 삭제만 정리하고, 그냥 없는 계정의 데이터는 남긴다', async () => {
    await sync.catchUp();
    store.mergeRecordsForAccount('a', { ...emptyRecords(), achievements: ['x'] });
    store.mergeRecordsForAccount('b', { ...emptyRecords(), achievements: ['y'] });
    const session = store.createSession('c', 's1')!;
    // 장부를 되살림: a 는 지움 표시, b 는 그냥 없음
    auth.state.snapshot = { epoch: 'e2', cursor: 0, accounts: [person('c', 'yon')], aliases: [], tombstones: ['kar'] };
    await sync.catchUp();
    expect(store.mirror.epoch).toBe('e2');
    expect(store.accountForSession(session.token)).toBeNull();
    const social = JSON.parse(fs.readFileSync(path.join(tmpDir, 'karmolab-social-state.json'), 'utf-8')).accounts;
    expect(social.a).toBeUndefined();
    expect(social.b.records.achievements).toEqual(['y']);
  });

  it('사본 파일이 있는데 못 읽으면 잃은 것으로 보고 봇 로그인을 모두 끊는다', async () => {
    const file = path.join(tmpDir, 'karmolab-accounts-mirror-state.json');
    for (const broken of ['{"version":1,"epo', 'null', '{}']) {
      await sync.catchUp();
      const session = store.createSession('a', 's1')!;
      fs.writeFileSync(file, broken);
      const reopened = new KarmolabAccountStore(tmpDir);
      await new AccountSync(auth.client, reopened, traces).catchUp();
      expect(reopened.accountForSession(session.token), broken).toBeNull();
      expect(reopened.byHandle('kar')?.id).toBe('a');
      store = new KarmolabAccountStore(tmpDir);
      sync = new AccountSync(auth.client, store, traces);
    }
  });

  it('사본 파일이 아직 없으면 로그인은 남긴다', async () => {
    const session = store.createSession('a', 's1')!;
    await sync.catchUp();
    expect(store.accountForSession(session.token)?.handle).toBe('kar');
  });

  it('계정 서버에 못 닿으면 던지고, 사본은 그대로', async () => {
    await sync.catchUp();
    const down = new AccountSync(
      new AuthClient('http://auth.test', 'k', (async () => { throw new Error('ECONNREFUSED'); }) as typeof fetch),
      store,
      traces,
    );
    await expect(down.catchUp()).rejects.toThrow();
    expect(store.byHandle('kar')?.id).toBe('a');
  });
});

describe('POST /kl/session', () => {
  let server: Server;
  let base: string;

  async function serve(withSync: AccountSync | null) {
    const app = express();
    app.use(express.json());
    registerKarmolabApi(app, store, traces, undefined, undefined, undefined, undefined, withSync);
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  }
  afterEach(() => {
    server.close();
    server.closeAllConnections();
  });

  const post = (ticket: string, origin: string | null = BLOG, cookie = '') =>
    fetch(`${base}/kl/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify({ ticket }),
    });

  /** 기기 id 쿠키도 같이 오므로 이름으로 고른다 */
  const botCookie = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith('kl_session='))!;

  it('표 한 장으로 봇 쿠키. 남의 출처는 403, 표는 한 번, 계정 서버에서 끊으면 같이 끊긴다', async () => {
    await serve(sync);
    auth.state.tickets.set('t1', { accountId: 'a', sessionId: 's1' });
    expect((await post('t1', 'https://evil.example')).status).toBe(403);
    expect((await post('t1', null)).status).toBe(403);
    const ok = await post('t1');
    expect(ok.status).toBe(200);
    const cookie = botCookie(ok).split(';')[0]!;
    expect(botCookie(ok)).toContain('HttpOnly; Secure; SameSite=None');
    expect((await post('t1')).status).toBe(401);
    const who = async () => (await fetch(`${base}/kl/session`, { headers: { Cookie: cookie } })).json();
    expect(await who()).toEqual({ account: { handle: 'kar' } });

    auth.push({ type: 'session.revoked', accountId: 'a', sessionIds: ['s1'] });
    await sync.catchUp();
    expect(await who()).toEqual({ account: null });
    // 끊긴 세션의 표가 늦게 도착해도 생성 불가
    auth.state.tickets.set('t2', { accountId: 'a', sessionId: 's1' });
    expect((await post('t2')).status).toBe(401);
  });

  it('프로필 꾸민 것은 본인만 읽는 길이 있다', async () => {
    await serve(sync);
    expect((await fetch(`${base}/kl/me/card`)).status).toBe(401);
    auth.state.tickets.set('t1', { accountId: 'a', sessionId: 's1' });
    const cookie = botCookie(await post('t1')).split(';')[0]!;
    const res = await fetch(`${base}/kl/me/card`, { headers: { Cookie: cookie } });
    expect(await res.json()).toEqual({ card: { bio: '', pins: [] } });
  });

  it('다른 계정으로 다시 받으면 옛 봇 로그인은 버린다', async () => {
    await serve(sync);
    auth.state.tickets.set('t1', { accountId: 'a', sessionId: 's1' });
    const first = botCookie(await post('t1')).split(';')[0]!;
    auth.state.tickets.set('t2', { accountId: 'b', sessionId: 's2' });
    await post('t2', BLOG, first);
    expect(store.accountForSession(decodeURIComponent(first.split('=')[1]!))).toBeNull();
  });

  it('공개 범위를 바꾸면 계정 서버의 보안 기록에 보낸다', async () => {
    await serve(sync);
    auth.state.tickets.set('t1', { accountId: 'a', sessionId: 's1' });
    const cookie = botCookie(await post('t1')).split(';')[0]!;
    await fetch(`${base}/kl/me/visibility`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ badges: false }),
    });
    await expect.poll(() => auth.state.events).toMatchObject([{ accountId: 'a', kind: 'visibility-changed', detail: '가림: badges, presence' }]);
  });

  it('열쇠가 없으면 로그인만 닫히고 나머지는 돈다', async () => {
    await serve(null);
    expect((await post('t1')).status).toBe(503);
    expect((await fetch(`${base}/kl/health`)).status).toBe(200);
  });
});
