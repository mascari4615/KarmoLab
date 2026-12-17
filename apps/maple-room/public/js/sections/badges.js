// 오늘의 칭호 칩과 메달판 (날마다 총 경험치 증가 1, 2, 3등 누적). 값은 서버 /derived (titles, medals)
// 꾸준왕처럼 동점이면 모두 받음 (판정 2026-12-18 추천안)
import { $, esc } from '../core.js';
import { derived, notReady, who, ranked, colorById } from '../derived.js';

const MEDAL = [['금', 'dv-g'], ['은', 'dv-s'], ['동', 'dv-b']];
const medal = (i) => `<span class="dv-medal ${MEDAL[i][1]}" aria-label="${MEDAL[i][0]}">${i + 1}</span>`;

export default {
  html: '<section data-group="경쟁" data-tab="칭호"><div class="sec-head"><h2>칭호와 메달</h2><span class="badge">오늘</span></div><div id="badges"></div></section>',
  render() {
    const el = $('badges');
    const d = derived();
    const wait = notReady(d);
    if (wait) { el.innerHTML = wait; return; }
    const { awards, locked } = d.titles;
    // 칭호 = 상장 카드 (칭호 이름, 받은 사람, 값). 동점이면 같은 칭호 카드가 여럿
    const chips = awards.map((a) => `<div class="tcard" style="--c:${colorById(a.memberId)}" title="${esc(a.text)}"><span class="tcard-k">${esc(a.label)}</span><b>${esc(a.name)}</b><small class="num">${esc(a.value)}</small></div>`)
      .concat(locked.map((l) => `<div class="tcard lock"><span class="tcard-k">${esc(l.label)}</span><small>${esc(l.reason)}</small></div>`)).join('');
    let medals;
    if (d.firstDay) medals = '<div class="empty">첫 메달은 내일. 하루 증가량 1, 2, 3등이 메달을 받아요</div>';
    else {
      const podium = d.medals.today
        ? `<div class="podium">${d.medals.today.map((r, i) => `<div class="pd pd${i + 1}" style="--c:${colorById(r.memberId)}">${medal(i)}<b>${esc(r.name)}</b><span class="num">${esc(r.gainText)}</span></div>`).join('')}</div>`
        : '<div class="empty">오늘은 아직 메달이 없어요</div>';
      const order = new Map(ranked(d).map((m, i) => [m.id, i]));
      const rows = d.medals.counts.filter((c) => order.has(c.memberId) && c.gold + c.silver + c.bronze > 0);
      medals = podium + (rows.length
        ? `<div class="dv-sub">누적 메달</div><div class="scroll"><table><thead><tr><th>멤버</th><th>${medal(0)}</th><th>${medal(1)}</th><th>${medal(2)}</th></tr></thead><tbody>${rows.map((c) => `<tr><td>${who(c.memberId, c.name)}</td><td>${c.gold}</td><td>${c.silver}</td><td>${c.bronze}</td></tr>`).join('')}</tbody></table></div>`
        : '');
    }
    el.innerHTML = `<div class="tcards">${chips || '<div class="empty">오늘은 받은 칭호가 없어요</div>'}</div>`
      + `<div class="dv-sub">오늘의 메달 (총 경험치 증가 순)</div>${medals}`;
  },
};
