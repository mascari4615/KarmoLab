/**
 * 멤버 꾸미기와 두 배 도전 API (2차 B9 전시대, B15 구경만, B21 포즈, B26 두 배 도전). 넥슨 호출 0.
 * - GET  /api/rooms/:code/prefs                     보기 링크도 읽기. 보이는 멤버만, 공개 id
 * - POST /api/rooms/:code/prefs/member    { member, showcase?: string[], spectator?: boolean, pose?: {a,e} | null }
 * - POST /api/rooms/:code/prefs/challenge { member, on: boolean }   이번 주 (목, 금 KST) 선언과 취소
 * - GET  /api/demo/prefs                            모의 방 (fixtures/demo-prefs.json, 쓰기 403)
 * 쓰기는 모두 편집 키 (없거나 틀리면 403). 방에 계정이 없어 「멤버 본인」 을 확인할 길이 없으므로
 * 보기 링크 기기 키로 남의 이름에 도전을 걸 수 있게 두지 않음 (README 「멤버 꾸미기」 절).
 * JSON 본문만 (415), 4KB (http.ts). 실제로 바뀐 것만 방 활동이고 설정 rev 가 올라 파생 캐시가 무효 (store.updateSettings).
 * 저장 크기 상한 PREFS_MAX_BYTES (prefs + challenges JSON)
 * app.ts 목록에서 roomsRoute 보다 앞
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidMemberId, isValidRoomCode, type MapleRoomStore, type Room } from '../store.ts';
import { isJsonRequest, readJson, send, type Route } from '../http.ts';
import { bundleKey, jsonSafe } from '../derive/bundle.ts';
import { kstDate, weekStart } from '../derive/common.ts';
import type { DerivedRoom } from '../derive/exp.ts';
import { seasonOf, settingsKey, type RoomSettings } from '../room-settings.ts';
import { clipRoom, periodOf } from '../period.ts';
import { applyPrefs, checkShowcase, isPose, POSE_ACTIONS, POSE_EMOTIONS, POSE_LABEL, SHOWCASE_MAX, showcaseOf, showcaseOptions, spectatorIds, type PrefsMap } from '../derive/member-prefs.ts';
import { bluffOf, challengeBoard, tiersWithSkips, challengeOpen, CHALLENGE_RULES, pruneChallenges, type Challenge } from '../derive/double-challenge.ts';
import { withSnapshots } from '../collect/snapshot.ts';
import { demoPrefs, demoSource } from './demo.ts';
import { derivedRoomOf } from './votes.ts';

/** prefs + challenges 저장 크기 상한 (12명 x 3 전시 + 12주 선언이 약 12KB) */
export const PREFS_MAX_BYTES = 24_000;
const CACHE_MAX = 32;

type Source = Pick<RoomSettings, 'prefs' | 'challenges'>;

/** 응답 본문. droom = 보이는 멤버 (공개 id) */
export function prefsBody(droom: DerivedRoom, seasonStart: string, src: Source, today: string) {
  const prefs = src.prefs ?? {};
  const board = challengeBoard(droom, src.challenges ?? []);
  // 두 배 도전 성공은 단계 칭호 한 칸 건너뛰기, 실패는 다음 날 허세 칩 (2차 B26)
  const tiers = tiersWithSkips(droom, seasonStart, src.challenges ?? []);
  const bluff = bluffOf(droom, src.challenges ?? [], spectatorIds(prefs));
  const members = droom.tracks.map((t) => {
    const p = prefs[t.id] ?? {};
    const options = showcaseOptions(tiers.members.find((m) => m.memberId === t.id), board.wins[t.id] ?? 0);
    return { id: t.id, name: t.name, cls: t.cls, showcase: showcaseOf(p.showcase, options), picked: p.showcase ?? [], options, spectator: Boolean(p.spectator), pose: p.pose ?? null, bluff: bluff[t.id] ?? null };
  });
  return jsonSafe({
    today,
    week: weekStart(today),
    open: challengeOpen(today),
    members,
    challenge: board,
    poses: { actions: POSE_ACTIONS, emotions: POSE_EMOTIONS, labels: POSE_LABEL },
    rules: { showcaseMax: SHOWCASE_MAX, factor: Number(CHALLENGE_RULES.factor), openDays: CHALLENGE_RULES.openDays, keepWeeks: CHALLENGE_RULES.keepWeeks },
  });
}

// demoPrefs 는 routes/demo.ts 로 옮김 (votes.ts 와 서로 부르던 고리). routes/spotlight.ts 가 아직 여기서 부르는 동안만 다시 내보냄
export { demoPrefs } from './demo.ts';

/** 단계 칭호 계산용 파생 방. /insights 와 같은 셈이 되게 심볼, 헥사 일일 스냅샷을 붙임 (심볼 숙제, 헥사 칭호도 단계에 셈) */
export function prefsRoomOf(room: Pick<Room, 'name' | 'members'>, seasonStart: string, today?: string): DerivedRoom {
  return derivedRoomOf({ name: room.name, members: withSnapshots(room.members) }, seasonStart, today);
}

export function memberPrefsRoute(store: MapleRoomStore, demoPath: string, options: { now?: () => number } = {}): Route {
  const now = options.now ?? (() => Date.now());
  const cache = new Map<string, { key: string; body: ReturnType<typeof prefsBody> }>();

  function compute(id: string, room: Room, seasonStart: string, src: Source, today: string) {
    const key = bundleKey(room) + '|run' + (room.lastRun?.at ?? 0) + '|s' + seasonStart + settingsKey(room) + '|t' + today;
    const hit = cache.get(id);
    if (hit && hit.key === key) return hit.body;
    // 전시 단계는 방 기본 기간 안 기록으로 (시즌 끝날 뒤는 잘라 냄, 다른 탭과 같은 값, 점검 7차 하8)
    const period = periodOf(room, null, { ...seasonOf(room), start: seasonStart });
    const body = prefsBody(prefsRoomOf(clipRoom(room, period), seasonStart, period.to), seasonStart, src, today);
    cache.delete(id);
    cache.set(id, { key, body });
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
    return body;
  }

  const view = (code: string, room: Room, canEdit: boolean) => ({ ...(compute(code, room, seasonOf(room).start, room.settings ?? {}, kstDate(now())) as object), canEdit });

  /** 크기 상한 안이면 저장 */
  const fits = (s: RoomSettings) => Buffer.byteLength(JSON.stringify({ p: s.prefs ?? {}, c: s.challenges ?? [] }), 'utf8') <= PREFS_MAX_BYTES;

  async function write(req: IncomingMessage, res: ServerResponse, code: string, what: string): Promise<void> {
    if (!isJsonRequest(req)) return send(res, 415, { error: 'content_type' }, { Connection: 'close' });
    const body = await readJson(req);
    const room = store.getRoom(code);
    if (!room) return send(res, 404, { error: 'no_room' });
    if (!store.canEdit(code, req.headers['x-edit-key'])) return send(res, 403, { error: 'forbidden' });
    const member = body.member;
    if (!isValidMemberId(member)) return send(res, 400, { error: 'bad_request' });
    const current = view(code, room, true) as unknown as { members: Array<{ id: string; options: Array<{ key: string }> }> };
    const row = current.members.find((m) => m.id === member);
    if (!row) return send(res, 404, { error: 'no_member' });
    const today = kstDate(now());
    let tooBig = false;
    const change = (apply: (s: RoomSettings) => void) => {
      const result = store.updateSettings(code, (s) => {
        apply(s);
        if (s.prefs && !Object.keys(s.prefs).length) delete s.prefs;
        if (s.challenges && !s.challenges.length) delete s.challenges;
        // 상한을 넘으면 바꾸기 전 값으로 되돌려 'same' 이 되게
        if (!fits(s)) {
          tooBig = true;
          s.prefs = room.settings?.prefs;
          s.challenges = room.settings?.challenges;
          if (!s.prefs) delete s.prefs;
          if (!s.challenges) delete s.challenges;
        }
      });
      if (tooBig) return send(res, 413, { error: 'store_full' });
      if (result === 'no_room') return send(res, 404, { error: 'no_room' });
      return send(res, 200, { ...view(code, store.getRoom(code)!, true), changed: result === 'ok' });
    };

    if (what === 'member') {
      const patch: { showcase?: string[]; spectator?: boolean; pose?: { a: string; e: string } | null } = {};
      if ('showcase' in body) {
        const keys = checkShowcase(body.showcase);
        if (!keys) return send(res, 400, { error: 'bad_showcase' });
        if (keys.some((k) => !row.options.some((o) => o.key === k))) return send(res, 409, { error: 'not_earned' });
        patch.showcase = keys;
      }
      if ('spectator' in body) {
        if (typeof body.spectator !== 'boolean') return send(res, 400, { error: 'bad_request' });
        patch.spectator = body.spectator;
      }
      if ('pose' in body) {
        if (body.pose !== null && !isPose(body.pose)) return send(res, 400, { error: 'bad_pose' });
        patch.pose = body.pose === null ? null : { a: (body.pose as { a: string }).a, e: (body.pose as { e: string }).e };
      }
      if (!Object.keys(patch).length) return send(res, 400, { error: 'bad_request' });
      return change((s) => {
        s.prefs = applyPrefs((s.prefs ?? {}) as PrefsMap, member, patch);
      });
    }
    if (what === 'challenge') {
      if (typeof body.on !== 'boolean') return send(res, 400, { error: 'bad_request' });
      // 선언과 취소 모두 그 주 목, 금만 (몰아친 뒤 걸거나 지기 직전에 거두는 것 막기)
      if (!challengeOpen(today)) return send(res, 409, { error: 'closed' });
      const week = weekStart(today);
      return change((s) => {
        const list: Challenge[] = (s.challenges ?? []).filter((c) => !(c.member === member && c.week === week));
        const had = (s.challenges ?? []).find((c) => c.member === member && c.week === week);
        if (body.on) list.push(had ?? { member, week, at: now() });
        s.challenges = pruneChallenges(list, today);
      });
    }
    return send(res, 404, { error: 'not_found' });
  }

  return async (req, res, url, parts) => {
    if (parts[0] !== 'api') return false;
    if (parts[1] === 'demo' && parts[2] === 'prefs') {
      if (parts.length !== 3 || req.method !== 'GET') return (send(res, 403, { error: 'demo' }), true);
      const src = demoSource(demoPath, url.searchParams.get('v'));
      const droom = prefsRoomOf(src.room, src.seasonStart);
      // 모의 방 시계 = 모의 기록 마지막 날 (선언 창도 그날 기준)
      const today = droom.today;
      send(res, 200, { ...(prefsBody(droom, src.seasonStart, demoPrefs(demoPath, src.from), today) as object), canEdit: false, demo: true });
      return true;
    }
    if (parts[1] !== 'rooms' || parts[3] !== 'prefs' || parts.length > 5) return false;
    const code = parts[2];
    if (!isValidRoomCode(code)) return (send(res, 404, { error: 'no_room' }), true);
    if (parts.length === 4) {
      if (req.method !== 'GET') return (send(res, 405, { error: 'method' }), true);
      const room = store.getRoom(code);
      if (!room) return (send(res, 404, { error: 'no_room' }), true);
      send(res, 200, view(code, room, store.canEdit(code, req.headers['x-edit-key'])));
      return true;
    }
    if (req.method !== 'POST') return (send(res, 405, { error: 'method' }), true);
    await write(req, res, code, parts[4]);
    return true;
  };
}
