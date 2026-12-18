// 요일별 활동 (일일 성장량 합). 멤버 x 요일 열지도, 진할수록 많이. 멤버마다 가장 많은 요일에 점
// 구멍 뒤 점은 여러 날 몰림이라 빼고 바로 전날과 이어진 날만 더함
import { $, esc, fix, series, dailyExact, shownMembers, visible, colorOf } from '../core.js';

const NAMES = ['일', '월', '화', '수', '목', '금', '토'];

export default {
  html: '<section id="dowBox" data-group="성장" data-tab="요일"><div class="sec-head"><h2>요일별 활동</h2><span class="badge" title="칸 색이 진할수록 그 요일에 많이 오름. 점은 그 멤버가 가장 많이 오른 요일">진할수록 많이, 점 = 최다</span></div><div id="dow" class="heat"></div></section>',
  render({ empty, emptyText }) {
    $('dowBox').classList.toggle('hide', !visible().length);
    const el = $('dow');
    if (empty) { el.innerHTML = `<div class="none span-all">${esc(emptyText)}</div>`; return; }
    // 아무도 이어진 이틀 기록이 없으면 멤버마다 같은 안내를 되풀이하지 않고 한 줄
    if (!shownMembers().some((m) => dailyExact(series(m)).some((v) => v != null))) { el.innerHTML = '<div class="empty span-all">요일별 활동은 기록이 이틀 쌓이는 내일부터 보여요</div>'; return; }
    let html = '<span></span>' + NAMES.map((n, i) => `<span class="h${i === 0 || i === 6 ? ' we' : ''}">${n}</span>`).join('');
    shownMembers().forEach((m) => {
      const s = series(m), dl = dailyExact(s), sum = Array(7).fill(0);
      s.forEach((p, i) => { if (dl[i] != null) sum[new Date(p.d + 'T00:00:00Z').getUTCDay()] += dl[i]; });
      const mx = Math.max(...sum);
      const c = colorOf(m);
      html += `<span class="nm" style="color:${c}">${esc(m.name)}</span>`;
      if (!dl.some((v) => v != null)) { html += '<span class="none">기록이 이틀 이상 쌓이면 보여요</span>'; return; }
      html += sum.map((v, i) => {
        const k = mx > 0 ? v / mx : 0;
        // 0 은 바탕 그대로, 나머지는 15~100% 농도
        const bg = k > 0 ? `background:color-mix(in srgb,${c} ${Math.round(15 + k * 85)}%,var(--surface-2))` : '';
        return `<span class="c${mx > 0 && v === mx ? ' top' : ''}" style="${bg}" title="${esc(m.name)} ${NAMES[i]}요일 +${esc(fix(v, 2))}"></span>`;
      }).join('');
    });
    el.innerHTML = html;
  },
};
