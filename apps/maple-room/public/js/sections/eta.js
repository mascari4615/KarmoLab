// 예상 적중 기록 (3차 C27, Strava 기록 예측). 레벨에 도착한 날, 7일 전에 보였을 예상 날짜와 실제 차이
// 값은 서버 /spotlight eta (derive/eta-check.ts). 오차가 작은 순 = 「예측대로 사는 사람」
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf } from '../spotlight.js';

const diffText = (n) => (n === 0 ? '예상 그대로' : n > 0 ? `예상보다 ${n}일 빨리` : `예상보다 ${-n}일 늦게`);

export default {
  html: '<section data-group="성장" data-tab="예상 적중"><div class="sec-head"><h2>예상 적중 기록</h2><span class="badge" id="etRange">기간</span></div><div id="etaBox"></div></section>',
  render() {
    const el = $('etaBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const e = d.eta;
    $('etRange').textContent = `${md(e.from)} ~ ${md(e.to)}`;
    if (!e.ready) { el.innerHTML = `<div class="empty">기록이 ${e.ahead}일 넘게 쌓인 뒤 레벨업하면 ${e.ahead}일 전 예상과 견줘요</div>`; return; }
    const ok = e.members.filter((m) => m.hits.length);
    const row = (m) => {
      const h = m.hits[0];
      return `<li class="sx-et"><div class="sx-ws-head"><span class="sp-who"><i style="background:${colorById(m.id)}"></i>${esc(nameOf(d, m.id))}</span><span class="sx-et-mae">평균 <b class="num">${m.mae}일</b> 차이</span></div>`
        + `<p class="sx-et-last">Lv.${h.lv} ${md(h.d)} 도착, ${e.ahead}일 전 예상 ${md(h.predicted)} <b class="${h.diff > 0 ? 'sx-up' : h.diff < 0 ? 'sx-down' : ''}">${diffText(h.diff)}</b></p>`
        + (m.hits.length > 1 ? `<p class="sx-et-more">${m.hits.slice(1).map((x) => `Lv.${x.lv} ${x.diff === 0 ? '적중' : x.diff > 0 ? '+' + x.diff : x.diff}`).join(', ')}</p>` : '') + '</li>';
    };
    const none = e.members.filter((m) => !m.hits.length);
    el.innerHTML = `<ul class="sp-list">${ok.map(row).join('')}</ul>`
      + (none.length ? `<p class="sec-note">아직 판정 없음: ${none.map((m) => esc(nameOf(d, m.id))).join(', ')}</p>` : '')
      + `<p class="sec-note">예상 = 도착 ${e.ahead}일 전의 최근 7일 평균이 그대로 이어진다고 본 날짜 (고지 사다리와 같은 셈, 다음 레벨 하나 단위). + 는 예상보다 빨리. 최근 5개 평균, 기록 구멍 사이 도착은 빼요</p>`;
  },
};
