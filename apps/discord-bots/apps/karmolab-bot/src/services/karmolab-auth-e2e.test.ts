/**
 * 진짜 계정 서버 (디스코드만 가짜) 에 봇과 KarmoGG 를 붙여 한 바퀴:
 * 디스코드 로그인, 표로 각 서비스 로그인, 기록, 로그아웃과 계정 삭제의 전파.
 */
import { describe, it, expect, afterEach } from 'vitest';
import express from 'express';
import { createServer, type Server } from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Sessions } from '../../../../../maple-room/src/session';
import { sessionRoute } from '../../../../../maple-room/src/routes/session';
import { KarmolabAccountStore } from './karmolab-accounts';
import { AccountSync } from './karmolab-account-sync';
import { AuthClient } from './karmolab-auth-client';
import { KarmolabTraceStore } from './karmolab-traces';
import { registerKarmolabApi } from '../bot/karmolab-api';

const cleanups: Array<() => void> = [];
afterEach(() => cleanups.splice(0).reverse().forEach((fn) => fn()));

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => {
    server.close();
    server.closeAllConnections();
  });
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}

const cookieNamed = (res: Response, name: string) =>
  res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))!.split(';')[0]!;

// 계정 서버는 node:sqlite (Node 22 이상). 봇 배포 러너의 Node 20 에서는 건너뜀
const canRunAuth = Number(process.versions.node.split('.')[0]) >= 22;

describe.skipIf(!canRunAuth)('계정 서버와 그 손님들', () => {
  it('로그인부터 계정 삭제까지', async () => {
    const { BLOG, GG, KEY_GG, KEY_KL, startAuth } = await import('../../../../../auth/src/testing-server');
    const auth = await startAuth({ after: (fn: () => void) => cleanups.push(fn) } as never);
    const internal = (await (async () => {
      // startAuth 는 내부 주소를 직접 안 내주므로 같은 설정으로 한 벌 더 띄움
      const { createInternalServer } = await import('../../../../../auth/src/internal');
      const { serviceKeys } = await import('../../../../../auth/src/service-keys');
      return listen(createInternalServer(auth.deps, serviceKeys({ AUTH_KEY_KL: KEY_KL, AUTH_KEY_KARMOGG: KEY_GG })));
    })());

    // 봇
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kl-e2e-'));
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const store = new KarmolabAccountStore(dir);
    const traces = new KarmolabTraceStore(path.join(dir, 'traces.json'));
    const sync = new AccountSync(new AuthClient(internal, KEY_KL), store, traces);
    const app = express();
    app.use(express.json());
    registerKarmolabApi(app, store, traces, undefined, undefined, undefined, undefined, sync);
    const bot = await listen(createServer(app));

    // KarmoGG
    const gg = new Sessions({ authUrl: internal, key: KEY_GG });
    const route = sessionRoute(gg);
    const maple = await listen(
      createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://x');
        void route(req, res, url, url.pathname.split('/').filter(Boolean));
      }),
    );

    // 디스코드 로그인
    const start = await auth.call(`/auth/discord?return=${encodeURIComponent(BLOG)}`, { origin: null });
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const back = await auth.call(`/auth/discord/callback?code=c&state=${state}`, {
      origin: null,
      cookie: start.headers.getSetCookie()[0]!.split(';')[0],
    });
    expect(back.headers.get('location')).toContain('kl_login=ok');
    const cookie = cookieNamed(back, '__Host-karmo_auth');

    const ticket = async (aud: string, origin: string) =>
      ((await (await auth.call('/auth/ticket', { method: 'POST', cookie, origin, body: { aud } })).json()) as { ticket: string }).ticket;
    const give = async (url: string, body: unknown) =>
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BLOG }, body: JSON.stringify(body) });

    const botLogin = await give(`${bot}/kl/session`, { ticket: await ticket('kl', BLOG) });
    expect(botLogin.status).toBe(200);
    const botCookie = cookieNamed(botLogin, 'kl_session');
    const records = await fetch(`${bot}/kl/me/records`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: botCookie, Origin: BLOG },
      body: JSON.stringify({ achievements: ['first'] }),
    });
    expect(records.status).toBe(200);

    const ggLogin = await give(`${maple}/api/session`, { ticket: await ticket('karmogg', GG) });
    expect(ggLogin.status).toBe(200);
    const ggCookie = cookieNamed(ggLogin, '__Host-kgg_session');
    const ggWho = async () =>
      ((await (await fetch(`${maple}/api/session`, { headers: { Cookie: ggCookie } })).json()) as { account: { handle: string } | null }).account;
    const botWho = async () =>
      ((await (await fetch(`${bot}/kl/session`, { headers: { Cookie: botCookie } })).json()) as { account: { handle: string } | null }).account;
    expect((await ggWho())?.handle).toBe('kar');
    expect(await botWho()).toEqual({ handle: 'kar' });

    // 계정 삭제: 두 서비스 다 끊기고 봇의 사회 데이터가 사라짐
    expect((await auth.call('/me', { method: 'DELETE', cookie })).status).toBe(200);
    await sync.catchUp();
    await gg.sync();
    expect(await botWho()).toBeNull();
    expect(await ggWho()).toBeNull();
    expect(fs.readFileSync(path.join(dir, 'karmolab-social-state.json'), 'utf-8')).not.toContain('first');
  });
});
