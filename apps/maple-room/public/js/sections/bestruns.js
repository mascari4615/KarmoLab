// 구간 최고 기록 (B17). 최고 하루 옆에 최고 3일, 7일, 30일 연속 구간 합. 오늘 끝나는 구간이 최고를 넘으면 「오늘 경신」
// 값은 서버 /insights runs (derive/best-runs.ts)
import { $, esc } from '../core.js';
import { md, tidy } from '../format.js';
import { shiftDate } from '../dates.js';
import { insights, waitHtml, who } from '../insights.js';

let span = 7;

export default {
  html: '<section data-group="기록" data-tab="구간 최고"><div class="sec-head"><h2>구간 최고 기록</h2><span class="badge">연속 n일 합</span></div><div id="bestruns"></div></section>',
  render() {
    const el = $('bestruns');
    const d = insights();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const R = d.runs;
    const k = Math.max(0, R.spans.indexOf(span));
    const rows = R.members.map((m) => ({ m, r: m.runs[k] }));
    const has = rows.filter((x) => x.r.best).sort((a, b) => (BigInt(b.r.best.sum) > BigInt(a.r.best.sum) ? 1 : -1));
    const wait2 = rows.filter((x) => !x.r.best);
    const seg = `<div class="seg" id="runsSpan">${R.spans.map((s) => `<button type="button" data-s="${s}" class="${s === span ? 'on' : ''}">${s === 1 ? '하루' : s + '일'}</button>`).join('')}</div>`;
    const body = has.length
      ? '<ul class="in-list">' + has.map((x, i) => `<li><span class="in-rank">${i + 1}</span>${who(d, x.m.memberId)}${x.r.newToday ? '<span class="badge acc">오늘 경신</span>' : ''}<span class="in-right"><b class="num">${esc(tidy(x.r.best.sumText))}</b><small class="num">${span === 1 ? '' : `${esc(md(shiftDate(x.r.best.end, -(span - 1))))} ~ `}${esc(md(x.r.best.end))}${x.r.best.est ? ' 추정' : ''}</small></span></li>`).join('') + '</ul>'
      : `<div class="empty">${span === 1 ? '하루' : span + '일'} 구간은 하루 증가가 ${span}일 이어지면 채워져요${wait2.length ? ` (가장 빠른 사람 ${Math.min(...wait2.map((x) => x.r.waitDays))}일 뒤)` : ''}</div>`;
    const later = has.length && wait2.length ? `<p class="sec-note">아직: ${wait2.map((x) => `${esc(x.m.name)} ${x.r.waitDays}일 뒤`).join(', ')}</p>` : '';
    el.innerHTML = seg + body + later + '<p class="sec-note">구간 = 하루 증가가 빠짐없이 이어진 날들. 기록 빈 날을 나눠 채운 구간은 「추정」</p>';
    for (const b of el.querySelectorAll('#runsSpan button')) b.onclick = () => { span = +b.dataset.s; this.render(); };
  },
};

