/**
 * 로그인 API. 화면이 계정 서버에서 받은 일회용 표를 여기로 건네면, 서버끼리 확인하고 우리 세션을 만듦 (session.ts).
 * - GET  /api/session                    -> { account: { handle, displayName, admin } | null, available }
 *   available = false 면 지금은 로그인 불가 (열쇠 없음, 계정 서버 응답 없음)
 * - POST /api/session         { ticket } -> 확인 뒤 Set-Cookie. 401 bad_ticket, 503 account_unavailable (못 물으면 닫힌 쪽)
 * - POST /api/session/logout             -> 우리 세션 삭제와 쿠키 삭제 (계정 서버의 로그인은 그대로)
 * 쓰기는 JSON Content-Type 필수 (다른 출처는 프리플라이트에서 막힘)
 */
import { isJsonRequest, readJson, send, type Route } from '../http.ts';
import type { Sessions } from '../session.ts';

export function sessionRoute(sessions: Sessions): Route {
  return async (req, res, _url, parts) => {
    if (parts[0] !== 'api' || parts[1] !== 'session' || parts.length > 3 || (parts.length === 3 && parts[2] !== 'logout')) return false;
    const method = req.method ?? 'GET';
    if (parts.length === 2 && method === 'GET') {
      const viewer = sessions.viewer(req);
      send(res, 200, { account: viewer ? { handle: viewer.handle, displayName: viewer.displayName, admin: viewer.admin } : null, available: sessions.available });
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
      send(res, 200, { ok: true }, { 'Set-Cookie': sessions.logout(req) });
      return true;
    }
    if (typeof body.ticket !== 'string' || !body.ticket || body.ticket.length > 200) {
      send(res, 400, { error: 'bad_request' });
      return true;
    }
    const result = await sessions.login(body.ticket, req);
    if (result === 'bad') send(res, 401, { error: 'bad_ticket' });
    else if (result === 'down') send(res, 503, { error: 'account_unavailable' });
    else send(res, 200, { ok: true }, { 'Set-Cookie': result.cookie });
    return true;
  };
}
