// 개인 기록 묶음 (서버 /records, WP8b) 받기와 보관. 구역 climb, grass, ghost, then-now 가 records() 로 읽음
// 방, 갱신 시각, 멤버 기록 길이가 바뀌면 다시 받고, 받은 뒤 render() 한 번 (derived.js 와 같은 방식)
// 모양은 css/sections/records.css (rc- 접두) + app.css 공용 클래스
import { state, api, isDemo, demoUrl, demoRoomId, code, render, colorOf, esc, periodKey } from './core.js';

let cur = { key: '', room: '', data: null };

const roomId = () => (isDemo() ? demoRoomId() : code());
const keyOf = () => roomId() + '|' + periodKey() + '|' + state.room.refreshedAt + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '') + m.series.length).join(',');

/** 묶음. 처음 받는 중이면 null, 실패면 { error: true } */
export function records() {
  if (!state.room) return null;
  const key = keyOf();
  if (cur.key === key) return cur.data;
  const keep = cur.room === roomId() ? cur.data : null;
  cur = { key, room: roomId(), data: keep };
  api(isDemo() ? demoUrl('api/demo/records') : `api/rooms/${code()}/records`)
    .then((d) => { if (cur.key === key) { cur.data = d; render(); } })
    .catch(() => { if (cur.key === key) { cur.data = { error: true }; render(); } });
  return keep;
}

/** 아직 없거나 실패면 빈 상태 html, 있으면 null */
export function waitHtml(d) {
  if (!d) return '<div class="empty">기록을 계산하는 중이에요</div>';
  if (d.error) return '<div class="empty">기록 계산 결과를 못 받았어요. 새로 고침하면 다시 받아요</div>';
  return null;
}

const byId = (id) => state.room.members.find((m) => m.id === id);
export const colorById = (id) => { const m = byId(id); return m ? colorOf(m) : '#6f7a86'; };
export const nameOf = (d, id) => d.members.find((m) => m.id === id)?.name ?? '';
// 날짜 「12/17」. 정본은 format.js
export { md as shortDate } from './format.js';
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const dow = (s) => DOW[new Date(s + 'T00:00:00Z').getUTCDay()];
/** 사람 칩 (고정) */
export const personChip = (id, name, extra = '') => `<span class="chip static"><i style="background:${colorById(id)}"></i>${esc(name)}${extra}</span>`;
/** 한 사람 고르기 칩 줄. data-id 로 고른 사람 */
export const pickRow = (list, picked) => list.map((m) => `<button type="button" class="chip${m.id === picked ? '' : ' off'}" data-id="${esc(m.id)}" aria-pressed="${m.id === picked}"><i style="background:${colorById(m.id)}"></i>${esc(m.name)}</button>`).join('');
/** 고른 사람이 목록에 없으면 앞 사람 */
export const keepPick = (list, picked, prefer) => (list.some((m) => m.id === picked) ? picked : (prefer && list.some((m) => m.id === prefer) ? prefer : list[0]?.id ?? ''));
/** 배수 표기: 1.32배, 1,833배 */
export const times = (x) => (x == null ? null : (x >= 100 ? Math.round(x).toLocaleString('ko-KR') : x >= 10 ? x.toFixed(1) : x.toFixed(2)) + '배');
