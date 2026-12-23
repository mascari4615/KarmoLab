/**
 * 로그인 계정에 연결된 방 (src/editors.ts). 첫 화면의 「내 방」.
 * - GET  /api/my-rooms            -> { rooms: [{ code, name }] } 최근에 연 순. 로그아웃이면 빈 목록
 * - POST /api/my-rooms { forget } -> { ok } 연결 끊기 (방과 편집 링크는 그대로)
 */
import { accountOf } from '../editors.ts';
import { readJson, send, type Route } from '../http.ts';
import { isValidRoomCode, type MapleRoomStore } from '../store.ts';

export function myRoomsRoute(store: MapleRoomStore): Route {
  return async (req, res, _url, parts) => {
    if (parts[0] !== 'api' || parts[1] !== 'my-rooms' || parts.length > 2) return false;
    const account = accountOf(req);
    if (req.method === 'GET') send(res, 200, { rooms: account ? store.roomsOf(account).map((r) => ({ code: r.code, name: r.name })) : [] });
    else if (req.method === 'POST') {
      const { forget } = await readJson(req);
      if (!account) send(res, 401, { error: 'needs_login' });
      else if (!isValidRoomCode(forget)) send(res, 400, { error: 'bad_request' });
      else {
        store.dropEditor(forget, account);
        send(res, 200, { ok: true });
      }
    } else send(res, 405, { error: 'method' });
    return true;
  };
}
