// 이번 주 노력 범위 (3차 C14, Strava 상대 노력). 이번 주 합을 지난 3주 (같은 날 수) 최소~최대 띠 위 점으로
// 값은 서버 /spotlight effort (derive/effort-range.ts). 목요일 (주 첫날) 이면 막 끝난 지난 주 전체
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf } from '../spotlight.js';

const WHERE = { below: '평소 아래', inside: '평소 범위', above: '평소 위' };

export default {
  html: '<section data-group="기록" data-tab="노력 범위"><div class="sec-head"><h2>이번 주 노력 범위</h2><span class="badge" id="efWeek">이번 주</span></div><div id="effortBox"></div></section>',
  render() {
    const el = $('effortBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const e = d.effort;
    $('efWeek').textContent = `${e.lastWeek ? '지난 주' : '이번 주'} ${md(e.week)} ~ ${md(e.to)}`;
    const ok = e.rows.filter((r) => r.ready);
    if (!ok.length) { el.innerHTML = '<div class="empty">지난 주 기록이 2주 이상 쌓이면 이번 주가 평소 범위 안인지 보여요</div>'; return; }
    const row = (r) => {
      const top = Math.max(+r.hi, +r.now, 1) * 1.08;
      const p = (v) => ((+v / top) * 100).toFixed(1);
      return `<li class="sx-ef"><div class="sx-ws-head"><span class="sp-who"><i style="background:${colorById(r.id)}"></i>${esc(nameOf(d, r.id))}</span><b class="sx-ef-w ${r.where}">${WHERE[r.where]}</b></div>`
        + `<div class="sx-ef-track" title="지난 ${r.past}주 ${esc(r.loText)} ~ ${esc(r.hiText)}"><span class="sx-ef-band" style="left:${p(r.lo)}%;width:${Math.max(1, p(r.hi) - p(r.lo)).toFixed(1)}%"></span><i class="sx-ef-dot" style="left:${p(r.now)}%;background:${colorById(r.id)}"></i></div>`
        + `<div class="sx-ef-nums"><span>이번 <b class="num">${esc(r.nowText)}</b></span><span>지난 ${r.past}주 ${esc(r.loText)} ~ ${esc(r.hiText)}</span></div></li>`;
    };
    const wait2 = e.rows.filter((r) => !r.ready);
    el.innerHTML = `<ul class="sp-list">${ok.map(row).join('')}</ul>`
      + (wait2.length ? `<p class="sec-note">아직: ${wait2.map((r) => esc(nameOf(d, r.id))).join(', ')}</p>` : '')
      + `<p class="sec-note">띠 = 지난 3주의 같은 ${e.days}일 (목요일부터) 합의 최저~최고 (쉰 주 포함), 점 = ${e.lastWeek ? '지난 주' : '이번 주'}. 실제로 잰 날만 더하고, 아직 안 끝난 오늘은 빼요</p>`;
  },
};
