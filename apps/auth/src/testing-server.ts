// 시험 전용. 실제 HTTP 로 띄운 계정 서버 한 벌
import type { TestContext } from 'node:test';
import { createPublicServer } from './app.ts';
import { createInternalServer } from './internal.ts';
import { serviceKeys } from './service-keys.ts';
import { AuthDb } from './db.ts';
import { relyingParty } from './passkey.ts';
import type { Deps } from './routes/context.ts';
import { createStore } from './store/index.ts';
import { Tickets } from './ticket.ts';
import { listen } from './test-listen.ts';
import { tempDir } from './testing.ts';

export const BLOG = 'https://blog.mascari4615.com';
export const GG = 'https://karmogg.mascari4615.com';

export const KEY_KL = 'k'.repeat(40);
export const KEY_GG = 'g'.repeat(40);

export const discordUser = { discordId: '42', username: 'kar', displayName: '카모', avatarUrl: 'https://cdn.discordapp.com/avatars/42/a.png' };

/** 디스코드 두 주소를 대신 답하는 fetch */
export const fakeDiscord: typeof fetch = async (input) =>
  String(input).endsWith('/oauth2/token')
    ? Response.json({ access_token: 't' })
    : Response.json({ id: '42', username: 'kar', global_name: '카모', avatar: 'a' });

export async function startAuth(t: TestContext, overrides: Partial<Deps> = {}) {
  const db = AuthDb.open(tempDir(), { create: true });
  const clock = { at: Date.now() };
  const store = createStore(db, () => clock.at);
  const deps: Deps = {
    store,
    oauth: { clientId: 'cid', clientSecret: 'sec', redirectUri: 'https://auth.mascari4615.com/auth/discord/callback', ready: true },
    rp: relyingParty({}),
    fetcher: fakeDiscord,
    tickets: new Tickets(() => clock.at),
    ...overrides,
  };
  const server = createPublicServer(deps);
  const base = await listen(server);
  const internal = createInternalServer(deps, serviceKeys({ AUTH_KEY_KL: KEY_KL, AUTH_KEY_KARMOGG: KEY_GG }));
  const internalBase = await listen(internal);
  t.after(() => {
    for (const s of [server, internal]) {
      s.close();
      s.closeAllConnections();
    }
    db.close();
  });

  /** 로그인한 계정 하나 */
  const signIn = (user = discordUser) => {
    const account = store.accounts.upsertFromDiscord(user);
    const { token } = store.sessions.create(account.id, '시험 기기');
    return { account, token, cookie: `__Host-karmo_auth=${token}` };
  };
  const call = (path: string, init: { method?: string; cookie?: string; origin?: string | null; body?: unknown } = {}) => {
    const headers: Record<string, string> = {};
    if (init.cookie) headers.Cookie = init.cookie;
    if (init.origin !== null) headers.Origin = init.origin ?? BLOG;
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(base + path, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : typeof init.body === 'string' ? init.body : JSON.stringify(init.body),
      redirect: 'manual',
    });
  };
  const inside = (path: string, key: string | null = KEY_KL, body?: unknown) =>
    fetch(internalBase + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return { db, store, clock, deps, base, call, signIn, inside };
}
