// 계정 묶음 (서버 /account: 심볼 숙제, 주간 서버 순위와 업적, 장비 전당) 받기와 보관
// 구역 homework, server, trophy, hall 이 account() 로 읽음. records.js 와 같은 방식 (방이나 기록이 바뀌면 다시, 받은 뒤 render 한 번)
// 모양은 css/sections/account.css (ac- 접두) + app.css 공용 클래스
import { state, api, isDemo, code, demoQuery, render, colorOf, esc, dataKey } from './core.js';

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

/** 아직 없거나 실패면 빈 상태 html, 있으면 null */
export function waitHtml(d) {
  if (!d) return '<div class="empty">계산 중</div>';
  if (d.error) return '<div class="empty">계정 정보 받기 실패</div>';
  return null;
}

const byId = (id) => state.room.members.find((m) => m.id === id);
export const colorById = (id) => { const m = byId(id); return m ? colorOf(m) : '#6f7a86'; };
/** 사람 칩 (고정) */
export const personChip = (id, name) => `<span class="chip static"><i style="background:${colorById(id)}"></i>${esc(name)}</span>`;
// 날짜와 정수 쉼표. 정본은 format.js
export { md as shortDate, num } from './format.js';
