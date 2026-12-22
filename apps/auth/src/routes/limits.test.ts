// 코드 길이와 맞혀 보기 상한
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashCode } from '../store/codes.ts';
import { BLOG, startAuth } from '../testing-server.ts';

const json = async (res: Response) => (await res.json()) as any;
const plain = (code: string) => code.replaceAll('-', '');

test('코드 길이: 복구 28, 손으로 치는 연결 12, 데스크톱 표 28', async (t) => {
  const { signIn, store, call } = await startAuth(t);
  const { account } = signIn();
  for (const code of store.codes.issueRecovery(account.id)) assert.equal(plain(code).length, 28);
  assert.equal(plain(store.codes.issueLink(account.id).code).length, 12);

  const back = 'http://127.0.0.1:5555/kl/desktop-callback?nonce=n';
  const start = await call(`/auth/discord?return=${encodeURIComponent(back)}`, { origin: null });
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const done = await call(`/auth/discord/callback?state=${state}&code=c`, { origin: null, cookie: start.headers.getSetCookie()[0]!.split(';')[0] });
  assert.equal(new URL(done.headers.get('location')!).searchParams.get('code')!.length, 28);
});

test('이미 발급한 8자 복구 코드는 계속 통함', async (t) => {
  const { call, signIn, db } = await startAuth(t);
  const { account } = signIn();
  db.sql.prepare('INSERT INTO recovery_codes (hash, account_id) VALUES (?, ?)').run(hashCode('ABCD-EFGH'), account.id);
  assert.equal((await call('/auth/recovery', { method: 'POST', body: { code: 'abcdefgh' } })).status, 200);
});

/** 상대 주소를 골라 /auth/... 를 부름 */
const from = (base: string, ip: string, path: string, code: string) =>
  fetch(base + path, {
    method: 'POST',
    headers: { Origin: BLOG, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
    body: JSON.stringify({ code }),
  });

test('주소별 상한: 넘으면 맞는 코드도 거절, 다른 주소는 통하고, 창이 지나면 풀림', async (t) => {
  const { base, clock, signIn, store } = await startAuth(t);
  const { account } = signIn();
  const [code] = store.codes.issueRecovery(account.id);
  for (let i = 0; i < 10; i += 1) assert.equal((await from(base, '1.1.1.1', '/auth/recovery', 'NOPE')).status, 401);
  const blocked = await from(base, '1.1.1.1', '/auth/recovery', code!);
  assert.equal(blocked.status, 429);
  assert.equal((await json(blocked)).error, 'too_many_attempts');
  assert.equal(store.codes.recoveryLeft(account.id), 8);
  assert.equal((await from(base, '2.2.2.2', '/auth/recovery', code!)).status, 200);
  clock.at += 61 * 60 * 1000;
  assert.equal((await from(base, '1.1.1.1', '/auth/recovery', 'NOPE')).status, 401);
});

test('전체 상한: 연결 코드는 막고 살아 있는 손 코드를 버림', async (t) => {
  const { base, clock, signIn, store } = await startAuth(t);
  const { account } = signIn();
  clock.at += 1;
  const { code } = store.codes.issueLink(account.id);
  for (let i = 0; i < 50; i += 1) assert.equal((await from(base, `10.0.0.${i}`, '/auth/link', 'NOPE')).status, 401);
  assert.equal((await from(base, '9.9.9.9', '/auth/link', code)).status, 429);
  assert.equal(store.codes.consumeLink(code), null);
});

test('전체 상한: 복구 코드는 합치기에도 같은 셈', async (t) => {
  const { base, call, signIn } = await startAuth(t);
  const { cookie } = signIn();
  for (let i = 0; i < 100; i += 1) await from(base, `10.0.1.${i}`, '/auth/recovery', 'NOPE');
  assert.equal((await call('/me/merge', { method: 'POST', cookie, body: { code: 'NOPE' } })).status, 429);
});

test('패스키 실패도 상한', async (t) => {
  const { call } = await startAuth(t);
  const attempt = async () => {
    const c = await json(await call('/auth/passkey/challenge', { method: 'POST' }));
    return call('/auth/passkey', { method: 'POST', body: { key: c.key, id: 'none' } });
  };
  for (let i = 0; i < 20; i += 1) assert.equal((await attempt()).status, 401);
  assert.equal((await attempt()).status, 429);
});

test('남이 실패를 쌓아도 긴 복구 코드와 데스크톱 표, 패스키는 안 막힘', async (t) => {
  const { base, call, signIn, store } = await startAuth(t);
  const { account } = signIn();
  const [long] = store.codes.issueRecovery(account.id);
  const desktop = store.codes.issueDesktopLink(account.id);
  const wrongLong = 'A'.repeat(28);
  for (let i = 0; i < 100; i += 1) await from(base, `10.0.2.${i}`, '/auth/recovery', 'NOPE');
  for (let i = 0; i < 50; i += 1) await from(base, `10.0.3.${i}`, '/auth/link', 'NOPE');
  for (let i = 0; i < 200; i += 1) assert.equal((await from(base, `10.0.4.${i}`, '/auth/recovery', wrongLong)).status, 401);
  assert.equal((await from(base, '9.9.9.9', '/auth/recovery', long!)).status, 200);
  assert.equal((await from(base, '9.9.9.9', '/auth/link', desktop)).status, 200);
  // 짧은 코드만 전체 상한
  assert.equal((await from(base, '9.9.9.9', '/auth/recovery', 'NOPE')).status, 429);
  // 긴 코드도 주소별로는 막힘
  for (let i = 0; i < 10; i += 1) await from(base, '8.8.8.8', '/auth/recovery', wrongLong);
  assert.equal((await from(base, '8.8.8.8', '/auth/recovery', wrongLong)).status, 429);
  // 패스키는 주소별만
  for (let i = 0; i < 25; i += 1) {
    const challenge = await json(await call('/auth/passkey/challenge', { method: 'POST' }));
    const res = await fetch(`${base}/auth/passkey`, {
      method: 'POST',
      headers: { Origin: BLOG, 'Content-Type': 'application/json', 'CF-Connecting-IP': `10.0.5.${i}` },
      body: JSON.stringify({ key: challenge.key, id: 'none' }),
    });
    assert.equal(res.status, 401);
  }
});
