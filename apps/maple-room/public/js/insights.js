// 기록 해설 묶음 (서버 /insights) 받기와 보관. 구역 tiers, scoreparts, chemistry, bestruns, daynote, ladder, rings, markers, powerrank, boundary 가 insights() 로 읽음
// 방, 기간, 서버 rev, 기록 기준 시각 (core.js dataKey), 멤버 기록 길이가 바뀌면 다시 받고, 받은 뒤 render() 한 번 (contests.js 와 같은 방식)
// 보는 사람 기간은 core.js api 가 붙임 (PERIOD_ENDPOINTS)
// 모양은 css/sections/insights.css (in- 접두) + app.css 공용 클래스
import { state, api, isDemo, demoQuery, code, render, colorOf, esc, dataKey } from './core.js';

let cur = { key: '', room: '', data: null };

const roomId = () => (isDemo() ? 'demo' + demoQuery() : code());
const keyOf = () => roomId() + '|' + dataKey() + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '') + m.series.length).join(',');

/** 묶음. 처음 받는 중이면 null, 실패면 { error: true } */
export function insights() {
  if (!state.room) return null;
  const key = keyOf();
  if (cur.key === key) return cur.data;
  const keep = cur.room === roomId() ? cur.data : null;
  cur = { key, room: roomId(), data: keep };
  api(isDemo() ? 'api/demo/insights' + demoQuery() : `api/rooms/${code()}/insights`)
    .then((d) => { if (cur.key === key) { cur.data = d; render(); } })
    .catch(() => { if (cur.key === key) { cur.data = { error: true }; render(); } });
  return keep;
}

/** 아직 없거나 실패면 빈 상태 html, 멤버가 없으면 그 안내, 있으면 null */
export function waitHtml(d) {
  if (!d) return '<div class="empty">계산하는 중이에요</div>';
  if (d.error) return '<div class="empty">계산 결과를 못 받았어요. 새로 고침하면 다시 받아요</div>';
  if (!d.members.length) return '<div class="empty">멤버를 넣으면 채워져요</div>';
  return null;
}

const byId = (id) => state.room.members.find((m) => m.id === id);
export const colorById = (id) => { const m = byId(id); return m ? colorOf(m) : 'var(--fg-3)'; };
export const nameOf = (d, id) => d.members.find((m) => m.id === id)?.name ?? '';
/** 글 안의 사람: 색 점 + 이름 */
export const who = (d, id) => `<span class="in-who"><i style="background:${colorById(id)}"></i>${esc(nameOf(d, id))}</span>`;
/** 멤버 하나 고르기 칩 줄 (data-id) */
export const oneChips = (d, picked, ids = d.members.map((m) => m.id)) => ids.map((id) => `<button type="button" class="chip${id === picked ? '' : ' off'}" data-id="${esc(id)}" aria-pressed="${id === picked}"><i style="background:${colorById(id)}"></i>${esc(nameOf(d, id))}</button>`).join('');
/** 단계 칩 (동, 은, 금, 무지개) */
export const tierChip = (tier, label) => (tier ? `<span class="in-tier t-${esc(tier)}">${esc(label)}</span>` : '');
