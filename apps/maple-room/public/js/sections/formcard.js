// 폼 카드 (3차 C5, op.gg 최근 전적 대 시즌). 최근 7일과 기간 전체를 지표 넷으로 나란히, 차이는 화살표
// 값은 서버 /spotlight form (derive/form.ts). 기간은 보는 사람 기간 (없으면 방 시즌)
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, initialOf } from '../spotlight.js';
import { currentGame } from '../games.js';

const ARROW = { up: '▲', down: '▼', flat: '-' };

export default {
  html: '<section data-group="경쟁" data-tab="폼 카드"><div class="sec-head"><h2>요즘 폼</h2><span class="badge" id="fmRange">최근 7일</span></div><div id="formcard"></div></section>',
  render() {
    const el = $('formcard');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const f = d.form;
    $('fmRange').textContent = `${md(f.recentFrom)} ~ ${md(f.to)}`;
    const ready = f.rows.filter((r) => r.ready);
    if (!ready.length) { el.innerHTML = `<div class="empty">기록 ${f.rules.recent + 2}일째부터, 최근 7일을 기간 전체와 비교해요</div>`; return; }
    const card = (r) => `<li class="sp-fm" style="--c:${colorById(r.id)}">`
      + `<div class="sp-fm-head"><i class="sp-dot" style="--c:${colorById(r.id)}">${esc(initialOf(d, r.id))}</i><b>${esc(nameOf(d, r.id))}</b><span class="sp-tag fm-${r.trend}">${ARROW[r.trend]} ${esc(f.labels[r.trend])}</span></div>`
      + `<table class="sp-fm-t"><thead><tr><th></th><th>최근 7일</th><th>기간</th><th></th></tr></thead><tbody>`
      // 7일당 레벨업 줄은 레벨이 있는 게임 (메이플) 에만
      + r.metrics.filter((m) => currentGame() === 'maple' || m.key !== 'ups').map((m) => `<tr><th>${esc(m.label)}</th><td class="num"><b>${esc(m.recent)}</b></td><td class="num">${esc(m.season)}</td><td class="num sp-fm-d fm-${m.dir}">${m.dir === 'flat' ? '' : ARROW[m.dir] + ' '}${esc(m.delta)}</td></tr>`).join('')
      + '</tbody></table></li>';
    const wait2 = f.rows.filter((r) => !r.ready);
    el.innerHTML = `<ul class="sp-fms">${ready.map(card).join('')}</ul>`
      + (wait2.length ? `<p class="sec-note">아직 비교 못 함: ${wait2.map((r) => `${esc(nameOf(d, r.id))} (${esc(r.need)})`).join(', ')}</p>` : '')
      + `<p class="sec-note">하루 평균이 기간보다 ${f.rules.swing}% 넘게 많으면 상승세, 적으면 하락세. 실제로 잰 날만 셈 (나눠 채운 날 제외)</p>`;
  },
};
