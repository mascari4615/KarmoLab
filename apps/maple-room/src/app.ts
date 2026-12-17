/**
 * HTTP 요청 처리. 화면 (public/index.html) 과 API 를 한 주소에서.
 * - 같은 출처라 CORS 설정 없음
 * - 로그인 없음. 보기 = 방 코드 (10자 무작위), 편집 = 방 코드 + 편집 키 (32자)
 * - 편집 키는 X-Edit-Key 머리글로. 주소창에는 # 뒤에만 있어 서버 기록과 Referer 에 안 남음
 * - 검색 제외 = 모든 응답에 X-Robots-Tag noindex. 방 목록 API 없음
 * - 남용 방지 = 방별 갱신 간격, 방 수와 멤버 수 상한, 하루 넥슨 호출 예산, 본문 크기 상한
 *
 * API
 * - POST /api/rooms                               { name }          -> 방 + editKey (이때 한 번만)
 * - GET  /api/rooms/:code                                           -> 방. 6시간 지난 방은 자동 갱신 시작
 * - POST /api/rooms/:code/members                 { nickname }      -> 방 (편집 키)
 * - POST /api/rooms/:code/members/:id/hidden      { hidden }        -> 방 (편집 키). 기록은 남김
 * - POST /api/rooms/:code/refresh                                   -> 방 (편집 키)
 * - GET  /api/demo                                                  -> 모의 방 (fixtures/demo-room.json, 읽기 전용)
 *
 * 모의 방
 * - 넥슨 호출 없음, 저장소와 분리, 추가와 갱신 없음
 * - 화면 확인용. 실제 캐릭터는 기록이 짧아 그래프 판정 불가
 */
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidMemberId, isValidNickname, isValidRoomCode, type MapleRoomStore, type Room } from './store.ts';

const MAX_BODY_BYTES = 4096;
/** 기본 포트. 4620 은 런처 컴패니언 서버 몫이라 피함 */
export const DEFAULT_PORT = 4630;

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
};

const PAGE_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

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

function send(res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(text),
    ...extra,
  });
  res.end(text);
}

class BadBody extends Error {}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new BadBody('too_large');
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    throw new BadBody('bad_json');
  }
}

const upstreamError = (error: unknown) => (error instanceof Error && error.message === 'budget' ? { status: 503, error: 'budget' } : { status: 502, error: 'upstream' });

export function createHandler(store: MapleRoomStore, publicDir: string, demoPath: string) {
  const indexPath = path.join(publicDir, 'index.html');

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

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const url = new URL(req.url ?? '/', 'http://local');
      // 경로 조각은 디코드 뒤 각 검증기가 형식 확인. 깨진 인코딩은 빈 조각으로 거절
      const parts = url.pathname.split('/').filter(Boolean).map((p) => {
        try {
          return decodeURIComponent(p);
        } catch {
          return '';
        }
      });
      if (parts[0] === 'api' && parts[1] === 'rooms') return await api(req, res, parts.slice(1));
      if (url.pathname === '/api/demo') {
        if (req.method !== 'GET') return send(res, 405, { error: 'method' });
        // 모의 방은 고정 파일. 저장소 상태와 안 섞이게 demo 표식, 편집 불가
        const room = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
        return send(res, 200, { ...room, busy: false, canEdit: false, demo: true });
      }
      if (url.pathname === '/robots.txt') {
        res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('User-agent: *\nDisallow: /\n');
        return;
      }
      if (url.pathname === '/' || url.pathname === '/index.html') {
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method' });
        const html = fs.readFileSync(indexPath);
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': PAGE_CSP,
          'Cache-Control': 'no-cache',
          'Content-Length': html.length,
        });
        res.end(req.method === 'HEAD' ? undefined : html);
        return;
      }
      return send(res, 404, { error: 'not_found' });
    } catch (error) {
      if (error instanceof BadBody) return send(res, error.message === 'too_large' ? 413 : 400, { error: 'bad_request' });
      console.error('[maple-room] 요청 처리 실패:', error);
      if (!res.headersSent) send(res, 500, { error: 'server' });
      else res.end();
    }
  };
}
