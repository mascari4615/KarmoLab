// 같은 레벨대 전투력 백분위 (B7). 「Lv.260~264 친구방 캐릭터 중 상위 18%」. 표본 = 서비스 모든 방 캐릭터 (이름 없이), 30명 미만 레벨대는 숨김
// 값은 서버 /insights powerRank (derive/power-rank.ts). 모의 방은 가상 표본
import { $, esc, isDemo } from '../core.js';
import { num } from '../format.js';
import { insights, waitHtml, who } from '../insights.js';

export default {
  html: '<section data-group="성장" data-tab="전투력 백분위"><div class="sec-head"><h2>레벨대 전투력 백분위</h2><span class="badge" id="prTotal"></span></div><div id="powerrank"></div></section>',
  render() {
    const el = $('powerrank');
    const d = insights();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const P = d.powerRank;
    $('prTotal').textContent = `${isDemo() ? '가상 표본' : '친구방 전체'} ${num(P.total)}명`;
    const rows = [...P.rows].sort((a, b) => (a.top ?? 999) - (b.top ?? 999));
    if (rows.every((r) => r.top == null)) {
      el.innerHTML = `<div class="empty">같은 레벨대 (5단위) 캐릭터가 친구방 전체에 ${P.rules.minSample}명 모이면 백분위를 보여요. 지금 가장 많은 레벨대 ${num(Math.max(0, ...rows.map((r) => r.sample)))}명</div>`;
      return;
    }
    el.innerHTML = '<ul class="in-list">' + rows.map((r) => `<li class="in-col"><div class="in-row">${who(d, r.memberId)}${r.band ? `<small class="num">Lv.${r.band[0]}~${r.band[1]}</small>` : ''}<span class="in-right">${r.top == null ? `<small>${r.band ? `표본 ${num(r.sample)}명, ${P.rules.minSample}명부터` : '전투력 기록 없음'}</small>` : `<b class="num">상위 ${num(r.top)}%</b><small class="num">${num(r.sample)}명 중</small>`}</span></div>`
      + (r.top == null ? '' : `<div class="in-meter" role="img" aria-label="상위 ${r.top}%"><i style="width:${Math.max(2, 100 - r.top + 1)}%"></i></div>`) + '</li>').join('') + '</ul>'
      + `<p class="sec-note">${isDemo() ? '모의 방은 실제 캐릭터가 아닌 가상 표본으로 계산해요. ' : ''}표본 = 모든 친구방 캐릭터의 최근 14일 안 마지막 전투력 (숨긴 멤버 제외, 같은 캐릭터는 한 번). 이름과 방은 안 보여요</p>`;
  },
};
