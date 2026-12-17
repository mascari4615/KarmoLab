/**
 * 모의 방. GET /api/demo -> fixtures/demo-room.json 그대로.
 * - 넥슨 호출 없음, 저장소와 분리, 추가와 갱신 없음
 * - 화면 확인용. 실제 캐릭터는 기록이 짧아 그래프 판정 불가
 */
import fs from 'node:fs';
import type { Room } from '../store.ts';
import { send, type Route } from '../http.ts';

export function demoRoute(demoPath: string): Route {
  return (req, res, url) => {
    if (url.pathname !== '/api/demo') return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    // 고정 파일. 저장소 상태와 안 섞이게 demo 표식, 편집 불가
    const room = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
    send(res, 200, { ...room, busy: false, canEdit: false, demo: true });
    return true;
  };
}
