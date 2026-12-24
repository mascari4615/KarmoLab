// 계정 묶음 (서버 /account: 심볼 숙제, 주간 서버 순위와 업적, 장비 전당) 받기와 보관
// 순위표와 장비 쪽이 account() 로 읽음 (방이나 기록이 바뀌면 다시, 받은 뒤 render 한 번)
import { state, api, isDemo, code, demoQuery, render, dataKey } from './core.js';

let cur = { key: '', room: '', data: null };

const roomId = () => (isDemo() ? 'demo' + demoQuery() : code());
const keyOf = () => roomId() + '|' + dataKey() + '|' + (state.room.lastRun?.at ?? 0) + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '') + m.series.length).join(',');

/** 묶음. 처음 받는 중이면 null, 실패면 { error: true } */
export function account() {
  if (!state.room) return null;
  const key = keyOf();
  if (cur.key === key) return cur.data;
  const keep = cur.room === roomId() ? cur.data : null;
  cur = { key, room: roomId(), data: keep };
  api(isDemo() ? 'api/demo/account' + demoQuery() : `api/rooms/${code()}/account`)
    .then((d) => { if (cur.key === key) { cur.data = d; render(); } })
    .catch(() => { if (cur.key === key) { cur.data = { error: true }; render(); } });
  return keep;
}

/** 실패한 묶음을 버려 다음 account() 가 다시 받게 */
export const retryAccount = () => { cur = { key: '', room: '', data: null }; };
