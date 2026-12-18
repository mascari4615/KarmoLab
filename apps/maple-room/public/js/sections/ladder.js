// 고지 예상 사다리 (B19). 멤버마다 다음 5단위 레벨 넷의 예상 날짜와 그 고지의 방 안 예상 도착 순서
// 값은 서버 /insights ladder (derive/ladder.ts). 7일 페이스 유지 가정
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { insights, waitHtml, who } from '../insights.js';

export default {
  html: '<section data-group="성장" data-tab="고지 사다리"><div class="sec-head"><h2>고지 예상 사다리</h2><span class="badge">지금 페이스면</span></div><div id="ladder"></div></section>',
  render() {
    const el = $('ladder');
    const d = insights();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const L = d.ladder;
    const rows = L.rows.filter((r) => r.lv != null);
    if (rows.every((r) => !r.paceKind && !r.idle)) { el.innerHTML = '<div class="empty">기록 둘째 날부터 하루 페이스로 다음 고지 도착 날짜를 예상해요</div>'; return; }
    // 좁은 칸이라 날짜 (M/D) 와 해 + 순서를 두 줄로
    const year = L.asOf.slice(0, 4);
    const rung = (g) => {
      const y = g.date && g.date.slice(0, 4) !== year ? `${g.date.slice(0, 4)}년` : '';
      const ord = g.order && g.of > 1 ? `${g.order}등` : '';
      return `<span class="in-rung${g.order === 1 && g.of > 1 ? ' first' : ''}"><b class="num">${g.level}</b><small class="num">${g.date ? esc(md(g.date)) : '먼 미래'}</small>${y || ord ? `<small class="num">${[y, ord].filter(Boolean).join(' ')}</small>` : ''}</span>`;
    };
    el.innerHTML = '<ul class="in-list">' + rows.map((r) => `<li class="in-col"><div class="in-row">${who(d, r.memberId)}<small class="num">Lv.${r.lv}</small>${r.paceKind === 'created' ? '<span class="badge">생성일 기준</span>' : ''}</div>`
      + (r.paceKind ? `<div class="in-rungs">${r.rungs.map(rung).join('')}</div>` : `<small class="in-sub">${r.idle ? '최근 7일 성장이 없어 예상 못 해요. 다시 오르면 채워져요' : '기록 둘째 날부터 예상해요'}</small>`) + '</li>').join('') + '</ul>'
      + '<p class="sec-note">7일 실제 하루 증가 평균이 그대로일 때. 「n등」 은 그 고지를 예상한 사람 중 도착 순서. 10년 넘게 걸리면 「먼 미래」. 기록 하루뿐인 새 캐릭터 (60일 안) 는 생성일부터 평균</p>';
  },
};
