// 옛 주소 (maple) 의 브라우저 저장분을 새 주소로 한 번 옮김: 내 방 목록 (편집 링크), 투표 표지와 이름, 방별 기간
// - 저장분은 주소마다 따로라 그냥 넘기면 내 방이 사라진 것처럼 보임
// - 새 주소가 옛 주소의 /moved 를 숨은 틀로 열고, 거기 (moved-from.js) 가 이 주소에만 값을 보냄. 편집 키가 주소나 서버로 안 나감
// - 주소 정본 = 서버 src/origin.ts (src/origin.test.ts 가 같은지 확인)
import { MINE_KEY, MINE_MAX, readMine } from './myrooms.js';

export const SITE_ORIGIN = 'https://karmogg.mascari4615.com';
export const OLD_ORIGIN = 'https://maple.mascari4615.com';
export const MOVED_KEY = 'karmogg-moved';
const PREFIX = 'maple-room-';
const VOTER_KEY = 'maple-room-voter';

/** 옛 값을 합침. 내 방은 두 목록을 최근 순으로, 투표 표지는 옛 값 (이미 한 투표가 그 표지에 묶임), 나머지는 새 주소에 없는 것만 */
export function mergeMoved(store, items) {
  if (!items || typeof items !== 'object') return;
  const old = readMine({ getItem: () => (typeof items[MINE_KEY] === 'string' ? items[MINE_KEY] : null) });
  const seen = new Set();
  const all = [...readMine(store), ...old].sort((a, b) => b.savedAt - a.savedAt).filter((e) => !seen.has(e.code) && seen.add(e.code)).slice(0, MINE_MAX);
  if (all.length) store.setItem(MINE_KEY, JSON.stringify(all));
  for (const [k, v] of Object.entries(items)) if (k.startsWith(PREFIX) && k !== MINE_KEY && typeof v === 'string' && (k === VOTER_KEY || store.getItem(k) == null)) store.setItem(k, v);
}

/** 새 주소에서 처음 한 번. 옛 주소가 답하지 않으면 다음 방문에 다시 */
export function importMoved(done) {
  if (location.origin !== SITE_ORIGIN) return;
  try { if (localStorage.getItem(MOVED_KEY)) return; } catch { return; }
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.src = OLD_ORIGIN + '/moved';
  const end = () => { clearTimeout(timer); window.removeEventListener('message', take); frame.remove(); };
  const take = (e) => {
    if (e.origin !== OLD_ORIGIN || e.source !== frame.contentWindow) return;
    end();
    try { mergeMoved(localStorage, e.data); localStorage.setItem(MOVED_KEY, '1'); done(); } catch { /* 용량, 사생활 모드 */ }
  };
  const timer = setTimeout(end, 10_000);
  window.addEventListener('message', take);
  document.body.appendChild(frame);
}
