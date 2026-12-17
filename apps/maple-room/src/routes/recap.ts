/**
 * 결산 카드 API. 기록에서 계산만 하고 저장 안 함 (src/derive/recap.ts).
 * - GET /api/rooms/:code/recap?kind=week|lastWeek|season  보기 링크로 읽기, 숨긴 멤버 제외, 멤버 id 만
 * - GET /api/demo/recap?kind=...                          모의 방
 * - app.ts 목록에서 roomsRoute 보다 앞
 */
import fs from 'node:fs';
import { isValidRoomCode, type MapleRoomStore, type Room } from '../store.ts';
import { send, type Route } from '../http.ts';
import { jsonSafe, SEASON_START } from '../derive/bundle.ts';
import { recap, RECAP_KINDS, type RecapKind } from '../derive/recap.ts';
import { DEMO_SEASON_START } from './derived.ts';
import { derivedRoomOf } from './votes.ts';

export function recapRoute(store: MapleRoomStore, demoPath: string): Route {
  return (req, res, url, parts) => {
    const demo = parts.length === 3 && parts[0] === 'api' && parts[1] === 'demo' && parts[2] === 'recap';
    const real = parts.length === 4 && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'recap';
    if (!demo && !real) return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    const kind = (url.searchParams.get('kind') ?? 'week') as RecapKind;
    if (!RECAP_KINDS.includes(kind)) {
      send(res, 400, { error: 'bad_request' });
      return true;
    }
    const room = demo ? (JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room) : isValidRoomCode(parts[2]) ? store.getRoom(parts[2]) : null;
    if (!room) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    const seasonStart = demo ? DEMO_SEASON_START : SEASON_START;
    send(res, 200, jsonSafe({ name: room.name, ...recap(derivedRoomOf(room, seasonStart), kind, seasonStart) }));
    return true;
  };
}
