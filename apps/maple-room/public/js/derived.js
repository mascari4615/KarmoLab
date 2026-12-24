// 파생 묶음 (서버 /derived) 받기와 보관
// 방, 갱신 시각, 멤버 기록 길이가 바뀌면 다시 받음. 받은 뒤 render() 한 번
import { state, api, isDemo, demoQuery, code, render, dataKey } from './core.js';

let cur = { key: '', room: '', data: null };

const roomId = () => (isDemo() ? 'demo' + demoQuery() : code());
const keyOf = () => roomId() + '|' + dataKey() + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '') + m.series.length).join(',');

/** 묶음. 처음 받는 중이면 null, 실패면 { error: true }. 같은 방을 다시 받는 동안은 앞 묶음 */
export function derived() {
  if (!state.room) return null;
  const key = keyOf();
  if (cur.key === key) return cur.data;
  const keep = cur.room === roomId() ? cur.data : null;
  cur = { key, room: roomId(), data: keep };
  api(isDemo() ? 'api/demo/derived' + demoQuery() : `api/rooms/${code()}/derived`)
    .then((d) => { if (cur.key === key) { cur.data = d; render(); } })
    .catch(() => { if (cur.key === key) { cur.data = { error: true }; render(); } });
  return keep;
}

/** 실패한 묶음을 버려 다음 derived() 가 다시 받게 */
export const retryDerived = () => { cur = { key: '', room: '', data: null }; };
