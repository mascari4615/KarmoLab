// 7일 결투 (B2). 이번 메이플 주 (목~수) 두 사람의 하루 점수 (본인 평소 대비 x100, 하루 600 상한) 합
// 두 명을 고르면 7칸 판. 기본은 첫 짝 (방 설정 지정 짝이 있으면 그 짝, 「지정된 짝」 표지). 아래에 이번 주 짝 전부와 지난 주 결과
import { $, esc } from '../core.js';
import { contests, waitHtml, who, nameOf, pickChips, shortDate, dow } from '../contests.js';

let pick = [];

const cell = (s, est) => (s == null
  ? '<td class="ct-cell none">-</td>'
  : `<td class="ct-cell" style="--p:${Math.min(1, s / 600)}">${s}${est ? '<small>*</small>' : ''}</td>`);

function line(d, r) {
  const lead = r.leader ? (r.final ? `${esc(nameOf(d, r.leader))} 승` : `${esc(nameOf(d, r.leader))} 앞섬`) : (r.final ? '무승부' : '동점');
  return `<li>${who(d, r.a)}<b class="num">${r.aTotal}</b><span class="ct-vs">:</span><b class="num">${r.bTotal}</b>${who(d, r.b)}<small>${lead}</small>${r.pinned ? '<span class="badge acc">지정된 짝</span>' : ''}</li>`;
}

export default {
  html: '<section data-group="경쟁" data-tab="결투"><div class="sec-head"><h2>7일 결투</h2><span class="badge" id="duelBadge">목~수</span></div><div id="duel"></div></section>',
  render() {
    const el = $('duel');
    const d = contests();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const w = d.duel.week;
    if (d.members.length < 2) { el.innerHTML = '<div class="empty">멤버가 두 명부터 결투해요</div>'; return; }
    $('duelBadge').textContent = `${shortDate(w.start)} ~ ${shortDate(w.end)}, ${w.state === 'live' ? `${w.day}일째` : w.state === 'done' ? '끝' : '시작 전'}`;
    pick = pick.filter((id) => w.members.some((m) => m.id === id));
    const first = d.duel.pairs[0];
    if (pick.length < 2) pick = first ? [first.a, first.b] : d.members.slice(0, 2).map((m) => m.id);
    const [a, b] = pick.map((id) => w.members.find((m) => m.id === id));
    const lead = a.total === b.total ? '<b>동점</b>' : `<b>${esc(a.total > b.total ? a.name : b.name)}</b> ${Math.abs(a.total - b.total)}점 앞섬`;
    const none = w.members.every((m) => m.played === 0);
    const pinnedNow = d.duel.pairs.some((r) => r.pinned && pick.includes(r.a) && pick.includes(r.b));
    const base = (m) => (m.baseText ? `${esc(m.name)} ${esc(m.baseText)}${m.baseKind === 'pace' ? '' : ' (레벨 기준)'}` : `${esc(m.name)} 기준 없음`);
    el.innerHTML = `<div class="chips" id="duelPick">${pickChips(d, pick)}</div>`
      + `<p class="ct-score"><span>${who(d, a.id)}<b class="num">${a.total}</b></span><span class="ct-vs">:</span><span><b class="num">${b.total}</b>${who(d, b.id)}</span></p>`
      + `<p class="ct-lead">${none ? '아직 점수가 없어요. 첫 기록 다음 날부터 하루 점수가 쌓여요' : lead}<small class="num"> (주 최대 ${d.rules.weekCap.toLocaleString('ko-KR')})</small>${pinnedNow ? ' <span class="badge acc">지정된 짝</span>' : ''}</p>`
      + `<div class="ct-scroll"><table class="ct-grid"><thead><tr><th></th>${w.dates.map((x) => `<th>${dow(x)}<small>${shortDate(x)}</small></th>`).join('')}</tr></thead><tbody>`
      + [a, b].map((m) => `<tr><td>${who(d, m.id)}</td>${m.scores.map((s, i) => cell(s, m.est[i])).join('')}</tr>`).join('')
      + '</tbody></table></div>'
      + `<p class="sec-note">하루 점수 = 그날 총 경험치 증가 / 평소 하루 x 100, 하루 ${d.rules.dayCap} 상한. 평소: ${base(a)}, ${base(b)}${[a, b].some((m) => m.est.some(Boolean)) ? '. * 는 기록 빈 날을 나눠 채운 값' : ''}</p>`
      + (d.duel.pairs.length ? `<h3 class="ct-sub">이번 주 짝 <small>${d.duel.pairs.some((r) => r.pinned) ? '방장이 지정한 짝 먼저, 나머지는 ' : ''}총 경험치 이웃끼리</small></h3><ul class="ct-list">${d.duel.pairs.map((r) => line(d, r)).join('')}</ul>` : '')
      + (d.duel.lastPairs.length ? `<h3 class="ct-sub">지난 주 결과</h3><ul class="ct-list">${d.duel.lastPairs.map((r) => line(d, r)).join('')}</ul>` : '');
    for (const btn of el.querySelectorAll('#duelPick button')) btn.onclick = () => {
      const id = btn.dataset.id;
      if (pick.includes(id)) return;
      pick = [pick[1], id];
      this.render();
    };
  },
};
