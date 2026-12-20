// 헥사 코어 진행판 (3차 C23, 업적 세트 진행률). 코어 레벨 합 / (코어 수 x 30) 막대와 종류별
// 값은 서버 /spotlight hexa (derive/hexa-progress.ts). 육각형 헥사 축 (방 1등 대비) 과 달리 절대 완성도
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf } from '../spotlight.js';

export default {
  html: '<section data-group="장비" data-tab="헥사 진행"><div class="sec-head"><h2>헥사 코어 진행판</h2><span class="badge" id="hxRange">기간</span></div><div id="hexaProgBox"></div></section>',
  render() {
    const el = $('hexaProgBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const h = d.hexa;
    $('hxRange').textContent = `${md(h.from)} ~ ${md(h.to)}`;
    const ok = h.members.filter((m) => m.ready);
    const no = h.members.filter((m) => !m.ready);
    if (!ok.length) { el.innerHTML = `<div class="empty">헥사 코어 기록 대기${no.length ? ` (지금 ${no.length}명 코어 없음)` : ''}</div>`; return; }
    const row = (m) => `<li class="sx-hx"><div class="sx-ws-head"><span class="sp-who"><i style="background:${colorById(m.id)}"></i>${esc(nameOf(d, m.id))}</span><span class="sx-hx-p"><b class="num">${m.pct}%</b> ${num(m.levelSum)} / ${num(m.max)}</span></div>`
      + `<span class="sp-bar sx-hx-bar"><i style="width:${Math.max(1, m.pct)}%;background:${colorById(m.id)}"></i></span>`
      + `<p class="sx-hx-t">코어 ${m.cores}개${m.full ? `, 30레벨 ${m.full}개` : ''}${m.gain ? `, 기간 +${m.gain}레벨` : ''}. ${m.types.map((t) => `${esc(t.type)} ${t.pct}%`).join(', ')}</p></li>`;
    el.innerHTML = `<ul class="sp-list">${ok.map(row).join('')}</ul>`
      + (no.length ? `<p class="sec-note">판정 안 함: ${no.map((m) => `${esc(nameOf(d, m.id))} (${esc(m.why)})`).join(', ')}</p>` : '')
      + '<p class="sec-note">완성도 = 코어별 최대 30레벨 기준. 어제 확정값 기준</p>';
  },
};
