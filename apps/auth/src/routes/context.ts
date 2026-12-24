// 라우트가 함께 쓰는 것: 요청 한 건, 로그인 확인, 쿠키, 밖으로 내보내는 계정 모양
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { OauthConfig } from '../discord.ts';
import { clientKey, FailureLimit } from '../attempt-limit.ts';
import { readCookie, setCookie } from '../http/request.ts';
import { sendJson } from '../http/respond.ts';
import type { RelyingParty } from '../passkey.ts';
import type { Account } from '../store/accounts.ts';
import { deviceLabel, type EventKind } from '../store/events.ts';
import type { Store } from '../store/index.ts';
import type { LiveSession } from '../store/sessions.ts';
import type { Tickets } from '../ticket.ts';

export const SESSION_COOKIE = '__Host-karmo_auth';

/** 맞혀 보기 상한. 공개 라우트 전체가 한 벌을 같이 씀 */
export interface Limits {
  recovery: FailureLimit;
  link: FailureLimit;
  passkey: FailureLimit;
  /** 디스코드가 거절한 횟수. 답을 기다리는 것도 셈 (한꺼번에 보내는 것까지 막음) */
  discord: FailureLimit;
}

const MINUTE = 60 * 1000;
export const createLimits = (now: () => number): Limits => ({
  recovery: new FailureLimit({ windowMs: 60 * MINUTE, perClient: 10, shortGlobal: 100 }, now),
  link: new FailureLimit({ windowMs: 15 * MINUTE, perClient: 10, shortGlobal: 50 }, now),
  passkey: new FailureLimit({ windowMs: 15 * MINUTE, perClient: 20 }, now),
  discord: new FailureLimit({ windowMs: 15 * MINUTE, perClient: 30 }, now),
});

/** 상한에 걸린 상대면 429 로 답하고 true */
export function throttled(ctx: Ctx, limit: FailureLimit, short = false): boolean {
  if (!limit.blocked(clientKey(ctx.req), short)) return false;
  sendJson(ctx.res, 429, { error: 'too_many_attempts' });
  return true;
}

export interface Deps {
  store: Store;
  oauth: OauthConfig;
  rp: RelyingParty;
  fetcher: typeof fetch;
  tickets: Tickets;
}

export interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  body: Record<string, unknown>;
  /** 경로의 `:id` 자리 */
  param: string;
}

export interface Route {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** `:id` 한 칸까지 */
  path: string;
  handle: (ctx: Ctx) => void | Promise<void>;
}

export const device = (ctx: Ctx): string => deviceLabel(ctx.req.headers['user-agent']);

export const currentSession = (deps: Deps, ctx: Ctx): LiveSession | null => deps.store.sessions.resolve(readCookie(ctx.req, SESSION_COOKIE));

/** 로그인한 사람만 들어오는 라우트 */
export function signedIn(deps: Deps, handle: (ctx: Ctx, account: Account, session: LiveSession) => void | Promise<void>): Route['handle'] {
  return (ctx) => {
    const session = currentSession(deps, ctx);
    const account = session && deps.store.accounts.byId(session.accountId);
    if (!session || !account) return sendJson(ctx.res, 401, { error: 'not_signed_in' });
    return handle(ctx, account, session);
  };
}

/** 세션을 만들고 쿠키를 심음. 기록까지 거래 하나 */
export function startSession(deps: Deps, ctx: Ctx, accountId: string, kind: EventKind, detail?: string): void {
  const label = device(ctx);
  const session = deps.store.db.tx(() => {
    const created = deps.store.sessions.create(accountId, label);
    deps.store.events.note(accountId, kind, { device: label, detail });
    return created;
  });
  setCookie(ctx.res, SESSION_COOKIE, session.token, Math.floor((session.expiresAt - deps.store.now()) / 1000), 'None');
}

export const clearSession = (ctx: Ctx): void => setCookie(ctx.res, SESSION_COOKIE, '', 0, 'None');

/** 화면에 내보내는 계정. 안쪽 id 와 디스코드 주소 (id 가 박혀 있음) 는 안 나감. 그림은 봇의 대신 받기 주소 */
export function publicAccount(account: Account) {
  return {
    handle: account.handle,
    displayName: account.displayName,
    avatarPath: account.avatarUrl ? `/kl/u/${encodeURIComponent(account.handle)}/avatar` : null,
    joinedAt: account.createdAt,
  };
}
