// 개인 목표 선언과 약속 선 (38). 편집 링크에서 멤버마다 「Lv 몇까지 언제까지」 를 정함
// 약속 선 = (목표까지 남은 경험치) / 남은 날. 최근 7일 평균이 그 위면 초록, 아래면 빨강. 판정은 서버 (src/derive/social.ts goalView)
import { $, esc, state, isDemo } from '../core.js';
import { who, colorById } from '../derived.js';
import { socialData, socialPost, errText, md } from '../social.js';

const BADGE = { done: '<span class="badge acc">도착</span>', ahead: '<span class="badge sc-up">약속 선 위</span>', behind: '<span class="badge sc-down">약속 선 아래</span>', missed: '<span class="badge warn">기한 지남</span>' };
const BAR = { done: '--acc', ahead: '--up', behind: '--down', missed: '--fg-3' };
let pick = '';

const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

export default {
  html: '<section id="myGoalBox" data-group="주간" data-fold="play" data-tab="내목표"><div class="sec-head"><h2>내 목표 선언</h2><span class="badge hide" id="scGoalCount"></span></div><div id="scGoal"></div><div id="scGoalEdit" class="pl-edit hide"></div></section>',
  render() {
    const el = $('scGoal'), edit = $('scGoalEdit');
    const s = socialData();
    if (!s || s.error) { el.innerHTML = `<div class="empty">${s ? '놀이판을 못 받았어요' : '불러오는 중이에요'}</div>`; edit.classList.add('hide'); return; }
    $('scGoalCount').textContent = s.goals.length ? `${s.goals.length}명` : '';
    $('scGoalCount').classList.toggle('hide', !s.goals.length);
    const canEdit = Boolean(state.room.canEdit) && !isDemo();
    el.innerHTML = s.goals.length
      ? `<ul class="sc-list">${s.goals.map((g) => `<li><div class="sc-pair">${who(g.memberId, g.name)}<span class="num">Lv${g.lv} → <b>Lv${g.level}</b></span><small class="muted num">${md(g.by)}까지${g.state === 'ahead' || g.state === 'behind' ? `, ${g.daysLeft}일 남음` : ''}</small></div><div class="sc-state">${BADGE[g.state]}</div>`
        + `<div class="pl-track sc-bar" role="img" aria-label="${Math.round(g.progress * 100)}%"><i style="width:${(g.progress * 100).toFixed(1)}%;background:var(${BAR[g.state]})"></i></div><p class="pl-line">${esc(g.text)}</p></li>`).join('')}</ul>`
      : `<div class="empty">${canEdit ? '아래에서 멤버 목표를 정하면 하루 약속 선이 생겨요' : '아직 선언한 목표가 없어요. 편집 링크에서 멤버마다 「Lv 몇까지 언제까지」 를 정해요'}</div>`;
    edit.classList.toggle('hide', !canEdit);
    if (!canEdit || !s.members.length) return;
    if (!pick || !s.members.some((m) => m.id === pick)) pick = s.members[0].id;
    const m = s.members.find((x) => x.id === pick);
    const have = s.goals.find((g) => g.memberId === pick);
    const keep = (id) => ($(id) ? $(id).value : '');
    const lvVal = keep('scGoalLevel') || (have ? have.level : (m.lv ? Math.min(300, m.lv + 5) : ''));
    const byVal = keep('scGoalBy') || (have ? have.by : addDays(s.clockDay, 30));
    edit.innerHTML = `<div class="pl-sub">목표 정하기 (편집 링크)</div><div class="chips sc-wrap">${s.members.map((x) => `<button type="button" class="chip${x.id === pick ? '' : ' off'}" data-mg="${esc(x.id)}" aria-pressed="${x.id === pick}"><i style="background:${colorById(x.id)}"></i>${esc(x.name)}</button>`).join('')}</div>`
      + `<div class="row pl-form"><input id="scGoalLevel" type="number" inputmode="numeric" min="${(m.lv || 0) + 1}" max="300" placeholder="목표 레벨" value="${esc(lvVal)}" aria-label="목표 레벨"><input id="scGoalBy" type="date" min="${addDays(s.clockDay, 1)}" max="${addDays(s.clockDay, s.rules.goalMaxDays)}" value="${esc(byVal)}" aria-label="기한"></div>`
      + `<div class="row pl-form"><button id="scGoalSave" class="primary small">선언</button>${have ? '<button id="scGoalDel" class="small">지우기</button>' : ''}</div><p class="msg" id="scGoalMsg"></p>`;
    edit.querySelectorAll('[data-mg]').forEach((b) => { b.onclick = () => { pick = b.dataset.mg; $('scGoalLevel').value = ''; $('scGoalBy').value = ''; this.render(); }; });
    const msg = $('scGoalMsg');
    const go = async (body, ok) => {
      try { await socialPost('goal', body); $('scGoalMsg').textContent = ok; } catch (e) { msg.textContent = errText(e, '저장하지 못했어요'); msg.className = 'msg err'; }
    };
    $('scGoalSave').onclick = () => go({ member: pick, level: Number($('scGoalLevel').value), by: $('scGoalBy').value }, `${m.name} 목표를 선언했어요`);
    if (have) $('scGoalDel').onclick = () => go({ member: pick, level: null }, '목표를 지웠어요');
  },
};
