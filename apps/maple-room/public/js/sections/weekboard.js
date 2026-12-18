// 이번 주 판 (주간 탭 맨 위). 이번 주 세 가지 진행을 링 셋으로: 보스 남은 체력, 공동 목표, 짝 퀘스트 성공
// 그 아래 「오늘 할 수 있는 것」 목록 (투표, 응원, 예측, 내 목표, 내기). 그 구역들은 접혀 있다가 (data-fold="play")
// 목록을 누르면 shell.js 가 펼치고 그 구역으로 감 (maple-open 사건). 자세한 판은 아래 보스, 목표, 짝 구역 그대로
// 값은 서버 /derived (weeklyBoss, goal), /votes (투표 창, 공동 목표 값), /social (짝, 응원, 예측, 목표, 내기). 쓰기 없음
// 모양은 css/sections/week.css (wb- 접두)
import { $, esc, isDemo } from '../core.js';
import { derived, notReady, shortDate } from '../derived.js';
import { votesData } from '../play.js';
import { socialData } from '../social.js';

const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400e3);

/** 링 하나. ratio 0~1, 가운데 글자, 아래 이름 */
function ring(ratio, mid, label, tone, target) {
  const r = 26, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, ratio ?? 0));
  return `<button type="button" class="wb-ring ${tone}" data-open="${target}" aria-label="${esc(label + ' ' + mid)}, 자세히">`
    + `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="${r}" class="wb-track"/><circle cx="32" cy="32" r="${r}" class="wb-fill" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/></svg>`
    + `<b class="num">${esc(mid)}</b><small>${esc(label)}</small></button>`;
}

// 쓰기 놀이 목록 한 줄: 이름, 지금 상태, 갈 구역. 아이콘은 Lucide (ISC): vote, heart, bell, target, flag, scale
const ICON = {
  vote: '<path d="m9 12 2 2 4-4"/><path d="M5 7c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v12H5V7Z"/><path d="M22 19H2"/>',
  cheer: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  poke: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  predict: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  goal: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
  bet: '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
};
const item = (key, name, state, target, hot) => `<li><button type="button" class="wb-item${hot ? ' hot' : ''}" data-open="${target}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[key]}</svg><span>${esc(name)}</span><small>${esc(state)}</small></button></li>`;

export default {
  html: '<section id="weekBox" data-group="주간" data-tab="이번 주"><div class="sec-head"><h2>이번 주 판</h2><span class="badge num" id="wbWeek"></span></div><div id="wbBody"></div></section>',
  render() {
    const el = $('wbBody');
    const d = derived();
    const wait = notReady(d);
    if (wait) { el.innerHTML = wait; return; }
    if (!d.members.length) { el.innerHTML = '<div class="empty">멤버가 생기면 이번 주 판이 열려요</div>'; return; }
    const b = d.weeklyBoss, g = d.goal;
    const v = votesData(), s = socialData();
    const end = addDays(g.goal.from, 6);
    const left = Math.max(0, daysBetween(d.today, end));
    $('wbWeek').textContent = `${shortDate(g.goal.from)} ~ ${shortDate(end)}`;
    // 보스: 남은 체력 (격파면 0)
    const hpLeft = b.defeated ? 0 : b.remainingRatio;
    // 공동 목표: 편집 링크가 바꾼 값이 있으면 그 값 (goal.js 와 같은 규칙)
    const target = (v && !v.error && v.goalTarget) || g.goal.target;
    // 짝: 이번 주 성공 조 수
    const pairs = s && !s.error ? s.pairs.now.pairs : null;
    const won = pairs ? pairs.filter((p) => p.state === 'success').length : 0;
    const rings = ring(hpLeft, b.defeated ? '격파' : `${Math.round(hpLeft * 100)}%`, '보스 체력', 'boss', 'bossBox')
      + ring(target ? g.current / target : 0, `${g.current}/${target}`, '공동 목표 Lv', 'goal', 'goalBox')
      + ring(pairs?.length ? won / pairs.length : 0, pairs ? (pairs.length ? `${won}/${pairs.length}` : '-') : '…', '짝 성공', 'pair', 'pairsBox');
    const line = `${left ? `새 주까지 ${left}일` : '오늘이 이번 주 마지막 날'}. ${b.defeated ? `${b.name} 격파` : `${b.name} 체력 ${Math.round(hpLeft * 100)}% 남음`}, 공동 목표 ${Math.max(0, target - g.current) ? `${target - g.current}레벨 남음` : '달성'}`;
    // 오늘 할 수 있는 것 (쓰기 놀이). 모의 방은 모양만 보기
    const demo = isDemo();
    const items = [];
    if (v && !v.error && v.members?.length >= 2) items.push(item('vote', 'MVP 맞히기', v.open ? (v.mine?.pick ? '골랐어요' : `${shortDate(v.closesOn)}까지`) : '목, 금에 열림', 'voteBox', v.open && !v.mine?.pick && !demo));
    if (s && !s.error && s.members.length) {
      const leftCheer = s.members.length - s.cheer.mine.length;
      items.push(item('cheer', '응원 한 번', leftCheer ? `${leftCheer}명 남음` : '다 보냄', 'cheerBox', leftCheer > 0 && !demo));
      if (s.poke) { const lp = s.poke.closed ? 0 : s.poke.rows.filter((r) => !r.up && !r.mine).length; items.push(item('poke', '찌르기', s.poke.closed ? '시즌 끝나 닫힘' : lp ? `${lp}명 아직 안 오름` : '찌를 사람 없음', 'pokeBox', lp > 0 && !demo)); }
      items.push(item('predict', '내일 몇 %', s.predict.closed ? '시즌 끝나 닫힘' : `${shortDate(s.predict.day)} 예측`, 'cheerBox', false));
      items.push(item('goal', '내 목표', s.goals.length ? `${s.goals.length}명 선언` : '선언 없음', 'myGoalBox', false));
      const open = s.bets.filter((x) => x.state === 'open').length;
      items.push(item('bet', '내기 장부', open ? `진행 ${open}` : '내기 없음', 'betsBox', false));
    }
    el.innerHTML = `<div class="wb-rings">${rings}</div><p class="wb-line">${esc(line)}</p>`
      + (items.length ? `<div class="wb-play"><div class="wb-play-head"><span>오늘 할 수 있는 것 <b class="num">${items.length}</b></span>${demo ? '<small class="muted">모의 방은 보기만</small>' : ''}</div><ul class="wb-list">${items.join('')}</ul></div>` : '');
    for (const btn of el.querySelectorAll('[data-open]')) btn.onclick = () => dispatchEvent(new CustomEvent('maple-open', { detail: btn.dataset.open }));
  },
};
