// 공개 라우트를 실제 HTTP 로: 출처, 쿠키, 로그인 길, /me
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeReturnUrl } from '../http/origins.ts';
import { makeKey, clientData } from '../testing-passkey.ts';
import { BLOG, GG, discordUser, startAuth } from '../testing-server.ts';

const json = async (res: Response) => (await res.json()) as any;
const sessionOf = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith('__Host-karmo_auth='))!;

test('돌아갈 주소 allowlist', () => {
  const fallback = 'https://blog.mascari4615.com/';
  for (const ok of [`${BLOG}/a`, 'https://lab.mascari4615.com/', `${GG}/`, 'http://localhost:8820/x', 'http://127.0.0.1:5555/kl/desktop-callback?nonce=n']) {
    assert.equal(safeReturnUrl(ok), ok);
  }
  for (const bad of ['https://evil.example/', 'http://127.0.0.1:5555/other', 'https://127.0.0.1/kl/desktop-callback', 'javascript:alert(1)', 'x']) {
    assert.equal(safeReturnUrl(bad), fallback);
  }
});

test('바꾸는 요청은 몸통이 없어도 허락한 출처만, 다른 서비스 출처는 표 주소만', async (t) => {
  const { call, signIn, store } = await startAuth(t);
  const { cookie, account } = signIn();
  for (const origin of [null, 'https://evil.example', GG]) {
    for (const [method, path] of [['POST', '/auth/logout'], ['POST', '/me/sessions/revoke-others'], ['DELETE', '/me']] as const) {
      assert.equal((await call(path, { method, cookie, origin })).status, 403, `${method} ${path} ${origin}`);
    }
  }
  assert.ok(store.accounts.byId(account.id));
  const fromGg = await call('/me', { cookie, origin: GG });
  assert.equal(fromGg.headers.get('access-control-allow-origin'), null);
  const preflight = await call('/auth/ticket', { method: 'OPTIONS', origin: GG });
  assert.equal(preflight.headers.get('access-control-allow-origin'), GG);
  const mine = await call('/me', { method: 'OPTIONS', origin: BLOG });
  assert.equal(mine.headers.get('access-control-allow-origin'), BLOG);
  assert.equal(mine.headers.get('access-control-allow-credentials'), 'true');
});

test('디스코드 로그인 왕복: 상태 쿠키, 세션 쿠키 속성, 다시 못 씀', async (t) => {
  const { call } = await startAuth(t);
  const start = await call(`/auth/discord?return=${encodeURIComponent(BLOG + '/x')}`, { origin: null });
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const stateCookie = start.headers.getSetCookie()[0]!.split(';')[0]!;

  // 시작한 브라우저가 아니면 거절
  assert.equal((await call(`/auth/discord/callback?state=${state}&code=c`, { origin: null })).status, 400);
  const done = await call(`/auth/discord/callback?state=${state}&code=c`, { origin: null, cookie: stateCookie });
  assert.equal(done.headers.get('location'), `${BLOG}/x?kl_login=ok`);
  const cookie = sessionOf(done);
  for (const attr of ['HttpOnly', 'Secure', 'SameSite=None', 'Path=/']) assert.ok(cookie.includes(attr), attr);
  assert.equal(cookie.includes('Domain='), false);
  const me = await json(await call('/me', { cookie: cookie.split(';')[0] }));
  assert.equal(me.account.handle, 'kar');
  assert.equal(me.account.avatarPath, '/kl/u/kar/avatar');
  assert.equal(JSON.stringify(me).includes('discordapp'), false);
  assert.equal((await call(`/auth/discord/callback?state=${state}&code=c`, { origin: null, cookie: stateCookie })).status, 400);
});

test('데스크톱 로그인은 연결 코드를 실어 보내고, 코드로 세션을 받음', async (t) => {
  const { call } = await startAuth(t);
  const back = 'http://127.0.0.1:5555/kl/desktop-callback?nonce=n1';
  const start = await call(`/auth/discord?return=${encodeURIComponent(back)}`, { origin: null });
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const done = await call(`/auth/discord/callback?state=${state}&code=c`, { origin: null, cookie: start.headers.getSetCookie()[0]!.split(';')[0] });
  const target = new URL(done.headers.get('location')!);
  assert.equal(target.searchParams.get('nonce'), 'n1');
  const code = target.searchParams.get('code');
  const linked = await call('/auth/link', { method: 'POST', body: { code } });
  assert.equal(linked.status, 200);
  assert.ok(sessionOf(linked));
  assert.equal((await call('/auth/link', { method: 'POST', body: { code } })).status, 401);
});

test('OAuth 설정이 없으면 unconfigured, healthz 는 disabled', async (t) => {
  const { call } = await startAuth(t, { oauth: { clientId: '', clientSecret: '', redirectUri: 'x', ready: false } });
  const res = await call(`/auth/discord?return=${encodeURIComponent(GG + '/')}`, { origin: null });
  assert.equal(res.headers.get('location'), `${GG}/?kl_login=unconfigured`);
  assert.deepEqual(await json(await call('/healthz')), { ok: true, login: 'disabled' });
});

test('/me: 로그인 없음, 이름 바꾸기, 복구 코드, 로그인 목록, 보안 기록, 로그아웃, 삭제', async (t) => {
  const { call, signIn, store } = await startAuth(t);
  assert.deepEqual(await json(await call('/me')), { account: null });
  const denied = await call('/me/security');
  assert.equal(denied.status, 401);
  assert.ok((await json(denied)).requestId);

  const { cookie, account } = signIn();
  assert.equal((await json(await call('/me', { method: 'PATCH', cookie, body: { displayName: '새 이름' } }))).account.displayName, '새 이름');
  assert.equal((await call('/me', { method: 'PATCH', cookie, body: { displayName: ' ' } })).status, 400);
  assert.equal((await call('/me', { method: 'PATCH', cookie, body: '{깨짐' })).status, 400);
  assert.equal((await call('/me', { method: 'PATCH', cookie, body: { displayName: 'a'.repeat(20_000) } })).status, 413);

  const { codes } = await json(await call('/me/recovery-codes', { method: 'POST', cookie }));
  const back = await json(await call('/auth/recovery', { method: 'POST', body: { code: codes[0] } }));
  assert.equal(back.left, 7);
  assert.equal((await call('/auth/recovery', { method: 'POST', body: { code: codes[0] } })).status, 401);

  const { sessions } = await json(await call('/me/sessions', { cookie }));
  assert.equal(sessions.length, 2);
  const other = sessions.find((s: any) => !s.current);
  assert.deepEqual(await json(await call(`/me/sessions/${other.id}/revoke`, { method: 'POST', cookie })), { revoked: true });
  assert.deepEqual(await json(await call('/me/sessions/revoke-others', { method: 'POST', cookie })), { revoked: 0 });
  const { events } = await json(await call('/me/security', { cookie }));
  assert.deepEqual(events.map((e: any) => e.kind), ['sessions-revoked', 'recovery-used', 'recovery-issued', 'name-changed']);

  assert.equal((await call('/auth/logout', { method: 'POST', cookie })).status, 200);
  assert.equal((await call('/me/security', { cookie })).status, 401);
  const again = signIn();
  assert.equal((await call('/me', { method: 'DELETE', cookie: again.cookie })).status, 200);
  assert.equal(store.accounts.byId(account.id), null);
});

test('합치기는 상대의 복구 코드로', async (t) => {
  const { call, signIn, store } = await startAuth(t);
  const keep = signIn();
  const gone = signIn({ ...discordUser, discordId: '7', username: 'ring' });
  const [own] = store.codes.issueRecovery(keep.account.id);
  const [theirs] = store.codes.issueRecovery(gone.account.id);
  const merge = (code: unknown) => call('/me/merge', { method: 'POST', cookie: keep.cookie, body: { code } });
  assert.equal((await merge('NOPE-NOPE')).status, 401);
  assert.equal((await json(await merge(own))).error, 'same_account');
  assert.equal((await json(await merge(theirs))).mergedHandle, 'ring');
  assert.equal(store.accounts.byHandle('ring')?.id, keep.account.id);
});

test('패스키 등록, 로그인, 삭제', async (t) => {
  const { call, signIn } = await startAuth(t);
  const { cookie } = signIn();
  const key = makeKey();
  const start = await json(await call('/me/passkeys/challenge', { method: 'POST', cookie }));
  assert.equal(start.rp.id, 'blog.mascari4615.com');
  const body = { clientDataJSON: clientData('webauthn.create', start.challenge), attestationObject: key.attestationObject, label: '내 기기' };
  const added = await json(await call('/me/passkeys', { method: 'POST', cookie, body }));
  assert.equal(added.passkeys[0].label, '내 기기');
  assert.equal(JSON.stringify(added).includes('publicKey'), false);
  assert.equal((await call('/me/passkeys', { method: 'POST', cookie, body })).status, 400);

  const login = async (signCount: number) => {
    const c = await json(await call('/auth/passkey/challenge', { method: 'POST' }));
    return call('/auth/passkey', { method: 'POST', body: { key: c.key, id: key.id, ...key.sign(c.challenge, signCount) } });
  };
  const ok = await login(3);
  assert.equal(ok.status, 200);
  assert.ok(sessionOf(ok));
  assert.equal((await login(3)).status, 401);
  assert.equal((await json(await call(`/me/passkeys/${key.id}`, { method: 'DELETE', cookie }))).removed, true);
  assert.equal((await login(9)).status, 401);
});
