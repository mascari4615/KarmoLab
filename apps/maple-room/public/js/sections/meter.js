// 방 누적 계기판 (3차 C26, 링피트 프로필 총계). 기간 방 전체 증가를 큰 숫자 하나로, 「Lv.260 캐릭터 n레벨 분량」
// 값은 서버 /spotlight meter (derive/room-meter.ts). 함께 만드는 기록이라 구경만 멤버도 셈
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml } from '../spotlight.js';

export default {
  html: '<section data-group="기록" data-tab="방 계기판"><div class="sec-head"><h2>방 누적 계기판</h2><span class="badge" id="mtRange">기간</span></div><div id="meterBox"></div></section>',
  render() {
    const el = $('meterBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const m = d.meter;
    $('mtRange').textContent = `${md(m.from)} ~ ${md(m.to)}`;
    if (!m.ready) { el.innerHTML = '<div class="empty">기록 둘째 날부터 방이 함께 번 경험치가 쌓여요</div>'; return; }
    const cell = (v, label) => `<div class="sx-mt-cell"><b class="num">${v}</b><small>${esc(label)}</small></div>`;
    el.innerHTML = `<div class="sx-mt"><span class="sx-mt-big num">${esc(m.totalText)}</span><span class="sx-mt-sub">${num(m.members)}명이 ${num(m.days)}일 동안 함께</span></div>`
      + `<div class="sx-mt-grid">${cell(esc(m.perDayText), '하루 평균')}${cell(num(m.levels), '레벨업 합')}${cell(num(m.grewDays), '성장한 날 합')}</div>`
      + `<p class="sx-mt-ref">${m.refs.map((r) => `Lv.${r.lv} 캐릭터 <b class="num">${r.levels}레벨</b> 분량`).join(', ')}</p>`
      + '<p class="sec-note">기간 출발점부터 마지막 기록까지 멤버마다 오른 양의 합 (점유율 도넛과 같은 기준). 분량은 그 레벨 0% 에서 이만큼 오르면 몇 레벨인지</p>';
  },
};
