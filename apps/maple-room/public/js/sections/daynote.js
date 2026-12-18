// 오늘 한 줄 해설 (B18). 규칙으로 만든 한 문장: 이번 주 몇 번째로 많이 오른 날, 7일 평균의 몇 배, 방 몇 등. 첫날은 생성 n일 만에 Lv
// 값은 서버 /insights notes (derive/day-note.ts)
import { $, esc } from '../core.js';
import { md, tidy } from '../format.js';
import { insights, waitHtml, who } from '../insights.js';

const ORDER = { up: 0, first: 1, flat: 2, none: 3 };

export default {
  html: '<section data-group="소식" data-tab="한 줄 해설"><div class="sec-head"><h2>오늘 한 줄 해설</h2><span class="badge" id="noteDay"></span></div><div id="daynote"></div></section>',
  render() {
    const el = $('daynote');
    const d = insights();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    $('noteDay').textContent = md(d.today);
    const rows = [...d.notes].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
    el.innerHTML = '<ul class="in-list">' + rows.map((n) => `<li class="in-col"><div class="in-row">${who(d, n.memberId)}${n.live ? '<span class="badge">실시간</span>' : ''}${n.gainText ? `<b class="in-right num">${esc(tidy(n.gainText))}</b>` : ''}</div><span class="in-text k-${esc(n.kind)}">${esc(tidy(n.text))}</span></li>`).join('') + '</ul>'
      + '<p class="sec-note">이번 주 = 목요일부터. 7일 평균 = 어제까지 실제 하루 증가 평균. 방 등수는 오늘 오른 사람 중</p>';
  },
};
