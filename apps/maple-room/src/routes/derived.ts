/**
 * 파생 묶음 API. 기록에서 계산만 하고 저장 안 함 (src/derive/bundle.ts).
 * - GET /api/rooms/:code/derived  보기 링크로 읽기 가능. 숨긴 멤버 제외, 멤버 id 만 (ocid 없음)
 * - GET /api/demo/derived         모의 방. 시즌 시작일은 모의 기록보다 앞 (가상 출발점 판정용)
 * - 계산은 요청 때. 방 갱신 시각 + 멤버 마지막 점이 같으면 메모리 캐시 재사용
 * - app.ts 목록에서 roomsRoute 보다 앞에 둠 (roomsRoute 가 /api/rooms/* 전체를 맡아서)
 */
import fs from 'node:fs';
import type { MapleRoomStore, Room } from '../store.ts';
import { isValidRoomCode, withPublicIds } from '../store.ts';
import { send, type Route } from '../http.ts';
import { bundleKey, deriveBundle, type BundleOptions } from '../derive/bundle.ts';

/** 모의 방 시즌 시작일 (모의 기록 2026-10-19 ~ 12-17 보다 앞) */
export const DEMO_SEASON_START = '2026-10-01';
/** 캐시 방 수 상한 (방 20개 + 모의 방) */
const CACHE_MAX = 32;

export function derivedRoute(store: MapleRoomStore, demoPath: string): Route {
  const cache = new Map<string, { key: string; body: unknown }>();

  function compute(id: string, room: Room, opts: BundleOptions): unknown {
    const key = bundleKey(room);
    const hit = cache.get(id);
    if (hit && hit.key === key) return hit.body;
    // 멤버 id 는 방 응답과 같은 공개 id (ocid 앞자리 아님)
    const body = deriveBundle(withPublicIds(room), opts);
    cache.delete(id);
    cache.set(id, { key, body });
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
    return body;
  }

  return (req, res, _url, parts) => {
    const demo = parts.length === 3 && parts[0] === 'api' && parts[1] === 'demo' && parts[2] === 'derived';
    const real = parts.length === 4 && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'derived';
    if (!demo && !real) return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    if (demo) {
      const room = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
      send(res, 200, compute('demo', room, { seasonStart: DEMO_SEASON_START }));
      return true;
    }
    const code = parts[2];
    const room = isValidRoomCode(code) ? store.getRoom(code) : null;
    if (!room) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    send(res, 200, compute(code, room, {}));
    return true;
  };
}
