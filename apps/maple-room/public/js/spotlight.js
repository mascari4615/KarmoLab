// 3차 아이디어 묶음 (서버 /spotlight) 받기와 보관, 구역 공용 도구. 구역 awards, h2h, formcard, quadrant, style, expshare, gauge, forecast, splits 가 spotlight() 로 읽음
// 보는 사람 기간 (core.js viewerPeriod) 을 여기서 붙임 (core.js api 의 기간 경로 목록은 공용 파일이라 건드리지 않음)
// 방, 기간, 서버 rev, 기록 기준 시각이 바뀌면 (core.js dataKey) 다시 받고, 받은 뒤 render() 한 번
// 모양은 css/sections/spotlight.css (sp- 접두)
import { state, api, isDemo, demoQuery, code, render, colorOf, esc, dataKey, viewerPeriod } from './core.js';

let cur = { key: '', room: '', data: null };

const roomId = () => (isDemo() ? 'demo' + demoQuery() : code());
const keyOf = () => roomId() + '|' + dataKey() + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '') + m.series.length).join(',');

function path() {
  const base = isDemo() ? 'api/demo/spotlight' + demoQuery() : `api/rooms/${code()}/spotlight`;
  const p = viewerPeriod();
  return p ? base + (base.includes('?') ? '&' : '?') + `from=${p.from}&to=${p.to}` : base;
}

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
/** 직업 첫 글자 (그림 대신 점 안 글자) */
export const initialOf = (d, id) => (d.members.find((m) => m.id === id)?.cls || nameOf(d, id) || '?').slice(0, 1);
/** 글 안의 사람: 색 점 + 이름 */
export const who = (d, id) => `<span class="sp-who"><i style="background:${colorById(id)}"></i>${esc(nameOf(d, id))}</span>`;
/** 멤버 하나 고르기 칩 줄 (data-id) */
export const oneChips = (d, picked, ids = d.members.map((m) => m.id)) => ids.map((id) => `<button type="button" class="chip${id === picked ? '' : ' off'}" data-id="${esc(id)}" aria-pressed="${id === picked}"><i style="background:${colorById(id)}"></i>${esc(nameOf(d, id))}</button>`).join('');
/** SVG 를 그릴 폭 (숨은 동안 0 이면 기본값) */
export const widthOf = (el, fallback = 340) => Math.max(240, Math.round(el?.clientWidth || fallback));
