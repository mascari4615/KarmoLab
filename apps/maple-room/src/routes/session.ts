/**
 * 로그인 API. 화면이 계정 서버에서 받은 일회용 표를 여기로 건네면, 서버끼리 확인하고 우리 쿠키를 만듦.
 * - GET  /api/session                    -> { account: { handle, displayName, admin } | null }
 * - POST /api/session         { ticket } -> 확인 뒤 Set-Cookie. 401 bad_ticket, 502 account_unavailable (못 물으면 닫힌 쪽)
 * - POST /api/session/logout             -> 쿠키 삭제 (계정 서버의 로그인은 그대로)
 * 쓰기는 JSON Content-Type 필수 (다른 출처는 프리플라이트에서 막힘)
 */
import { isJsonRequest, readJson, send, type Route } from '../http.ts';
import { DEFAULT_ACCOUNT_URL, type SessionAccount, type Sessions } from '../session.ts';

/** 계정 서버가 느릴 때 요청을 붙잡는 상한 */
const VERIFY_TIMEOUT_MS = 5000;
const AUDIENCE = 'karmogg';

async function verifyTicket(accountUrl: string, ticket: string): Promise<SessionAccount | 'bad' | 'down'> {
  try {
    const res = await fetch(`${accountUrl}/kl/auth/ticket/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket, aud: AUDIENCE }),
      redirect: 'error',
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    if (res.status === 401) return 'bad';
    if (!res.ok) return 'down';
    const a = (await res.json()) as Partial<SessionAccount>;
    if (typeof a.accountId !== 'string' || !a.accountId || typeof a.handle !== 'string' || typeof a.displayName !== 'string') return 'down';
    return { accountId: a.accountId, handle: a.handle, displayName: a.displayName, admin: a.admin === true };
  } catch {
    return 'down';
  }
}

export function sessionRoute(sessions: Sessions, options: { accountUrl?: string } = {}): Route {
  const accountUrl = (options.accountUrl ?? DEFAULT_ACCOUNT_URL).replace(/\/+$/, '');
  return async (req, res, _url, parts) => {
    if (parts[0] !== 'api' || parts[1] !== 'session' || parts.length > 3 || (parts.length === 3 && parts[2] !== 'logout')) return false;
    const method = req.method ?? 'GET';
    if (parts.length === 2 && method === 'GET') {
      const viewer = sessions.viewer(req);
      send(res, 200, { account: viewer ? { handle: viewer.handle, displayName: viewer.displayName, admin: viewer.admin } : null });
      return true;
    }
    if (method !== 'POST') {
      send(res, 405, { error: 'method' });
      return true;
    }
    if (!isJsonRequest(req)) {
      send(res, 415, { error: 'content_type' }, { Connection: 'close' });
      return true;
    }
    const body = await readJson(req);
    if (parts.length === 3) {
      send(res, 200, { ok: true }, { 'Set-Cookie': sessions.clear() });
      return true;
    }
    if (typeof body.ticket !== 'string' || !body.ticket || body.ticket.length > 200) {
      send(res, 400, { error: 'bad_request' });
      return true;
    }
    const account = await verifyTicket(accountUrl, body.ticket);
    if (account === 'bad') send(res, 401, { error: 'bad_ticket' });
    else if (account === 'down') {
      console.warn('[maple-room] 로그인 확인 실패: 계정 서버 응답 없음');
      send(res, 502, { error: 'account_unavailable' });
    } else send(res, 200, { ok: true }, { 'Set-Cookie': sessions.issue(account) });
    return true;
  };
}
