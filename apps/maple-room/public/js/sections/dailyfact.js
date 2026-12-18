// 오늘의 숨은 통계 (4차 D5, D31). 날짜마다 바뀌는 방 통계 한 줄, 「다른 통계」 로 다음 후보
// 값은 서버 /spotlight fact (derive/daily-fact.ts). 글자는 여기서 key 와 수로
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, nameOf } from '../spotlight.js';

const WD = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
const TEXT = {
  toprun: (d, f) => `${esc(nameOf(d, f.id))} ${num(f.n)}일째 하루 1등`,
  avglv: (d, f) => `방 평균 레벨 ${f.n.toFixed(1)}`,
  spread: (d, f) => `방 최고와 최저 레벨 차이 ${num(f.n)}`,
  longrest: (d, f) => `가장 길게 쉰 기록: ${esc(nameOf(d, f.id))} ${num(f.n)}일 연속`,
  levelups: (d, f) => `기간 방 레벨업 합 ${num(f.n)}번`,
  bestwd: (d, f) => `방이 가장 많이 오르는 요일은 ${WD[f.n]}`,
  active: (d, f) => `잰 ${num(f.extra)}일 중 누군가 오른 날 ${num(f.n)}%`,
};
let cur = { d: '', i: -1 };

export default {
  html: '<section data-group="소식" data-tab="숨은 통계"><div class="sec-head"><h2>오늘의 숨은 통계</h2><span class="badge" id="dfDay">오늘</span></div><div id="dailyFactBox"></div></section>',
  render() {
    const el = $('dailyFactBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const f = d.fact;
    $('dfDay').textContent = md(f.d);
    if (!f.ready) { el.innerHTML = '<div class="empty">멤버가 둘이거나 기록 둘째 날부터 숨은 통계가 나와요</div>'; return; }
    if (cur.d !== f.d) cur = { d: f.d, i: f.pick };
    const x = f.facts[cur.i % f.facts.length];
    el.innerHTML = `<p class="d4-fact">${TEXT[x.key](d, x)}</p>`
      + (f.facts.length > 1 ? `<button type="button" class="d4-btn" id="dfNext">다른 통계 (${(cur.i % f.facts.length) + 1}/${f.facts.length})</button>` : '')
      + '<p class="sec-note">날마다 하나를 골라 보여요. 기간 안 기록으로 셈</p>';
    const b = $('dfNext');
    if (b) b.onclick = () => { cur.i++; this.render(); };
  },
};
