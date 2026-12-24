/**
 * 계정 묶음 API (WP8a 숙제, WP8c 서버 순위와 장비 전당). 저장본에서 계산만 하고 저장 안 함.
 * - GET /api/rooms/:code/account  보기 링크로 읽기. 숨긴 멤버 제외, 공개 멤버 id 와 이름만 (ocid 없음)
 * - GET /api/demo/account         모의 방 (routes/demo.ts demoSource, ?v= 변형)
 * - 응답: homework (derive/homework.ts), weekly (derive/ranking.ts), hall (derive/hall.ts), extra (derive/weekly-extra.ts)
 * - app.ts 목록에서 roomsRoute 보다 앞
 */
import { viewOf } from '../room-view.ts';
import { isValidRoomCode, withPublicIds, type MapleRoomStore, type Room } from '../store.ts';
import { send, type Route } from '../http.ts';
import { homeworkGrid } from '../derive/homework.ts';
import { weeklyView } from '../derive/ranking.ts';
import { equipmentHall } from '../derive/hall.ts';
import { weeklyExtra } from '../derive/weekly-extra.ts';
import { addDays, isDate } from '../derive/common.ts';
import { demoSource } from './demo.ts';
import { clipRoom, periodOf } from '../period.ts';

/** 순위 기준일 (rd) 이 없는 옛 주간 기록에 채움. 수집은 그때도 순위 API 를 d 의 전날로 불렀음 (collect/weekly.ts) */
const withRankDate = <M extends Pick<Room['members'][number], 'weekly'>>(m: M): M =>
  m.weekly ? { ...m, weekly: { ...m.weekly, list: m.weekly.list.map((e) => (e.rd ? e : { ...e, rd: addDays(e.d, -1) })) } } : m;

/** 연무장 리플레이 id 는 서버 전용 (주간 카드 entry 로 새지 않게 응답 전에 뺌). 코디 (2차 B22) 는 드레서 경로 몫이라 뺌 */
const withoutReplayIds = <M extends Pick<Room['members'][number], 'weekly'>>(m: M): M =>
  m.weekly ? { ...m, weekly: { ...m.weekly, list: m.weekly.list.map(({ outfit: _o, ...e }) => (e.practice ? { ...e, practice: { ...e.practice, id: '' } } : e)) } } : m;

const ready = (room: Pick<Room, 'members'>) => room.members.filter((m) => !m.hidden).map(withRankDate).map(withoutReplayIds);
/** 방 기준 오늘 = 기록의 가장 늦은 날 (derived 와 같음) */
const lastDay = (members: Array<Pick<Room['members'][number], 'series'>>) => members.flatMap((m) => m.series.map((p) => p.d)).filter(isDate).sort().at(-1) ?? '';

/** now = 시즌 끝날로 자르지 않은 방. 본캐와 부캐, 직업 1위까지는 지금 이야기라 주 1회 받은 값과 같은 날까지의 레벨로 셈 */
export function accountBody(room: Pick<Room, 'members'>, now: Pick<Room, 'members'> = room): unknown {
  const members = ready(room), today = lastDay(members), current = ready(now);
  return {
    today,
    members: members.map((m) => ({ id: m.id, name: m.name, cls: m.cls })),
    homework: homeworkGrid(members),
    weekly: weeklyView(members, today),
    hall: equipmentHall(members, today),
    // 8c 나머지: 직업 순위, 본캐 부캐, 패션왕, 연무장 (derive/weekly-extra.ts, 리플레이 id 는 안 나감)
    extra: weeklyExtra(current, lastDay(current)),
  };
}

export function accountRoute(store: MapleRoomStore, demoPath: string): Route {
  return (req, res, url, parts) => {
    const demo = parts.length === 3 && parts[0] === 'api' && parts[1] === 'demo' && parts[2] === 'account';
    const real = parts.length === 4 && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'account';
    if (!demo && !real) return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    if (demo) {
      // 모의 원본 한 벌 (routes/demo.ts demoSource): 장비, 심볼과 헥사 스냅샷, 계정 필드가 같은 날짜 창으로 붙음
      const src = demoSource(demoPath, url.searchParams.get('v'));
      send(res, 200, accountBody(clipRoom(src.room, periodOf(src.room, null, { start: src.seasonStart, end: null })), src.room));
      return true;
    }
    const code = parts[2];
    const room = isValidRoomCode(code) ? viewOf(store, code, url.searchParams.get('game')) : null;
    if (!room) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    // 방 기본 기간 안에서 (시즌 끝날 뒤 기록은 잘라 냄, 점검 7차 하8). 보는 사람 기간은 안 받음 (주간 순위는 주 단위)
    const now = withPublicIds(room);
    send(res, 200, accountBody(clipRoom(now, periodOf(room, null)), now));
    return true;
  };
}
