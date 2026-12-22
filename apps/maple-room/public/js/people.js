// 같은 사람의 캐릭터와 계정 묶기 팝업 (편집 링크만). 서버 src/people.ts
// - 끌어서 다른 칸에 놓거나, 캐릭터를 누른 뒤 칸을 누름 (폰)
// - 「같은 계정 찾기」 는 유니온 챔피언에 나온 캐릭터 이름. 방에 없으면 넣고 바로 묶음
import { API, api, code, esc, ERR, load, state } from './core.js';
import { errorsOf, initialLetter, tIn } from './games.js';

let box = null, held = '', busy = false, naming = Promise.resolve(), note = '', alts = null;

const byId = () => new Map((state.room.roster ?? []).map((m) => [m.id, m]));
const pic = (m) => `<span class="av" aria-hidden="true">${m.image ? `<img src="${esc(m.image)}" alt="">` : esc(initialLetter(m))}</span>`;

/** 칸 목록: 묶은 사람 먼저, 그다음 혼자인 캐릭터 */
export function slots(roster, people = []) {
  const seen = new Set(people.flatMap((p) => p.members));
  const find = new Map(roster.map((m) => [m.id, m]));
  return [...people.map((p) => ({ name: p.name, members: p.members.flatMap((id) => find.get(id) ?? []) })), ...roster.filter((m) => !seen.has(m.id)).map((m) => ({ name: '', members: [m] }))];
}

const foundHtml = () => (alts ? `<div class="p-alts"><p>${esc(alts.name)}의 유니온 챔피언</p>${alts.wait ? '<p role="status"><span class="ob-spin" aria-hidden="true"></span>찾는 중</p>' : alts.list.length
    ? `<ul>${alts.list.map((a, i) => `<li><span>${esc(a.name)}<small>${esc(a.cls)}</small></span>${a.done ? '<em>묶음</em>' : `<button type="button" data-alt="${i}">${a.id ? '묶기' : '넣고 묶기'}</button>`}</li>`).join('')}</ul>` : '<p>나온 캐릭터 없음</p>'}</div>` : '');

function html() {
  const roster = state.room.roster ?? [], list = slots(roster, state.room.people), now = byId().get(held);
  const grouped = now && state.room.people?.some((p) => p.members.includes(held));
  const chip = (m) => `<button type="button" class="p-ch" draggable="true" data-ch="${esc(m.id)}" aria-pressed="${m.id === held}">${pic(m)}<span>${esc(m.name)}<small>${esc(m.game === 'maple' ? [m.cls, m.world].filter(Boolean).join(', ') : tIn(m.game, 'short'))}</small></span></button>`;
  const slot = ({ name, members }) => {
    const can = now && !members.some((m) => m.id === held);
    return `<li class="p-slot${name ? '' : ' one'}" data-to="${esc(members[0].id)}">${name ? `<input class="p-name" value="${esc(name)}" maxlength="20" aria-label="사람 이름" data-name="${esc(members[0].id)}">` : ''}<div class="p-chs">${members.map(chip).join('')}</div>${can ? `<button type="button" class="p-put" data-put="${esc(members[0].id)}">여기로</button>` : ''}</li>`;
  };
  return `<header><h2>같은 사람 묶기</h2><button type="button" data-close aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></header>`
    + `<div class="p-bar">${now ? `<b>${esc(now.name)}</b>${grouped ? '<button type="button" data-out>빼기</button>' : ''}${now.game === 'maple' ? '<button type="button" data-find>같은 계정 찾기</button>' : ''}` : '<span>끌어서 놓거나, 누른 뒤 놓을 칸 고르기</span>'}</div>`
    + `<p class="p-note" role="status">${esc(note)}</p><div class="p-found">${foundHtml()}</div><ul class="p-list" aria-busy="${busy}">${list.map(slot).join('')}</ul>`;
}

function paint() {
  const at = box.querySelector('.p-list')?.scrollTop ?? 0, key = document.activeElement?.dataset?.ch;
  box.innerHTML = html();
  box.querySelector('.p-list').scrollTop = at;
  if (key) box.querySelector(`[data-ch="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

/** 쓰기 하나. 끝나면 방을 다시 읽음. 다른 게임을 보고 있어도 그 게임 화면 그대로 */
async function write(path, body) {
  if (busy) return null;
  busy = true; note = '';
  const room = code();
  try {
    const r = await api(`${API}/${room}/members${path}`, 'POST', body);
    if (room === code()) await load(true);
    return r;
  } catch (e) {
    note = errorsOf('maple')[e.message] || ERR[e.message] || '저장 실패';
    return null;
  } finally { busy = false; }
}
const person = (id, body) => write(`/${encodeURIComponent(id)}/person`, body);

async function put(id, to) {
  if (id === to || busy) return;
  if (await person(id, { with: to })) held = '';
  paint();
}

/** 찾은 것과 알림 자리만 다시 그림 (이름을 쓰는 중인 칸은 그대로) */
function paintFound() {
  if (!box.open) return;
  box.querySelector('.p-found').innerHTML = foundHtml();
  box.querySelector('.p-note').textContent = note;
}

async function find() {
  const m = byId().get(held), room = code(), mine = { id: m.id, name: m.name, wait: true, list: [] };
  alts = mine; note = '';
  paintFound();
  // 그사이 다른 캐릭터를 골랐거나 닫았으면 (alts 가 바뀜) 버림
  try {
    const r = await api(`${API}/${room}/members/${encodeURIComponent(m.id)}/alts`, 'POST', {});
    if (alts !== mine) return;
    alts = { ...mine, wait: false, list: r.alts.map((a) => ({ ...a, done: together(m.id, a.id) })) };
  } catch (e) {
    if (alts !== mine) return;
    alts = null; note = errorsOf('maple')[e.message] || ERR[e.message] || '못 찾음';
  }
  paintFound();
}
const together = (a, b) => Boolean(b && state.room.people?.some((p) => p.members.includes(a) && p.members.includes(b)));

async function take(a) {
  const of = alts.id;
  if (!a.id) {
    const r = await write('', { nickname: a.name, game: 'maple' });
    a.id = r?.members.find((m) => m.name === a.name)?.id ?? [...byId().values()].find((m) => m.game === 'maple' && m.name === a.name)?.id;
  }
  if (a.id && await person(a.id, { with: of })) a.done = true;
  if (box.open) paint();
}

function mount() {
  box = document.createElement('dialog');
  box.id = 'peopleBox';
  box.className = 'p-box';
  box.setAttribute('aria-label', '같은 사람 묶기');
  document.body.append(box);
  box.addEventListener('click', async (e) => {
    const on = (k) => e.target.closest(`[data-${k}]`)?.dataset[k];
    if (e.target === box || on('close') !== undefined) { box.close(); return; }
    // 이름 칸을 벗어나며 누른 단추는 이름 저장이 끝난 뒤에
    await naming;
    if (busy) return;
    if (on('put')) put(held, on('put'));
    else if (on('ch')) { held = held === on('ch') ? '' : on('ch'); if (alts && alts.id !== held) alts = null; paint(); }
    else if (on('out') !== undefined) person(held, { with: null }).then(() => { held = ''; alts = null; paint(); });
    else if (on('find') !== undefined) find();
    else if (on('alt')) { e.target.disabled = true; take(alts.list[Number(on('alt'))]); }
  });
  box.addEventListener('change', (e) => { const id = e.target.dataset?.name; if (id) naming = person(id, { name: e.target.value }).then((r) => { if (!r) paint(); }); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset?.name) e.target.blur(); });
  box.addEventListener('dragstart', (e) => { const id = e.target.closest?.('[data-ch]')?.dataset.ch; if (id) { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; } });
  const over = (el) => { for (const s of box.querySelectorAll('.p-slot.over')) if (s !== el) s.classList.remove('over'); el?.classList.add('over'); };
  box.addEventListener('dragover', (e) => { const s = e.target.closest('.p-slot'); if (s) e.preventDefault(); over(s); });
  box.addEventListener('dragend', () => over(null));
  box.addEventListener('drop', (e) => { const s = e.target.closest('.p-slot'); e.preventDefault(); over(null); const id = e.dataTransfer.getData('text/plain'); if (s && byId().has(id)) put(id, s.dataset.to); });
  addEventListener('hashchange', () => { if (box.open) box.close(); });
}

export function openPeople() {
  if (!state.room?.canEdit) return;
  if (!box) mount();
  held = ''; note = ''; alts = null;
  paint();
  box.showModal();
}
