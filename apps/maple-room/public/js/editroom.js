// 방 편집 창. 맨 위 = 이 방이 내 방인지 (로그인 계정에 연결됐는지, 서버 src/editors.ts), 아래 = 할 일, 친구마다 「이게 나」 (서버 src/me.ts, 로그인만 필요) 와 빼기
import { $, API, api, code, editKey, esc, ERR, load, roomHash, state } from './core.js';
import { errorsOf, initialLetter, tIn } from './games.js';
import { accountName, canLogin, loginButton } from './session.js';
import { openPeople } from './people.js';
import { md } from './format.js';
import { openClaim } from './claim.js';

let box = null, note = '', good = false, busy = false, set = null, sure = false, dirty = false, typed = {};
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
const watchButton = (m, on) => `<button type="button" class="e-watch" data-watch="${esc(m.id)}" aria-pressed="${on}" aria-label="${esc(m.name)} 구경만" title="순위와 메달에서 뺌">구경만</button>`;
const row = (m, off, room, watch) => `<li><span class="e-who"><span class="av" aria-hidden="true">${m.image ? `<img src="${esc(m.image)}" alt="">` : esc(initialLetter(m))}</span><span>${esc(m.name)}${m.warning ? `<small class="e-warn">${esc(tIn(m.game, 'warnIdentity'))}</small>` : ''}</span></span><span class="e-do">${!off && room.linked !== undefined ? meButton(m) : ''}${!off && room.canEdit && watch ? watchButton(m, watch.has(m.id)) : ''}${room.canEdit ? `<button type="button" data-${off ? 'back' : 'out'}="${esc(m.id)}" aria-label="${esc(m.name)} ${off ? '되돌리기' : '빼기'}">${off ? '되돌리기' : '빼기'}</button>` : ''}</span></li>`;

/** watch = 구경만 하는 친구의 id (서버 /prefs 를 받은 뒤에만) */
export function listHtml(room, watch) {
  const parts = GAMES.map((g) => [g, (room.roster ?? []).filter((m) => m.game === g)]).filter(([, list]) => list.length);
  const gone = room.removed ?? [];
  return parts.map(([g, list]) => `<h3>${esc(tIn(g, 'short'))}</h3><ul>${list.map((m) => row(m, false, room, watch)).join('')}</ul>`).join('')
    + (gone.length ? `<h3>뺀 친구</h3><ul>${gone.map((m) => row(m, true, room)).join('')}</ul>` : '');
}

/** 메이플만의 설정: 시즌 날짜, 시즌 끝내기, 서 있는 모습. 페이서는 새로 못 걸고, 걸어 둔 방에서 풀기만 (걸려 있으면 그 캐릭터를 친구로 못 넣어 메이플 친구가 없어도 나옴). s = 서버 /settings, /seasons, /prefs 묶음 */
export function mapleHtml({ settings, seasons, prefs }, ask, maple = new Set(prefs.members.map((m) => m.id))) {
  const cast = prefs.members.filter((m) => maple.has(m.id));
  const opt = (k, on) => `<option value="${esc(k)}"${k === on ? ' selected' : ''}>${esc(prefs.poses.labels[k])}</option>`;
  // 보관이 가득 차면 가장 오래된 시즌이 지워짐 (서버 season-archive.ts)
  const kept = seasons.seasons ?? [], lost = kept.length >= (seasons.rules?.maxSeasons ?? Infinity) ? `. 지난 시즌은 ${seasons.rules.maxSeasons}개까지라 가장 오래된 시즌 ${kept.at(-1).no} 은 지워짐` : '';
  const end = !seasons.endLimit ? '' : ask ? `<p>${esc(md(ask))}까지의 순위를 지난 시즌으로 남기고, 다음 날부터 새 시즌. 되돌릴 수 없음${esc(lost)}</p><div><button type="button" class="p-put" data-do="end">시즌 끝내기</button><button type="button" data-do="keep">그만두기</button></div>`
    : `<div><label>이번 시즌을 끝낼 날<input type="date" name="last" value="${esc(seasons.defaultEnd ?? '')}" max="${esc(seasons.endLimit)}"></label><button type="button" data-do="ask">시즌 끝내기</button></div>`;
  return (!maple.size ? '' : `<h3>메이플 시즌</h3><div class="e-set"><div><label>시작일<input type="date" name="start" value="${esc(settings.seasonStart)}" max="${esc(settings.today)}"></label><label>끝날 (그 뒤 기록은 순위에서 빠짐, 비우면 계속)<input type="date" name="end" value="${esc(settings.seasonEnd ?? '')}"></label><button type="button" data-do="season">날짜 저장</button></div>${end}</div>`)
    + (settings.pacer ? `<h3>페이서</h3><div class="e-set"><div><span>${esc(settings.pacer.name)}</span><button type="button" data-do="pacer">해제</button></div></div>` : '')
    + (!cast.length ? '' : `<h3>메이플 캐릭터 모습</h3><ul>${cast.map((m) => `<li class="e-pose"><span class="e-who">${esc(m.name)}</span><span class="e-do"><select data-a="${esc(m.id)}" aria-label="${esc(m.name)} 동작"><option value="">자동</option>${prefs.poses.actions.map((k) => opt(k, m.pose?.a)).join('')}</select>${m.pose ? `<select data-e="${esc(m.id)}" aria-label="${esc(m.name)} 표정">${prefs.poses.emotions.map((k) => opt(k, m.pose.e)).join('')}</select>` : ''}</span></li>`).join('')}</ul>`);
}
const BAD = {
  bad_date: '날짜 형식 오류', start_future: '시작일은 오늘까지', start_too_old: '시작일은 2년 안', end_not_after_start: '끝날은 시작일 다음 날부터', end_too_far: '시즌은 400일까지', before_archived: '시작일은 지난 시즌이 끝난 다음 날부터',
  too_short: '시즌은 7일이 지나야 끝낼 수 있음', end_future: '끝낼 날은 마지막 기록일까지', after_season_end: '끝낼 날은 정해 둔 끝날까지', empty: '남길 기록 없음', overlaps_archive: '지난 시즌과 날짜가 겹침', too_large: '기록이 너무 커서 못 남김', busy: '기록을 받는 중. 잠시 뒤 다시', store_full: '저장 공간 부족', bad_pose: '고를 수 없는 모습',
};
async function readSet() {
  const room = code();
  if (!state.room.canEdit) { set = null; return; }
  try {
    const [settings, seasons, prefs] = await Promise.all(['settings', 'seasons', 'prefs'].map((k) => api(`${API}/${room}/${k}`)));
    if (room === code()) set = { room, settings, seasons, prefs };
  } catch { if (room === code()) set = { room, failed: true }; }
}
/** 저장한 것이 있으면 순위와 지난 시즌까지 모두 다시 받음 (core.js dataKey) */
function refresh() {
  if (!dirty) return;
  dirty = false; state.edits = (state.edits ?? 0) + 1;
  load(true);
}
/** 메이플 설정 저장. 화면은 창을 닫을 때 바뀜 */
async function put(path, body) {
  if (busy) return;
  busy = true; sure = false; note = ''; good = false; paint();
  try {
    const d = await api(`${API}/${code()}/${path}`, 'POST', body);
    dirty ||= Boolean(d.changed); note = d.dropped ? '저장됨. 가장 오래된 지난 시즌은 지워짐' : d.changed ? '저장됨' : '바뀐 것 없음'; good = true;
    if (path !== 'prefs/member') typed = {};
    await readSet();
  } catch (e) { note = BAD[e.message] || ERR[e.message] || '저장 실패'; }
  finally { busy = false; if (box.open) paint(); else refresh(); }
}

/** 다시 그린 뒤 초점을 둘 곳, 앞의 것부터: 누른 것, 그것이 없어졌으면 (해제, 빼기) 가까운 것 */
export function focusOrder(was) {
  const k = ['mine', 'watch', 'a', 'e', 'out', 'back', 'do', 'close'].find((x) => was[x] !== undefined);
  if (!k) return [];
  const id = CSS.escape(was[k]);
  const near = k === 'out' ? [`[data-back="${id}"]`] : k === 'back' ? [`[data-out="${id}"]`] : k === 'do' ? ['[data-do=season]', '[data-do=ask]'] : [];
  return [k === 'close' ? '[data-close]' : `[data-${k}="${id}"]`, ...near, '[data-close]'];
}

function paint() {
  const r = state.room, at = box.querySelector('.e-list')?.scrollTop ?? 0, s = standing(r, accountName, Boolean(editKey()));
  const at1 = document.activeElement, was = box.contains(at1) ? at1.dataset : {};
  const mine = r.canEdit && set?.room === code(), ready = mine && !set.failed;
  const riot = r.members.some((m) => m.riotId && !m.hidden);
  box.innerHTML = `<header><h2>방 편집</h2><button type="button" data-close aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></header>`
    + `<p class="e-me${s.ok ? ' ok' : ''}">${esc(s.text)}</p><div class="p-bar e-act">${r.canEdit ? `<button type="button" data-do="add">친구 추가</button>${(r.roster?.length ?? 0) > 1 ? '<button type="button" data-do="people">같은 사람 묶기</button>' : ''}` : ''}${riot && r.linked !== undefined ? '<button type="button" data-do="claim">내 라이엇 계정 확인</button>' : ''}${r.canEdit && editKey() ? '<button type="button" data-do="copy">편집 링크 복사</button>' : ''}</div>`
    + `<p class="p-note${good ? ' ok' : ''}" role="status">${esc(note)}</p>${r.roster ? `<div class="e-list" aria-busy="${busy}">${listHtml(r, ready ? new Set(set.prefs.members.filter((m) => m.spectator).map((m) => m.id)) : null)}${ready ? mapleHtml(set, sure, new Set(r.roster.filter((m) => m.game === 'maple').map((m) => m.id))) : mine && set.failed ? '<p class="h-say">구경만과 메이플 설정 받기 실패</p><button type="button" data-do="again">다시 받기</button>' : ''}</div>` : ''}`;
  if (s.login && canLogin) { const b = loginButton(); b.className = 'e-login'; box.querySelector('.e-me').after(b); }
  if (r.roster) box.querySelector('.e-list').scrollTop = at;
  // 아직 저장 안 한 날짜는 그대로 둠
  for (const [k, v] of Object.entries(typed)) { const el = box.querySelector(`[name=${k}]`); if (el) el.value = v; }
  for (const sel of focusOrder(was)) { const el = box.querySelector(sel); if (el && !el.disabled) { el.focus({ preventScroll: true }); break; } }
}

async function write(id, what, body) {
  if (busy) return;
  busy = true; note = ''; good = false; paint();
  const room = code();
  try {
    await api(`${API}/${room}/members/${encodeURIComponent(id)}/${what}`, 'POST', body);
    if (room === code()) await load(true);
    if (what === 'hidden') await readSet();
  } catch (e) { note = SAY[e.message] || errorsOf('maple')[e.message] || ERR[e.message] || '저장 실패'; }
  finally { busy = false; if (box.open) paint(); }
}

async function copyKey() {
  const url = location.href.split('#')[0] + '#' + code() + '/' + editKey();
  try { await navigator.clipboard.writeText(url); note = '편집 링크 복사됨. 받은 사람도 이 방을 고칠 수 있음'; good = true; }
  catch { note = '복사 차단됨'; good = false; }
  paint();
}

const date = (name) => box.querySelector(`[name=${name}]`)?.value ?? '';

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
    else if (on('watch')) put('prefs/member', { member: on('watch'), spectator: e.target.closest('[data-watch]').getAttribute('aria-pressed') !== 'true' });
    else if (act === 'season') put('settings/season', { start: date('start'), end: date('end') || null });
    else if (act === 'pacer') put('settings/pacer', { nickname: null });
    else if (act === 'ask') { sure = date('last'); note = sure ? '' : '끝낼 날을 고르기'; good = false; paint(); box.querySelector(sure ? '[data-do=end]' : '[name=last]')?.focus(); }
    else if (act === 'keep') { sure = false; paint(); }
    else if (act === 'again') readSet().then(() => { if (box.open) paint(); });
    else if (act === 'end') put('seasons/end', { end: sure });
    else if (act) { box.close(); if (act === 'add') $('addFriends').click(); else if (act === 'people') openPeople(); else openClaim(); }
  });
  box.addEventListener('change', (e) => {
    const { a, e: face } = e.target.dataset, id = a ?? face;
    if (id === undefined) return;
    const pick = (k) => box.querySelector(`[data-${k}="${CSS.escape(id)}"]`)?.value ?? '';
    put('prefs/member', { member: id, pose: pick('a') ? { a: pick('a'), e: pick('e') } : null });
  });
  box.addEventListener('close', () => { if (!busy) refresh(); });
  box.addEventListener('input', (e) => { if (e.target.name) typed[e.target.name] = e.target.value; });
  addEventListener('hashchange', () => { if (box.open) box.close(); });
  addEventListener('kgg-account', () => { if (box.open) paint(); });
}

export function openEdit() {
  if (!state.room || state.room.demo || !roomHash()) return;
  if (!box) mount();
  note = ''; good = false; sure = false; typed = {};
  paint();
  box.showModal();
  readSet().then(() => { if (box.open) paint(); });
}
