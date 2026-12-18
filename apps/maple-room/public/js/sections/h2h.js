// 상대 전적표 (3차 C2, Chess.com 상대 전적). 멤버 x 멤버 격자, 칸 = 줄 사람 기준 승-패 (무는 title)
// 그날 둘 다 기록이 있으면 각자 평소 (기간 평균) 대비 더 많이 한 쪽이 승. 값은 서버 /spotlight h2h (derive/h2h.ts)
import { $, esc } from '../core.js';
import { num } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, initialOf } from '../spotlight.js';

export default {
  html: '<section data-group="경쟁" data-tab="상대 전적"><div class="sec-head"><h2>상대 전적</h2><span class="badge">줄 기준 승-패</span></div><div id="h2h"></div></section>',
  render() {
    const el = $('h2h');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const h = d.h2h;
    if (d.members.length < 2) { el.innerHTML = '<div class="empty">멤버가 두 명부터 전적을 매겨요</div>'; return; }
    if (!h.games || h.order.length < 2) { el.innerHTML = '<div class="empty">기록 둘째 날부터 하루 한 판씩 전적이 쌓여요. 오늘 실시간 기록은 하루가 끝난 뒤 판정</div>'; return; }
    const cell = (a, b) => {
      if (a === b) return '<span class="sp-h-self"></span>';
      const c = h.cells.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
      const [w, l] = c.a === a ? [c.w, c.l] : [c.l, c.w];
      const games = w + l;
      const share = games ? w / games : 0.5;
      const tone = !games ? 'even' : share > 0.5 ? 'win' : share < 0.5 ? 'lose' : 'even';
      return `<span class="sp-h-cell ${tone}" style="--s:${Math.round(Math.abs(share - 0.5) * 200)}%" title="${esc(nameOf(d, a))} 대 ${esc(nameOf(d, b))}: ${num(w)}승 ${num(c.d)}무 ${num(l)}패"><b class="num">${num(w)}-${num(l)}</b></span>`;
    };
    const head = (id) => `<i class="sp-dot" style="--c:${colorById(id)}" title="${esc(nameOf(d, id))}">${esc(initialOf(d, id))}</i>`;
    const n = h.order.length;
    el.innerHTML = `<div class="sp-h-wrap"><div class="sp-h" style="--n:${n}">`
      + '<span></span>' + h.order.map((id) => `<span class="sp-h-top">${head(id)}</span>`).join('')
      + h.order.map((a) => `<span class="sp-h-left">${head(a)}<small>${esc(nameOf(d, a))}</small></span>` + h.order.map((b) => cell(a, b)).join('')).join('')
      + '</div></div>'
      + `<ul class="sp-list">${h.rows.map((r, i) => `<li><span class="sp-rank num">${i + 1}</span><span class="sp-who"><i style="background:${colorById(r.id)}"></i>${esc(nameOf(d, r.id))}</span><span class="sp-right"><b class="num">${r.pct == null ? '-' : num(r.pct) + '%'}</b>${num(r.w)}승 ${num(r.d)}무 ${num(r.l)}패</span></li>`).join('')}</ul>`
      + (h.waiting.length ? `<p class="sec-note">아직 판이 없어 빠진 멤버: ${h.waiting.map((id) => esc(nameOf(d, id))).join(', ')} (기록 둘째 날부터, 오늘 실시간 기록은 하루가 끝난 뒤)</p>` : '')
      + '<p class="sec-note">그날 둘 다 기록이 있으면 한 판. 각자 기간 평균 대비 더 많이 오른 쪽이 승이라 레벨 차이는 상관없어요. 승률은 무를 빼고</p>';
  },
};
