// 경쟁 놀이 묶음 (서버 /contests) 받기와 보관. 구역 duel, tournament, league, backdrop, pacer, sunday, convert, fortune 이 contests() 로 읽음
// 방, 갱신 시각, 멤버 기록 길이가 바뀌면 다시 받고, 받은 뒤 render() 한 번 (derived.js 와 같은 방식)
// 모양은 css/sections/contests.css (ct- 접두) + app.css 공용 클래스
import { state, api, isDemo, demoQuery, code, render, colorOf, esc, periodKey } from './core.js';

let cur = { key: '', room: '', data: null };

const roomId = () => (isDemo() ? 'demo' + demoQuery() : code());
const keyOf = () => roomId() + '|' + periodKey() + '|' + state.room.refreshedAt + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '') + m.series.length).join(',');

/** 묶음. 처음 받는 중이면 null, 실패면 { error: true } */
export function contests() {
  if (!state.room) return null;
  const key = keyOf();
  if (cur.key === key) return cur.data;
  const keep = cur.room === roomId() ? cur.data : null;
  cur = { key, room: roomId(), data: keep };
  api(isDemo() ? 'api/demo/contests' + demoQuery() : `api/rooms/${code()}/contests`)
    .then((d) => { if (cur.key === key) { cur.data = d; render(); } })
    .catch(() => { if (cur.key === key) { cur.data = { error: true }; render(); } });
  return keep;
}

/** 아직 없거나 실패면 빈 상태 html, 있으면 null */
export function waitHtml(d) {
  if (!d) return '<div class="empty">계산하는 중이에요</div>';
  if (d.error) return '<div class="empty">계산 결과를 못 받았어요. 새로 고침하면 다시 받아요</div>';
  return null;
}

const byId = (id) => state.room.members.find((m) => m.id === id);
export const colorById = (id) => { const m = byId(id); return m ? colorOf(m) : 'var(--fg-3)'; };
export const nameOf = (d, id) => d.members.find((m) => m.id === id)?.name ?? '';
/** 글 안의 사람: 색 점 + 이름 */
export const who = (d, id) => `<span class="ct-who"><i style="background:${colorById(id)}"></i>${esc(nameOf(d, id))}</span>`;
export const shortDate = (s) => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const dow = (s) => DOW[new Date(s + 'T00:00:00Z').getUTCDay()];
/** 두 사람 고르기 칩 줄 */
export const pickChips = (d, picked) => d.members.map((m) => `<button type="button" class="chip${picked.includes(m.id) ? '' : ' off'}" data-id="${esc(m.id)}" aria-pressed="${picked.includes(m.id)}"><i style="background:${colorById(m.id)}"></i>${esc(m.name)}</button>`).join('');
const BACKDROPS = ['lv250', 'lv260', 'lv270', 'lv280', 'lv290'];
/** 순위 줄 배경 클래스 (B10, css/sections/contests.css). rank.js 가 줄에 붙임. 묶음이 없거나 해금 전이면 빈 문자열 */
export function backdropClass(id) {
  const d = contests();
  const cur = d && !d.error ? d.backdrops.find((r) => r.memberId === id)?.current : null;
  return BACKDROPS.includes(cur) ? ` bd bd-${cur}` : '';
}
