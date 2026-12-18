// 컨디션 그래프 (3차 C19, Strava Fitness & Freshness). 한 사람의 28일 지수 평균 (굵은 선) 과 7일 지수 평균 (점선), 차이가 폼
// 값은 서버 /spotlight condition (derive/condition.ts). 평소 하루 = 100. 아래 줄은 모두의 지금 폼
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, oneChips, widthOf } from '../spotlight.js';
import { lineSvg } from '../spotdraw.js';

let picked = null;
const formText = (f) => (f > 10 ? `달아오름 +${Math.round(f)}` : f < -10 ? `식는 중 ${Math.round(f)}` : `평소대로 ${f > 0 ? '+' : ''}${Math.round(f)}`);

export default {
  html: '<section data-group="성장" data-tab="컨디션"><div class="sec-head"><h2>컨디션</h2><span class="badge" id="cdRange">기간</span></div><div id="condBox"></div></section>',
  render() {
    const el = $('condBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const c = d.condition;
    $('cdRange').textContent = `${md(c.from)} ~ ${md(c.to)}`;
    const ok = c.members.filter((m) => m.ready);
    if (!ok.length) { el.innerHTML = '<div class="empty">기록 7일부터 최근 기세와 긴 체력을 두 선으로 견줘요</div>'; return; }
    if (!ok.some((m) => m.id === picked)) picked = ok[0].id;
    const m = ok.find((x) => x.id === picked);
    const col = colorById(m.id);
    // 눈금은 고른 사람 기준 (방 전체 최대로 잡으면 평소대로인 사람 선이 바닥에 붙음)
    const top = Math.max(150, ...[...m.long, ...m.short].filter((v) => v != null));
    const yMax = Math.ceil(top / 50) * 50;
    const svg = lineSvg(c.dates, [
      { color: col, vals: m.long, bold: true, title: '28일 평균' },
      { color: col, vals: m.short, dash: true, title: '7일 평균' },
    ], { W: widthOf(el), H: 180, yMin: 0, yMax, base: 100, fmt: (v) => String(Math.round(v)), label: `${nameOf(d, m.id)} 컨디션` });
    el.innerHTML = `<div class="sp-chips">${oneChips(d, picked, ok.map((x) => x.id))}</div>` + svg
      + `<div class="sp-legend"><span><i style="background:${col}"></i>28일 평균 (체력)</span><span><i class="sx-dash" style="--c:${col}"></i>7일 평균 (기세)</span></div>`
      + `<ul class="sp-list">${ok.map((x) => `<li><span class="sp-who"><i style="background:${colorById(x.id)}"></i>${esc(nameOf(d, x.id))}</span><span class="sp-right"><b class="num ${x.form > 10 ? 'sx-up' : x.form < -10 ? 'sx-down' : ''}">${formText(x.form)}</b></span></li>`).join('')}</ul>`
      + '<p class="sec-note">그 사람 평소 하루 = 100 (점선 가로줄). 7일 평균이 28일 평균 위면 요즘 평소보다 달리는 중. 폼 = 7일 - 28일</p>';
    el.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) { picked = b.dataset.id; this.render(); } };
  },
};
