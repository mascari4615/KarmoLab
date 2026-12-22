// 라이엇 계정 본인 확인 팝업 (디스코드 로그인 필요). 서버 src/claims.ts
import { API, api, code, esc, ERR, load, state } from './core.js';
import { errorsOf, initialLetter } from './games.js';

let box = null, now = null, busy = false, note = '', good = false;
const SAY = { needs_login: '디스코드 로그인 먼저 필요', not_yet: '아직 안 바뀜. 바꾼 뒤 1~2분 걸릴 수 있음', expired: '시간 지남. 다시 시작 필요', claim_limit: '오늘 확인 횟수 다 씀', no_member: '없는 계정', no_icon: '지금 아이콘을 못 읽음', forbidden: '확인한 본인이나 방 편집자만 풀 수 있음', taken: '다른 사람이 확인한 계정' };
const say = (e) => SAY[e.message] || errorsOf('tft')[e.message] || ERR[e.message] || '확인 실패';
const pic = (m) => `<span class="av" aria-hidden="true">${m.image ? `<img src="${esc(m.image)}" alt="">` : esc(initialLetter(m))}</span>`;
export const CHECK = '<svg class="c-ok" viewBox="0 0 24 24" role="img" aria-label="본인 확인됨"><title>본인 확인됨</title><path d="M20 6 9 17l-5-5"/></svg>';

function paint() {
  const list = state.room.members.filter((m) => m.riotId && !m.hidden);
  box.innerHTML = `<header><h2>내 라이엇 계정 확인</h2><button type="button" data-close aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></header><p class="p-note${good ? ' ok' : ''}" role="status">${esc(note)}</p>`
    + (now ? `<div class="c-task"><img src="${esc(now.image)}" alt="바꿀 아이콘"><p><b>${esc(now.name)}</b>의 프로필 아이콘을 이 그림으로 바꾸기<small>롤 클라이언트의 내 프로필, 기본 아이콘 중 하나. 10분 안에</small></p></div><div class="c-act"><button type="button" data-check class="p-put"${busy ? ' disabled' : ''}>${busy ? '확인 중' : '바꿨음, 확인'}</button><button type="button" data-back${busy ? ' disabled' : ''}>다른 계정</button></div>`
      : `<ul class="p-list">${list.map((m) => `<li class="p-slot one"><span class="c-who">${pic(m)}<span>${esc(m.name)}${m.verified ? CHECK : ''}</span></span>${m.verified ? (m.mine || state.room.canEdit ? `<button type="button" data-free="${esc(m.id)}">풀기</button>` : '') : `<button type="button" data-mine="${esc(m.id)}"${busy ? ' disabled' : ''}>내 계정</button>`}</li>`).join('')}</ul>`);
}

async function ask(id, body) {
  if (busy) return null;
  busy = true; note = ''; good = false; paint();
  try { return await api(`${API}/${code()}/members/${encodeURIComponent(id)}/claim`, 'POST', body); }
  catch (e) { note = say(e); if (e.message === 'expired') now = null; return null; }
  finally { busy = false; if (box.open) paint(); }
}

function mount() {
  box = document.createElement('dialog');
  box.id = 'claimBox';
  box.className = 'p-box';
  box.setAttribute('aria-label', '내 라이엇 계정 확인');
  document.body.append(box);
  box.addEventListener('click', async (e) => {
    const on = (k) => e.target.closest(`[data-${k}]`)?.dataset[k];
    if (e.target === box || on('close') !== undefined) box.close();
    else if (on('back') !== undefined) { now = null; note = ''; paint(); }
    else if (on('mine')) {
      const id = on('mine'), r = await ask(id, { step: 'start' });
      if (r) { now = { id, name: state.room.members.find((m) => m.id === id)?.name ?? '', image: r.image }; paint(); }
    } else if (on('check') !== undefined) {
      const task = now;
      if (await ask(task.id, { step: 'check' })) { note = `${task.name} 확인됨`; good = true; now = null; await load(true); if (box.open) paint(); }
    } else if (on('free') && await ask(on('free'), { step: 'release' })) { await load(true); if (box.open) paint(); }
  });
  addEventListener('hashchange', () => { if (box.open) box.close(); });
}

export function openClaim() {
  if (!box) mount();
  now = null; note = '';
  paint();
  box.showModal();
}
