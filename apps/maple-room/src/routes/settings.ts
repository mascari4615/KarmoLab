/**
 * 방 설정 API (room-settings.ts, 저장은 store.ts Room.settings). 읽기는 보기 링크도, 쓰기는 편집 키만.
 * - GET  /api/rooms/:code/settings                    -> 공개 설정 (ocid 없음) + 멤버별 열린 배경
 * - POST /api/rooms/:code/settings/season   { start, end }       시작일 (오늘 이전, 730일 안), 끝날 (null 또는 시작일 뒤 400일 안)
 * - POST /api/rooms/:code/settings/pacer    { nickname | null }  페이서 등록과 지우기 (넥슨 = 멤버 추가와 같은 몫)
 * - POST /api/rooms/:code/settings/backdrop { member, key|null } 순위 줄 배경 고르기 (열린 것만)
 * - POST /api/rooms/:code/settings/duel     { a, b } | { a: null } 다음 주 결투 짝 지정과 취소
 * - GET  /api/demo/settings                                     -> 모의 방 (읽기만, 쓰기 403)
 * 쓰기는 JSON 본문만 (415), 본문 4KB (http.ts). 실제로 바뀐 것만 방 활동 (store.changeSettings), 응답 changed 로 알림
 * app.ts 목록에서 roomsRoute 보다 앞
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidMemberId, isValidNickname, isValidRoomCode, publicId, type MapleRoomStore, type Room } from '../store.ts';
import { isJsonRequest, readJson, send, type Route } from '../http.ts';
import { kstDate } from '../derive/common.ts';
import { BACKDROPS } from '../derive/backdrops.ts';
import { checkSeason, maxLevelOf, nextDuelWeek, publicSettings } from '../room-settings.ts';
import { demoSource } from './demo.ts';

export interface SettingsOptions {
  now?: () => number;
}

const BACKDROP_KEYS: readonly string[] = BACKDROPS.map((b) => b.key);

/** 멤버별 열린 배경 (고르기 칸). 보이는 멤버만, 공개 id */
const unlockedOf = (room: Pick<Room, 'members'>) =>
  room.members
    .filter((m) => !m.hidden)
    .map((m) => {
      const lv = maxLevelOf(m.series ?? []);
      return { id: publicId(m), name: m.name, unlocked: BACKDROPS.filter((b) => lv >= b.lv).map((b): string => b.key) };
    });

const upstream = (error: unknown): { status: number; error: string } => {
  const message = error instanceof Error ? error.message : '';
  if (message === 'budget') return { status: 503, error: 'budget' };
  if (message === 'add_quota') return { status: 429, error: 'add_quota' };
  return { status: 502, error: 'upstream' };
};

export function settingsRoute(store: MapleRoomStore, demoPath: string, options: SettingsOptions = {}): Route {
  const now = options.now ?? (() => Date.now());

  /** 결투 주 기준일 = 방 기록의 마지막 날 (derive/duel.ts 가 쓰는 room.today 와 같음). 기록이 없으면 KST 오늘 */
  const roomToday = (room: Room): string => room.members.filter((m) => !m.hidden).flatMap((m) => m.series.map((p) => p.d)).sort().at(-1) ?? kstDate(now());

  function view(room: Room, canEdit: boolean) {
    const members = unlockedOf(room);
    const s = { ...publicSettings(room, roomToday(room)), today: kstDate(now()) };
    if (!canEdit) {
      // 보기 링크에는 숨긴 멤버의 공개 id 를 안 냄
      const ids = new Set(members.map((m) => m.id));
      s.backdrops = Object.fromEntries(Object.entries(s.backdrops).filter(([id]) => ids.has(id)));
      s.duelPairs = s.duelPairs.filter((p) => ids.has(p.a) && ids.has(p.b));
    }
    return { ...s, canEdit, members };
  }

  async function write(req: IncomingMessage, res: ServerResponse, code: string, what: string): Promise<void> {
    if (!isJsonRequest(req)) return send(res, 415, { error: 'content_type' }, { Connection: 'close' });
    const body = await readJson(req);
    const room = store.getRoom(code);
    if (!room) return send(res, 404, { error: 'no_room' });
    if (!store.canEdit(code, req.headers['x-edit-key'])) return send(res, 403, { error: 'forbidden' });
    const today = kstDate(now());
    const done = (result: 'ok' | 'same' | 'no_room') => {
      if (result === 'no_room') return send(res, 404, { error: 'no_room' });
      return send(res, 200, { ...view(store.getRoom(code)!, true), changed: result === 'ok' });
    };
    if (what === 'season') {
      const start = body.start;
      const end = body.end ?? null;
      const bad = checkSeason(start, end, today, room.seasons?.at(-1)?.end ?? null);
      if (bad) return send(res, 400, { error: bad });
      return done(store.setSeason(code, start as string, end as string | null));
    }
    if (what === 'backdrop') {
      const member = body.member;
      const key = body.key ?? null;
      if (!isValidMemberId(member) || (key !== null && (typeof key !== 'string' || !BACKDROP_KEYS.includes(key)))) return send(res, 400, { error: 'bad_request' });
      const row = unlockedOf(room).find((m) => m.id === member);
      if (!row) return send(res, 404, { error: 'no_member' });
      if (key !== null && !row.unlocked.includes(key)) return send(res, 409, { error: 'locked' });
      return done(store.setBackdrop(code, member, key));
    }
    if (what === 'duel') {
      const day = roomToday(room);
      const week = nextDuelWeek(day);
      if (body.a === null) return done(store.setDuelPair(code, week, null, day));
      const { a, b } = body;
      if (!isValidMemberId(a) || !isValidMemberId(b)) return send(res, 400, { error: 'bad_request' });
      if (a === b) return send(res, 400, { error: 'same_member' });
      const ids = new Set(unlockedOf(room).map((m) => m.id));
      if (!ids.has(a) || !ids.has(b)) return send(res, 404, { error: 'no_member' });
      return done(store.setDuelPair(code, week, [a, b], day));
    }
    if (what === 'pacer') {
      if (body.nickname === null) return done(store.clearPacer(code));
      if (!isValidNickname(body.nickname)) return send(res, 400, { error: 'bad_request' });
      if (!store.hasKey) return send(res, 503, { error: 'no_key' });
      try {
        const result = await store.setPacer(code, body.nickname);
        if (result === 'not_found') return send(res, 404, { error: 'not_found' });
        if (result === 'member' || result === 'busy') return send(res, 409, { error: result });
        return done(result);
      } catch (error) {
        const failure = upstream(error);
        if (failure.status !== 502) console.warn(`[maple-room] 페이서 등록: ${failure.error}`);
        else console.error('[maple-room] 페이서 등록 실패:', error instanceof Error ? error.message : error);
        return send(res, failure.status, { error: failure.error });
      }
    }
    return send(res, 404, { error: 'not_found' });
  }

  return async (req, res, _url, parts) => {
    if (parts[0] !== 'api') return false;
    if (parts.length === 3 && parts[1] === 'demo' && parts[2] === 'settings') {
      if (req.method !== 'GET') return (send(res, 403, { error: 'demo' }), true);
      const src = demoSource(demoPath, new URL(req.url ?? '/', 'http://x').searchParams.get('v'));
      const s = publicSettings({ settings: { seasonStart: src.seasonStart } }, src.room.members.flatMap((m) => m.series.map((p) => p.d)).sort().at(-1) ?? kstDate(now()));
      send(res, 200, { ...s, canEdit: false, members: unlockedOf(src.room), demo: true });
      return true;
    }
    if (parts.length >= 4 && parts[1] === 'demo' && parts[2] === 'settings') return (send(res, 403, { error: 'demo' }), true);
    if (parts[1] !== 'rooms' || parts[3] !== 'settings' || parts.length > 5) return false;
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
    await write(req, res, code, parts[4]);
    return true;
  };
}
