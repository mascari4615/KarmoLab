/**
 * 개인 기록 API (WP8b). 기록에서 계산만 하고 저장 안 함 (derive/streaks.ts, handicap.ts, then-now.ts).
 * - GET /api/rooms/:code/records  보기 링크로 읽기, 숨긴 멤버 제외, 멤버 id, 이름, 직업만 (ocid 없음)
 * - GET /api/demo/records         모의 방 (?v= 변형은 routes/demo.ts demoSource)
 * - 방 갱신 시각 + 멤버 마지막 점이 같으면 메모리 캐시 재사용 (bundleKey)
 * - app.ts 목록에서 roomsRoute 보다 앞
 */
import { scopeKey, viewOf } from '../room-view.ts';
import { isValidRoomCode, publicId, type MapleRoomStore, type Room } from '../store.ts';
import { send, type Route } from '../http.ts';
import { bundleKey, jsonSafe } from '../derive/bundle.ts';
import { seasonOf, settingsKey, type Season } from '../room-settings.ts';
import { clipRoom, computeSeason, periodJson, periodKey, periodOf } from '../period.ts';
import { PeriodCache } from '../period-cache.ts';
import { buildRoom, isSeasonCharacter } from '../derive/exp.ts';
import { ghost, grass, pairStreaks, restStreak, veteran } from '../derive/streaks.ts';
import { climb, handicapBoards } from '../derive/handicap.ts';
import { thenNowAll } from '../derive/then-now.ts';
import { snapshotCount, withSnapshots } from '../collect/snapshot.ts';
import { demoSource } from './demo.ts';

/** 단짝 연속 상위 몇 짝까지 내보낼지 */
const PAIRS_MAX = 10;

export function recordsBody(room: Pick<Room, 'name' | 'members'>, seasonStart: string, upTo?: string): unknown {
  // 심볼, 헥사 스냅샷을 그날 점에 붙임 (시즌 첫날 카드의 심볼, 헥사 줄)
  // 멤버 id 는 화면이 쓰는 공개 id (저장 id 는 ocid 앞 12자라 보기 링크에 내보내지 않음)
  const members = withSnapshots(room.members.filter((m) => !m.hidden)).map((m) => ({ id: publicId(m), name: m.name, cls: m.cls, created: m.created, series: m.series ?? [] }));
  const droom = buildRoom({ name: room.name, members }, { virtualStart: (m) => isSeasonCharacter(m, seasonStart), ...(upTo ? { today: upTo } : {}) });
  const today = droom.today;
  const per = <T>(f: (t: (typeof droom.tracks)[number]) => T) => Object.fromEntries(droom.tracks.map((t) => [t.id, f(t)]));
  return jsonSafe({
    name: droom.name,
    today,
    seasonStart,
    members: droom.tracks.map((t) => ({ id: t.id, name: t.name, cls: t.cls })),
    veteran: veteran(droom, today),
    streaks: per((t) => restStreak(t, today)),
    pairs: pairStreaks(droom, today)
      .filter((p) => p.streak > 0 || p.best > 0)
      .slice(0, PAIRS_MAX),
    handicap: handicapBoards(droom, seasonStart, today),
    climb: climb(droom, today),
    grass: per((t) => grass(t, today)),
    ghost: per((t) => ghost(t, today)),
    thenNow: thenNowAll(droom, seasonStart, today),
  });
}

export function recordsRoute(store: MapleRoomStore, demoPath: string): Route {
  // 방 기본과 보는 사람 기간을 따로 담음 (src/period-cache.ts, 점검 7차 하6)
  const cache = new PeriodCache<unknown>();

  function compute(id0: string, room: Room, season: Season, query: URLSearchParams | null): unknown {
    // 기간 (src/period.ts): 방 시즌 또는 보는 사람 기간, 끝 뒤 기록은 잘라서
    const period = periodOf(room, query, season);
    const id = id0 + periodKey(period);
    const key = bundleKey(room) + '|sn' + snapshotCount(room.members) + '|run' + (room.lastRun?.at ?? 0) + settingsKey(room);
    const hit = cache.get(id, key, period);
    if (hit !== undefined) return hit;
    // 계산 창은 기간 시작, 응답의 seasonStart 는 방 시즌 (점검 7차 중2: 보는 사람 기간 시작을 「시즌 시작」 으로 보였음)
    const body = { ...(recordsBody(clipRoom(room, period), computeSeason(period, season).start, period.to) as object), seasonStart: season.start, period: periodJson(period) };
    cache.set(id, key, period, body);
    return body;
  }

  return (req, res, url, parts) => {
    const demo = parts.length === 3 && parts[0] === 'api' && parts[1] === 'demo' && parts[2] === 'records';
    const real = parts.length === 4 && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'records';
    if (!demo && !real) return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    if (demo) {
      const src = demoSource(demoPath, url.searchParams.get('v'));
      send(res, 200, compute('demo' + src.variant, src.room, { start: src.seasonStart, end: null }, url.searchParams));
      return true;
    }
    const code = parts[2];
    const room = isValidRoomCode(code) ? viewOf(store, code, url.searchParams.get('game')) : null;
    if (!room) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    send(res, 200, compute(scopeKey(code, room.game!), room, seasonOf(room), url.searchParams));
    return true;
  };
}
