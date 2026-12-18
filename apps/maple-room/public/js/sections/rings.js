// 활동 링 셋 (B23). 멤버마다 오늘 링 셋: 경험치 (평소 대비), 숙제 (심볼 성장 지역), 접속 (넥슨 7일 접속 표시). 값이 있는 링이 모두 닫힌 날은 별
// 값은 서버 /insights rings (derive/rings.ts). 아래 7칸은 최근 7일 별
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { insights, waitHtml, who } from '../insights.js';

// 링 하나: 반지름 r, 값 0~100, null 이면 점선 바탕만
function ring(r, v, cls) {
  const c = 2 * Math.PI * r;
  const bg = `<circle r="${r}" class="in-ring-bg${v == null ? ' none' : ''}"/>`;
  if (v == null) return bg;
  return bg + `<circle r="${r}" class="in-ring ${cls}" stroke-dasharray="${((Math.max(0, Math.min(100, v)) / 100) * c).toFixed(1)} ${c.toFixed(1)}"/>`;
}

const rings = (x) => `<svg class="in-rings" viewBox="-24 -24 48 48" aria-hidden="true"><g transform="rotate(-90)">${ring(20, x.exp, 'r-exp')}${ring(14, x.homework, 'r-hw')}${ring(8, x.access, 'r-acc')}</g></svg>`;
const pct = (v) => (v == null ? '모름' : v + '%');

export default {
  html: '<section data-group="기록" data-tab="활동 링"><div class="sec-head"><h2>활동 링</h2><span class="badge" id="ringDay"></span></div><div id="rings"></div></section>',
  render() {
    const el = $('rings');
    const d = insights();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const R = d.rings;
    $('ringDay').textContent = `${md(R.asOf)} 기준, 별 = 셋 다 닫힘`;
    const legend = '<div class="in-legend"><span class="in-key"><i class="r-exp"></i>경험치 (평소만큼)</span><span class="in-key"><i class="r-hw"></i>숙제 (심볼)</span><span class="in-key"><i class="r-acc"></i>접속 (7일 안)</span></div>';
    const first = R.members.every((m) => m.today.exp == null && m.days.every((x) => x.exp == null));
    el.innerHTML = legend + (first ? '<div class="empty">경험치 링은 기록 둘째 날부터 채워져요. 숙제 링은 심볼 기록이 이틀 쌓이면</div>' : '')
      + '<ul class="in-list">' + R.members.map((m) => {
        const t = m.today;
        const hw = m.homeworkLatest;
        const hwText = t.homework != null ? `숙제 ${t.homeworkText}` : hw ? `숙제 ${hw.text ?? pct(hw.pct)} (${md(hw.d)})` : '숙제 모름';
        return `<li>${rings(t)}<div class="in-col">${who(d, m.memberId)}<small class="in-sub num">경험치 ${pct(t.exp)}, ${esc(hwText)}, 접속 ${t.access == null ? '모름' : t.access ? '함' : '안 함'}</small>`
          + `<span class="in-stars" aria-label="최근 7일 별 ${m.stars}개">${m.days.map((x) => `<i class="${x.star ? 'on' : x.exp == null ? 'none' : ''}" title="${esc(md(x.d))}">${x.star ? '★' : '-'}</i>`).join('')}</span></div></li>`;
      }).join('') + '</ul>'
      + '<p class="sec-note">경험치 = 그날 증가 / 평소 하루 (결투와 같은 기준). 숙제 = 전날 대비 성장한 심볼 지역 / 만렙 아닌 지역 (확정값이라 하루 늦음). 접속 = 넥슨이 주는 최근 7일 접속 여부라 하루 단위는 아님</p>';
  },
};
