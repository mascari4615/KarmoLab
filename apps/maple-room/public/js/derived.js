// 파생 묶음 (서버 /derived) 받기와 보관. 구역은 derived() 로 읽고, 없으면 notReady() 안내
// 방, 갱신 시각, 멤버 기록 길이가 바뀌면 다시 받음. 받은 뒤 render() 한 번
// 모양은 css/sections/derived.css (dv- 접두) + app.css 공용 클래스
import { state, api, isDemo, demoQuery, code, render, colorOf, esc } from './core.js';

let cur = { key: '', room: '', data: null };

const roomId = () => (isDemo() ? 'demo' + demoQuery() : code());
const keyOf = () => roomId() + '|' + state.room.refreshedAt + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '') + m.series.length).join(',');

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

/** 아직 없거나 실패면 빈 상태 html, 있으면 null */
export function notReady(d) {
  if (!d) return '<div class="empty">계산하는 중이에요</div>';
  if (d.error) return '<div class="empty">계산 결과를 못 받았어요. 새로 고침하면 다시 받아요</div>';
  return null;
}

const byId = (id) => state.room.members.find((m) => m.id === id);
export const colorById = (id) => { const m = byId(id); return m ? colorOf(m) : 'var(--fg-3)'; };
/** 글 안의 사람: 색 점 + 이름 */
export const who = (id, name) => `<span class="dv-who"><i style="background:${colorById(id)}"></i>${esc(name)}</span>`;
/** 사람 칩 (고정) */
export const personChip = (id, name, extra = '') => `<span class="chip static"><i style="background:${colorById(id)}"></i>${esc(name)}${extra}</span>`;
/** 총 경험치 순위 순서의 멤버 목록 */
export const ranked = (d) => d.members.filter((m) => d.exp[m.id]).sort((a, b) => d.exp[a.id].rank - d.exp[b.id].rank);
/** 사람 고르기 칩 줄. picked 에 든 사람만 켜짐 */
export const pickChips = (list, picked) => list.map((m) => `<button type="button" class="chip${picked.includes(m.id) ? '' : ' off'}" data-id="${esc(m.id)}" aria-pressed="${picked.includes(m.id)}"><i style="background:${colorById(m.id)}"></i>${esc(m.name)}</button>`).join('');
/** SVG 좌표계 폭 = 실제 폭 (chart.js 와 같은 방식) */
export const svgWidth = (svg, min = 300) => Math.max(min, Math.round(svg.getBoundingClientRect().width) || 600);
export const shortDate = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
/** 억 단위 수 (race 값) -> 「1.2조」, 「3,098억」, 1억 미만은 「1억 미만」 */
export const eok = (v) => {
  if (v == null || !Number.isFinite(v)) return '-';
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 10000) return s + (a / 10000).toFixed(a >= 100000 ? 0 : 1) + '조';
  if (a < 1) return a === 0 ? '0' : '1억 미만';
  return s + Math.round(a).toLocaleString('ko-KR') + '억';
};
