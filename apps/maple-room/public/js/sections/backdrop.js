// 순위 줄 배경 해금 (B10). 레벨 고지 (250 ~ 290) 에 도착하면 순위 줄 배경 (CSS 그라데이션) 이 열림
// 이 구역은 해금 표만. 순위 줄의 배경 클래스는 rank.js 가 contests.js backdropClass 로 붙임
// 고르기는 방 설정 쓰기가 생기면. 지금은 연 것 중 가장 높은 배경
import { $, esc } from '../core.js';
import { contests, waitHtml, who } from '../contests.js';

const KEYS = ['lv250', 'lv260', 'lv270', 'lv280', 'lv290'];
const LABEL = { lv250: '250', lv260: '260', lv270: '270', lv280: '280', lv290: '290' };

export default {
  html: '<section data-group="경쟁" data-tab="배경"><div class="sec-head"><h2>순위 줄 배경</h2><span class="badge">고지 도착으로 해금</span></div><div id="backdrop"></div></section>',
  render() {
    const el = $('backdrop');
    const d = contests();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    if (!d.backdrops.length) { el.innerHTML = '<div class="empty">멤버가 생기면 고지마다 배경이 열려요</div>'; return; }
    el.innerHTML = `<ul class="ct-list">${d.backdrops.map((r) => `<li>${who(d, r.memberId)}<span class="ct-swatches">${KEYS.map((k) => `<span class="ct-swatch bd-${k}${r.unlocked.includes(k) ? '' : ' locked'}${r.current === k ? ' on' : ''}" title="${LABEL[k]} 고지${r.unlocked.includes(k) ? '' : ' (잠김)'}">${LABEL[k]}</span>`).join('')}</span>`
      + `<small class="ct-right">${r.next ? `${esc(LABEL[r.next.key])}까지 ${r.next.left}레벨` : '전부 열림'}</small></li>`).join('')}</ul>`
      + '<p class="sec-note">기록 안 최고 레벨이 고지에 닿으면 열리고, 연 것 중 가장 높은 배경이 순위 줄에 깔려요. 고르기는 방 설정 저장이 생기면 붙여요</p>';
  },
};
