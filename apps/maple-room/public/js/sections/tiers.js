// 단계형 칭호 (B8). 칭호마다 시즌 누적 횟수 1, 5, 20, 50 에 동, 은, 금, 무지개. 연속 성장 7, 30, 100일도 같은 틀
// 값은 서버 /insights tiers (derive/title-tiers.ts). 멤버 칩으로 한 사람씩
import { $, esc } from '../core.js';
import { num, md } from '../format.js';
import { insights, waitHtml, oneChips, tierChip } from '../insights.js';

let pick = '';

export default {
  html: '<section data-group="경쟁" data-tab="단계 칭호"><div class="sec-head"><h2>단계 칭호</h2><span class="badge" id="tiersRange">시즌 누적</span></div><div id="tiers"></div></section>',
  render() {
    const el = $('tiers');
    const d = insights();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const t = d.tiers;
    $('tiersRange').textContent = `${md(t.from)} ~ ${md(t.to)}, ${num(t.days)}일`;
    if (t.members.every((m) => !m.items.length && !m.streak.best)) {
      el.innerHTML = '<div class="empty">칭호는 기록 둘째 날부터 붙어요. 같은 칭호를 1번 받으면 동, 5번 은, 20번 금, 50번 무지개</div>';
      return;
    }
    if (!t.members.some((m) => m.memberId === pick)) pick = [...t.members].sort((a, b) => b.tiered - a.tiered)[0].memberId;
    const m = t.members.find((x) => x.memberId === pick);
    const s = m.streak;
    const left = (x) => (x.left == null ? '<small>최고 단계</small>' : `<small>${x.tier ? '다음' : '첫'} 단계까지 ${num(x.left)}</small>`);
    el.innerHTML = `<div class="chips" id="tiersPick">${oneChips(d, pick, t.members.map((x) => x.memberId))}</div>`
      + `<ul class="in-list in-tiers"><li class="in-streak"><span class="in-name">연속 성장</span>${tierChip(s.tier, s.tierLabel)}<span class="in-right"><b class="num">최장 ${num(s.best)}일</b>${s.current ? `<small class="num">지금 ${num(s.current)}일째</small>` : ''}${left(s)}</span></li>`
      + (m.items.length
        ? m.items.map((i) => `<li><span class="in-name">${esc(i.label)}</span>${tierChip(i.tier, i.tierLabel)}<span class="in-right"><b class="num">${num(i.count)}번</b>${left(i)}</span></li>`).join('')
        : '<li class="in-none">아직 받은 칭호가 없어요</li>')
      + '</ul><p class="sec-note">칭호 1번 동, 5번 은, 20번 금, 50번 무지개. 연속 성장은 7일 동, 30일 은, 100일 금. 지금 기록으로 날마다 다시 세서 지난 기록이 채워지면 횟수가 바뀔 수 있어요 (최근 120일까지)</p>';
    for (const b of el.querySelectorAll('#tiersPick button')) b.onclick = () => { pick = b.dataset.id; this.render(); };
  },
};
