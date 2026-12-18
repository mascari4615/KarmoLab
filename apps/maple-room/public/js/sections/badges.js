// 오늘의 칭호 카드. 값은 서버 /derived (titles)
// 메달은 순위 줄 안으로 옮김 (rank.js: 오늘 증가 막대 = 오늘 메달 순서, 레벨 옆 누적 금은동 수). 2026-12-18 개편 4
// 꾸준왕처럼 동점이면 모두 받음 (판정 2026-12-18 추천안). 잠긴 칭호는 한 줄로 모아 접음
import { $, esc } from '../core.js';
import { derived, notReady, colorById } from '../derived.js';

export default {
  html: '<section data-group="경쟁" data-tab="칭호"><div class="sec-head"><h2>오늘의 칭호</h2><span class="badge num" id="badgeCount"></span></div><div id="badges"></div></section>',
  render() {
    const el = $('badges');
    const d = derived();
    const wait = notReady(d);
    if (wait) { el.innerHTML = wait; $('badgeCount').textContent = ''; return; }
    const { awards, locked } = d.titles;
    $('badgeCount').textContent = awards.length ? `${awards.length}개` : '';
    // 칭호 = 상장 카드 (칭호 이름, 받은 사람, 값). 동점이면 같은 칭호 카드가 여럿. 가로로 밀어 봄
    const cards = awards.map((a) => `<div class="tcard" style="--c:${colorById(a.memberId)}" title="${esc(a.text)}"><span class="tcard-k">${esc(a.label)}</span><b>${esc(a.name)}</b><small class="num">${esc(a.value)}</small></div>`).join('');
    const lock = locked.length ? `<details class="tlock"><summary>아직 안 열린 칭호 ${locked.length}개</summary><ul>${locked.map((l) => `<li><b>${esc(l.label)}</b> ${esc(l.reason)}</li>`).join('')}</ul></details>` : '';
    el.innerHTML = (cards ? `<div class="tcards">${cards}</div>` : `<div class="empty">${d.firstDay ? '칭호는 내일부터. 하루 증가로 MVP, 꾸준왕이 정해져요' : '오늘은 받은 칭호가 없어요'}</div>`) + lock;
  },
};
