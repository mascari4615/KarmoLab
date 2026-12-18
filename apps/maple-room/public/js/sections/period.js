// 보는 사람 기간 칩 (2026-12-18 사용자 결정 「기본방장 설정하되, 유저가 원하는 기간설정가능하게」)
// 방장 시즌 기간이 기본. 보는 사람은 이 기기 화면에서만 7일, 30일, 직접 고른 기간으로 바꿈
// 고른 값 = 주소 # 뒤 질의 (?from=&to=) + localStorage (core.js viewerPeriod, setViewerPeriod). 읽기 API 에 from, to 가 붙음
// 서버가 아직 기간 질의를 모르면 (응답에 period 가 없으면) 칩째 숨김. 공유와 투표는 늘 방 기본 (core.js PERIOD_PATH)
// 자리: 방 머리 아래 (구역 카드가 아니라 셸 한 줄이라 <section> 이 아님)
import { $, esc, state, viewerPeriod, setViewerPeriod, lastPoint } from '../core.js';
import { derived } from '../derived.js';
import { md } from '../format.js';

let custom = false;

const shift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// 방 기록의 마지막 날 (7일, 30일의 끝)
const lastDay = () => state.room.members.reduce((end, m) => { const d = m.series.length ? lastPoint(m).d : ''; return d > end ? d : end; }, '');

export default {
  html: '<div id="periodBar" class="period hide" role="group" aria-label="보는 기간"></div>',
  render() {
    const el = $('periodBar');
    // 방 머리 아래로 한 번 옮김
    const head = document.querySelector('.room-head');
    if (head && el.parentElement !== head) head.appendChild(el);
    const d = derived();
    const period = state.room?.period || (d && !d.error ? d.period : null);
    if (!period || !state.room.members.length) { el.classList.add('hide'); return; }
    el.classList.remove('hide');
    const mine = viewerPeriod();
    const viewer = period.source === 'viewer' && mine;
    const kind = viewer ? mine.kind || 'custom' : 'season';
    const chip = (k, label) => `<button type="button" data-k="${k}" class="${kind === k || (k === 'custom' && custom && !viewer) ? 'on' : ''}" aria-pressed="${kind === k}">${label}</button>`;
    const range = `${md(period.from)} ~ ${md(period.to)}`;
    el.innerHTML = `<div class="seg">${chip('season', '시즌')}${chip('7', '7일')}${chip('30', '30일')}${chip('custom', '직접')}</div>${viewer ? '' : `<span class="period-range num">${esc(range)}</span>`}`
      + (custom ? `<div class="period-pick"><input type="date" id="periodFrom" aria-label="시작일" value="${esc(mine?.from || period.from)}" max="${esc(lastDay())}"><span aria-hidden="true">~</span><input type="date" id="periodTo" aria-label="끝날" value="${esc(mine?.to || period.to)}" max="${esc(lastDay())}"><button type="button" class="small primary" id="periodApply">보기</button></div>` : '')
      + (viewer ? `<p class="period-note" title="${esc(range)}">내 기간으로 보는 중<button type="button" class="link" id="periodReset">기본으로</button></p>` : '');
    el.querySelector('.seg').onclick = (e) => {
      const b = e.target.closest('button[data-k]');
      if (!b) return;
      const k = b.dataset.k;
      if (k === 'custom') { custom = !custom; this.render(); return; }
      custom = false;
      if (k === 'season') { setViewerPeriod(null); return; }
      const to = lastDay();
      setViewerPeriod({ from: shift(to, 1 - Number(k)), to, kind: k });
    };
    const apply = $('periodApply');
    if (apply) apply.onclick = () => {
      const from = $('periodFrom').value, to = $('periodTo').value;
      if (!from || !to || from > to) return;
      custom = false;
      setViewerPeriod({ from, to, kind: 'custom' });
    };
    const reset = $('periodReset');
    if (reset) reset.onclick = () => { custom = false; setViewerPeriod(null); };
  },
};
