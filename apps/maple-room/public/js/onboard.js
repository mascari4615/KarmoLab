// 처음 쓰는 사람의 길 (2026-12-18 온보딩 개편). 모양은 css/onboarding.css (ob- 접두)
// - 첫 화면 (#start): 한 문장, 모의 방 리그 미리보기 (메이플 = 실제 /api/demo/derived 값, 롤토체스 = 고정 예시), 방 만들기 하나, 예시 방 링크
// - 방을 만든 편집 링크 (#onboard): 1 닉네임 여러 개 붙여 넣기 (이름마다 상태), 2 보기 링크 보내기 (복사, 폰은 공유 시트, 친구가 볼 화면 미리보기), 편집 링크는 비공개 칸
// 서버 규칙 (예산, 추가 몫, 방 20개, 멤버 12명) 은 그대로. 여러 닉네임은 기존 한 명 추가 API 를 차례로 부름
import { accountName } from './session.js';
import { $, API, esc, state, code, editKey, isDemo, api, say, ERR, load, visible, COLORS, afterRender } from './core.js';
import { t, tIn, errorsOf, currentGame, parseEntries, validName, fullIdOf, initialLetter, PANEL, ownerAdds, addBlocked } from './games.js';
import { md } from './format.js';
import { importMoved } from './moved.js';
import { readMine, rememberRoom, forgetRoom, agoLabel, checkRooms, rowState, roomPath } from './myrooms.js';

const MAX_MEMBERS = 12;
// 이름 형식 판정은 games.js validName (메이플 닉네임 1~12자, 롤토체스 Riot ID 이름#태그)
// 내 방 목록 저장소 (사생활 모드나 Node 시험에서는 없는 것처럼)
const mineStore = { getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, setItem: (k, v) => localStorage.setItem(k, v) };

/** 붙여 넣은 글을 이름 목록으로. 닉네임과 Riot ID 가 섞여도 됨 (games.js parseEntries) */
export const parseNames = (text) => parseEntries(text).map((e) => e.name);

/** 붙여 넣은 글을 닉네임 목록으로. 쉼표, 띄어쓰기, 줄바꿈, 가운데 구분 문자로 나누고 대소문자 무시 중복 제거 */
export function parseNicknames(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text ?? '').split(/[\s,，、;/|]+/u)) {
    const n = raw.trim().replace(/^@/, '');
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push(n);
  }
  return out;
}

// 이름마다 상태: wait (차례 기다림), run (넥슨 확인 중), ok, dup, missing, bad (형식), held (오늘 한도), nospace (자리 없음), owner (추가 닫힘), fail
const LABEL = { wait: '기다리는 중', run: '확인 중', ok: '들어옴', dup: '이미 있음', missing: '못 찾음', bad: '형식 확인', held: '오늘 한도', nospace: '자리 없음', owner: '준비 중', fail: '실패' };
// 줄마다 붙는 짧은 풀이 (아래 공통 풀이와 별도, 어느 이름의 이야기인지 바로 보이게)
const ROWHINT = {
  missing: (r) => tIn(r.game, 'rowMissing'),
  bad: (r) => tIn(r.game, 'rowBad', r.name),
  held: () => '자정 초기화 (입력 칸에 남김)',
  nospace: () => '정원 12명',
  fail: (r) => tIn(r.game, 'rowFail'),
};
let rows = [];
let adding = false;
// 친구 추가 칸을 사용자가 열어 둔 동안 (이 화면에서만). 방에 친구가 있으면 기본은 접힘
let userOpen = false;
/** 넣는 중에 사람이 팝업을 닫음 */
let dismissed = false;
// 넣을 게임. 칸을 열 때는 보는 게임, 그 뒤는 사용자가 고른 것
let addGame = null;
let stopNote = '';
// 칸의 상태가 어느 방 것인지 (방이 바뀌면 비움)
let panelCode = '';

/** 넣기를 마친 뒤 칸을 열어 둘지. 하나라도 들어왔거나 못 넣은 이름이 있으면 열어 둠 (성공 문구와 2단계가 보이게, 접기는 사용자가) */
export function nextUserOpen(rowList) {
  return rowList.some((r) => r.st === 'ok' || ['missing', 'bad', 'held', 'fail', 'nospace', 'owner'].includes(r.st));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 앞 사람 과거 기록을 받는 동안 (busy) 은 방 상태를 읽으며 기다림 (추가 요청을 미리 보내 409 를 받지 않게). 최대 약 80초 */
async function waitIdle() {
  for (let tries = 0; tries < 40; tries++) {
    try { const r = await api(`${API}/${code()}`); if (!r.busy) return; } catch { return; }
    await sleep(2000);
  }
}

/** 한 명 추가 (게임은 줄마다). 기다린 뒤에도 busy 면 한 번 더 기다려 다시 */
async function addOne(name, game) {
  for (let tries = 0; tries < 3; tries++) {
    await waitIdle();
    try { return { room: await api(`${API}/${code()}/members`, 'POST', { nickname: name, game }) }; }
    catch (e) { if (e.message !== 'busy') return { error: e.message, member: e.body?.member }; }
  }
  return { error: 'busy' };
}

/** 게임마다 남은 자리 (보는 게임은 화면 멤버, 나머지는 방의 게임별 수). 닉네임이 바뀌어 멈춘 친구를 다시 잇는 것은 자리를 안 써, 그런 친구가 있는 게임은 서버가 정함 (Infinity) */
export function freeSeats(room, here, shown) {
  const free = Object.fromEntries((room.games ?? []).map((g) => [g.id, MAX_MEMBERS - g.count]));
  free[here] = MAX_MEMBERS - shown.length;
  for (const m of [...(room.roster ?? []), ...shown.map((x) => ({ ...x, game: here }))]) if (m.warning) free[m.game] = Infinity;
  return free;
}

async function addAll() {
  if (adding) return;
  const entries = parseEntries($('obNicks').value, pickedGame());
  if (!entries.length) { say($('obAddMsg'), PANEL.empty, true); $('obNicks').focus(); return; }
  adding = true; stopNote = '';
  say($('obAddMsg'), '');
  const here = currentGame();
  const have = new Set(visible().map((m) => fullIdOf(m).toLowerCase()));
  const free = freeSeats(state.room, here, visible());
  rows = entries.map((e) => ({ name: e.name, game: e.game, st: !validName(e.game, e.name) ? 'bad' : e.game === here && have.has(e.name.toLowerCase()) ? 'dup' : ownerAdds(state.room, e.game) ? 'owner' : 'wait', info: '' }));
  const blocked = rows.find((r) => r.st === 'owner');
  if (blocked) stopNote = addBlocked(state.room, blocked.game);
  for (const r of rows) {
    if (r.st !== 'wait') continue;
    const left = free[r.game] ?? MAX_MEMBERS;
    if (left <= 0) r.st = 'nospace'; else free[r.game] = left - 1;
  }
  paintRows();
  $('obAdd').disabled = true;
  // 한도에 막히면 그 게임만 멈춤 (다른 게임 줄은 계속)
  const stop = {};
  // 같이 한 사람은 이번에 마지막으로 들어온 롤토체스 멤버 기준
  let lastTft = null;
  for (const r of rows) {
    if (r.st !== 'wait') continue;
    if (stop[r.game]) { r.st = stop[r.game]; continue; }
    r.st = 'run'; paintRows();
    const res = await addOne(r.name, r.game);
    const errs = errorsOf(r.game);
    if (res.room) {
      const m = res.room.members.find((x) => fullIdOf(x).toLowerCase() === r.name.toLowerCase()) || res.room.members[res.room.members.length - 1];
      // 못 이은 친구를 다 이었으면 다시 남은 자리로
      if (free[r.game] === Infinity) free[r.game] = freeSeats(res.room, r.game, res.room.members.filter((x) => !x.hidden))[r.game];
      r.st = 'ok'; r.info = m ? tIn(r.game, 'addedInfo', m, res.room) : '';
      if (m && r.game === 'tft') lastTft = { id: m.id, name: m.name };
    } else if (res.error === 'not_found') r.st = 'missing';
    else if (res.error === 'duplicate') { r.st = 'dup'; const now = res.member?.riotId || res.member?.name; r.info = now && now.toLowerCase() !== r.name.toLowerCase() ? now : ''; }
    else if (res.error === 'bad_request') r.st = 'bad';
    else if (res.error === 'full') { r.st = 'nospace'; if (free[r.game] !== Infinity) stop[r.game] = 'nospace'; }
    else if (res.error === 'owner_only') { r.st = 'owner'; stop[r.game] = 'owner'; stopNote = addBlocked(state.room, r.game) || errs.owner_only; }
    else if (['budget', 'add_quota', 'quota', 'no_key'].includes(res.error)) { r.st = 'held'; stop[r.game] = 'held'; stopNote = errs[res.error] || ERR[res.error] || ''; }
    else { r.st = 'fail'; stopNote = errs[res.error] || ERR[res.error] || ''; }
    paintRows();
  }
  paintRows();
  // 들어온 사람이 있거나 못 넣은 이름이 있으면 칸을 열어 둠 (접기 버튼으로 사용자가 닫음)
  userOpen = nextUserOpen(rows);
  adding = false;
  $('obAdd').disabled = false;
  const ok = rows.filter((r) => r.st === 'ok').length;
  // 들어온 사람은 입력 칸에서 빼고, 다시 넣어 볼 이름만 남김
  $('obNicks').value = rows.filter((r) => ['missing', 'bad', 'held', 'fail'].includes(r.st)).map((r) => r.name).join(', ');
  say($('obAddMsg'), ok ? `${ok}명 추가됨` : '', false);
  await load(true);
  if (lastTft) await loadMates(lastTft);
  else if (rows.some((r) => r.game === 'steam' && r.st === 'ok') && pickedGame() === 'steam') await loadFriends();
}

/** 사진 원. 사진이 없으면 첫 글자 */
const avatar = (name, image, color) => `<span class="ob-av" style="--c:${color}">${/^\/img\/(char|icon|posek?)\/[a-f0-9]{32}$/.test(image || '') ? `<img src="${esc(image)}" alt="">` : esc((name || '?').slice(0, 1))}</span>`;
/** 같이 한 사람을 찾는 동안의 자리표시 줄 */
const WAIT_ROWS = `<ul class="ob-mates ob-wait" aria-hidden="true">${'<li><span class="ob-av"></span><span class="ob-bar"></span></li>'.repeat(4)}</ul>`;

/** 추천 칸에 지금 그려진 것 { kind, pick, room }. 게임이나 방을 옮기면 paint 가 비우고, 늦게 온 답은 버림 */
let drawn = null;
function drawMates(kind) {
  const mine = drawn = { kind, pick: pickedGame(), room: code() };
  return (html) => {
    if (drawn !== mine || mine.room !== code() || mine.pick !== pickedGame()) return;
    $('obMates').innerHTML = html;
    for (const b of $('obMates').querySelectorAll('[data-mate]')) b.onclick = () => addMate(b);
  };
}

/** 최근에 여러 번 같이 한 사람. 저장하지 않는 값이라 화면에만 둠. of = 누구 기준인지 */
async function loadMates(of) {
  const put = drawMates('tft');
  const room = code();
  put(`<p class="ob-hint" role="status"><span class="ob-spin" aria-hidden="true"></span>${esc(of.name)} 님과 같이 한 사람 찾는 중</p>${WAIT_ROWS}`);
  try {
    const { mates } = await api(`${API}/${room}/members/${encodeURIComponent(of.id)}/mates`, 'POST', {});
    put(mates.length
      ? `<p class="ob-hint">${esc(of.name)} 님과 최근에 같이 한 사람</p><ul class="ob-mates">${mates.map((m, i) => `<li>${avatar(m.riotId, m.image, COLORS[i % COLORS.length])}<span class="ob-mate-name">${esc(m.riotId)}</span><span class="ob-mate-n">${m.games}판</span><button type="button" data-mate="${esc(m.riotId)}">추가</button></li>`).join('')}</ul>`
      : `<p class="ob-hint">${esc(of.name)} 님과 최근 두 판 넘게 같이 한 사람 없음</p>`);
  } catch (e) {
    put(`<p class="ob-hint">${esc(errorsOf('tft')[e.message] || ERR[e.message] || '같이 한 사람을 못 불러옴')}</p>`);
  }
}

/** 방의 스팀 멤버와 친구인 사람. 스팀을 고르면 바로 부름. 저장하지 않음 */
async function loadFriends() {
  const room = code(), put = drawMates('steam');
  put(`<p class="ob-hint" role="status"><span class="ob-spin" aria-hidden="true"></span>스팀 친구 찾는 중</p>${WAIT_ROWS}`);
  try {
    const { friends, hidden } = await api(`${API}/${room}/steam-friends`, 'POST', {});
    put(friends.length
      ? `<p class="ob-hint">방 친구의 스팀 친구</p><ul class="ob-mates ob-long">${friends.map((m, i) => `<li>${avatar(m.name, m.image, COLORS[i % COLORS.length])}<span class="ob-mate-name">${esc(m.name)}</span><span class="ob-mate-n">${m.closed ? '비공개' : m.n > 1 ? `${m.n}명과 친구` : ''}</span><button type="button" data-mate="${esc(m.id)}" data-in="steam" aria-label="${esc(m.name)} 추가">추가</button></li>`).join('')}</ul>`
      : `<p class="ob-hint">${hidden ? '스팀 친구 목록이 비공개. 스팀 개인정보 설정에서 친구 목록을 공개로 바꾸면 추천이 나옴' : '더 추천할 스팀 친구 없음'}</p>`);
  } catch (e) {
    put(`<p class="ob-hint">${esc(errorsOf('steam')[e.message] || ERR[e.message] || '스팀 친구를 못 불러옴')}</p>`);
  }
}

async function addMate(b) {
  const game = b.dataset.in ?? 'tft';
  if (adding) return;
  adding = true;
  b.disabled = true;
  b.innerHTML = '<span class="ob-spin" aria-hidden="true"></span>넣는 중';
  const res = await addOne(b.dataset.mate, game);
  adding = false;
  if (res.room || res.error === 'duplicate') b.textContent = '들어옴';
  else {
    b.textContent = '추가';
    b.disabled = false;
    say($('obAddMsg'), errorsOf(game)[res.error] || ERR[res.error] || '추가 실패', true);
  }
  await load(true);
}

const needsLogin = (game) => Boolean(state.room?.games?.find((g) => g.id === game)?.needsLogin);

function paintRows() {
  const el = $('obStatus');
  if (!el) return;
  el.innerHTML = rows.map((r) => `<li class="ob-st-${r.st}"><span class="ob-st-name">${esc(r.name)}</span><span class="ob-st-chip">${r.st === 'owner' && needsLogin(r.game) ? '로그인 필요' : LABEL[r.st]}</span>${r.info || ROWHINT[r.st] ? `<span class="ob-st-info">${esc(r.info || ROWHINT[r.st](r))}</span>` : ''}</li>`).join('');
  // 멈춘 이유 (서버 오류 문구, 한도와 자정) 는 목록 아래 한 줄
  $('obHints').innerHTML = stopNote ? `<p class="ob-hint">${esc(stopNote)}</p>` : '';
}

// 링크. 친구에게는 미리보기가 붙는 /s/<코드> (보기 권한, 편집 키 없음), 편집 링크는 # 뒤 키
const base = () => location.href.split('#')[0];
export const viewShareUrl = () => new URL('s/' + code(), base()).href;
const editUrl = () => base() + '#' + code() + '/' + editKey();

async function copyText(text, msgEl, label) {
  try { await navigator.clipboard.writeText(text); say(msgEl, `${label} 복사됨`); }
  catch { say(msgEl, '복사 차단됨 (아래 주소 직접 복사)', true); }
}

async function shareView() {
  const url = viewShareUrl();
  const text = t('shareText', state.room?.name);
  if (navigator.share) {
    try { await navigator.share({ title: t('shareTitle'), text, url }); say($('obShareMsg'), '공유됨'); return; }
    catch (e) { if (e?.name === 'AbortError') return; }
  }
  await copyText(url, $('obShareMsg'), '보기 링크');
}

/** 친구가 볼 화면 미리보기: 지금 방 멤버를 레벨 순으로 셋까지 */
function previewRows(members) {
  const top = members.map((m) => ({ m, p: m.series?.[m.series.length - 1] })).filter((x) => x.p).sort((a, b) => b.p.lv - a.p.lv || b.p.rate - a.p.rate).slice(0, 3);
  if (!top.length) return '<li class="ob-pv-none">멤버 없음</li>';
  return top.map(({ m, p }, i) => row(i + 1, m.name, initialLetter(m), t('previewLv', p), '', state.room.members.indexOf(m), m.image)).join('');
}

const row = (rank, name, cls, lv, gain, ci, image) => `<li><span class="ob-medal ob-m${rank}">${rank}</span>${avatar(cls || name, image, COLORS[Math.max(0, ci) % COLORS.length])}<span class="ob-who"><b>${esc(name)}</b><small>${esc(lv)}</small></span>${gain ? `<span class="ob-gain num">${esc(gain)}</span>` : ''}</li>`;

function panelHtml() {
  return `<div class="ob-card">
  <div class="ob-private">
    <p class="ob-private-h"><span class="ob-lock" aria-hidden="true"></span>이 주소는 내 편집 링크 <span class="ob-badge">나만</span></p>
    <p class="ob-p">이 브라우저에 저장됨. 공유 금지</p>
    <button type="button" id="obCopyEdit">편집 링크 복사 (나만)</button>
    <p class="msg" id="obEditMsg" aria-live="polite"></p>
  </div>
  <div class="ob-step" id="obStep1">
    <h2 class="ob-h"><span class="ob-n">1</span><span>${PANEL.title}</span> <small class="ob-count num" id="obCount"></small></h2>
    <div class="seg ob-games" id="obGames" role="group" aria-label="넣을 게임"></div>
    <textarea id="obNicks" rows="2" maxlength="400" placeholder="${esc(PANEL.placeholder)}" aria-label="${esc(PANEL.aria)}" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
    <button type="button" id="obAdd" class="primary ob-wide">방에 넣기</button>
    <p class="msg" id="obAddMsg" aria-live="polite"></p>
    <ul class="ob-status" id="obStatus" aria-live="polite"></ul>
    <div id="obHints"></div>
    <div id="obMates"></div>
  </div>
  <div class="ob-step" id="obStep2">
    <h2 class="ob-h"><span class="ob-n">2</span>보기 링크 공유</h2>
    <div class="ob-link"><span class="ob-tag">보기 링크</span><code id="obViewUrl" class="ob-url"></code></div>
    <div class="ob-btns"><button type="button" id="obShare" class="primary">친구에게 보내기</button><button type="button" id="obCopyView">보기 링크 복사</button></div>
    <p class="msg" id="obShareMsg" aria-live="polite"></p>
    <div class="ob-friend"><p class="ob-friend-h">친구 화면 미리보기</p><ol class="ob-rows" id="obFriendPv"></ol></div>
  </div>
  <button type="button" id="obDone" class="ob-done">닫기</button>
</div>`;
}

function mountPanel() {
  const el = $('onboard');
  if (el.dataset.ready) return;
  el.innerHTML = panelHtml();
  el.dataset.ready = '1';
  $('obAdd').onclick = addAll;
  $('obNicks').onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) addAll(); };
  $('obShare').onclick = shareView;
  $('obCopyView').onclick = () => copyText(viewShareUrl(), $('obShareMsg'), '보기 링크');
  $('obCopyEdit').onclick = () => copyText(editUrl(), $('obEditMsg'), '편집 링크');
  const close = () => { dismissed = true; userOpen = false; addGame = null; paint(); ($('addFriends').offsetParent ? $('addFriends') : $('headMenu')).focus(); };
  $('obDone').onclick = close;
  // 팝업 바깥 (어두운 곳) 누르기와 Esc 로도 닫음. 넣는 중에는 결과가 보이게 둠
  const popped = () => el.querySelector('.ob-card.pop:not(.hide)');
  el.addEventListener('click', (e) => { if (e.target === el && popped()) close(); });
  addEventListener('popstate', () => { if (popped()) { dismissed = true; userOpen = false; addGame = null; paint(); } });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && popped()) close(); });
  $('obGames').onclick = (e) => {
    const b = e.target.closest('button[data-game]');
    if (!b || adding) return;
    addGame = b.dataset.game;
    rows = []; stopNote = ''; $('obStatus').innerHTML = ''; $('obMates').innerHTML = ''; drawn = null; say($('obAddMsg'), '');
    paint();
    $('obNicks').focus();
  };
  // 머리의 친구 추가 아이콘: 칸을 열고 닫음. 친구가 있는 방은 평소 접혀 있음
  $('addFriends').onclick = () => { dismissed = false; userOpen = !userOpen; paint(); if (userOpen) $('obNicks').focus(); };
}

/** 고른 게임. 안 골랐으면 보는 게임, 거기 못 넣는 사람은 메이플 (닉네임을 Riot ID 로 읽지 않게) */
const pickedGame = () => addGame ?? (ownerAdds(state.room, currentGame()) ? 'maple' : currentGame());

/** 넣을 게임 고르기와 그에 맞는 입력 안내. 방에 게임이 하나뿐이면 고르는 줄을 숨김 */
function paintGames() {
  const r = state.room;
  const games = (r.games ?? []).filter((g) => g.available || g.count > 0);
  const now = pickedGame();
  const box = $('obGames');
  box.classList.toggle('hide', games.length < 2);
  box.innerHTML = games.map((g) => `<button type="button" data-game="${esc(g.id)}" class="${g.id === now ? 'on' : ''}" aria-pressed="${g.id === now}">${esc(tIn(g.id, 'short'))}</button>`).join('');
  $('obNicks').placeholder = now === 'maple' || ownerAdds(r, now) ? PANEL.nickOnly : PANEL[now];
  // 고른 게임에 못 넣는 이유는 넣어 보기 전에
  if (!rows.length) $('obHints').innerHTML = now !== 'maple' || ownerAdds(r, now) ? `<p class="ob-hint">${esc((ownerAdds(r, now) && addBlocked(r, now)) || (now === 'steam' ? PANEL.steamHint : now === 'loa' ? PANEL.loaHint : PANEL.riotHint))}</p>` : '';
}

/** 방이 그려질 때마다 (core.js afterRender). 편집 줄과 안내 칸 보이기를 여기서 정함 */
function paint() {
  const el = $('onboard');
  const r = state.room;
  if (!el || !r) return;
  mountPanel();
  // 다른 방으로 옮겼으면 앞 방에서 열어 둔 칸, 이름 줄, 입력 글을 비움
  if (panelCode !== code()) {
    panelCode = code();
    if (!adding) { userOpen = false; addGame = null; rows = []; stopNote = ''; $('obNicks').value = ''; $('obStatus').innerHTML = ''; $('obHints').innerHTML = ''; $('obMates').innerHTML = ''; say($('obAddMsg'), ''); }
  }
  const demo = isDemo(), canEdit = Boolean(r.canEdit) && !demo;
  // 편집 링크로 연 방은 이 브라우저에 기억 (보기 링크와 모의 방은 키가 없어 저장 안 됨)
  if (canEdit && editKey()) rememberRoom(mineStore, { code: code(), editKey: editKey(), name: r.name });
  const members = visible();
  // 친구 추가 칸은 보여 줄 순위가 아직 없는 빈 방, 넣는 중, 사용자가 연 동안만 앞에 둠. 친구가 있으면 순위가 첫 화면 (사용자 2026-12-20)
  // 빈 방 판정은 숨긴 멤버도 센 실제 수 (모두 숨긴 방이 접을 수 없는 칸으로 남지 않게)
  const open = canEdit && (r.members.length === 0 || (adding && !dismissed) || userOpen);
  el.classList.toggle('hide', false);
  const af = $('addFriends');
  af.setAttribute('aria-expanded', String(open));
  af.setAttribute('aria-controls', 'onboard');
  el.querySelector('.ob-card').classList.toggle('hide', !open);
  // 친구가 있는 방은 팝업, 빈 방은 화면 안에 (닫으면 할 일이 없는 화면이 되므로)
  el.querySelector('.ob-card').classList.toggle('pop', r.members.length > 0);
  if (open) {
    if (drawn && (drawn.pick !== pickedGame() || drawn.room !== code())) { drawn = null; $('obMates').innerHTML = ''; }
    // 이미 넣은 사람 기준으로도 볼 수 있게: 마지막 롤토체스 멤버 기준 단추 하나 (눌러야 부름)
    const last = pickedGame() === 'tft' && currentGame() === 'tft' && !ownerAdds(r, 'tft') ? members[members.length - 1] : null;
    if (last && !$('obMates').childElementCount) {
      drawn = { kind: 'ask', pick: 'tft', room: code() };
      $('obMates').innerHTML = `<button type="button" class="ob-wide">${esc(last.name)} 님과 같이 한 사람 보기</button>`;
      $('obMates').firstChild.onclick = () => loadMates({ id: last.id, name: last.name });
    }
    if (pickedGame() === 'steam' && drawn?.kind !== 'steam' && !adding && r.games?.some((g) => g.id === 'steam' && g.count)) loadFriends();
    paintGames();
    $('obCount').textContent = `${members.length}/${MAX_MEMBERS}명`;
    $('obViewUrl').textContent = viewShareUrl();
    // 로그인으로 편집하는 중이면 주소에 키가 없음
    $('obCopyEdit').closest('.ob-private').classList.toggle('hide', !editKey());
    $('obFriendPv').innerHTML = previewRows(members);
    $('obStep2').classList.toggle('ob-later', !members.length);
    $('obDone').classList.toggle('hide', !members.length);
  }
}

afterRender.push(paint);

// ---- 첫 화면 ----

/** 로그인 계정에 연결된 방 (서버 routes/my-rooms.ts). 첫 화면을 열 때마다. gone = 방금 뺀 방 (늦게 온 옛 목록이 되살리지 않게) */
let linked = [];
const gone = new Set();
async function loadLinked() {
  try { linked = (await api('api/my-rooms')).rooms.filter((r) => !gone.has(r.code)); } catch { return; }
  paintMine();
}

async function forget(room) {
  const row = linked.find((r) => r.code === room);
  forgetRoom(mineStore, room);
  gone.add(room);
  linked = linked.filter((r) => r.code !== room);
  paintMine();
  if (!accountName && !row) return;
  try { await api('api/my-rooms', 'POST', { forget: room }); }
  catch {
    if (row) { linked = [...linked, row]; paintMine(); }
    say($('startMsg'), '내 방에서 빼지 못함, 다시 시도 필요', true);
  } finally { gone.delete(room); }
}

/** 「내 방」 줄: 이 브라우저에 저장된 편집 링크와 계정에 연결된 방. 비면 칸 자체를 숨김 */
function paintMine() {
  const el = $('obMine');
  if (!el) return;
  const saved = readMine(mineStore), list = [...saved, ...linked.filter((r) => !saved.some((e) => e.code === r.code))];
  el.classList.toggle('hide', !list.length);
  el.innerHTML = list.length ? '<p class="ob-mine-h">내 방</p><ul>' + list.map((e) => `<li data-code="${e.code}"><a href="#${e.code}${e.editKey ? `/${e.editKey}` : ''}"><b>${esc(e.name)}</b>${e.savedAt ? `<small>${agoLabel(e.savedAt)}</small>` : ''}</a><button type="button" class="ob-forget" data-code="${e.code}" title="내 방에서 빼기 (방은 그대로)" aria-label="${esc(e.name)} 내 방에서 빼기">잊기</button></li>`).join('') + '</ul>' : '';
  if (list.length) markMissing(list);
}

/** 서버에 없는 저장 방을 줄에 표시 (뒤에서 한 번씩 확인, 렌더를 막지 않고 지우지도 않음). 없으면 날짜 글자 대신 경고 아이콘, 이유는 title 과 aria-label */
const WARN_SVG = '<svg class="ob-gone-ico" viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';
async function markMissing(list) {
  const results = await checkRooms(list, (c) => fetch(`${API}/${c}?check=1`));
  for (const li of $('obMine').querySelectorAll('li[data-code]')) {
    const st = rowState(li.dataset.code, results);
    if (!st.missing || li.classList.contains('ob-gone')) continue;
    li.classList.add('ob-gone');
    const a = li.querySelector('a');
    a.title = st.text;
    a.setAttribute('aria-label', `${li.querySelector('b').textContent}, ${st.text}`);
    const small = a.querySelector('small');
    if (small) small.outerHTML = `<span class="ob-gone-i" role="img" aria-label="${esc(st.text)}" title="${esc(st.text)}">${WARN_SVG}</span>`;
  }
}

async function landingPreview() {
  const el = $('obPreview');
  if (!el) return;
  try {
    const d = await fetch('api/demo/derived').then((r) => (r.ok ? r.json() : Promise.reject(new Error('demo'))));
    // 오늘 오른 양 순 (제목의 「오늘 누가 제일 많이」 와 같은 기준). 쉰 사람은 「쉼」
    const gain = (m) => { try { return BigInt(m.e.todayGain || '0'); } catch { return 0n; } };
    const ms = (d.members || []).map((m, i) => ({ ...m, i, e: d.exp?.[m.id] })).filter((m) => m.e).sort((a, b) => (gain(b) > gain(a) ? 1 : gain(b) < gain(a) ? -1 : 0)).slice(0, 3);
    el.innerHTML = ms.map((m, k) => row(k + 1, m.name, '', `Lv.${m.e.lv}`, gain(m) > 0n ? `${m.e.todayGainText} EXP` : '쉼', m.i)).join('');
  } catch {
    // 카드는 남김 (한 게임만 있는 사이트로 보이지 않게)
    el.innerHTML = '<li class="ob-pv-none">예시 불러오기 실패</li>';
  }
}

async function seasonDefault() {
  try {
    const s = await fetch('api/demo/settings').then((r) => r.json());
    if (s.defaultSeasonStart) $('obSeason').textContent = `시즌 시작 ${md(s.defaultSeasonStart)}`;
  } catch { /* 문구 기본값 그대로 */ }
}

const gamePicks = () => [...$('obCreate').querySelectorAll('[name=game]')];

/** 아직 새 방을 안 연 게임 (서버 soon) */
let soon = [];
/** 고른 게임의 예시만 보임. 안 연 게임도 예시는 볼 수 있고, 만들기 단추만 막음 */
function paintGame() {
  const game = gamePicks().find((p) => p.checked)?.value ?? 'maple';
  for (const card of document.querySelectorAll('.ob-preview')) card.hidden = card.dataset.game !== game;
  // 모의 방과 시즌 시작일은 메이플뿐
  $('obDemo').classList.toggle('hide', game !== 'maple');
  $('obSeason').classList.toggle('hide', game !== 'maple');
  const closed = soon.includes(game);
  $('make').disabled = closed;
  $('make').textContent = closed ? '지금은 만들 수 없음' : '방 만들기';
}

/** 만들기 칸은 서버가 열어 둘 때만 */
async function createDoor() {
  try {
    const d = await fetch(API).then((r) => r.json());
    soon = d.soon || [];
    paintGame();
    if (d.create === 'open') for (const id of ['obCreate', 'obHow', 'nfNew']) $(id).classList.remove('hide');
  } catch { /* 못 물으면 닫힌 채로 */ }
}

/** 받은 링크로 들어가기. 같은 주소면 hashchange 가 안 나서 직접 다시 읽기 */
function openRoom(e) {
  e.preventDefault();
  const { path: to, cut } = roomPath($('roomLink').value);
  if (!to) { say($('startMsg'), cut ? '뒤가 잘린 링크 (주소 전체를 다시 복사)' : '방 링크가 아님 (받은 주소 전체 붙여 넣기)', true); return; }
  $('roomLink').value = '';
  say($('startMsg'), '');
  if (location.hash === '#' + to) load(); else location.hash = to;
}

async function create(e) {
  e?.preventDefault();
  $('make').disabled = true;
  say($('makeMsg'), '방 만드는 중');
  try {
    const r = await api(API, 'POST', { name: $('roomName').value, game: gamePicks().find((p) => p.checked)?.value });
    say($('makeMsg'), '');
    location.hash = r.code + '/' + r.editKey;
  } catch (err) {
    say($('makeMsg'), ERR[err.message] || '방 만들기 실패', true);
  } finally { paintGame(); }
}

// Node 시험 (src/screen-onboard.test.ts) 이 parseNicknames 만 불러도 끝나게 문서가 있을 때만
if (typeof document !== 'undefined' && $('obCreate')) {
  $('obCreate').addEventListener('submit', create);
  $('obCreate').addEventListener('change', (e) => { if (e.target.name === 'game') paintGame(); });
  paintGame();
  $('obOpen').addEventListener('submit', openRoom);
  createDoor();
  landingPreview();
  seasonDefault();
  paintMine();
  importMoved(paintMine);
  $('obMine').addEventListener('click', (e) => { const b = e.target.closest('.ob-forget'); if (b) { forget(b.dataset.code); } });
  window.addEventListener('hashchange', () => { paintMine(); if (!code()) loadLinked(); });
  loadLinked();
  if (state.room) paint();
}
