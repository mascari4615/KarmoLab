/**
 * 계정 묶음 API (WP8a 숙제, WP8c 서버 순위와 장비 전당). 저장본에서 계산만 하고 저장 안 함.
 * - GET /api/rooms/:code/account  보기 링크로 읽기. 숨긴 멤버 제외, 공개 멤버 id 와 이름만 (ocid 없음)
 * - GET /api/demo/account         모의 방 (fixtures/demo-account.json, demo-snapshot.json, demo-equipment.json)
 * - 응답: homework (derive/homework.ts), weekly (derive/ranking.ts), hall (derive/hall.ts)
 * - app.ts 목록에서 roomsRoute 보다 앞
 */
import fs from 'node:fs';
import path from 'node:path';
import { isValidRoomCode, withPublicIds, type MapleRoomStore, type Room } from '../store.ts';
import { send, type Route } from '../http.ts';
import { homeworkGrid } from '../derive/homework.ts';
import { weeklyView } from '../derive/ranking.ts';
import { equipmentHall } from '../derive/hall.ts';
import { addDays, isDate } from '../derive/common.ts';
import { attachDemoEquipment } from '../collect/equipment.ts';
import { attachDemoSnapshots } from '../collect/snapshot.ts';
import { attachDemoAccount } from '../collect/weekly.ts';
import { demoVariant } from './demo.ts';

export function accountBody(room: Pick<Room, 'members'>): unknown {
  const members = room.members.filter((m) => !m.hidden);
  // 방 기준 오늘 = 기록의 가장 늦은 날 (derived 와 같음)
  const today = members.flatMap((m) => m.series.map((p) => p.d)).filter(isDate).sort().at(-1) ?? '';
  return {
    today,
    members: members.map((m) => ({ id: m.id, name: m.name, cls: m.cls })),
    homework: homeworkGrid(members),
    weekly: weeklyView(members, today),
    hall: equipmentHall(members, today),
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
      const room = demoVariant(JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room, url.searchParams.get('v') ?? '');
      const dir = path.dirname(demoPath);
      attachDemoEquipment(room.members, path.join(dir, 'demo-equipment.json'));
      attachDemoSnapshots(room.members, path.join(dir, 'demo-snapshot.json'));
      attachDemoAccount(room.members, path.join(dir, 'demo-account.json'));
      // 잘린 변형 (첫날) 은 기록 첫 날의 전날 스냅샷부터만 (실제 방도 그날 처음 받음)
      for (const m of room.members) {
        const first = m.series[0]?.d;
        if (m.snapshots && first) m.snapshots = { list: m.snapshots.list.filter((s) => s.d >= addDays(first, -1)) };
      }
      send(res, 200, accountBody(room));
      return true;
    }
    const code = parts[2];
    const room = isValidRoomCode(code) ? store.getRoom(code) : null;
    if (!room) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    send(res, 200, accountBody(withPublicIds(room)));
    return true;
  };
}
