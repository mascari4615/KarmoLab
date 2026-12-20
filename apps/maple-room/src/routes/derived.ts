/**
 * 파생 묶음 API. 기록에서 계산만 하고 저장 안 함 (src/derive/bundle.ts).
 * - GET /api/rooms/:code/derived  보기 링크로 읽기 가능. 숨긴 멤버 제외, 멤버 id 만 (ocid 없음)
 * - GET /api/demo/derived         모의 방. ?v=day1|day2|empty 는 routes/demo.ts demoSource 변형 (시즌 시작일도 거기서)
 * - 장비 소식 (collect/equipment.ts 가 멤버에 쌓은 news) 을 소식 피드에 섞음. 모의 방은 demo-equipment.json
 * - 게임: 방의 game 이 메이플이 아니면 어댑터로 게임 프로필 (derive/profile.ts) 을 만들어 묶음에 넘김 (부호 있는 증가, 레벨 말 없음, label 글자). 메이플은 프로필 없음 = 이전과 같은 출력
 * - 계산은 요청 때. 방 갱신 시각 + 멤버 마지막 점이 같으면 메모리 캐시 재사용
 * - app.ts 목록에서 roomsRoute 보다 앞에 둠 (roomsRoute 가 /api/rooms/* 전체를 맡아서)
 */
import { scopeKey, viewOf } from '../room-view.ts';
import type { MapleRoomStore, Room } from '../store.ts';
import { isValidRoomCode, withPublicIds } from '../store.ts';
import { send, type Route } from '../http.ts';
import { bundleKey, deriveBundle, type BundleOptions } from '../derive/bundle.ts';
import { equipNewsInputs } from '../collect/equipment.ts';
import { snapshotCount, withSnapshots } from '../collect/snapshot.ts';
import { demoSource } from './demo.ts';
import { accountKey } from '../collect/weekly.ts';
import { seasonOf, settingsKey, type Season } from '../room-settings.ts';
import { clipRoom, computeSeason, periodJson, periodKey, periodOf, recordSpan, seasonBadge } from '../period.ts';
import { PeriodCache } from '../period-cache.ts';

import { demoPrefs } from './demo.ts';
import { spectatorIds } from '../derive/member-prefs.ts';
import { buildProfile, type GameProfile } from '../derive/profile.ts';

/** 방의 게임 프로필. 메이플 (기본) 이나 어댑터를 못 받는 준비 중 게임은 undefined = 메이플로 읽음 */
export function roomProfile(store: Pick<MapleRoomStore, 'adapter'>, room: Pick<Room, 'game'>): GameProfile | undefined {
  const game = room.game ?? 'maple';
  if (game === 'maple') return undefined;
  try {
    return buildProfile(game, store.adapter(game));
  } catch {
    return undefined;
  }
}

/** 전체 모의 방 시즌 시작일 = 모의 기록 첫 날 (변형은 demoSource 의 seasonStart) */
export const DEMO_SEASON_START = '2026-10-19';
/** 캐시 방 수 상한 (방 20개 + 모의 방) */

export function derivedRoute(store: MapleRoomStore, demoPath: string): Route {
  // 방 기본과 보는 사람 기간을 따로 담음 (src/period-cache.ts, 점검 7차 하6)
  const cache = new PeriodCache<unknown>();

  /**
   * 기간 (src/period.ts): 방 기본은 방 시즌, ?from&to 는 보는 사람 기간 (시즌 자리에). 기간 끝 뒤 기록은 잘라서 계산.
   * 머리 배지는 늘 방 시즌. 캐시는 방 x 기간마다 (src/period-cache.ts)
   */
  function compute(id: string, room: Room, season: Season, query: URLSearchParams, equip: BundleOptions['equip'], challenges?: BundleOptions['challenges'], spectators?: BundleOptions['spectators']): unknown {
    const period = periodOf(room, query, season);
    const use = computeSeason(period, season);
    const cacheId = id + periodKey(period);
    // 장비 소식은 성장 기록과 따로 쌓여서 캐시 키에 소식 수를 더함
    const key = bundleKey(room) + '|eq' + (equip?.length ?? 0) + '|sn' + snapshotCount(room.members) + '|run' + (room.lastRun?.at ?? 0) + '|ac' + accountKey(room.members) + settingsKey(room);
    const hit = cache.get(cacheId, key, period);
    if (hit !== undefined) return hit;
    const opts: BundleOptions = { seasonStart: use.start, seasonEnd: use.end, equip, badge: seasonBadge(season, recordSpan(room.members).last), period: periodJson(period), challenges, spectators, profile: roomProfile(store, room) };
    // 멤버 id 는 방 응답과 같은 공개 id (ocid 앞자리 아님)
    // 심볼, 헥사 스냅샷을 그날 점에 붙여 육각형, 소식, 칭호가 읽게 (collect/snapshot.ts)
    // 계산은 기간으로, 응답의 seasonStart, seasonEnd 는 방 시즌 (보는 사람 기간은 period 필드)
    const body = { ...(deriveBundle(clipRoom(withPublicIds({ ...room, members: withSnapshots(room.members) }), period), opts) as object), seasonStart: season.start, seasonEnd: season.end };
    cache.set(cacheId, key, period, body);
    return body;
  }

  return (req, res, url, parts) => {
    const demo = parts.length === 3 && parts[0] === 'api' && parts[1] === 'demo' && parts[2] === 'derived';
    const real = parts.length === 4 && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'derived';
    if (!demo && !real) return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    if (demo) {
      const src = demoSource(demoPath, url.searchParams.get('v'));
      const picks = demoPrefs(demoPath, src.from);
      send(res, 200, compute('demo' + src.variant, src.room, { start: src.seasonStart, end: null }, url.searchParams, equipNewsInputs(src.room.members), picks.challenges, [...spectatorIds(picks.prefs)]));
      return true;
    }
    const code = parts[2];
    const room = isValidRoomCode(code) ? viewOf(store, code, url.searchParams.get('game')) : null;
    if (!room) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    // 장비 소식의 멤버 id 도 묶음과 같은 공개 id (저장 id 는 ocid 앞자리라 이름표와 안 맞아 소식이 전부 빠졌음)
    send(res, 200, compute(scopeKey(code, room.game!), room, seasonOf(room), url.searchParams, equipNewsInputs(withPublicIds(room).members), room.settings?.challenges, [...spectatorIds(room.settings?.prefs)]));
    return true;
  };
}
