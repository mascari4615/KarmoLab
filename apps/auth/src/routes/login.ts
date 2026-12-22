// 로그인하는 길: 디스코드, 복구 코드, 다른 기기 코드, 패스키. 그리고 로그아웃
import crypto from 'node:crypto';
import { authorizeUrl, fetchDiscordUser } from '../discord.ts';
import { isDesktopReturn, safeReturnUrl, withQuery } from '../http/origins.ts';
import { readCookie, setCookie } from '../http/request.ts';
import { redirect, sendJson } from '../http/respond.ts';
import { bufToB64url, CHALLENGE_TTL_MS, verifyAssertion } from '../passkey.ts';
import { TtlMap } from '../ttl-map.ts';
import { clientKey } from '../attempt-limit.ts';
import { isShortCode } from '../store/codes.ts';
import { clearSession, currentSession, device, publicAccount, startSession, throttled, type Ctx, type Deps, type Limits, type Route } from './context.ts';

const LOGIN_STATE_TTL_MS = 10 * 60 * 1000;
/** 로그인을 시작한 브라우저인지 확인하는 쿠키. 남이 만든 callback 링크로 남의 계정에 들여보내지 못하게 함 */
const stateCookie = (state: string) => `__Host-karmo_oauth_${state}`;
const EXPIRED_PAGE = '<!doctype html><meta charset="utf-8"><h1>로그인 요청이 만료됐어요</h1><p>처음부터 다시 눌러 주세요.</p>';

export function loginRoutes(deps: Deps, limits: Limits): Route[] {
  const { store, oauth, rp } = deps;
  const states = new TtlMap<string>(LOGIN_STATE_TTL_MS, store.now);
  const challenges = new TtlMap<string>(CHALLENGE_TTL_MS, store.now);

  function start(ctx: Ctx): void {
    const returnUrl = safeReturnUrl(ctx.url.searchParams.get('return'));
    // 눌렀는데 아무 일도 안 남을 피함
    if (!oauth.ready) return redirect(ctx.res, withQuery(returnUrl, { kl_login: 'unconfigured' }));
    const state = crypto.randomBytes(16).toString('base64url');
    states.set(state, returnUrl);
    setCookie(ctx.res, stateCookie(state), '1', LOGIN_STATE_TTL_MS / 1000, 'Lax');
    redirect(ctx.res, authorizeUrl(oauth, state));
  }

  async function callback(ctx: Ctx): Promise<void> {
    const state = ctx.url.searchParams.get('state') ?? '';
    const mine = /^[A-Za-z0-9_-]+$/.test(state) && readCookie(ctx.req, stateCookie(state)) === '1';
    const returnUrl = mine ? states.take(state) : null;
    if (!returnUrl) {
      ctx.res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      ctx.res.end(EXPIRED_PAGE);
      return;
    }
    setCookie(ctx.res, stateCookie(state), '', 0, 'Lax');
    const fail = () => redirect(ctx.res, withQuery(returnUrl, { kl_login: 'failed' }));
    const code = ctx.url.searchParams.get('code');
    if (!code || !oauth.ready) return fail();
    try {
      const user = await fetchDiscordUser(oauth, code, deps.fetcher);
      if (!user) return fail();
      const account = store.accounts.upsertFromDiscord(user);
      startSession(deps, ctx, account.id, 'login', '디스코드');
      // 데스크톱 앱은 브라우저의 쿠키를 못 받음. 연결 코드를 실어 보내면 앱이 /auth/link 로 세션을 받음
      const extra: Record<string, string> = isDesktopReturn(new URL(returnUrl)) ? { code: store.codes.issueDesktopLink(account.id) } : {};
      redirect(ctx.res, withQuery(returnUrl, { kl_login: 'ok', ...extra }));
    } catch (error) {
      console.error('[auth] 로그인 처리 중 오류:', error);
      fail();
    }
  }

  function logout(ctx: Ctx): void {
    const session = currentSession(deps, ctx);
    if (session) {
      store.db.tx(() => {
        store.events.note(session.accountId, 'logout', { device: device(ctx) });
        store.sessions.revoke(session.accountId, session.id);
      });
    }
    clearSession(ctx);
    sendJson(ctx.res, 200, { ok: true });
  }

  function recovery(ctx: Ctx): void {
    const short = isShortCode(ctx.body.code);
    if (throttled(ctx, limits.recovery, short)) return;
    const id = store.codes.consumeRecovery(ctx.body.code);
    const account = id ? store.accounts.byId(id) : null;
    // 없는 코드인지 쓴 코드인지 안 알려 줌
    if (!account) {
      limits.recovery.fail(clientKey(ctx.req), short);
      return sendJson(ctx.res, 401, { error: 'bad_code' });
    }
    startSession(deps, ctx, account.id, 'recovery-used');
    sendJson(ctx.res, 200, { account: publicAccount(account), left: store.codes.recoveryLeft(account.id) });
  }

  function link(ctx: Ctx): void {
    const short = isShortCode(ctx.body.code);
    if (throttled(ctx, limits.link, short)) return;
    const id = store.codes.consumeLink(ctx.body.code);
    const account = id ? store.accounts.byId(id) : null;
    if (!account) {
      if (limits.link.fail(clientKey(ctx.req), short)) store.codes.dropTypedLinks();
      return sendJson(ctx.res, 401, { error: 'bad_code' });
    }
    startSession(deps, ctx, account.id, 'link-used');
    sendJson(ctx.res, 200, { account: publicAccount(account) });
  }

  function passkeyChallenge(ctx: Ctx): void {
    const key = crypto.randomUUID();
    const challenge = bufToB64url(crypto.randomBytes(32));
    challenges.set(key, challenge);
    sendJson(ctx.res, 200, { key, challenge, rpId: rp.id });
  }

  function passkeyLogin(ctx: Ctx): void {
    if (throttled(ctx, limits.passkey)) return;
    const { body } = ctx;
    const reject = () => {
      limits.passkey.fail(clientKey(ctx.req));
      sendJson(ctx.res, 401, { error: 'bad_passkey' });
    };
    const challenge = challenges.take(String(body.key ?? ''));
    if (!challenge) return sendJson(ctx.res, 400, { error: 'challenge_expired' });
    const found = store.passkeys.find(String(body.id ?? ''));
    const account = found ? store.accounts.byId(found.accountId) : null;
    if (!found || !account) return reject();
    let signCount: number;
    try {
      signCount = verifyAssertion(rp, {
        challenge,
        clientDataJSON: String(body.clientDataJSON ?? ''),
        authenticatorData: String(body.authenticatorData ?? ''),
        signature: String(body.signature ?? ''),
        passkey: found.passkey,
      });
    } catch (error) {
      console.warn('[auth] 패스키 로그인 실패:', error instanceof Error ? error.message : error);
      return reject();
    }
    store.passkeys.noteUse(found.passkey.id, signCount);
    startSession(deps, ctx, account.id, 'login', '패스키');
    sendJson(ctx.res, 200, { account: publicAccount(account) });
  }

  return [
    { method: 'GET', path: '/auth/discord', handle: start },
    { method: 'GET', path: '/auth/discord/callback', handle: callback },
    { method: 'POST', path: '/auth/logout', handle: logout },
    { method: 'POST', path: '/auth/recovery', handle: recovery },
    { method: 'POST', path: '/auth/link', handle: link },
    { method: 'POST', path: '/auth/passkey/challenge', handle: passkeyChallenge },
    { method: 'POST', path: '/auth/passkey', handle: passkeyLogin },
  ];
}
