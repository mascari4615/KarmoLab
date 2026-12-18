// 평균 등수와 등수 분포 (3차 C21, F1 완주 순위표). 날마다 하루 증가 등수를 쌓은 100% 막대, 평균 등수 순
// 값은 서버 /spotlight ranks (derive/rank-spread.ts). 구경만 멤버는 빠짐
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf } from '../spotlight.js';

// 등수 색: 1~3 은 메달, 그 뒤는 옅어지는 회색 (사람 색이 아니라 등수 뜻 색)
const rankColor = (i) => (i === 0 ? 'var(--gold)' : i === 1 ? 'var(--silver)' : i === 2 ? 'var(--bronze)' : `color-mix(in srgb,var(--fg-3) ${Math.max(15, 60 - (i - 3) * 12)}%,transparent)`);

export default {
  html: '<section data-group="기록" data-tab="등수 분포"><div class="sec-head"><h2>평균 등수</h2><span class="badge" id="rsGames">판</span></div><div id="rankSpreadBox"></div></section>',
  render() {
    const el = $('rankSpreadBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const r = d.ranks;
    $('rsGames').textContent = `${md(r.from)} ~ ${md(r.to)}, ${num(r.games)}판`;
    if (!r.ready) { el.innerHTML = '<div class="empty">기록 둘째 날부터, 둘 이상 잰 날마다 하루 등수를 쌓아요</div>'; return; }
    const row = (x, i) => `<li class="sx-rs"><span class="sp-rank">${i + 1}</span><span class="sp-who"><i style="background:${colorById(x.id)}"></i>${esc(nameOf(d, x.id))}</span>`
      + `<span class="sx-rs-bar" title="${x.counts.map((n, k) => `${k + 1}등 ${n}번`).join(', ')}">${x.counts.map((n, k) => (n ? `<i style="flex:${n};background:${rankColor(k)}"></i>` : '')).join('')}</span>`
      + `<span class="sx-rs-avg"><b class="num">${x.avg.toFixed(2)}</b><small>${num(x.wins)}승</small></span></li>`;
    el.innerHTML = `<ul class="sp-list">${r.rows.map(row).join('')}</ul>`
      + `<div class="sp-legend">${Array.from({ length: Math.min(r.size, 6) }, (_, k) => `<span><i style="background:${rankColor(k)}"></i>${k + 1}등</span>`).join('')}</div>`
      + (r.waiting.length ? `<p class="sec-note">아직 판 없음: ${r.waiting.map((id) => esc(nameOf(d, id))).join(', ')}</p>` : '')
      + '<p class="sec-note">날마다 그날 잰 사람끼리 하루 증가로 등수 (같으면 같은 등수). 막대는 등수별 날 수, 숫자는 평균 등수와 1등 한 날. 메달 수와 달리 꼴찌까지 셈, 아직 안 끝난 오늘은 빼요. 구경만 멤버는 빠짐</p>';
  },
};
