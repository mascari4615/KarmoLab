// 1:1 라이벌. 두 명을 골라 총 경험치 비교 문장, 추월 예상, 숫자 카드. 값은 서버 /derived (rivals, exp)
// 기본은 순위 1, 2등. 새로 누른 사람이 들어오고 먼저 고른 사람이 빠짐. 고른 두 명은 이 구역 안에서만 기억
import { $, esc } from '../core.js';
import { derived, notReady, who, ranked, pickChips } from '../derived.js';
import { lv, tidy } from '../format.js';

let pick = [];

function card(d, id) {
  const m = d.members.find((x) => x.id === id), e = d.exp[id];
  return `<div class="dv-card"><small>${e.rank}위</small><b>${who(id, m.name)}</b>`
    + `<div class="num">${lv(e.lv, e.rate)}</div>`
    + `<div class="num">총 경험치 ${esc(tidy(e.formatExp))}</div>`
    + `<div class="muted num">${esc(d.firstDay ? '오늘 증가는 내일부터' : '오늘 ' + tidy(e.todayGainText ?? '기록 없음'))}</div>`
    + `<div class="muted num">7일 평균 ${esc(e.paceText ?? '기록 2일부터')}</div></div>`;
}

export default {
  html: '<section data-group="경쟁" data-tab="라이벌"><div class="sec-head"><h2>1:1 라이벌</h2><span class="badge">두 명 고르기</span></div><div id="rival"></div></section>',
  render() {
    const el = $('rival');
    const d = derived();
    const wait = notReady(d);
    if (wait) { el.innerHTML = wait; return; }
    const list = ranked(d);
    if (list.length < 2) { el.innerHTML = '<div class="empty">멤버가 두 명부터 비교해요</div>'; return; }
    pick = pick.filter((id) => d.exp[id]);
    for (const m of list) if (pick.length < 2 && !pick.includes(m.id)) pick.push(m.id);
    const order = d.members.map((m) => m.id);
    const [a, b] = [...pick].sort((x, y) => order.indexOf(x) - order.indexOf(y));
    const pair = d.rivals[`${a}|${b}`];
    const [hi, lo] = pair && pair.higher === b ? [b, a] : [a, b];
    el.innerHTML = `<div class="chips" id="rivalPick">${pickChips(list, pick)}</div>`
      + `<p class="dv-big mt-3">${esc(pair ? pair.text : '')}</p>`
      + (pair && pair.forecast ? `<p class="dv-line">${esc(pair.forecast)}</p>` : '')
      + `<div class="dv-cards">${card(d, hi)}${card(d, lo)}</div>`;
    for (const btn of el.querySelectorAll('#rivalPick button')) btn.onclick = () => {
      const id = btn.dataset.id;
      if (pick.includes(id)) return;
      pick = [pick[1], id];
      this.render();
    };
  },
};
