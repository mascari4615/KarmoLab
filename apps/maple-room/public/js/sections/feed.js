// 소식 피드 (최근 7일, 날짜별 묶음, 묶음 안은 중요도 순). 값은 서버 /derived (news)
// 장비 소식은 WP6 가 서버 newsFeed 의 equip 입력으로 넣으면 같은 줄에 섞여 나옴
import { $, esc } from '../core.js';
import { derived, notReady, colorById } from '../derived.js';
import { attachComments } from '../comments.js';
import { tidy } from '../format.js';

const FIRST = 3;
let open = false;

export default {
  html: '<section id="feedBox" data-group="소식" data-tab="소식"><div class="sec-head"><h2>소식</h2><span class="badge" id="feedRange"></span></div><div id="feed"></div></section>',
  render() {
    const el = $('feed');
    const d = derived();
    const wait = notReady(d);
    if (wait) { el.innerHTML = wait; return; }
    $('feedRange').textContent = d.newsRange.label;
    if (d.firstDay || !d.news.length) { el.innerHTML = `<div class="empty">${d.firstDay ? '소식은 내일부터 쌓여요' : '이번 주는 조용했어요'}</div>`; return; }
    const groups = open ? d.news : d.news.slice(0, FIRST);
    el.innerHTML = groups.map((g) => `<p class="dv-day">${esc(g.label)}${g.d === d.today ? ' 오늘' : ''}</p><ul class="dv-feed">${g.items.map((n) => `<li><i style="background:${n.memberId ? colorById(n.memberId) : 'var(--fg-3)'}"></i><span>${esc(tidy(n.text))}</span></li>`).join('')}</ul>`).join('')
      + (d.news.length > FIRST ? `<button type="button" class="small" id="feedMore">${open ? '접기' : `더 보기 (${d.news.length - FIRST}일 더)`}</button>` : '');
    attachComments(el, groups);
    const more = $('feedMore');
    if (more) more.onclick = () => { open = !open; this.render(); };
  },
};
