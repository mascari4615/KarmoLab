// 짝 퀘스트 (31) 와 단짝 연속 (N4). 목요일마다 방 코드 + 주 시작일로 짝을 섞고 (홀수면 셋 한 조), 기록으로 자동 판정
// 목표 = 조원 모두 5일 이상 성장 또는 조 레벨업 합 3 (Lv200 위). 값은 서버 /social (src/derive/social.ts)
// 놀이 구역 다섯 (짝, 응원, 내 목표, 내기, 희귀도) 은 묶음 「주간」 (투표, 공동 목표 옆)
import { $, esc } from '../core.js';
import { who } from '../derived.js';
import { socialData, md } from '../social.js';

const STATE = { success: '<span class="badge acc">성공</span>', running: '<span class="badge">진행</span>', fail: '<span class="badge warn">실패</span>' };

function pairRow(p, rules, live) {
  const ratio = Math.min(1, Math.max(p.minDays / rules.pairMinDays, p.levelSum / rules.pairLevelSum));
  const people = p.members.map((m) => `<span class="sc-person">${who(m.memberId, m.name)}<small class="num muted">${m.grownDays}일${m.levelUps ? ` +${m.levelUps}Lv` : ''}</small></span>`).join('');
  return `<li><div class="sc-pair">${people}</div><div class="sc-state">${STATE[p.state]}${p.streak >= 2 ? `<span class="badge num">단짝 연속 ${p.streak}일</span>` : ''}</div>`
    + (live ? `<div class="pl-track sc-bar" role="img" aria-label="${Math.round(ratio * 100)}%"><i style="width:${(ratio * 100).toFixed(1)}%;background:var(${p.state === 'success' ? '--acc' : '--sky'})"></i></div>` : '')
    + `<p class="pl-line">${esc(p.text)}</p></li>`;
}

export default {
  html: '<section id="pairsBox" data-group="주간" data-tab="짝"><div class="sec-head"><h2>이번 주 짝 퀘스트</h2><span class="badge hide" id="scPairsWeek"></span></div><div id="scPairs"></div></section>',
  render() {
    const el = $('scPairs');
    const s = socialData();
    if (!s) { el.innerHTML = '<div class="empty">짝을 맞추는 중이에요</div>'; return; }
    if (s.error) { el.innerHTML = '<div class="empty">놀이판을 못 받았어요. 새로 고침하면 다시 받아요</div>'; $('scPairsWeek').classList.add('hide'); return; }
    $('scPairsWeek').classList.remove('hide');
    $('scPairsWeek').textContent = `${md(s.pairs.now.week)} ~ ${md(s.pairs.now.end)}`;
    if (!s.pairs.now.pairs.length) { el.innerHTML = '<div class="empty">멤버가 둘 이상이면 목요일마다 짝이 정해져요</div>'; return; }
    const r = s.rules;
    const last = s.pairs.last.pairs;
    el.innerHTML = `<p class="sec-note sc-top">모두 ${r.pairMinDays}일 이상 경험치를 올리거나, 레벨업을 합쳐 ${r.pairLevelSum}번 (Lv200 위) 하면 성공. 목요일 0시에 새 짝</p>`
      + `<ul class="sc-list">${s.pairs.now.pairs.map((p) => pairRow(p, r, true)).join('')}</ul>`
      + (last.length ? `<div class="pl-sub">지난 주 (${md(s.pairs.last.week)} ~ ${md(s.pairs.last.end)}) <small class="muted">성공 ${last.filter((p) => p.state === 'success').length} / ${last.length}</small></div><ul class="sc-list sc-past">${last.map((p) => pairRow(p, r, false)).join('')}</ul>` : '');
  },
};
