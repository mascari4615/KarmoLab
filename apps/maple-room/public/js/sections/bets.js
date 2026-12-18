// 내기 장부 (40). 편집 링크에서 두 멤버와 지표 (이번 주 경험치 증가, 이번 주 핸디캡 점수, 레벨 먼저 도달) 를 고르고 벌칙 문구를 적음
// 판정은 기록으로 자동 (src/derive/social.ts judgeBet). 돈과 결제는 다루지 않음. 벌칙 문구는 40자, 화면에는 esc() 로만 냄
import { $, esc, state, isDemo, buttonRow } from '../core.js';
import { who, colorById, shortDate } from '../derived.js';
import { socialData, socialPost, errText } from '../social.js';

let a = '', b = '', metric = 'weekGain';

function betRow(x, canEdit) {
  const side = (s) => `<div class="sc-side${x.winner === s.memberId ? ' win' : ''}">${who(s.memberId, s.name)}<span class="num pl-val">${esc(s.value ?? '-')}</span></div>`;
  return `<li><div class="sc-state"><span class="badge">${esc(x.metricLabel)}${x.level ? ` Lv${x.level}` : ''}</span><span class="badge">${x.metric === 'level' ? `${shortDate(x.week)}부터` : `${shortDate(x.week)} 주`}</span>${x.state === 'done' ? '<span class="badge acc">판정</span>' : ''}</div>`
    + `<div class="sc-vs">${side(x.a)}<span class="muted sc-vs-mid">vs</span>${side(x.b)}</div>`
    + `<p class="pl-line">${esc(x.text)}</p><p class="sc-penalty"><span class="badge warn">벌칙</span><span>${esc(x.penalty)}</span></p>`
    + (canEdit ? `<button type="button" class="small sc-del" data-del="${esc(x.id)}">지우기</button>` : '') + '</li>';
}

export default {
  html: '<section id="betsBox" data-group="주간" data-fold="play" data-tab="내기"><div class="sec-head"><h2>내기 장부</h2><span class="badge hide" id="scBetCount"></span></div><div id="scBets"></div><div id="scBetEdit" class="pl-edit hide"></div></section>',
  render() {
    const el = $('scBets'), edit = $('scBetEdit');
    const s = socialData();
    if (!s || s.error) { el.innerHTML = `<div class="empty">${s ? '놀이판을 못 받았어요' : '불러오는 중이에요'}</div>`; edit.classList.add('hide'); return; }
    const canEdit = Boolean(state.room.canEdit) && !isDemo();
    const open = s.bets.filter((x) => x.state === 'open').length;
    $('scBetCount').textContent = s.bets.length ? `진행 ${open}, 판정 ${s.bets.length - open}` : '';
    $('scBetCount').classList.toggle('hide', !s.bets.length);
    el.innerHTML = s.bets.length
      ? `<ul class="sc-list">${s.bets.map((x) => betRow(x, canEdit)).join('')}</ul>`
      : `<div class="empty">${canEdit ? '아래에서 두 사람과 지표를 고르면 기록으로 자동 판정해요' : '아직 연 내기가 없어요. 편집 링크에서 열 수 있어요'}</div>`;
    edit.classList.toggle('hide', !canEdit || s.members.length < 2);
    if (canEdit) el.querySelectorAll('[data-del]').forEach((btn) => {
      btn.onclick = async () => { try { await socialPost('bet', { remove: btn.dataset.del }); } catch (e) { btn.textContent = errText(e, '못 지웠어요'); } };
    });
    if (!canEdit || s.members.length < 2) return;
    if (!s.members.some((m) => m.id === a)) a = s.members[0].id;
    if (!s.members.some((m) => m.id === b) || b === a) b = s.members.find((m) => m.id !== a).id;
    const row = (key, cur) => s.members.map((m) => `<button type="button" class="chip${m.id === cur ? '' : ' off'}" data-${key}="${esc(m.id)}" aria-pressed="${m.id === cur}"${key === 'bb' && m.id === a ? ' disabled' : ''}><i style="background:${colorById(m.id)}"></i>${esc(m.name)}</button>`).join('');
    const keep = (id) => ($(id) ? $(id).value : '');
    const pen = keep('scBetPenalty');
    const lv = keep('scBetLevel');
    edit.innerHTML = '<div class="pl-sub">내기 열기 (편집 링크)</div>'
      + `<div class="sc-label">한쪽</div><div class="chips sc-wrap">${row('ba', a)}</div><div class="sc-label">다른 쪽</div><div class="chips sc-wrap">${row('bb', b)}</div>`
      + '<div class="sc-label">무엇으로</div><div class="seg" id="scBetMetric"></div>'
      + `<div class="row pl-form">${metric === 'level' ? `<input id="scBetLevel" type="number" inputmode="numeric" min="200" max="300" placeholder="도달 레벨" aria-label="도달 레벨" value="${esc(lv)}">` : ''}<input id="scBetPenalty" maxlength="${s.rules.penaltyMax}" placeholder="벌칙 (${s.rules.penaltyMax}자, 링크와 긴 숫자 안 됨)" aria-label="벌칙 문구" value="${esc(pen)}"></div>`
      + '<div class="row pl-form"><button id="scBetSave" class="primary small">내기 열기</button><small class="muted" id="scBetLen"></small></div><p class="msg" id="scBetMsg">돈이나 아이템은 걸지 않아요. 벌칙은 웃고 넘길 만큼만</p>';
    buttonRow('scBetMetric', Object.entries(s.metrics), metric, (k) => { metric = k; });
    edit.querySelectorAll('[data-ba]').forEach((x) => { x.onclick = () => { a = x.dataset.ba; this.render(); }; });
    edit.querySelectorAll('[data-bb]').forEach((x) => { x.onclick = () => { b = x.dataset.bb; this.render(); }; });
    const penEl = $('scBetPenalty');
    const len = () => { $('scBetLen').textContent = `${[...penEl.value].length}/${s.rules.penaltyMax}`; };
    penEl.oninput = len;
    len();
    $('scBetSave').onclick = async () => {
      const msg = $('scBetMsg');
      const body = { a, b, metric, penalty: penEl.value };
      if (metric === 'level') body.level = Number($('scBetLevel').value);
      try { await socialPost('bet', body); $('scBetPenalty').value = ''; $('scBetMsg').textContent = '내기를 열었어요'; }
      catch (e) { msg.textContent = errText(e, '내기를 못 열었어요'); msg.className = 'msg err'; }
    };
  },
};
