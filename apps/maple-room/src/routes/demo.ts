/**
 * 모의 방. GET /api/demo -> fixtures/demo-room.json 그대로.
 * - 넥슨 호출 없음, 저장소와 분리, 추가와 갱신 없음
 * - 화면 확인용. 실제 캐릭터는 기록이 짧아 그래프 판정 불가
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Room } from '../store.ts';
import { send, type Route } from '../http.ts';
import { attachDemoEquipment } from '../collect/equipment.ts';

export function demoRoute(demoPath: string): Route {
  // 고정 파일이라 처음 한 번만 읽음 (공개 경로 반복 요청 대비)
  let cached: string | null = null;
  return (req, res, url) => {
    if (url.pathname !== '/api/demo') return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    // 고정 파일. 저장소 상태와 안 섞이게 demo 표식, 편집 불가. 글자만 캐시하고 요청마다 새 객체 (장비 붙이기가 멤버를 고침)
    cached ??= fs.readFileSync(demoPath, 'utf8');
    const room = JSON.parse(cached) as Room;
    // 장비 모의 스냅샷 (같은 폴더 demo-equipment.json, 있으면). 수집과 같은 쌓기 함수로 기록을 만듦
    const equipPath = path.join(path.dirname(demoPath), 'demo-equipment.json');
    attachDemoEquipment(room.members, equipPath);
    send(res, 200, { ...room, busy: false, canEdit: false, demo: true });
    return true;
  };
}
