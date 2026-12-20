// 성장 줄무늬 (3차 C10, 기후 줄무늬). 멤버 한 줄씩 기간 전체를 띠 한 장, 칸 색 = 그날 증가가 자기 평소의 몇 배
// 값은 서버 /spotlight stripes (derive/stripes.ts). 칸 글자: - 기록 없음, 0 쉼, 1 반 아래, 2 평소, 3 1.5배, 4 3배
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf } from '../spotlight.js';
import { t } from '../games.js';

const KEY = () => [['0', t('rest')], ['1', '평소 반 아래'], ['2', '평소'], ['3', '1.5배'], ['4', '3배 넘게']];

export default {
  html: '<section data-group="기록" data-tab="성장 줄무늬"><div class="sec-head"><h2>성장 줄무늬</h2><span class="badge" id="sbRange">기간</span></div><div id="stripeBox"></div></section>',
  render() {
    const el = $('stripeBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const s = d.stripes;
    $('sbRange').textContent = `${md(s.from)} ~ ${md(s.to)}`;
    if (!s.ready) { el.innerHTML = '<div class="empty">기록 둘째 날부터 하루 한 칸씩 줄무늬가 그려져요</div>'; return; }
    const row = (r) => `<li><span class="sp-who"><i style="background:${colorById(r.id)}"></i>${esc(nameOf(d, r.id))}</span>`
      + `<span class="sx-sb" role="img" aria-label="${esc(nameOf(d, r.id))} 줄무늬" style="--n:${s.dates}">${[...r.cells].map((c) => `<i class="sx-s${c === '-' ? 'x' : c}"></i>`).join('')}</span></li>`;
    el.innerHTML = `<ul class="sx-sbs">${s.rows.map(row).join('')}</ul>`
      + `<div class="sx-sb-foot"><span>${md(s.from)}</span><span>${md(s.to)}</span></div>`
      + `<div class="sp-legend">${KEY().map(([k, t]) => `<span><i class="sx-s${k}"></i>${t}</span>`).join('')}<span><i class="sx-sx"></i>기록 없음</span></div>`
      + `<p class="sec-note">한 칸이 하루, 색이 짙을수록 그 사람 평소보다 많이 오른 날 (사람마다 자기 평균이 기준)${s.cut ? '. 날이 많아 최근 90일만' : ''}</p>`;
  },
};
