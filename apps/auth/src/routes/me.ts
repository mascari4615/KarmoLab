// 내 계정 (로그인 필요): 이름, 삭제, 합치기, 복구 코드, 연결 코드, 로그인 목록, 보안 기록, 패스키
import crypto from 'node:crypto';
import { clientKey } from '../attempt-limit.ts';
import { sendJson } from '../http/respond.ts';
import { bufToB64url, CHALLENGE_TTL_MS, verifyRegistration } from '../passkey.ts';
import { DISPLAY_NAME_MAX } from '../store/accounts.ts';
import { isShortCode } from '../store/codes.ts';
import { TtlMap } from '../ttl-map.ts';
import { clearSession, currentSession, device, publicAccount, signedIn, throttled, type Deps, type Limits, type Route } from './context.ts';

export function meRoutes(deps: Deps, limits: Limits): Route[] {
  const { store, rp } = deps;
  const challenges = new TtlMap<string>(CHALLENGE_TTL_MS, store.now);
  const mine = (handle: Parameters<typeof signedIn>[1]) => signedIn(deps, handle);

  return [
    {
      method: 'GET',
      path: '/me',
      // 로그인 안 했으면 200 에 account: null
      handle: (ctx) => {
        const session = currentSession(deps, ctx);
        const account = session && store.accounts.byId(session.accountId);
        if (!account) return sendJson(ctx.res, 200, { account: null });
        const profileUrl = `https://blog.mascari4615.com/u/?h=${encodeURIComponent(account.handle)}`;
        sendJson(ctx.res, 200, { account: { ...publicAccount(account), profileUrl } });
      },
    },
    {
      method: 'PATCH',
      path: '/me',
      handle: mine((ctx, account) => {
        const updated = store.db.tx(() => {
          const next = store.accounts.setDisplayName(account.id, ctx.body.displayName);
          if (next) store.events.note(account.id, 'name-changed', { detail: `${account.displayName} → ${next.displayName}` });
          return next;
        });
        if (!updated) return sendJson(ctx.res, 400, { error: 'bad_name', maxLength: DISPLAY_NAME_MAX });
        sendJson(ctx.res, 200, { account: publicAccount(updated) });
      }),
    },
    {
      method: 'DELETE',
      path: '/me',
      handle: mine((ctx, account) => {
        store.lifecycle.delete(account.id);
        clearSession(ctx);
        sendJson(ctx.res, 200, { ok: true });
      }),
    },
    {
      method: 'POST',
      path: '/me/merge',
      // 지금 로그인한 계정이 받는 쪽. 합칠 계정은 그 계정의 복구 코드로 증명
      handle: mine((ctx, account) => {
        const short = isShortCode(ctx.body.code);
        if (throttled(ctx, limits.recovery, short)) return;
        const otherId = store.codes.consumeRecovery(ctx.body.code);
        const other = otherId ? store.accounts.byId(otherId) : null;
        if (!other) {
          limits.recovery.fail(clientKey(ctx.req), short);
          return sendJson(ctx.res, 401, { error: 'bad_code' });
        }
        if (other.id === account.id) return sendJson(ctx.res, 400, { error: 'same_account' });
        const merged = store.lifecycle.merge(account.id, other.id);
        if (!merged) return sendJson(ctx.res, 400, { error: 'cannot_merge' });
        sendJson(ctx.res, 200, { account: publicAccount(merged), mergedHandle: other.handle });
      }),
    },
    {
      method: 'GET',
      path: '/me/recovery-codes',
      handle: mine((ctx, account) => sendJson(ctx.res, 200, { left: store.codes.recoveryLeft(account.id) })),
    },
    {
      method: 'POST',
      path: '/me/recovery-codes',
      handle: mine((ctx, account) => {
        const codes = store.db.tx(() => {
          store.events.note(account.id, 'recovery-issued', { device: device(ctx) });
          return store.codes.issueRecovery(account.id);
        });
        sendJson(ctx.res, 200, { codes, note: '지금 한 번만 보입니다. 안전한 곳에 옮겨 적어 두세요.' });
      }),
    },
    {
      method: 'POST',
      path: '/me/link-code',
      handle: mine((ctx, account) => sendJson(ctx.res, 200, store.codes.issueLink(account.id))),
    },
    {
      method: 'GET',
      path: '/me/sessions',
      handle: mine((ctx, account, session) => sendJson(ctx.res, 200, { sessions: store.sessions.list(account.id, session.id) })),
    },
    {
      method: 'POST',
      path: '/me/sessions/revoke-others',
      handle: mine((ctx, account, session) => {
        const revoked = store.db.tx(() => {
          const count = store.sessions.revokeOthers(account.id, session.id);
          if (count) store.events.note(account.id, 'sessions-revoked', { device: device(ctx), detail: `다른 곳 ${count}` });
          return count;
        });
        sendJson(ctx.res, 200, { revoked });
      }),
    },
    {
      method: 'POST',
      path: '/me/sessions/:id/revoke',
      handle: mine((ctx, account) => {
        const revoked = store.sessions.revoke(account.id, ctx.param);
        if (revoked) store.events.note(account.id, 'sessions-revoked', { detail: '한 곳' });
        sendJson(ctx.res, 200, { revoked });
      }),
    },
    {
      method: 'GET',
      path: '/me/security',
      handle: mine((ctx, account) => sendJson(ctx.res, 200, { events: store.events.of(account.id) })),
    },
    {
      method: 'GET',
      path: '/me/passkeys',
      handle: mine((ctx, account) => sendJson(ctx.res, 200, { passkeys: store.passkeys.list(account.id) })),
    },
    {
      method: 'POST',
      path: '/me/passkeys/challenge',
      handle: mine((ctx, account) => {
        const challenge = bufToB64url(crypto.randomBytes(32));
        challenges.set(account.id, challenge);
        sendJson(ctx.res, 200, {
          challenge,
          rp: { id: rp.id, name: rp.name },
          user: { id: bufToB64url(Buffer.from(account.id)), name: account.handle, displayName: account.displayName },
          exclude: store.passkeys.list(account.id).map((key) => key.id),
        });
      }),
    },
    {
      method: 'POST',
      path: '/me/passkeys',
      handle: mine((ctx, account) => {
        const challenge = challenges.take(account.id);
        if (!challenge) return sendJson(ctx.res, 400, { error: 'challenge_expired' });
        let passkey;
        try {
          passkey = verifyRegistration(rp, {
            challenge,
            clientDataJSON: String(ctx.body.clientDataJSON ?? ''),
            attestationObject: String(ctx.body.attestationObject ?? ''),
            label: String(ctx.body.label ?? device(ctx)),
          });
        } catch (error) {
          console.warn('[auth] 패스키 등록 실패:', error instanceof Error ? error.message : error);
          return sendJson(ctx.res, 400, { error: 'bad_passkey' });
        }
        if (!store.passkeys.add(account.id, passkey)) return sendJson(ctx.res, 409, { error: 'already_registered' });
        store.events.note(account.id, 'login', { device: passkey.label, detail: '패스키 등록' });
        sendJson(ctx.res, 200, { passkeys: store.passkeys.list(account.id) });
      }),
    },
    {
      method: 'DELETE',
      path: '/me/passkeys/:id',
      handle: mine((ctx, account) => {
        const removed = store.db.tx(() => {
          const label = store.passkeys.of(account.id).find((key) => key.id === ctx.param)?.label;
          const done = store.passkeys.remove(account.id, ctx.param);
          if (done) store.events.note(account.id, 'passkey-removed', { device: device(ctx), detail: label });
          return done;
        });
        sendJson(ctx.res, 200, { removed, passkeys: store.passkeys.list(account.id) });
      }),
    },
  ];
}
