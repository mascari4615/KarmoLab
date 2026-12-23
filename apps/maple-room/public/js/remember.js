// 브라우저가 기억하는 것 (DOM 없음. 시험 src/screen-ideas.test.ts). 쓰는 곳은 home.js
// - 이 기기 (localStorage): 로그인 없이 고른 「나」, 방마다 한 칸에 게임 -> 멤버 id. 서버로 안 보냄
// - 이 탭 (sessionStorage): 게임마다 고른 친구, 주소마다 스크롤
import { esc } from './core.js';

/** 막힌 저장소 (사생활 모드, 용량) 에서도 이 화면 동안은 기억. open 은 부를 때마다 여는 함수 (여는 것만으로 던지는 브라우저가 있음) */
export function safeStore(open) {
  const spare = new Map();
  return {
    get(k) { if (spare.has(k)) return spare.get(k); try { return open().getItem(k); } catch { return null; } },
    set(k, v) { try { open().setItem(k, v); spare.delete(k); } catch { spare.set(k, v); } },
  };
}
/** 깨진 값은 빈 것으로 */
export function readMap(store, key) {
  try { const v = JSON.parse(store.get(key) ?? '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export const writeMap = (store, key, map) => store.set(key, JSON.stringify(map));

export const meKey = (room) => `maple-room-me:${room}`;
/** 로그인으로 정한 나 (서버 src/me.ts) */
export const serverMe = (members) => members.find((m) => m.mine)?.id ?? '';
/** 처음 고를 줄: 이 탭에서 고른 친구, 로그인으로 정한 나, 이 기기의 나. 숨겼거나 없는 친구는 건너뜀 */
export const startRow = (members, picked, mine) => [picked, serverMe(members), mine].find((id) => id && members.some((m) => m.id === id && !m.hidden)) ?? '';

/** 「나로 두기」 단추. 로그인으로 정한 나가 있거나 고른 친구가 없으면 빈 글. 이미 나면 그 줄을 직접 눌렀을 때만 해제 */
export function meControl(members, ui, mine) {
  if (serverMe(members) || !members.some((m) => m.id === ui.me && !m.hidden)) return '';
  if (ui.me === mine) return ui.tap ? '<button type="button" class="h-iam" data-key="mine:">나 해제</button>' : '';
  return `<button type="button" class="h-iam" data-key="mine:${esc(ui.me)}">나로 두기</button>`;
}
