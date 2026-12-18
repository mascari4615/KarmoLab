// 90일 터줏대감 (4차 D13, Strava Local Legend). 최근 90일 성장한 날 최다에 월계관, 2등이 며칠 더 오르면 뺏는지
// 값은 서버 /spotlight laurel (derive/laurel.ts)
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, who, nameOf } from '../spotlight.js';

export default {
  html: '<section data-group="기록" data-tab="90일 터줏대감"><div class="sec-head"><h2>90일 터줏대감</h2><span class="badge" id="lrWin">90일</span></div><div id="laurelBox"></div></section>',
  render() {
    const el = $('laurelBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const l = d.laurel;
    $('lrWin').textContent = l.full ? `${md(l.from)} 부터 90일` : `${md(l.from)} 부터 ${num(l.window)}일`;
    if (!l.ready) { el.innerHTML = '<div class="empty">하루가 끝난 성장일이 생기면 세기 시작해요 (오늘은 내일 셈)</div>'; return; }
    const top = l.rows[0].days;
    const row = (r) => `<li>${who(d, r.id)}${l.leaders.includes(r.id) ? '<span class="d4-laurel">월계관</span>' : ''}<span class="sp-right"><b class="num">${num(r.days)}일</b></span><span class="d4-bar d4-lr" aria-hidden="true"><i style="width:${top ? ((r.days / top) * 100).toFixed(1) : 0}%"></i></span></li>`;
    const chase = l.chase ? `<p class="d4-pd-run">${esc(nameOf(d, l.chase.id))}, ${num(l.chase.need)}일 더 오르면 월계관</p>` : '';
    el.innerHTML = chase + `<ul class="sp-list d4-lrs">${l.rows.map(row).join('')}</ul>`
      + '<p class="sec-note">최근 90일 (기간 안) 실제 하루 증가가 0 보다 큰 날 수. 얼마나 올랐는지는 안 봐요. 뺏는 날 수는 지금 월계관이 더 안 오른다는 가정. 구경만 멤버는 빠져요</p>';
  },
};
