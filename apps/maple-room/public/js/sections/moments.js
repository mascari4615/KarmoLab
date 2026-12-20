// 방 명장면 다섯 (3차 C13, 기억할 날 아카이브). 방이 가장 많이 오른 날, 레벨업 많은 날, 1, 2등이 붙은 날, 함께 오른 날, 방 최고 하루
// 값은 서버 /spotlight moments (derive/moments.ts). 기간은 보는 사람 기간 (없으면 방 시즌)
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf } from '../spotlight.js';

const WD = ['일', '월', '화', '수', '목', '금', '토'];
const wd = (d) => WD[new Date(d + 'T00:00:00Z').getUTCDay()];

export default {
  html: '<section data-group="기록" data-tab="명장면"><div class="sec-head"><h2>방 명장면</h2><span class="badge" id="mmRange">기간</span></div><div id="momentsBox"></div></section>',
  render() {
    const el = $('momentsBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const m = d.moments;
    $('mmRange').textContent = `${md(m.from)} ~ ${md(m.to)}`;
    if (!m.ready) { el.innerHTML = '<div class="empty">기록 이틀째부터</div>'; return; }
    const card = (c) => `<li class="sx-mm" style="--c:${colorById(c.ids[0])}">`
      + `<span class="sp-aw-label">${esc(c.label)}</span>`
      + `<b class="sx-mm-day num">${md(c.d)} <small>${wd(c.d)}</small></b>`
      + `<span class="sp-aw-val">${esc(c.value)}</span>`
      + `<span class="sx-mm-who">${c.ids.slice(0, 4).map((id) => `<span class="sp-who"><i style="background:${colorById(id)}"></i>${esc(nameOf(d, id))}</span>`).join('')}${c.ids.length > 4 ? `<small>외 ${c.ids.length - 4}명</small>` : ''}</span>`
      + `<small>${esc(c.note)}</small></li>`;
    el.innerHTML = `<ul class="sx-mms">${m.cards.map(card).join('')}</ul>`
      + `<p class="sec-note">실측일 ${m.days}일 중 선정 (오늘 제외). 같은 값은 늦은 날. 방 최다 성장일의 사람 = 그날 1등</p>`;
  },
};
