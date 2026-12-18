// 기간 왕관 격자 (3차 C1, Spotify Wrapped Party 의 상). 분야마다 1등 카드와 2등과의 격차, 아래에 사람별 왕관 수
// 값은 서버 /spotlight awards (derive/awards.ts). 기간은 보는 사람 기간 (없으면 방 시즌)
import { $, esc } from '../core.js';
import { num, md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, initialOf } from '../spotlight.js';

const face = (d, id) => `<i class="sp-dot" style="--c:${colorById(id)}">${esc(initialOf(d, id))}</i>`;

export default {
  html: '<section data-group="경쟁" data-tab="왕관 격자"><div class="sec-head"><h2>분야별 1등</h2><span class="badge" id="awRange">기간</span></div><div id="awards"></div></section>',
  render() {
    const el = $('awards');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const a = d.awards;
    $('awRange').textContent = `${md(a.from)} ~ ${md(a.to)}`;
    if (!a.awards.some((x) => x.ready)) { el.innerHTML = '<div class="empty">기록 둘째 날부터 분야별 1등이 채워져요. 안정왕과 막판 스퍼트는 7일부터</div>'; return; }
    const card = (x) => {
      if (!x.ready) return `<li class="sp-aw off" title="${esc(x.desc)}"><span class="sp-aw-label">${esc(x.label)}</span><span class="sp-aw-need">${esc(x.need)}</span></li>`;
      const names = x.leaders.map((id) => esc(nameOf(d, id))).join(', ');
      return `<li class="sp-aw" title="${esc(x.desc)}" style="--c:${colorById(x.leaders[0])}">`
        + `<span class="sp-aw-label">${esc(x.label)}</span>`
        + `<span class="sp-aw-who" title="${names}">${x.leaders.slice(0, 3).map((id) => face(d, id)).join('')}<b>${names}</b></span>`
        + `<span class="sp-aw-val num">${esc(x.text)}</span>`
        + (x.note ? `<small>${esc(x.note)}</small>` : '')
        + `<small>${x.second ? `2등 ${esc(nameOf(d, x.second.id))}, ${esc(x.gapText)}` : esc(x.gapText)}</small></li>`;
    };
    const counts = a.counts.filter((c) => c.n > 0);
    el.innerHTML = `<ul class="sp-awards">${a.awards.map(card).join('')}</ul>`
      + (counts.length ? `<div class="sp-crowns">${counts.map((c) => `<span class="chip static"><i style="background:${colorById(c.id)}"></i>${esc(nameOf(d, c.id))} <b class="num">${num(c.n)}</b></span>`).join('')}</div>` : '')
      + '<p class="sec-note">고른 기간 전체로 셈 (오늘 칭호는 하루). 동점이면 모두 1등. 구경만 멤버는 빠져요</p>';
  },
};
