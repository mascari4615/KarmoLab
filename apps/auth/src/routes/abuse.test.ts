// 남이 요청을 쏟아부어도 다른 사람의 로그인이 안 막히는가, 몰래 만든 로그인 수단이 기록에 남는가
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientKey } from '../attempt-limit.ts';
import { Sealed } from '../sealed.ts';
import { clientData, makeKey } from '../testing-passkey.ts';
import { BLOG, KEY_GG, GG, discordUser, fakeDiscord, startAuth } from '../testing-server.ts';

const json = async (res: Response) => (await res.json()) as any;
const FLOOD = 10_050;

/** 같은 일을 여러 번. 한꺼번에 열리는 연결 수는 묶음으로 제한 */
async function flood(times: number, work: () => Promise<Response>): Promise<void> {
  const worker = async (count: number) => {
    for (let i = 0; i < count; i += 1) await (await work()).arrayBuffer();
  };
  await Promise.all(Array.from({ length: 50 }, () => worker(Math.ceil(times / 50))));
}

async function begin(call: Awaited<ReturnType<typeof startAuth>>['call'], back = `${BLOG}/x`) {
  const res = await call(`/auth/discord?return=${encodeURIComponent(back)}`, { origin: null });
  const state = new URL(res.headers.get('location')!).searchParams.get('state')!;
  return { state, cookie: res.headers.getSetCookie()[0]!.split(';')[0]! };
}

test('로그인 시작을 쏟아부어도 먼저 시작한 사람의 디스코드 로그인이 끝남', async (t) => {
  const { call } = await startAuth(t);
  const mine = await begin(call);
  await flood(FLOOD, () => call('/auth/discord', { origin: null }));
  const done = await call(`/auth/discord/callback?state=${mine.state}&code=c`, { origin: null, cookie: mine.cookie });
  assert.equal(done.headers.get('location'), `${BLOG}/x?kl_login=ok`);
});

test('패스키 도전값을 쏟아부어도 먼저 받은 도전값이 통하고, 한 번만 쓰임', async (t) => {
  const { call, signIn } = await startAuth(t);
  const { cookie } = signIn();
  const key = makeKey();
  const reg = await json(await call('/me/passkeys/challenge', { method: 'POST', cookie }));
  await call('/me/passkeys', { method: 'POST', cookie, body: { clientDataJSON: clientData('webauthn.create', reg.challenge), attestationObject: key.attestationObject } });
  const mine = await json(await call('/auth/passkey/challenge', { method: 'POST' }));
  await flood(FLOOD, () => call('/auth/passkey/challenge', { method: 'POST' }));
  // 횟수를 안 세는 기기 (0) 는 서명 횟수로 재사용을 못 막음
  const body = { key: mine.key, id: key.id, ...key.sign(mine.challenge, 0) };
  assert.equal((await call('/auth/passkey', { method: 'POST', body })).status, 200);
  const again = await call('/auth/passkey', { method: 'POST', body });
  assert.equal(again.status, 400);
  assert.equal((await json(again)).error, 'challenge_expired');
});

test('상태 쿠키와 도전값: 고친 것과 지난 것은 거절', async (t) => {
  const { call, clock } = await startAuth(t);
  const back = async (state: string, cookie: string) => (await call(`/auth/discord/callback?state=${state}&code=c`, { origin: null, cookie })).status;
  const a = await begin(call);
  const b = await begin(call);
  const value = (cookie: string) => cookie.slice(cookie.indexOf('=') + 1);
  // 다른 로그인의 쿠키 값을 옮겨 붙임, 옛 모양, 돌아갈 주소 바꿔치기
  assert.equal(await back(a.state, `__Host-karmo_oauth_${a.state}=${value(b.cookie)}`), 400);
  assert.equal(await back(a.state, `__Host-karmo_oauth_${a.state}=1`), 400);
  const parts = value(a.cookie).split('.');
  parts[1] = Buffer.from('https://evil.example/').toString('base64url');
  assert.equal(await back(a.state, `__Host-karmo_oauth_${a.state}=${parts.join('.')}`), 400);
  const challenge = await json(await call('/auth/passkey/challenge', { method: 'POST' }));
  clock.at += 10 * 60 * 1000;
  assert.equal(await back(a.state, a.cookie), 400);
  assert.equal((await json(await call('/auth/passkey', { method: 'POST', body: { key: challenge.key, id: 'x' } }))).error, 'challenge_expired');
});

test('긴 돌아갈 주소는 그대로 돌아가고, 쏟아부어 밀려나도 로그인은 됨', async (t) => {
  const { call } = await startAuth(t);
  const long = `${BLOG}/x?km=${'a'.repeat(5000)}`;
  const finish = async (mine: { state: string; cookie: string }) =>
    (await call(`/auth/discord/callback?state=${mine.state}&code=c`, { origin: null, cookie: mine.cookie })).headers.get('location');
  assert.equal(await finish(await begin(call, long)), `${long}&kl_login=ok`);
  const mine = await begin(call, long);
  await flood(1050, () => call(`/auth/discord?return=${encodeURIComponent(long)}`, { origin: null }));
  assert.equal(await finish(mine), `${BLOG}/x?kl_login=ok`);
});

test('끝내지 않은 로그인 쿠키가 브라우저 한도까지 쌓여도 다른 요청이 됨', async (t) => {
  const { call } = await startAuth(t);
  const cookies: string[] = [];
  for (let i = 0; i < 180; i += 1) cookies.push((await begin(call, `${BLOG}/${'p'.repeat(128 - BLOG.length - 1)}`)).cookie);
  assert.equal((await call('/me', { cookie: cookies.join('; ') })).status, 200);
});

test('이미 쓴 값은 다른 것을 아무리 써도 수명 안에는 다시 안 열림', () => {
  const sealed = new Sealed(1000, () => 5);
  const first = sealed.seal('first', 'v');
  assert.equal(sealed.open('first', first), 'v');
  sealed.spend('first');
  for (let i = 0; i < 20_000; i += 1) sealed.spend(`n${i}`);
  assert.equal(sealed.open('first', first), null);
});

test('한 사람이 표나 연결 코드를 쏟아부어도 남의 것은 안 밀려남', async (t) => {
  const { call, signIn, store, inside } = await startAuth(t);
  const me = signIn();
  const other = signIn({ ...discordUser, discordId: '7', username: 'noisy' });
  const { ticket } = await json(await call('/auth/ticket', { method: 'POST', cookie: me.cookie, origin: GG, body: { aud: 'karmogg' } }));
  const { code } = store.codes.issueLink(me.account.id);
  const desktop = store.codes.issueDesktopLink(me.account.id);
  await flood(1100, () => call('/auth/ticket', { method: 'POST', cookie: other.cookie, origin: GG, body: { aud: 'karmogg' } }));
  for (let i = 0; i < FLOOD; i += 1) {
    store.codes.issueLink(other.account.id);
    store.codes.issueDesktopLink(other.account.id);
  }
  assert.equal((await inside('/internal/ticket/verify', KEY_GG, { ticket })).status, 200);
  assert.equal(store.codes.consumeLink(code), me.account.id);
  assert.equal(store.codes.consumeLink(desktop), me.account.id);
});

test('가짜 인가 코드로 디스코드를 계속 두드리지 못함, 다른 주소는 통함', async (t) => {
  let asked = 0;
  const { base } = await startAuth(t, {
    fetcher: async (input, init) => {
      asked += 1;
      return String((init?.body as URLSearchParams | undefined)?.get('code')) === 'bad' ? new Response('', { status: 400 }) : fakeDiscord(input, init);
    },
  });
  const login = async (ip: string, code: string) => {
    const headers = { 'CF-Connecting-IP': ip };
    const start = await fetch(`${base}/auth/discord`, { headers, redirect: 'manual' });
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const cookie = start.headers.getSetCookie()[0]!.split(';')[0]!;
    const done = await fetch(`${base}/auth/discord/callback?state=${state}&code=${code}`, { headers: { ...headers, Cookie: cookie }, redirect: 'manual' });
    return new URL(done.headers.get('location')!).searchParams.get('kl_login');
  };
  // 한 주소를 여럿이 쓰는 곳 (학교, 통신사) 의 성공은 안 셈
  for (let i = 0; i < 35; i += 1) assert.equal(await login('1.1.1.1', 'good'), 'ok');
  asked = 0;
  // 한꺼번에 보내도 상한을 못 넘음
  await Promise.all(Array.from({ length: 60 }, () => login('1.1.1.1', 'bad')));
  assert.equal(asked, 30);
  assert.equal(await login('1.1.1.1', 'good'), 'failed');
  assert.equal(await login('2.2.2.2', 'good'), 'ok');
});

test('상대 주소: IPv6 는 /64 한 묶음, IPv4 를 감싼 IPv6 는 그 IPv4', () => {
  const key = (ip: string) => clientKey({ headers: { 'cf-connecting-ip': ip }, socket: {} } as never);
  assert.equal(key('2001:db8:1:2::1'), key('2001:db8:1:2:ffff:ffff:ffff:ffff'));
  assert.notEqual(key('2001:db8:1:2::1'), key('2001:db8:1:3::1'));
  assert.equal(key('2001:db8::5'), key('2001:0DB8:0:0:9::'));
  assert.equal(key('::ffff:1.2.3.4'), '1.2.3.4');
  assert.notEqual(key('::ffff:1.2.3.4'), key('::ffff:1.2.3.5'));
  assert.equal(key('1.2.3.4'), '1.2.3.4');
});

test('남이 들어와 만들고 지운 로그인 수단이 보안 기록에 남음', async (t) => {
  const { call, signIn } = await startAuth(t);
  const { cookie } = signIn();
  signIn();
  await call('/me/recovery-codes', { method: 'POST', cookie });
  const key = makeKey();
  const reg = await json(await call('/me/passkeys/challenge', { method: 'POST', cookie }));
  await call('/me/passkeys', { method: 'POST', cookie, body: { clientDataJSON: clientData('webauthn.create', reg.challenge), attestationObject: key.attestationObject } });
  await call(`/me/passkeys/${key.id}`, { method: 'DELETE', cookie });
  await call(`/me/passkeys/none`, { method: 'DELETE', cookie });
  await call('/me/sessions/revoke-others', { method: 'POST', cookie });
  await call('/me/sessions/revoke-others', { method: 'POST', cookie });
  const { events } = await json(await call('/me/security', { cookie }));
  assert.deepEqual(events.map((e: any) => e.kind), ['sessions-revoked', 'passkey-removed', 'login', 'recovery-issued']);
});

test('깨진 요청 주소는 500 이 아니라 400', async (t) => {
  const { base } = await startAuth(t);
  const net = await import('node:net');
  const { hostname, port } = new URL(base);
  const line = await new Promise<string>((resolve, reject) => {
    const socket = net.connect(Number(port), hostname, () => socket.write('GET // HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n'));
    socket.once('data', (data) => (resolve(String(data).split('\r\n')[0]!), socket.destroy()));
    socket.once('error', reject);
  });
  assert.match(line, / 400 /);
});
