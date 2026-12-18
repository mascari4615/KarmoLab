// 짝 연속판 (4차 D6, Duolingo Friend Streak). 방 모든 두 사람 짝의 둘 다 오른 날 연속, 오늘 한쪽만 올랐으면 남은 사람 차례
// 값은 서버 /spotlight pairs (derive/pair-streaks.ts)
import { $, esc } from '../core.js';
import { num } from '../format.js';
import { spotlight, waitHtml, who, nameOf } from '../spotlight.js';

export default {
  html: '<section data-group="주간" data-tab="짝 연속"><div class="sec-head"><h2>짝 연속</h2><span class="badge" id="psCount">짝</span></div><div id="pairStreakBox"></div></section>',
  render() {
    const el = $('pairStreakBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const r = d.pairs;
    $('psCount').textContent = `짝 ${num(r.total)}개`;
    if (r.total === 0) { el.innerHTML = '<div class="empty">멤버가 둘 이상이면 짝마다 연속이 생겨요</div>'; return; }
    if (!r.ready || !r.pairs.length) { el.innerHTML = '<div class="empty">두 사람이 같은 날 함께 오르면 짝 연속이 시작돼요</div>'; return; }
    const day = d.past ? '그날' : '오늘';
    const state = (p) => (p.state === 'both' ? `<span class="d4-up">${day} 이어짐</span>` : p.state === 'broken' ? '<span class="d4-down">끊김</span>' : p.state === 'one' ? `${esc(nameOf(d, p.turn))} 차례` : `${day} 둘 다 아직`);
    const row = (p) => `<li><span class="d4-pair">${who(d, p.a)}${who(d, p.b)}</span><span class="sp-right"><b class="num">${num(p.now)}일</b>${state(p)}${p.best > p.now ? `, 최장 ${num(p.best)}일` : ''}</span></li>`;
    el.innerHTML = `<ul class="sp-list">${r.pairs.map(row).join('')}</ul>`
      + `<p class="sec-note">같은 날 둘 다 오르면 하루. 지금 연속 순으로 ${num(r.pairs.length)}짝 (최장 ${r.min}일 이상인 짝만)</p>`;
  },
};
