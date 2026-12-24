// 방 편집 창. 맨 위 = 이 방이 내 방인지 (로그인 계정에 연결됐는지, 서버 src/editors.ts), 아래 = 할 일, 친구마다 「이게 나」 (서버 src/me.ts, 로그인만 필요) 와 빼기
import { $, API, api, code, editKey, esc, ERR, load, roomHash, state } from './core.js';
import { errorsOf, initialLetter, tIn } from './games.js';
import { accountName, canLogin, loginButton } from './session.js';
import { openPeople } from './people.js';
import { openClaim } from './claim.js';

let box = null, note = '', good = false, busy = false;
const GAMES = ['maple', 'tft', 'lol', 'steam', 'loa'];

/** 지금 권한 한 줄. login = 로그인 단추를 같이. linked 는 서버가 로그인 상태일 때만 보냄 (켜 둔 사이 풀린 로그인도 알아봄) */
export function standing(room, name, hasKey) {
  const signed = room.linked !== undefined, who = name ? `${name} 로그인` : '이 로그인';
  if (room.linked) return { ok: true, text: `내 방. ${who}이면 어느 기기에서나 편집`, login: false };
  if (signed) return { ok: room.canEdit, text: room.canEdit ? '편집 링크로 여는 중. 연결된 계정이 가득 차 이 계정은 저장 못 함' : `${who}에 연결 안 된 방. 이 방의 편집 링크를 한 번 열면 연결됨`, login: false };
  if (room.canEdit) return { ok: true, text: hasKey ? '편집 링크로 여는 중. 로그인하면 내 방으로 저장돼 다른 기기에서도 편집' : '로그인 풀림. 다시 로그인 필요', login: true };
  return { ok: false, text: '보기만 가능. 로그인하면 나를 고를 수 있고, 내 방이면 편집', login: true };
}

const SAY = { taken: '다른 사람이 본인 확인한 계정', me_full: '이 방에서 고른 사람이 가득 참', me_limit: '오늘 바꾼 횟수가 너무 많음, 내일 다시', needs_login: '로그인 풀림. 다시 로그인 필요' };
const meButton = (m) => `<button type="button" class="e-mine" data-mine="${esc(m.id)}" aria-pressed="${Boolean(m.mine)}" aria-label="${esc(m.name)} 이게 나"${m.sure ? ' disabled title="라이엇 본인 확인한 계정과 같은 사람"' : ''}>이게 나</button>`;
const row = (m, off, room) => `<li><span class="e-who"><span class="av" aria-hidden="true">${m.image ? `<img src="${esc(m.image)}" alt="">` : esc(initialLetter(m))}</span><span>${esc(m.name)}</span></span><span class="e-do">${!off && room.linked !== undefined ? meButton(m) : ''}${room.canEdit ? `<button type="button" data-${off ? 'back' : 'out'}="${esc(m.id)}" aria-label="${esc(m.name)} ${off ? '되돌리기' : '빼기'}">${off ? '되돌리기' : '빼기'}</button>` : ''}</span></li>`;

export function listHtml(room) {
  const parts = GAMES.map((g) => [g, (room.roster ?? []).filter((m) => m.game === g)]).filter(([, list]) => list.length);
  const gone = room.removed ?? [];
  return parts.map(([g, list]) => `<h3>${esc(tIn(g, 'short'))}</h3><ul>${list.map((m) => row(m, false, room)).join('')}</ul>`).join('')
    + (gone.length ? `<h3>뺀 친구</h3><ul>${gone.map((m) => row(m, true, room)).join('')}</ul>` : '');
}

function paint() {
  const r = state.room, at = box.querySelector('.e-list')?.scrollTop ?? 0, s = standing(r, accountName, Boolean(editKey()));
  const was = document.activeElement?.dataset?.mine, key = was && box.contains(document.activeElement) ? `[data-mine="${CSS.escape(was)}"]` : '';
  const riot = r.members.some((m) => m.riotId && !m.hidden);
  box.innerHTML = `<header><h2>방 편집</h2><button type="button" data-close aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></header>`
    + `<p class="e-me${s.ok ? ' ok' : ''}">${esc(s.text)}</p><div class="p-bar e-act">${r.canEdit ? `<button type="button" data-do="add">친구 추가</button>${(r.roster?.length ?? 0) > 1 ? '<button type="button" data-do="people">같은 사람 묶기</button>' : ''}` : ''}${riot && r.linked !== undefined ? '<button type="button" data-do="claim">내 라이엇 계정 확인</button>' : ''}${r.canEdit && editKey() ? '<button type="button" data-do="copy">편집 링크 복사</button>' : ''}</div>`
    + `<p class="p-note${good ? ' ok' : ''}" role="status">${esc(note)}</p>${r.roster ? `<div class="e-list" aria-busy="${busy}">${listHtml(r)}</div>` : ''}`;
  if (s.login && canLogin) { const b = loginButton(); b.className = 'e-login'; box.querySelector('.e-me').after(b); }
  if (r.roster) box.querySelector('.e-list').scrollTop = at;
  if (key) box.querySelector(key)?.focus({ preventScroll: true });
}

async function write(id, what, body) {
  if (busy) return;
  busy = true; note = ''; good = false; paint();
  const room = code();
  try {
    await api(`${API}/${room}/members/${encodeURIComponent(id)}/${what}`, 'POST', body);
    if (room === code()) await load(true);
  } catch (e) { note = SAY[e.message] || errorsOf('maple')[e.message] || ERR[e.message] || '저장 실패'; }
  finally { busy = false; if (box.open) paint(); }
}

async function copyKey() {
  const url = location.href.split('#')[0] + '#' + code() + '/' + editKey();
  try { await navigator.clipboard.writeText(url); note = '편집 링크 복사됨. 받은 사람도 이 방을 고칠 수 있음'; good = true; }
  catch { note = '복사 차단됨'; good = false; }
  paint();
}

function mount() {
  box = document.createElement('dialog');
  box.id = 'editBox';
  box.className = 'p-box';
  box.setAttribute('aria-label', '방 편집');
  document.body.append(box);
  box.addEventListener('click', (e) => {
    const on = (k) => e.target.closest(`[data-${k}]`)?.dataset[k];
    const act = on('do');
    if (e.target === box || on('close') !== undefined) box.close();
    else if (on('out')) write(on('out'), 'hidden', { hidden: true });
    else if (on('back')) write(on('back'), 'hidden', { hidden: false });
    else if (on('mine')) write(on('mine'), 'me', { on: e.target.closest('[data-mine]').getAttribute('aria-pressed') !== 'true' });
    else if (act === 'copy') copyKey();
    else if (act) { box.close(); if (act === 'add') $('addFriends').click(); else if (act === 'people') openPeople(); else openClaim(); }
  });
  addEventListener('hashchange', () => { if (box.open) box.close(); });
  addEventListener('kgg-account', () => { if (box.open) paint(); });
}

export function openEdit() {
  if (!state.room || state.room.demo || !roomHash()) return;
  if (!box) mount();
  note = ''; good = false;
  paint();
  box.showModal();
}
