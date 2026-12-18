/**
 * 경쟁 놀이 묶음 API (2차 아이디어 묶음 1). 저장된 기록에서 계산만, 넥슨 호출 0, 쓰기 없음.
 * - GET /api/rooms/:code/contests  보기 링크로 읽기, 숨긴 멤버 제외, 멤버는 공개 id, 이름, 직업만 (ocid 없음)
 * - GET /api/demo/contests         모의 방 (?v=day1|empty 는 routes/demo.ts 변형). 페이서는 fixtures/demo-pacer.json
 * - 담는 것: 7일 결투 (duel), 월간 토너먼트 (tournament), 2부 리그 (league), 페이서 (pacer), 썬데이 효과 (sunday),
 *   경험치 환산 (convert), 오늘의 운세와 적중 (fortune), 순위 줄 배경 (backdrops)
 * - 방 갱신 시각 + 멤버 마지막 점이 같으면 메모리 캐시 재사용 (bundleKey)
 * - app.ts 목록에서 roomsRoute 보다 앞
 */
import fs from 'node:fs';
import path from 'node:path';
import { isValidRoomCode, withPublicIds, type MapleRoomStore, type Room } from '../store.ts';
import { send, type Route } from '../http.ts';
import { bundleKey, jsonSafe } from '../derive/bundle.ts';
import { pacerInput, seasonOf, settingsKey, type RoomSettings } from '../room-settings.ts';
import type { MemberInput } from '../derive/common.ts';
import { buildRoom, isSeasonCharacter } from '../derive/exp.ts';
import { duelBoard, DUEL_RULES, WEEK_CAP } from '../derive/duel.ts';
import { tournament } from '../derive/tournament.ts';
import { league } from '../derive/league.ts';
import { pacer } from '../derive/pacer.ts';
import { sundayBoard } from '../derive/sunday.ts';
import { convertBoard } from '../derive/exp-convert.ts';
import { fortuneBoard } from '../derive/fortune.ts';
import { backdrops } from '../derive/backdrops.ts';
import { attachDemoEquipment, equipNewsInputs } from '../collect/equipment.ts';
import { DEMO_SEASON_START } from './derived.ts';
import { demoVariant } from './demo.ts';

const CACHE_MAX = 32;

/** 페이서 (실제 방은 방 설정 room-settings.ts pacerInput, 모의 방은 fixtures/demo-pacer.json) */
type WithPacer = { pacer?: MemberInput | null };
/** 방 설정에서 읽는 결투 지정 짝과 고른 배경 (멤버 id 는 공개 id) */
type Picks = Pick<RoomSettings, 'duelPairs' | 'backdrops'>;

export function contestsBody(room: Pick<Room, 'name' | 'members'> & WithPacer, seasonStart: string, picks: Picks = {}): unknown {
  const visible = room.members.filter((m) => !m.hidden);
  const members = visible.map((m) => ({ id: m.id, name: m.name, cls: m.cls, created: m.created, series: m.series ?? [] }));
  const droom = buildRoom({ name: room.name, members }, { virtualStart: (m) => isSeasonCharacter(m, seasonStart) });
  const today = droom.today;
  const equip = equipNewsInputs(visible).map((e) => ({ d: e.d, memberId: e.memberId, kind: e.line.kind }));
  return jsonSafe({
    today,
    members: droom.tracks.map((t) => ({ id: t.id, name: t.name, cls: t.cls })),
    rules: { dayCap: DUEL_RULES.dayCap, weekCap: WEEK_CAP, fallbackPct: Number(DUEL_RULES.fallbackPct) },
    duel: duelBoard(droom, today, picks.duelPairs ?? []),
    tournament: tournament(droom, today, { notBefore: seasonStart }),
    league: league(droom, today, { notBefore: seasonStart }),
    pacer: pacer(droom, room.pacer ?? null, today),
    sunday: sundayBoard(droom, today),
    convert: convertBoard(droom, today),
    fortune: fortuneBoard(droom, equip, today),
    backdrops: backdrops(droom, today, picks.backdrops ?? {}),
  });
}

export function contestsRoute(store: MapleRoomStore, demoPath: string): Route {
  const cache = new Map<string, { key: string; body: unknown }>();

  function compute(id: string, room: Room & WithPacer, seasonStart: string): unknown {
    const eq = room.members.reduce((n, m) => n + (m.equipment?.news?.length ?? 0), 0);
    const key = bundleKey(room) + '|eq' + eq + '|run' + (room.lastRun?.at ?? 0) + settingsKey(room);
    const hit = cache.get(id);
    if (hit && hit.key === key) return hit.body;
    // 멤버 id 는 방 응답과 같은 공개 id (ocid 앞자리 아님). 운세 시드도 공개 id
    const body = contestsBody({ ...withPublicIds(room), pacer: room.pacer ?? pacerInput(room.settings) }, seasonStart, room.settings ?? {});
    cache.delete(id);
    cache.set(id, { key, body });
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
    return body;
  }

  return (req, res, url, parts) => {
    const demo = parts.length === 3 && parts[0] === 'api' && parts[1] === 'demo' && parts[2] === 'contests';
    const real = parts.length === 4 && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'contests';
    if (!demo && !real) return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    if (demo) {
      const v = url.searchParams.get('v') ?? '';
      const variant = v === 'day1' || v === 'empty' ? v : '';
      const room: Room & WithPacer = demoVariant(JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room, variant);
      const dir = path.dirname(demoPath);
      attachDemoEquipment(room.members, path.join(dir, 'demo-equipment.json'));
      const pacerPath = path.join(dir, 'demo-pacer.json');
      if (variant !== 'empty' && fs.existsSync(pacerPath)) {
        const p = JSON.parse(fs.readFileSync(pacerPath, 'utf8')) as MemberInput;
        room.pacer = variant === 'day1' ? { ...p, series: p.series.slice(-1) } : p;
      }
      send(res, 200, compute('demo' + variant, room, DEMO_SEASON_START));
      return true;
    }
    const code = parts[2];
    const room = isValidRoomCode(code) ? store.getRoom(code) : null;
    if (!room) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    send(res, 200, compute(code, room, seasonOf(room).start));
    return true;
  };
}
