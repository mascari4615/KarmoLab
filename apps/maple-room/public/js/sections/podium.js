// 어제 시상식 (4차 D2). 어제 실제 하루 증가 3등, 2등, 1등을 눌러서 차례로 펼침. 방 합계, 쉰 사람, 1등 연속
// 값은 서버 /spotlight podium (derive/yesterday-podium.ts). 펼친 단계는 이 기기 메모리에만 (날짜가 바뀌면 처음부터)
import { $, esc } from '../core.js';
import { md, exp, num } from '../format.js';
import { spotlight, waitHtml, who, nameOf } from '../spotlight.js';
import { t } from '../games.js';

let shown = { d: '', n: 0 };

export default {
  html: '<section data-group="소식" data-tab="어제 시상식"><div class="sec-head"><h2>어제 시상식</h2><span class="badge" id="pdDay">어제</span></div><div id="podiumBox"></div></section>',
  render() {
    const el = $('podiumBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const p = d.podium;
    $('pdDay').textContent = md(p.d);
    if (!p.ready) { el.innerHTML = '<div class="empty">전날 하루 증가가 잡히면 1, 2, 3등을 펼쳐 봐요</div>'; return; }
    if (!p.podium.length) { el.innerHTML = `<div class="empty">${t('podiumRested', md(p.d))}</div>`; return; }
    // 3등부터 거꾸로 펼침. 지난 기간을 보는 중이면 처음부터 모두
    if (shown.d !== p.d) shown = { d: p.d, n: d.past ? 3 : 0 };
    const ranks = [...new Set(p.podium.map((x) => x.rank))].sort((a, b) => b - a);
    const open = new Set(ranks.slice(0, shown.n));
    const card = (rank) => {
      const xs = p.podium.filter((x) => x.rank === rank);
      const on = open.has(rank);
      return `<li class="d4-pd r${rank}${on ? ' on' : ''}"><span class="d4-pd-rank">${rank}등</span>`
        + (on ? `<div class="d4-pd-who">${xs.map((x) => who(d, x.id)).join('')}</div><b class="num">+${exp(xs[0].gain)}</b>` : '<div class="d4-pd-who d4-mute">누구일까요</div><b>?</b>') + '</li>';
    };
    const left = ranks.length - shown.n;
    const foot = [`방 합계 <b class="num">${exp(p.total)}</b>`, p.rested.length ? `쉰 사람 ${num(p.rested.length)}명` : '', p.unknown ? `기록 없음 ${num(p.unknown)}명` : ''].filter(Boolean).join(', ');
    const run = p.run && p.run.days > 1 && shown.n >= ranks.length ? `<p class="d4-pd-run">${esc(nameOf(d, p.run.id))} ${num(p.run.days)}일째 하루 1등</p>` : '';
    el.innerHTML = `<ol class="d4-pds">${[...ranks].reverse().map(card).join('')}</ol>`
      + (left > 0 ? `<button type="button" class="d4-btn" id="pdNext">${ranks[shown.n]}등 펼치기</button>` : '') + run
      + `<p class="sec-note">${foot}. 실제 하루 증가 (전날도 잰 날) 순, 같은 양은 같은 등수. 구경만 멤버는 빠져요</p>`;
    const btn = $('pdNext');
    if (btn) btn.onclick = () => { shown.n++; this.render(); };
  },
};
