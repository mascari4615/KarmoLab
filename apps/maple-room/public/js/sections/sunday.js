// 썬데이 효과 판정 (B20). 일요일 하루 총 경험치 증가 / 그 앞 평일 평균. 2배 이상이면 칭호
// 기존 기록만 씀 (넥슨 추가 호출 0). 그 주에 썬데이 메이플 이벤트가 있었는지는 모르고 일요일이면 다 판정
import { $, esc } from '../core.js';
import { contests, waitHtml, who, shortDate } from '../contests.js';

let pick = 0;
const times = (x) => (x == null ? '평소 기록 부족' : x.toFixed(x >= 10 ? 1 : 2) + '배');

export default {
  html: '<section data-group="주간" data-tab="썬데이"><div class="sec-head"><h2>썬데이 효과</h2><span class="badge" id="sundayBadge">일요일 / 평소</span></div><div id="sunday"></div></section>',
  render() {
    const el = $('sunday');
    const d = contests();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const s = d.sunday;
    if (!s.days.length) {
      el.innerHTML = `<div class="empty">일요일 (${shortDate(s.nextSunday)}) 이 지나고 그 전날 기록까지 있으면 평소보다 몇 배 올랐는지 판정해요</div>`;
      return;
    }
    pick = Math.min(pick, s.days.length - 1);
    const day = s.days[pick];
    $('sundayBadge').textContent = `${shortDate(day.d)} 일요일`;
    el.innerHTML = (s.days.length > 1 ? `<div class="seg" id="sundayPick">${s.days.map((x, i) => `<button type="button" data-i="${i}" class="${i === pick ? 'on' : ''}">${shortDate(x.d)}</button>`).join('')}</div>` : '')
      + (day.best ? `<p class="ct-lead">${who(d, day.best)} ${esc(times(day.rows[0].ratio))}${day.rows[0].title ? ' <span class="badge acc">썬데이 효과</span>' : ''}</p>` : '')
      + `<ul class="ct-list">${day.rows.map((r) => `<li>${who(d, r.memberId)}${r.title ? '<span class="badge acc">썬데이 효과</span>' : ''}${r.live ? '<span class="badge">실시간</span>' : ''}<span class="ct-right"><b class="num">${esc(times(r.ratio))}</b><small class="num">${esc(r.gainText)}${r.usualText ? ` / 평소 ${esc(r.usualText)}` : ''}</small></span></li>`).join('')}</ul>`
      + '<p class="sec-note">평소 = 그 앞 7일 중 실제 하루 증가 평균 (일요일 빼고). 이벤트가 없던 일요일도 똑같이 판정해요</p>';
    for (const b of el.querySelectorAll('#sundayPick button')) b.onclick = () => { pick = +b.dataset.i; this.render(); };
  },
};
