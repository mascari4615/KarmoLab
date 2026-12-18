// 2부 리그 승강 (B13). 6명 이상 방을 상위조, 하위조로. 주가 끝나면 상위조 꼴찌와 하위조 1등이 바뀜
import { $ } from '../core.js';
import { contests, waitHtml, who, shortDate } from '../contests.js';

const MARK = { up: '<span class="badge acc">승격권</span>', down: '<span class="badge warn">강등권</span>' };

const table = (d, title, rows) => `<div class="ct-div"><h3 class="ct-sub">${title}</h3><ul class="ct-list">${rows.map((r) => `<li><span class="ct-rank num">${r.rank}</span>${who(d, r.id)}${r.mark ? MARK[r.mark] : ''}<b class="num ct-right">${r.total}</b></li>`).join('')}</ul></div>`;

export default {
  html: '<section data-group="경쟁" data-tab="리그"><div class="sec-head"><h2>2부 리그</h2><span class="badge" id="leagueBadge">매주 승강</span></div><div id="league"></div></section>',
  render() {
    const el = $('league');
    const d = contests();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const l = d.league;
    if (l.state === 'small') {
      $('leagueBadge').textContent = '매주 승강';
      el.innerHTML = `<div class="empty">멤버가 ${l.need}명이 되면 두 조로 나눠 매주 승강해요 (지금 ${l.members}명)</div>`;
      return;
    }
    $('leagueBadge').textContent = `${l.weekNo}주째, ${shortDate(l.week)} ~ ${shortDate(l.end)}`;
    el.innerHTML = `<div class="ct-divs">${table(d, '상위조', l.upper)}${table(d, '하위조', l.lower)}</div>`
      + (l.moves.length ? `<h3 class="ct-sub">최근 승강</h3><ul class="ct-list">${l.moves.map((m) => `<li><small class="num">${shortDate(m.week)} 주</small>${who(d, m.up)}<span class="ct-up">올라감</span>${who(d, m.down)}<span class="ct-down">내려감</span></li>`).join('')}</ul>` : '')
      + `<p class="sec-note">점수 = 이번 주 결투 점수 합 (본인 평소 대비). ${l.weekNo === 1 ? '첫 주는 총 경험치 순으로 나눴어요. ' : ''}수요일이 지나면 승격권과 강등권이 자리를 바꿔요</p>`;
  },
};
