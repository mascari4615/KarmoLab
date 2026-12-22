/** Karmo 계정 1단계: 로그인 표를 실제 HTTP 로. 권한, 한 번 쓰기, 만료, 받는 쪽, CORS 범위. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import type { Server } from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { registerKarmolabApi } from './karmolab-api';
import { KarmolabAccountStore } from '../services/karmolab-accounts';
import { KarmolabTraceStore } from '../services/karmolab-traces';
import { KarmolabPlayStore } from '../services/karmolab-plays';
import { KarmolabPackStore } from '../services/karmolab-packs';

const GG = 'https://karmogg.mascari4615.com';

let server: Server;
let base: string;
let store: KarmolabAccountStore;
let tmpDir: string;
let cookie: string;

beforeEach(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kl-ticket-'));
  store = new KarmolabAccountStore(path.join(tmpDir, 'state.json'));
  const app = express();
  app.use(express.json());
  registerKarmolabApi(
    app,
    store,
    new KarmolabTraceStore(path.join(tmpDir, 'traces.json')),
    undefined,
    new KarmolabPlayStore(path.join(tmpDir, 'plays.json')),
    undefined,
    new KarmolabPackStore(path.join(tmpDir, 'packs.json')),
  );
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  server.keepAliveTimeout = 0;
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const account = store.upsertFromDiscord({ discordId: '42', username: 'kar', displayName: '카모', avatarUrl: null });
  cookie = `kl_session=${store.createSession(account.id).token}`;
});

afterEach(async () => {
  vi.useRealTimers();
  delete process.env.ADMIN_IDS;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const issue = (headers: Record<string, string> = { Origin: GG, Cookie: cookie }, aud = 'karmogg') => post('/kl/auth/ticket', { aud }, headers);
const ticketOf = async () => ((await (await issue()).json()) as { ticket: string }).ticket;
const verify = (ticket: unknown, aud = 'karmogg') => post('/kl/auth/ticket/verify', { ticket, aud });

describe('로그인 표', () => {
  it('로그인한 사람에게 표를 주고, 서버가 한 번만 바꿔 간다', async () => {
    const res = await issue();
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(GG);
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
    const { ticket } = (await res.json()) as { ticket: string };
    const first = await verify(ticket);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ handle: expect.any(String), displayName: '카모', admin: false, accountId: expect.any(String) });
    expect((await verify(ticket)).status).toBe(401);
  });

  it('ADMIN_IDS 의 디스코드 id 면 admin', async () => {
    process.env.ADMIN_IDS = '7,42';
    expect(await (await verify(await ticketOf())).json()).toMatchObject({ admin: true });
  });

  it('로그인 없음, 다른 출처, 출처 없음, 모르는 받는 쪽은 거절', async () => {
    expect((await issue({ Origin: GG })).status).toBe(401);
    expect((await issue({ Origin: 'https://lab.mascari4615.com', Cookie: cookie })).status).toBe(403);
    expect((await issue({ Origin: 'https://evil.example', Cookie: cookie })).status).toBe(403);
    expect((await issue({ Cookie: cookie })).status).toBe(403);
    expect((await issue(undefined, 'nobody')).status).toBe(400);
    expect((await issue(undefined, '__proto__')).status).toBe(400);
  });

  it('받는 쪽이 다르면 거절하고 그 표는 소모됨', async () => {
    const ticket = await ticketOf();
    expect((await verify(ticket, 'other')).status).toBe(401);
    expect((await verify(ticket)).status).toBe(401);
    expect((await verify(undefined)).status).toBe(401);
  });

  it('60초가 지나면 못 씀', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const ticket = await ticketOf();
    vi.setSystemTime(Date.now() + 61_000);
    expect((await verify(ticket)).status).toBe(401);
  });

  it('karmogg 출처는 표 주소 밖의 /kl 을 못 읽고, 로그인 뒤 돌아갈 곳으로는 됨', async () => {
    for (const url of ['/kl/me', '/kl/health', '/kl/auth/ticket/verify']) {
      const res = await fetch(base + url, { method: 'OPTIONS', headers: { Origin: GG } });
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
    }
    const preflight = await fetch(`${base}/kl/auth/ticket`, { method: 'OPTIONS', headers: { Origin: GG } });
    expect(preflight.headers.get('access-control-allow-origin')).toBe(GG);
    const before = { ...process.env };
    delete process.env.DISCORD_CLIENT_SECRET;
    const back = await fetch(`${base}/kl/auth/discord?return=${encodeURIComponent(GG + '/')}`, { redirect: 'manual' });
    process.env = before;
    expect(back.headers.get('location')).toBe(`${GG}/?kl_login=unconfigured`);
  });
});
