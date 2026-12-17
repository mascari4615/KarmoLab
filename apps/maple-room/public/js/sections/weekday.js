// 요일별 활동 (일일 성장량 합) 막대
import { $, esc, fix, series, dailyOf, shownMembers, colorOf } from '../core.js';

const NAMES = ['일', '월', '화', '수', '목', '금', '토'];

export default {
  html: '<section><h2>요일별 활동 (일일 성장량 합)</h2><div id="dow"></div></section>',
  render({ empty }) {
    const el = $('dow'); el.innerHTML = '';
    if (empty) return;
    shownMembers().forEach((m) => {
      const s = series(m), dl = dailyOf(s), sum = Array(7).fill(0);
      s.forEach((p, i) => { if (dl[i] != null) sum[new Date(p.d + 'T00:00:00Z').getUTCDay()] += dl[i]; });
      const mx = Math.max(...sum, 0.0001);
      const d = document.createElement('div'); d.className = 'dowrow';
      const enough = dl.some((v) => v != null);
      d.innerHTML = `<span class="who">${esc(m.name)}</span>` + (enough
        ? `<div class="bars">${sum.map((v, i) => `<div title="${esc(NAMES[i])} ${esc(fix(v, 2))}"><span style="height:${Math.max(2, v / mx * 34)}px;background:${colorOf(m)}"></span><small>${esc(NAMES[i])}</small></div>`).join('')}</div>`
        : '<span class="sub" style="margin:0">기록이 이틀 이상 쌓이면 보입니다</span>');
      el.appendChild(d);
    });
  },
};
