// 너만 있고 나는 없는 (3차 C31, Steam 업적 친구 비교). 두 사람을 고르면 단계 칭호, 연속 성장 단계, 레벨 고지 중 한쪽만 가진 것
// 값은 서버 /spotlight only (derive/only-you.ts, 모든 짝을 미리 계산). 칭호 단계는 단계 칭호 구역과 같은 셈
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, oneChips } from '../spotlight.js';

let pickA = '';
let pickB = '';

const item = (x) => `<li><span class="sx-oy-l">${esc(x.label)}</span><b class="sx-oy-t">${esc(x.tierLabel)}</b>${x.other ? `<small>상대 ${esc(x.other)}</small>` : ''}</li>`;

export default {
  html: '<section data-group="경쟁" data-tab="너만 있는 것"><div class="sec-head"><h2>너만 있고 나는 없는</h2><span class="badge" id="oyRange">기간</span></div><div id="onlyBox"></div></section>',
  render() {
    const el = $('onlyBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const o = d.only;
    $('oyRange').textContent = `${md(o.from)} ~ ${md(o.to)}`;
    if (!o.ready || o.order.length < 2) { el.innerHTML = '<div class="empty">기록 둘째 날부터, 두 사람 사이에 한쪽만 받은 단계 칭호와 고지를 견줘요</div>'; return; }
    if (!o.order.includes(pickA)) pickA = o.order[0];
    if (!o.order.includes(pickB) || pickB === pickA) pickB = o.order.find((id) => id !== pickA);
    // 짝 열쇠는 멤버 순서 앞 + 뒤
    const flip = o.order.indexOf(pickA) > o.order.indexOf(pickB);
    const p = o.pairs[flip ? `${pickB}|${pickA}` : `${pickA}|${pickB}`];
    const mine = flip ? p.b : p.a;
    const theirs = flip ? p.a : p.b;
    const col = (id, list) => {
      const peak = p.peaks && p.peaks.who === id ? `<li><span class="sx-oy-l">레벨 고지</span><b class="sx-oy-t">${p.peaks.n === 1 ? `Lv.${p.peaks.hi}` : `Lv.${p.peaks.lo}~${p.peaks.hi}`}</b><small>${num(p.peaks.n)}개</small></li>` : '';
      return `<div class="sx-oy-col"><h3 class="sp-sub"><span class="sp-who"><i style="background:${colorById(id)}"></i>${esc(nameOf(d, id))}</span>만 가진 것</h3>`
        + (list.length || peak ? `<ul class="sx-oy">${peak}${list.map(item).join('')}</ul>` : '<p class="sp-lead">상대에게 없는 것이 없어요</p>') + '</div>';
    };
    el.innerHTML = `<div class="sp-chips" data-row="a">${oneChips(d, pickA, o.order)}</div><div class="sp-chips" data-row="b">${oneChips(d, pickB, o.order.filter((id) => id !== pickA))}</div>`
      + `<div class="sx-oy-cols">${col(pickA, mine)}${col(pickB, theirs)}</div>`
      + '<p class="sec-note">위 줄이 나, 아래 줄이 상대. 칭호 단계는 단계 칭호 구역과 같은 셈 (최근 120일), 상대가 낮은 단계면 상대 단계를 붙임. 고지는 두 사람 레벨 사이의 5단위 레벨</p>';
    el.onclick = (e) => {
      const b = e.target.closest('[data-id]');
      if (!b) return;
      if (b.closest('[data-row="a"]')) pickA = b.dataset.id; else pickB = b.dataset.id;
      this.render();
    };
  },
};
