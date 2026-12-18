// 점수 분해 막대 (B12). 우리만의 점수 1000 을 축별 기여 (총 경험치, 전투력, 꾸준함, 심볼, 헥사) 누적 막대로 + 다음 등급까지 필요한 양
// 값은 서버 /insights scoreParts (derive/score-parts.ts)
import { $, esc } from '../core.js';
import { num } from '../format.js';
import { insights, waitHtml, who } from '../insights.js';

const AXIS = ['exp', 'power', 'steady', 'symbol', 'hexa'];

export default {
  html: '<section data-group="경쟁" data-tab="점수 분해"><div class="sec-head"><h2>점수 분해</h2><span class="badge">1000 중 축별</span></div><div id="scoreparts"></div></section>',
  render() {
    const el = $('scoreparts');
    const d = insights();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const sp = d.scoreParts;
    if (sp.hidden || !sp.rows.length) { el.innerHTML = '<div class="empty">점수는 기록 둘째 날부터 매겨요. 그때 어느 축에서 몇 점이 나왔는지 보여요</div>'; return; }
    const legend = sp.rows[0].parts.map((p) => `<span class="in-key"><i class="ax-${AXIS.includes(p.axis) ? p.axis : 'exp'}"></i>${esc(p.label)} <small class="num">${num(p.max)}</small></span>`).join('');
    el.innerHTML = `<div class="in-legend">${legend}</div><ul class="in-list">`
      + sp.rows.map((r) => `<li class="in-col"><div class="in-row">${who(d, r.memberId)}<span class="badge">${esc(r.grade)}</span><b class="in-right num">${num(r.score)}</b></div>`
        + `<div class="in-bar" role="img" aria-label="${esc(r.parts.map((p) => `${p.label} ${p.points}점`).join(', '))}">${r.parts.map((p) => `<i class="ax-${esc(p.axis)}" style="width:${(p.points / 10).toFixed(1)}%" title="${esc(p.label)} ${p.points}"></i>`).join('')}</div>`
        + (r.next ? `<small class="in-sub">다음 등급 ${esc(r.next.grade)}까지 <b class="num">${num(r.next.need)}점</b>${r.next.hints.length ? `: ${r.next.hints.map((h) => esc(h.text)).join(' 또는 ')}` : ''}</small>` : '<small class="in-sub">맨 위 등급</small>')
        + '</li>').join('')
      + '</ul><p class="sec-note">축마다 방 1등 = 만점. 힌트는 다른 사람 값이 그대로일 때 그 축 하나로 채우는 양 (방 1등을 넘어야 하면 빼요)</p>';
  },
};
