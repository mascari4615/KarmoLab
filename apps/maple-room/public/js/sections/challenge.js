// 두 배 도전 (2차 B26). 「이번 주 평소의 2배」 선언, 진행 막대, 지난 주 판정
// 평소 = 7일 결투와 같은 기준 (주 시작 전 7일 평균 하루 증가). 목표 = 평소 x 7일 x 2
// 선언과 취소는 편집 링크로 그 주 목, 금만 (src/routes/member-prefs.ts). 보기 링크는 보기만
// 값은 서버 /prefs 의 challenge (src/derive/double-challenge.ts). 이름은 전부 esc()
import { $, esc, state, isDemo } from '../core.js';
import { colorById } from '../derived.js';
import { prefs, prefsPost } from '../prefs.js';
import { md } from '../format.js';

const ERR = { closed: '선언은 그 주 목, 금에만 할 수 있어요', forbidden: '편집 링크로만 바꿀 수 있어요', store_full: '저장 공간이 가득 찼어요' };
const STATE = { live: '진행 중', success: '성공', fail: '실패', nobase: '평소 기록 없음' };

function bar(r) {
  const w = Math.min(100, r.pct);
  return `<div class="pf-bar${r.state === 'success' ? ' ok' : r.state === 'fail' ? ' no' : ''}" role="img" aria-label="목표의 ${r.pct}%"><i style="width:${w}%"></i></div>`;
}

function line(r, past) {
  const badge = r.state === 'live' ? `<span class="badge">${r.day ? `${r.day}일째` : '내일부터'}</span>` : `<span class="badge${r.state === 'success' ? ' acc' : r.state === 'fail' ? ' warn' : ''}">${STATE[r.state]}</span>`;
  // 위계 (개편 6, 리그 판과 같은 말투): 이번 주 줄은 오른쪽 굵은 수 = 목표의 몇 %, 막대와 경험치는 그 아래 작게
  const pct = !past && r.target ? `<b class="pf-pct num${r.pct >= 100 ? ' ok' : ''}">${esc(r.pct)}%</b>` : '';
  return `<li><div class="pf-row"><span class="wp-who"><i style="background:${colorById(r.memberId)}"></i>${esc(r.name)}</span>${past ? `<small class="muted num">${esc(md(r.week))} 주</small>` : ''}${badge}${pct}</div>`
    + (r.target ? `${bar(r)}<div class="pf-sub num"><span>${esc(r.gainText)}</span><span class="muted">목표 ${esc(r.targetText)}${past ? ` (${r.pct}%)` : ''}</span></div>` : '<div class="pf-sub muted">주 시작 전 기록이 없어 목표를 못 정했어요</div>')
    + '</li>';
}

export default {
  html: '<section id="challengeBox" data-group="주간" data-tab="두 배"><div class="sec-head"><h2>두 배 도전</h2><span class="badge hide" id="pfChTop"></span></div><p class="sec-note">이번 주 평소의 2배를 걸고 달려요. 선언은 목, 금에만, 성공하면 칭호 두 배 달성과 단계 칭호 한 칸 건너뛰기, 실패하면 다음 날 하루 허세 칩</p><div id="pfChallenge"></div></section>',
  render() {
    const el = $('pfChallenge');
    const top = $('pfChTop');
    const d = prefs();
    if (!d || d.error) { el.innerHTML = `<div class="empty">${d ? '도전판을 못 받았어요' : '불러오는 중이에요'}</div>`; top.classList.add('hide'); return; }
    if (!d.members.length) { el.innerHTML = '<div class="empty">멤버가 생기면 도전할 수 있어요</div>'; top.classList.add('hide'); return; }
    const c = d.challenge;
    const edit = Boolean(state.room.canEdit) && !isDemo();
    top.textContent = c.rows.length ? `${c.rows.length}명 도전 중` : '';
    top.classList.toggle('hide', !c.rows.length);
    const now = c.rows.length ? `<ul class="pf-list">${c.rows.map((r) => line(r, false)).join('')}</ul>` : '<div class="empty">이번 주는 아직 아무도 안 걸었어요</div>';
    const on = new Set(c.rows.filter((r) => r.week === d.week).map((r) => r.memberId));
    const picker = edit
      ? (d.open
        ? `<div class="pl-sub">선언 <small class="muted">${esc(md(d.week))} 주, 금요일까지</small></div><div class="pf-chips">${d.members.map((m) => `<button type="button" class="chip${on.has(m.id) ? '' : ' off'}" data-ch="${esc(m.id)}" aria-pressed="${on.has(m.id)}"><i style="background:${colorById(m.id)}"></i>${esc(m.name)}</button>`).join('')}</div>`
        : '<p class="pl-line">선언은 목, 금에만 열려요. 다음 목요일에 다시 와요</p>')
      : '';
    const past = c.past.length ? `<div class="pl-sub">지난 도전 <small class="muted">최근 ${d.rules.keepWeeks}주</small></div><ul class="pf-list">${c.past.slice(0, 6).map((r) => line(r, true)).join('')}</ul>` : '';
    el.innerHTML = `${now}${picker}<p class="msg" id="pfChMsg" aria-live="polite">${isDemo() ? '모의 방은 선언을 받지 않아요' : ''}</p>${past}`;
    if (!edit) return;
    el.querySelectorAll('[data-ch]').forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        try { await prefsPost('challenge', { member: b.dataset.ch, on: b.getAttribute('aria-pressed') !== 'true' }); }
        catch (e) { const msg = $('pfChMsg'); msg.textContent = ERR[e.message] || '저장하지 못했어요'; msg.className = 'msg err'; b.disabled = false; }
      };
    });
  },
};
