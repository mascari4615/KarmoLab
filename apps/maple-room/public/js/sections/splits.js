// 레벨 스플릿 (3차 C9, 러닝 앱 구간 기록). 고른 멤버가 레벨 하나에 걸린 날을 가로 막대로, 앞 레벨보다 빠르면 초록
// 값은 서버 /spotlight splits (derive/level-splits.ts). 최근 12레벨, 지금 레벨 진행 중은 점선 막대
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, oneChips } from '../spotlight.js';

let picked = '';

export default {
  html: '<section data-group="성장" data-tab="레벨 스플릿"><div class="sec-head"><h2>레벨 스플릿</h2><span class="badge" id="spRange">기간</span></div><div id="splits"></div></section>',
  render() {
    const el = $('splits');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const s = d.splits;
    $('spRange').textContent = `${md(s.from)} ~ ${md(s.to)}`;
    const ok = s.members.filter((m) => m.splits.length);
    if (!ok.length) { el.innerHTML = '<div class="empty">기록을 시작하고 레벨업을 두 번 하면 첫 스플릿이 생겨요 (시작한 레벨은 언제 닿았는지 몰라서)</div>'; return; }
    if (!ok.some((m) => m.id === picked)) picked = ok[0].id;
    const me = ok.find((m) => m.id === picked);
    const max = Math.max(1, ...me.splits.map((x) => x.days), me.ongoing?.days ?? 0);
    const c = colorById(me.id);
    const row = (lv, days, cls, extra) => `<li class="sp-sp ${cls}"><span class="sp-sp-lv num">Lv.${lv}</span><span class="sp-sp-bar"><i style="width:${Math.max(3, (days / max) * 100)}%;--c:${c}"></i></span><span class="sp-sp-d num">${days}일${extra}</span></li>`;
    el.innerHTML = `<div class="sp-chips">${oneChips(d, picked, ok.map((m) => m.id))}</div>`
      + `<p class="sp-lead">${esc(nameOf(d, me.id))}, 레벨 하나에 평균 <b class="num">${me.avg}일</b></p>`
      + `<ol class="sp-sps">${me.splits.map((x) => row(x.lv, x.days, x.faster ? 'fast' : x.faster === false && x.days > 0 ? 'slow' : '', x.approx ? ' 쯤' : '')).join('')}`
      + (me.ongoing ? row(me.ongoing.lv + 1, me.ongoing.days, 'now', ' 째') : '') + '</ol>'
      + '<p class="sec-note">초록은 바로 앞 레벨보다 빨리 올린 레벨. 마지막 점선 줄은 지금 올리는 중인 레벨. 쯤은 기록이 빈 날 사이에 닿아 하루 이틀 어긋날 수 있음. 기록을 시작한 레벨은 언제 닿았는지 몰라 그다음 레벨부터</p>';
    el.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) { picked = b.dataset.id; this.render(); } };
  },
};
