// 방의 여러 계산 묶음 (서버 /spotlight) 받기와 보관
// 방, 서버 rev, 기록 기준 시각이 바뀌면 (core.js dataKey) 다시 받고, 받은 뒤 render() 한 번
import { state, api, isDemo, demoQuery, code, render, dataKey } from './core.js';

let cur = { key: '', room: '', data: null };

const roomId = () => (isDemo() ? 'demo' + demoQuery() : code());
const keyOf = () => roomId() + '|' + dataKey() + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '') + m.series.length).join(',');

const path = () => (isDemo() ? 'api/demo/spotlight' + demoQuery() : `api/rooms/${code()}/spotlight`);

/** 묶음. 처음 받는 중이면 null, 실패면 { error: true } */
export function spotlight() {
  if (!state.room) return null;
  const key = keyOf();
  if (cur.key === key) return cur.data;
  const keep = cur.room === roomId() ? cur.data : null;
  cur = { key, room: roomId(), data: keep };
  api(path())
    .then((d) => { if (cur.key === key) { cur.data = d; render(); } })
    .catch(() => { if (cur.key === key) { cur.data = { error: true }; render(); } });
  return keep;
}

/** 실패한 묶음을 버려 다음 spotlight() 가 다시 받게 */
export const retrySpotlight = () => { cur = { key: '', room: '', data: null }; };
