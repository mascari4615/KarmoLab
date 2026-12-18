// 성장 궁합 % (B16). 두 사람의 하루 증가 모양 (각자 평균으로 나눔) 이 얼마나 닮았나. 최근 28일, 같이 본 날 7일부터
// 값은 서버 /insights chemistry (derive/chemistry.ts)
import { $, esc } from '../core.js';
import { num, md } from '../format.js';
import { insights, waitHtml, who } from '../insights.js';

const FIRST = 5;
let open = false;

export default {
  html: '<section data-group="기록" data-tab="궁합"><div class="sec-head"><h2>성장 궁합</h2><span class="badge" id="chemRange">최근 28일</span></div><div id="chemistry"></div></section>',
  render() {
    const el = $('chemistry');
    const d = insights();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const c = d.chemistry;
    $('chemRange').textContent = `${md(c.from)} ~ ${md(c.to)}`;
    if (d.members.length < 2) { el.innerHTML = '<div class="empty">멤버가 두 명부터 궁합을 재요</div>'; return; }
    if (!c.ready) { el.innerHTML = `<div class="empty">둘 다 기록이 있는 날이 ${c.rules.minDays}일이 되면 궁합을 재요 (지금 가장 많이 겹친 짝 ${num(c.mostDays)}일)</div>`; return; }
    const shown = open ? c.pairs : c.pairs.slice(0, FIRST);
    el.innerHTML = '<ul class="in-list">' + shown.map((p) => `<li>${who(d, p.a)}<span class="in-amp">&amp;</span>${who(d, p.b)}<span class="in-right">${p.pct == null ? `<small>${esc(p.text)}</small>` : `<b class="num">${num(p.pct)}%</b><small>${esc(p.text)}${p.levelUpsTogether ? `, 같은 날 레벨업 ${num(p.levelUpsTogether)}번` : ''}</small>`}</span></li>`).join('') + '</ul>'
      + (c.pairs.length > FIRST ? `<button type="button" class="small" id="chemMore">${open ? '접기' : `짝 ${num(c.pairs.length)}개 모두`}</button>` : '')
      + '<p class="sec-note">각자 평소 (28일 평균) 대비 많이 한 날과 적게 한 날이 겹치면 높아요. 레벨 차이는 상관없어요. 50% 는 서로 무관</p>';
    const more = $('chemMore');
    if (more) more.onclick = () => { open = !open; this.render(); };
  },
};
