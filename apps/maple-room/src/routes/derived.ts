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
import type { GameId } from '../games/adapter.ts';
import { gameReason } from '../games/registry.ts';

/**
 * 방의 게임 프로필. 메이플 (기본) 은 프로필 없음 = 이전과 같은 출력.
 * - 다른 게임은 어댑터를 못 받으면 game_unavailable 을 던짐 (메이플로 읽으면 점수가 경험치로 해석되어 증가가 0 으로 납작해짐)
 * - 던진 오류는 unavailableOf 가 받아 응답으로 바꿈. 로그는 한 줄, 키 내용 없음
 */
export function roomProfile(store: Pick<MapleRoomStore, 'adapter'>, room: Pick<Room, 'game'>): GameProfile | undefined {
  const game = room.game ?? 'maple';
  if (game === 'maple') return undefined;
  try {
    return buildProfile(game, store.adapter(game));
  } catch {
    console.warn(`[maple-room] 게임 프로필 없음 (${game}): game_unavailable`);
    throw new Error('game_unavailable');
  }
}

/** roomProfile 이 던진 game_unavailable 이면 503 응답을 보내고 true (reason = 닫힌 이유, 모르면 no_key) */
export function sendIfUnavailable(res: Parameters<typeof send>[0], error: unknown, game: GameId | undefined): boolean {
  if (!(error instanceof Error) || error.message !== 'game_unavailable') return false;
  send(res, 503, { error: 'game_unavailable', reason: (game && gameReason(game)) || 'no_key' });
  return true;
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
    try {
      send(res, 200, compute(scopeKey(code, room.game!), room, seasonOf(room), url.searchParams, equipNewsInputs(withPublicIds(room).members), room.settings?.challenges, [...spectatorIds(room.settings?.prefs)]));
    } catch (error) {
      if (!sendIfUnavailable(res, error, room.game)) throw error;
    }
    return true;
  };
}
