// 주중 주말 나눠 보기 (3차 C28, Chess.com 백 / 흑). 각자 주중 (월~금) 과 주말 (토, 일) 하루 평균을 나란히, 주말 비율 순
// 값은 서버 /spotlight weeksplit (derive/week-split.ts)
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf } from '../spotlight.js';

const ratioText = (r) => (r.onlyWeekend ? '주말만' : r.ratio == null ? '-' : Math.abs(r.ratio - 1) < 0.15 ? '비슷' : r.ratio >= 1 ? `주말 ${Math.round(r.ratio * 10) / 10}배` : `주중 ${Math.round((1 / Math.max(r.ratio, 0.01)) * 10) / 10}배`);

export default {
  html: '<section data-group="기록" data-tab="주중 주말"><div class="sec-head"><h2>주중 대 주말</h2><span class="badge" id="wsRange">기간</span></div><div id="wsBox"></div></section>',
  render() {
    const el = $('wsBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const w = d.weeksplit;
    $('wsRange').textContent = `${md(w.from)} ~ ${md(w.to)}`;
    if (!w.ready) { el.innerHTML = '<div class="empty">실제 기록 7일과 주말 하루부터 주중과 주말을 나눠 봐요</div>'; return; }
    const max = Math.max(1, ...w.rows.flatMap((r) => [+r.weekday, +r.weekend]));
    const bar = (v, cls) => `<span class="sp-bar"><i class="${cls}" style="width:${Math.max(0, (+v / max) * 100).toFixed(1)}%"></i></span>`;
    const row = (r) => `<li class="sx-ws"><div class="sx-ws-head"><span class="sp-who"><i style="background:${colorById(r.id)}"></i>${esc(nameOf(d, r.id))}</span><b class="sx-ws-r">${ratioText(r)}</b></div>`
      + `<div class="sx-ws-line"><span class="sp-ax">주중</span>${bar(r.weekday, 'sx-wk')}<span class="num sx-ws-v">${esc(r.weekdayText)}</span></div>`
      + `<div class="sx-ws-line"><span class="sp-ax">주말</span>${bar(r.weekend, 'sx-we')}<span class="num sx-ws-v">${esc(r.weekendText)}</span></div></li>`;
    el.innerHTML = `<ul class="sp-list">${w.rows.map(row).join('')}</ul>`
      + (w.waiting.length ? `<p class="sec-note">아직: ${w.waiting.map((r) => esc(nameOf(d, r.id))).join(', ')}</p>` : '')
      + '<p class="sec-note">하루 평균은 실제로 잰 날만 (주중 월~금, 주말 토, 일). 요일 열지도보다 크게 두 덩어리로 견줌</p>';
  },
};
