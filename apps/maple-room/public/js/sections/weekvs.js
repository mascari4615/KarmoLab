// 지난 주 이맘때 비교 (4차 D9). 이번 주 목요일부터 지금까지 합 대 지난 주 같은 요일까지 합, 방 합계와 멤버별
// 값은 서버 /spotlight weekvs (derive/week-vs-last.ts)
import { $ } from '../core.js';
import { md, exp, num } from '../format.js';
import { spotlight, waitHtml, who } from '../spotlight.js';

const arrow = (r) => (r == null ? '<span class="d4-mute">비교 없음</span>' : r >= 1.05 ? `<span class="d4-up">${num(r * 100)}%</span>` : r <= 0.95 ? `<span class="d4-down">${num(r * 100)}%</span>` : `<span>${num(r * 100)}%</span>`);
const bar = (now, prev) => { const a = Number(now), b = Number(prev), m = Math.max(a, b) || 1; return `<span class="d4-vs" aria-hidden="true"><i class="now" style="width:${((a / m) * 100).toFixed(1)}%"></i><i class="prev" style="width:${((b / m) * 100).toFixed(1)}%"></i></span>`; };

export default {
  html: '<section data-group="주간" data-tab="지난 주 이맘때"><div class="sec-head"><h2>지난 주 이맘때보다</h2><span class="badge" id="wvDays">일</span></div><div id="weekVsBox"></div></section>',
  render() {
    const el = $('weekVsBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const v = d.weekvs;
    $('wvDays').textContent = `목요일부터 ${num(v.n)}일`;
    if (!v.ready) { el.innerHTML = '<div class="empty">지난 주 같은 날 기록이 생기면 나란히 견줘요</div>'; return; }
    const row = (r) => `<li><div class="d4-th-head">${who(d, r.id)}<span class="sp-right"><b class="num">${exp(r.now)}</b>${arrow(r.ratio)}</span></div>${bar(r.now, r.prev)}</li>`;
    el.innerHTML = `<div class="d4-vs-room"><span>방 합계</span><b class="num">${exp(v.room.now)}</b><small>지난 주 ${exp(v.room.prev)}</small>${arrow(v.room.ratio)}</div>`
      + `<ul class="sp-list d4-list">${v.rows.filter((r) => r.measured).map(row).join('')}</ul>`
      + `<p class="sec-note">이번 주 ${md(v.start)} ~ ${md(v.to)}${v.live ? ' (오늘은 지금까지)' : ''} 대 지난 주 ${md(v.prevStart)} ~ ${md(v.prevTo)}. 위 막대가 이번 주, 아래가 지난 주. % 는 지난 주 대비, 방 합계는 두 주 모두 잰 멤버만</p>`;
  },
};
