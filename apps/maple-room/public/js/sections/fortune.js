// 방 오늘의 운세와 적중 (B4). 재미용. 별점은 날짜와 멤버로 정해진 값 (같은 날 같은 사람은 늘 같음)
// 어제 운세는 어제 장비 소식과 성장으로 판정해 「운세 적중」, 「운세 빗나감」
import { $, esc } from '../core.js';
import { contests, waitHtml, who, shortDate } from '../contests.js';

const LINES = [['enhance', '강화'], ['option', '옵션'], ['drop', '드롭']];
const stars = (n) => `<span class="ct-stars" aria-label="별 ${n}개">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
const VERDICT = { hit: '<span class="badge acc">운세 적중</span>', miss: '<span class="badge">운세 빗나감</span>', none: '<span class="badge">판정할 일 없음</span>' };
const LINE_MARK = { hit: '맞음', miss: '틀림', skip: '-' };

export default {
  html: '<section data-group="소식" data-tab="운세"><div class="sec-head"><h2>오늘의 운세</h2><span class="badge">재미용</span></div><div id="fortune"></div></section>',
  render() {
    const el = $('fortune');
    const d = contests();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const f = d.fortune;
    if (!f.todays.length) { el.innerHTML = '<div class="empty">멤버가 생기면 매일 운세가 나와요</div>'; return; }
    el.innerHTML = `<ul class="ct-list ct-fortune">${f.todays.map((x) => `<li>${who(d, x.memberId)}<span class="ct-lines">${LINES.map(([k, l]) => `<span>${l} ${stars(x.stars[k])}</span>`).join('')}</span><small class="ct-phrase">${esc(x.phrase)}</small></li>`).join('')}</ul>`
      + `<h3 class="ct-sub">어제 운세 판정 <small class="num">${shortDate(f.yesterdayDate)}</small></h3>`
      + (f.yesterday.length
        ? `<ul class="ct-list">${f.yesterday.map((x) => (x.pending
          ? `<li>${who(d, x.memberId)}<span class="badge">판정 대기</span><small class="ct-right">새벽 확정값과 장비 소식이 들어오면 판정해요</small></li>`
          : `<li>${who(d, x.memberId)}${VERDICT[x.judgement.overall]}<small class="ct-right">${LINES.map(([k, l]) => `${l} ${LINE_MARK[x.judgement.lines[k]]}`).join(', ')}</small></li>`)).join('')}</ul>`
        : '<div class="empty">어제 기록이 있어야 판정해요. 오늘 운세는 내일 판정</div>')
      + '<p class="sec-note">별 4~5 는 좋은 날, 1~2 는 나쁜 날 예언. 강화는 스타포스 오름, 내림, 옵션은 잠재 등급 오름과 그대로 재설정, 드롭은 기록으로 볼 수 없어 그날 사냥 성장 (평소의 1.2배 이상 좋음, 0.6배 미만 나쁨) 으로 판정. 그날 그 일이 없으면 - </p>';
  },
};
