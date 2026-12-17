/**
 * 방 API. 로그인 없음, 보기 = 방 코드 (10자 무작위), 편집 = 방 코드 + 편집 키 (32자).
 * - 편집 키는 X-Edit-Key 머리글로. 주소창에는 # 뒤에만 있어 서버 기록과 Referer 에 안 남음
 * - 방 목록 API 없음 (검색 제외 정책)
 *
 * - POST /api/rooms                               { name }          -> 방 + editKey (이때 한 번만)
 * - GET  /api/rooms/:code                                           -> 방. 6시간 지난 방은 자동 갱신 시작
 * - POST /api/rooms/:code/members                 { nickname }      -> 방 (편집 키)
 * - POST /api/rooms/:code/members/:id/hidden      { hidden }        -> 방 (편집 키). 기록은 남김
 * - POST /api/rooms/:code/refresh                                   -> 방 (편집 키)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidMemberId, isValidNickname, isValidRoomCode, type MapleRoomStore, type Room } from '../store.ts';
import { readJson, send, type Route } from '../http.ts';

/** 보기 링크에는 숨긴 멤버 제외. 편집 키 해시는 어디에도 안 나감 */
function view(room: Room, store: MapleRoomStore, canEdit: boolean) {
  return {
    code: room.code,
    name: room.name,
    refreshedAt: room.refreshedAt,
    busy: store.isBusy(room.code),
    canEdit,
    members: canEdit ? room.members : room.members.filter((m) => !m.hidden),
  };
}

const upstreamError = (error: unknown) => (error instanceof Error && error.message === 'budget' ? { status: 503, error: 'budget' } : { status: 502, error: 'upstream' });

export function roomsRoute(store: MapleRoomStore): Route {
  async function api(req: IncomingMessage, res: ServerResponse, parts: string[]): Promise<void> {
    const method = req.method ?? 'GET';
    // /api/rooms
    if (parts.length === 1) {
      if (method !== 'POST') return send(res, 405, { error: 'method' });
      const body = await readJson(req);
      const created = store.createRoom(body.name);
      if (created === 'full') return send(res, 429, { error: 'rooms_full' });
      return send(res, 200, { ...view(created.room, store, true), editKey: created.editKey });
    }
    const code = parts[1];
    if (!isValidRoomCode(code)) return send(res, parts.length === 2 ? 404 : 400, { error: parts.length === 2 ? 'no_room' : 'bad_request' });
    const canEdit = store.canEdit(code, req.headers['x-edit-key']);
    // /api/rooms/:code
    if (parts.length === 2) {
      if (method !== 'GET') return send(res, 405, { error: 'method' });
      if (!store.getRoom(code)) return send(res, 404, { error: 'no_room' });
      store.autoRefreshIfStale(code);
      return send(res, 200, view(store.getRoom(code)!, store, canEdit));
    }
    if (method !== 'POST') return send(res, 405, { error: 'method' });
    const body = await readJson(req);
    if (!store.getRoom(code)) return send(res, 404, { error: 'no_room' });
    if (!canEdit) return send(res, 403, { error: 'forbidden' });
    if (parts.length === 3 && parts[2] === 'members') {
      if (!isValidNickname(body.nickname)) return send(res, 400, { error: 'bad_request' });
      if (!store.hasKey) return send(res, 503, { error: 'no_key' });
      try {
        const result = await store.addMember(code, body.nickname);
        if (!result.ok) return send(res, result.error === 'not_found' ? 404 : 409, { error: result.error });
      } catch (error) {
        console.error('[maple-room] 멤버 추가 실패:', error);
        const failure = upstreamError(error);
        return send(res, failure.status, { error: failure.error });
      }
      return send(res, 200, view(store.getRoom(code)!, store, true));
    }
    if (parts.length === 5 && parts[2] === 'members' && parts[4] === 'hidden') {
      if (!isValidMemberId(parts[3]) || typeof body.hidden !== 'boolean') return send(res, 400, { error: 'bad_request' });
      const result = store.setHidden(code, parts[3], body.hidden);
      if (result !== 'ok') return send(res, result === 'full' ? 409 : 404, { error: result });
      return send(res, 200, view(store.getRoom(code)!, store, true));
    }
    if (parts.length === 3 && parts[2] === 'refresh') {
      if (!store.hasKey) return send(res, 503, { error: 'no_key' });
      const result = store.refresh(code);
      if (!result.ok) return send(res, 409, { error: result.error, retryMs: result.retryMs ?? 0 });
      return send(res, 200, view(store.getRoom(code)!, store, true));
    }
    return send(res, 404, { error: 'not_found' });
  }

  return async (req, res, _url, parts) => {
    if (parts[0] !== 'api' || parts[1] !== 'rooms') return false;
    await api(req, res, parts.slice(1));
    return true;
  };
}
