// 하루 경계 표시 (B11). 지금 숫자가 실시간인지, 어제 값이 언제 확정값으로 바뀌는지, 다음 확정 수집까지 남은 시간
// 값은 서버 /insights boundary (derive/day-boundary.ts). 남은 시간은 지금 시각 (KST) 으로 셈, 모의 방은 시계가 멈춰 있어 안 셈
import { $, esc, isDemo, state } from '../core.js';
import { md, clock, num } from '../format.js';
import { insights, waitHtml } from '../insights.js';

/** 다음 KST afterMin 분까지 남은 분 */
function minutesUntil(afterMin, now = Date.now()) {
  const kst = new Date(now + 9 * 3600e3);
  const cur = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  return (afterMin - cur + 1440) % 1440 || 1440;
}

export default {
  html: '<section data-group="소식" data-tab="하루 경계"><div class="sec-head"><h2>하루 경계</h2><span class="badge">날짜는 한국 시간</span></div><div id="boundary"></div></section>',
  render() {
    const el = $('boundary');
    const d = insights();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const b = d.boundary;
    const left = minutesUntil(b.collectAfterMin);
    const refreshed = state.room?.refreshedAt ? clock(state.room.refreshedAt) : '';
    el.innerHTML = '<ul class="in-list in-facts">'
      + `<li><span class="in-name">지금 숫자</span><span class="in-right"><b>${b.liveCount ? `실시간 ${num(b.liveCount)}명` : '모두 확정값'}</b>${refreshed ? `<small class="num">${esc(refreshed)} 받음</small>` : ''}</span></li>`
      + `<li><span class="in-name">확정된 마지막 날</span><span class="in-right"><b class="num">${b.confirmedThrough ? esc(md(b.confirmedThrough)) : '아직 없음'}</b><small>${b.confirmedThrough ? '이날까지는 넥슨 하루 마감값' : '첫 기록 = 실시간 값 (다음 날 새벽 확정)'}</small></span></li>`
      + `<li><span class="in-name">어제 값 확정</span><span class="in-right"><b class="num">매일 ${esc(b.collectText)} 뒤</b><small class="num">${isDemo() ? '모의 방 (시계 정지)' : `다음까지 ${Math.floor(left / 60)}시간 ${left % 60}분`}</small></span></li>`
      + '</ul><p class="sec-note">날짜 기준 = 한국 시간 자정. 당일 = 실시간 값, 다음 날 새벽 = 넥슨 마감값으로 확정 (어제 증가 변동 가능)</p>';
  },
};
