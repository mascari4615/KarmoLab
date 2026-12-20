/**
 * 시즌 보관함 API (2차 B28, derive/season-archive.ts). 넥슨 호출 0.
 * - GET  /api/rooms/:code/seasons             보기 링크도 읽기. 지난 시즌 목록 (최근 먼저) + 지금 시즌
 * - POST /api/rooms/:code/seasons/end { end? } 편집 키만. 지금 시즌을 end (기본: 정해 둔 끝날이 지났으면 그날, 아니면 어제) 까지로 얼려
 *   보관하고 새 시즌 시작일을 end 다음 날로 (방 설정 시즌 시작일). 끝날은 시작일 + 6일 이상, 방 기록 마지막 날과 어제 이하,
 *   정해 둔 끝날이 있으면 그날 이하 (넘으면 400 after_season_end, 점검 7차 하9)
 * - GET  /api/demo/seasons                    모의 방 (전체 모의 기록의 앞 4주를 지난 시즌 하나로 보임, 쓰기 403)
 * 보관 상한: 방마다 SEASON_ARCHIVE_RULES.maxSeasons (넘으면 오래된 것부터 버림, 응답 dropped), 보관본 하나 maxBytes (넘으면 413)
 * 보기 링크에는 지금 숨긴 멤버의 공개 id 를 안 냄 (얼린 이름은 그대로)
 * app.ts 목록에서 roomsRoute 보다 앞
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidRoomCode, publicId, type MapleRoomStore, type Room } from '../store.ts';
import { isJsonRequest, readJson, send, type Route } from '../http.ts';
import { addDays, kstDate } from '../derive/common.ts';
import { isRealDate, seasonOf } from '../room-settings.ts';
import { checkSeasonEnd, fitSeason, freezeSeason, ghostOf, ghostView, publicSeasons, pushSeason, SEASON_ARCHIVE_RULES, type FrozenSeason } from '../derive/season-archive.ts';
import { demoSource } from './demo.ts';
import { spectatorIds } from '../derive/member-prefs.ts';
import { demoPrefs } from './demo.ts';
import { derivedRoomOf } from './votes.ts';

/** 모의 방 지난 시즌 (전체 기록일 때만): 첫 기록일부터 28일 */
const DEMO_SEASON_DAYS = 28;

const lastDayOf = (room: Pick<Room, 'members'>): string | null =>
  room.members.filter((m) => !m.hidden).flatMap((m) => m.series.map((p) => p.d)).sort().at(-1) ?? null;

export function seasonsRoute(store: MapleRoomStore, demoPath: string, options: { now?: () => number } = {}): Route {
  const now = options.now ?? (() => Date.now());

  /** 끝낼 수 있는 마지막 날 = min(방 기록 마지막 날, 어제, 정해 둔 끝날). 새 시즌 시작일이 오늘 이전이게. 화면 날짜 입력 max 도 이 값 */
  const endLimit = (room: Room): string | null => {
    const last = lastDayOf(room);
    if (!last) return null;
    const yesterday = addDays(kstDate(now()), -1);
    const end = seasonOf(room).end;
    return [last, yesterday, ...(end ? [end] : [])].sort()[0];
  };

  /** 기본 끝날: 정해 둔 끝날이 지났으면 그날, 아니면 끝낼 수 있는 마지막 날 */
  const defaultEnd = (room: Room): string | null => {
    const season = seasonOf(room);
    const limit = endLimit(room);
    if (season.end && limit && season.end <= limit) return season.end;
    return limit;
  };

  function view(room: Room, canEdit: boolean) {
    const ids = canEdit ? null : new Set(room.members.filter((m) => !m.hidden).map(publicId));
    const season = seasonOf(room);
    const list = room.seasons ?? [];
    // 「지난 시즌의 나」 (2차 B28): 가장 최근 보관 시즌 선 위에 지금 시즌 선. 고스트 전에 얼린 보관본은 지금 기록으로 다시 그림
    const ghost = ghostView(list.at(-1), (s) => ghostOf(derivedRoomOf(room, s.start), s.start, s.end), { room: derivedRoomOf(room, season.start), start: season.start, upTo: lastDayOf(room) }, ids);
    return {
      canEdit,
      current: season,
      defaultEnd: defaultEnd(room),
      endLimit: endLimit(room),
      seasons: publicSeasons(list, ids),
      ghost,
      rules: SEASON_ARCHIVE_RULES,
    };
  }

  async function end(req: IncomingMessage, res: ServerResponse, code: string): Promise<void> {
    if (!isJsonRequest(req)) return send(res, 415, { error: 'content_type' }, { Connection: 'close' });
    const body = await readJson(req);
    const room = store.getRoom(code);
    if (!room) return send(res, 404, { error: 'no_room' });
    if (!store.canEdit(code, req.headers['x-edit-key'])) return send(res, 403, { error: 'forbidden' });
    if (store.isBusy(code)) return send(res, 409, { error: 'busy' });
    const limit = endLimit(room);
    if (!limit) return send(res, 409, { error: 'empty' });
    const until = body.end ?? defaultEnd(room);
    if (!isRealDate(until)) return send(res, 400, { error: 'bad_date' });
    const season = seasonOf(room);
    const list = room.seasons ?? [];
    const bad = checkSeasonEnd(season.start, until, limit, season.end, list.at(-1)?.end ?? null);
    if (bad) return send(res, bad === 'end_future' || bad === 'overlaps_archive' ? 409 : 400, { error: bad });
    const full = freezeSeason(derivedRoomOf(room, season.start), season.start, until, (list.at(-1)?.no ?? 0) + 1, now(), spectatorIds(room.settings?.prefs));
    if (!full.rows.length) return send(res, 409, { error: 'empty' });
    // 크기를 넘으면 고스트 선만 빼고 (다음 시즌 화면이 지금 기록으로 다시 그림), 그래도 넘으면 413
    const frozen = fitSeason(full);
    if (!frozen) return send(res, 413, { error: 'too_large' });
    const { list: next, dropped } = pushSeason(list, frozen);
    if (store.endSeason(code, next, addDays(until, 1)) === 'no_room') return send(res, 404, { error: 'no_room' });
    return send(res, 200, { ...view(store.getRoom(code)!, true), changed: true, dropped });
  }

  return async (req, res, url, parts) => {
    if (parts[0] !== 'api') return false;
    if (parts[1] === 'demo' && parts[2] === 'seasons') {
      if (parts.length !== 3 || req.method !== 'GET') return (send(res, 403, { error: 'demo' }), true);
      const src = demoSource(demoPath, url.searchParams.get('v'));
      const seasons: FrozenSeason[] = [];
      const droom = derivedRoomOf(src.room, src.seasonStart);
      if (!src.variant) {
        seasons.push(freezeSeason(droom, src.seasonStart, addDays(src.seasonStart, DEMO_SEASON_DAYS - 1), 1, Date.parse(addDays(src.seasonStart, DEMO_SEASON_DAYS) + 'T00:00:00+09:00'), spectatorIds(demoPrefs(demoPath).prefs)));
      }
      const last = lastDayOf(src.room);
      const start = seasons.length ? addDays(seasons[0].end, 1) : src.seasonStart;
      const ghost = ghostView(seasons[0], (s) => ghostOf(droom, s.start, s.end), { room: derivedRoomOf(src.room, start), start, upTo: last }, null);
      send(res, 200, { canEdit: false, demo: true, current: { start, end: null }, defaultEnd: last, endLimit: last, seasons: publicSeasons(seasons, null), ghost, rules: SEASON_ARCHIVE_RULES });
      return true;
    }
    if (parts[1] !== 'rooms' || parts[3] !== 'seasons' || parts.length > 5) return false;
    const code = parts[2];
    if (!isValidRoomCode(code)) return (send(res, 404, { error: 'no_room' }), true);
    if (parts.length === 4) {
      if (req.method !== 'GET') return (send(res, 405, { error: 'method' }), true);
      const room = store.getRoom(code);
      if (!room) return (send(res, 404, { error: 'no_room' }), true);
      send(res, 200, view(room, store.canEdit(code, req.headers['x-edit-key'])));
      return true;
    }
    if (req.method !== 'POST') return (send(res, 405, { error: 'method' }), true);
    if (parts[4] !== 'end') return (send(res, 404, { error: 'not_found' }), true);
    await end(req, res, code);
    return true;
  };
}
