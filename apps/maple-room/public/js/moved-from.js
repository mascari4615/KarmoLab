// 옛 주소의 /moved 안에서만 돎. 이 사이트가 쓴 저장분만 새 주소에 건넴 (받는 쪽 moved.js)
import { SITE_ORIGIN } from './moved.js';

// 저장소가 막혀 있으면 안 보냄: 받는 쪽이 완료로 적지 않고 다음 방문에 다시 물음
try {
  const items = {};
  for (const k of Object.keys(localStorage)) if (k.startsWith('maple-room-')) items[k] = localStorage.getItem(k);
  if (window.parent !== window) window.parent.postMessage(items, SITE_ORIGIN);
} catch { /* 저장소가 막힘 */ }
