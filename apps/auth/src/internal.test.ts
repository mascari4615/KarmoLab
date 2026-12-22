// 로그인 표, 내부 열쇠, 변경 목록. 옛 karmolab-ticket.test.ts 를 옮기고 내부 API 를 더함
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serviceKeys } from './service-keys.ts';
import { BLOG, GG, KEY_GG, KEY_KL, discordUser, startAuth } from './testing-server.ts';
import { TICKET_TTL_MS } from './ticket.ts';

const json = async (res: Response) => (await res.json()) as any;

async function setup(t: Parameters<typeof startAuth>[0]) {
  const auth = await startAuth(t);
  const me = auth.signIn();
  const issue = (aud = 'karmogg', origin: string | null = GG, cookie: string | undefined = me.cookie) =>
    auth.call('/auth/ticket', { method: 'POST', origin, cookie, body: { aud } });
  const ticketOf = async (aud = 'karmogg', origin = GG) => (await json(await issue(aud, origin))).ticket as string;
  const verify = (ticket: unknown, key: string | null = KEY_GG) => auth.inside('/internal/ticket/verify', key, { ticket });
  return { ...auth, me, issue, ticketOf, verify };
}

test('표는 한 번만 바뀜, KarmoGG 가 받는 칸에 디스코드 값 없음', async (t) => {
  const { issue, ticketOf, verify, me } = await setup(t);
  const res = await issue();
  assert.equal(res.headers.get('access-control-allow-origin'), GG);
  const first = await verify((await json(res)).ticket);
  const body = await json(first);
  assert.deepEqual(Object.keys(body).sort(), ['accountId', 'admin', 'displayName', 'handle', 'sessionId']);
  assert.equal(body.accountId, me.account.id);
  assert.equal(body.admin, false);
  const ticket = await ticketOf();
  assert.equal((await verify(ticket)).status, 200);
  assert.equal((await verify(ticket)).status, 401);
});

test('ADMIN_IDS 의 디스코드 id 면 admin', async (t) => {
  const { ticketOf, verify } = await setup(t);
  process.env.ADMIN_IDS = '7, 42';
  t.after(() => delete process.env.ADMIN_IDS);
  assert.equal((await json(await verify(await ticketOf()))).admin, true);
});

test('로그인 없음, 다른 출처, 모르는 받는 쪽은 거절', async (t) => {
  const { issue, call } = await setup(t);
  assert.equal((await call('/auth/ticket', { method: 'POST', origin: GG, body: { aud: 'karmogg' } })).status, 401);
  assert.equal((await issue('karmogg', BLOG)).status, 403);
  assert.equal((await issue('karmogg', 'https://evil.example')).status, 403);
  assert.equal((await issue('karmogg', null)).status, 403);
  assert.equal((await issue('kl', GG)).status, 403);
  assert.equal((await issue('nobody')).status, 400);
  assert.equal((await issue('__proto__')).status, 400);
});

test('받는 쪽은 열쇠가 정함. 다른 서비스 열쇠로는 거절하고 표는 소모', async (t) => {
  const { ticketOf, verify } = await setup(t);
  const ticket = await ticketOf();
  assert.equal((await verify(ticket, KEY_KL)).status, 401);
  assert.equal((await verify(ticket, KEY_GG)).status, 401);
  const kl = await json(await verify(await ticketOf('kl', BLOG), KEY_KL));
  assert.equal(kl.discordId, '42');
  assert.equal((await verify(undefined)).status, 401);
});

test('60초가 지나거나 그사이 로그아웃하면 못 씀', async (t) => {
  const { ticketOf, verify, clock, call, me } = await setup(t);
  const late = await ticketOf();
  clock.at += TICKET_TTL_MS + 1;
  assert.equal((await verify(late)).status, 401);
  const ticket = await ticketOf();
  await call('/auth/logout', { method: 'POST', cookie: me.cookie });
  assert.equal((await verify(ticket)).status, 401);
});

test('내부 API 는 열쇠 없이 안 열림, 공개 쪽에는 내부 주소 없음', async (t) => {
  const { inside, call, base } = await setup(t);
  for (const key of [null, 'x'.repeat(40)]) {
    for (const path of ['/internal/snapshot', '/internal/changes?since=0']) assert.equal((await inside(path, key)).status, 401);
  }
  assert.equal((await inside('/healthz', null)).status, 200);
  assert.equal((await fetch(`${base}/internal/snapshot`, { headers: { Authorization: `Bearer ${KEY_KL}` } })).status, 404);
  assert.equal((await call('/internal/ticket/verify', { method: 'POST', body: {} })).status, 404);
  assert.equal(serviceKeys({ AUTH_KEY_KL: 'short' }).audienceOf('Bearer short'), null);
  assert.throws(() => serviceKeys({ AUTH_KEY_KL: KEY_KL, AUTH_KEY_KARMOGG: KEY_KL }));
});

test('변경 목록과 전체 사본', async (t) => {
  const { inside, store, signIn, me } = await setup(t);
  const start = await json(await inside('/internal/snapshot'));
  assert.equal(start.accounts[0].discordId, '42');
  assert.equal((await json(await inside('/internal/snapshot', KEY_GG))).accounts[0].discordId, undefined);

  const gone = signIn({ ...discordUser, discordId: '7', username: 'ring' });
  store.lifecycle.merge(me.account.id, gone.account.id);
  store.lifecycle.delete(me.account.id);

  const page = await json(await inside(`/internal/changes?since=${start.cursor}&limit=2`));
  assert.equal(page.changes.length, 2);
  assert.equal(page.more, true);
  const rest = await json(await inside(`/internal/changes?since=${page.cursor}&epoch=${page.epoch}`));
  const all = [...page.changes, ...rest.changes];
  assert.deepEqual(all.map((c) => c.type), ['account.updated', 'session.revoked', 'account.merged', 'account.updated', 'account.deleted']);
  assert.equal(all[0].account, null);
  assert.equal(all[2].mergedHandle, 'ring');
  assert.deepEqual(all[4].handles, ['kar', 'ring']);
  assert.equal(rest.more, false);

  const after = await json(await inside('/internal/snapshot'));
  assert.deepEqual(after.accounts, []);
  assert.deepEqual(after.tombstones, ['kar', 'ring']);
  assert.equal((await inside('/internal/changes?since=9999')).status, 409);
  assert.equal((await inside('/internal/changes?since=0&epoch=other')).status, 409);
  assert.equal((await inside('/internal/changes?since=-1')).status, 400);
});

test('보안 기록은 KarmoLab 봇의 정해진 종류만', async (t) => {
  const { inside, store, me } = await setup(t);
  const event = { accountId: me.account.id, kind: 'visibility-changed', detail: '전부 공개' };
  assert.equal((await inside('/internal/events', KEY_GG, event)).status, 403);
  assert.equal((await inside('/internal/events', KEY_KL, { ...event, kind: 'login' })).status, 400);
  assert.equal((await inside('/internal/events', KEY_KL, { ...event, accountId: 'none' })).status, 404);
  assert.equal((await inside('/internal/events', KEY_KL, event)).status, 200);
  assert.equal(store.events.of(me.account.id)[0]!.detail, '전부 공개');
});
