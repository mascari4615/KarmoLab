// 처음 쓰는 사람의 길 (2026-12-18 온보딩 개편). 모양은 css/onboarding.css (ob- 접두)
// - 첫 화면 (#start): 한 문장, 모의 방 리그 미리보기 (실제 /api/demo/derived 값), 방 만들기 하나, 예시 방 링크
// - 방을 만든 편집 링크 (#onboard): 1 닉네임 여러 개 붙여 넣기 (이름마다 상태), 2 보기 링크 보내기 (복사, 폰은 공유 시트, 친구가 볼 화면 미리보기), 편집 링크는 비공개 칸
// - 보기 링크로 처음 온 친구: 무엇인지 한 줄 (방마다 한 번), 기록 첫날이면 「내일 아침이면」 안내
// 서버 규칙 (예산, 추가 몫, 방 20개, 멤버 12명) 은 그대로. 여러 닉네임은 기존 한 명 추가 API 를 차례로 부름
import { $, API, esc, state, code, editKey, isDemo, api, say, ERR, load, recordBounds, visible, COLORS, afterRender, pick, useGame } from './core.js';
import { t, currentGame, parseRiotIds, validName, pickGame, pickStore, TABLE } from './games.js';
import { shortDate } from './derived.js';
import { readMine, rememberRoom, forgetRoom, agoLabel, checkRooms, rowState } from './myrooms.js';

const MAX_MEMBERS = 12;
// 이름 형식 판정은 games.js validName (메이플 닉네임 1~12자, 롤토체스 Riot ID 이름#태그)
const introKey = () => 'maple-room-intro:' + code();
// 내 방 목록 저장소 (사생활 모드나 Node 시험에서는 없는 것처럼)
const mineStore = { getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, setItem: (k, v) => localStorage.setItem(k, v) };
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 사생활 모드 */ } } };

/** 붙여 넣은 글을 이름 목록으로. 메이플 = 닉네임 (아래), 롤토체스 = Riot ID (쉼표와 줄바꿈으로만, games.js parseRiotIds) */
export const parseNames = (text, game = currentGame()) => (game === 'tft' ? parseRiotIds(text) : parseNicknames(text));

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

// 이름마다 상태: wait (차례 기다림), run (넥슨 확인 중), ok, dup, missing, bad (형식), held (오늘 한도), nospace (자리 없음), fail
const LABEL = { wait: '기다리는 중', run: '확인 중', ok: '들어옴', dup: '이미 있음', missing: '못 찾음', bad: '형식 확인', held: '오늘 한도', nospace: '자리 없음', fail: '실패' };
// 줄마다 붙는 짧은 풀이 (아래 공통 풀이와 별도, 어느 이름의 이야기인지 바로 보이게)
const ROWHINT = {
  missing: () => t('rowMissing'),
  bad: (n) => t('rowBad', n),
  held: () => '자정이 지나면 다시 넣을 수 있어요 (입력 칸에 남겨 둠)',
  nospace: () => '방 자리 12명이 다 찼어요',
  fail: () => t('rowFail'),
};
let rows = [];
let adding = false;
// 친구 추가 칸을 사용자가 열어 둔 동안 (이 화면에서만). 방에 친구가 있으면 기본은 접힘
let userOpen = false;
let stopNote = '';
// 칸의 상태가 어느 방 것인지 (방이 바뀌면 비움)
let panelCode = '';

/** 넣기를 마친 뒤 칸을 열어 둘지. 하나라도 들어왔거나 못 넣은 이름이 있으면 열어 둠 (성공 문구와 2단계가 보이게, 접기는 사용자가) */
export function nextUserOpen(rowList) {
  return rowList.some((r) => r.st === 'ok' || ['missing', 'bad', 'held', 'fail', 'nospace'].includes(r.st));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 앞 사람 과거 기록을 받는 동안 (busy) 은 방 상태를 읽으며 기다림 (추가 요청을 미리 보내 409 를 받지 않게). 최대 약 80초 */
async function waitIdle() {
  for (let tries = 0; tries < 40; tries++) {
    try { const r = await api(`${API}/${code()}`); if (!r.busy) return; } catch { return; }
    await sleep(2000);
  }
}

/** 한 명 추가. 기다린 뒤에도 busy 면 한 번 더 기다려 다시 */
async function addOne(name) {
  for (let tries = 0; tries < 3; tries++) {
    await waitIdle();
    try { return { room: await api(`${API}/${code()}/members`, 'POST', { nickname: name }) }; }
    catch (e) { if (e.message !== 'busy') return { error: e.message }; }
  }
  return { error: 'busy' };
}

async function addAll() {
  if (adding) return;
  const game = currentGame();
  const names = parseNames($('obNicks').value, game);
  if (!names.length) { say($('obAddMsg'), t('nickEmpty'), true); $('obNicks').focus(); return; }
  adding = true; stopNote = '';
  say($('obAddMsg'), '');
  const have = new Set(visible().map((m) => (m.fullName || m.name).toLowerCase()));
  let free = MAX_MEMBERS - visible().length;
  rows = names.map((n) => ({ name: n, st: !validName(game, n) ? 'bad' : have.has(n.toLowerCase()) ? 'dup' : 'wait', info: '' }));
  for (const r of rows) if (r.st === 'wait' && free-- <= 0) r.st = 'nospace';
  paintRows();
  $('obAdd').disabled = true;
  let stop = '';
  for (const r of rows) {
    if (r.st !== 'wait') continue;
    if (stop) { r.st = stop; continue; }
    r.st = 'run'; paintRows();
    const res = await addOne(r.name);
    if (res.room) {
      const m = res.room.members.find((x) => x.name.toLowerCase() === r.name.toLowerCase()) || res.room.members[res.room.members.length - 1];
      r.st = 'ok'; r.info = m ? t('addedInfo', m) : '';
    } else if (res.error === 'not_found') r.st = 'missing';
    else if (res.error === 'duplicate') r.st = 'dup';
    else if (res.error === 'bad_request') r.st = 'bad';
    else if (res.error === 'full') { r.st = 'nospace'; stop = 'nospace'; }
    else if (['budget', 'add_quota', 'quota', 'no_key'].includes(res.error)) { r.st = 'held'; stop = 'held'; stopNote = ERR[res.error] || ''; }
    else { r.st = 'fail'; stopNote = ERR[res.error] || ''; }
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
  say($('obAddMsg'), ok ? `${ok}명이 들어왔어요. 오늘 기록부터 받는 중이에요.` : '', false);
  await load(true);
}

function paintRows() {
  const el = $('obStatus');
  if (!el) return;
  el.innerHTML = rows.map((r) => `<li class="ob-st-${r.st}"><span class="ob-st-name">${esc(r.name)}</span><span class="ob-st-chip">${LABEL[r.st]}</span>${r.info || ROWHINT[r.st] ? `<span class="ob-st-info">${esc(r.info || ROWHINT[r.st](r.name))}</span>` : ''}</li>`).join('');
  // 멈춘 이유 (서버 오류 문구, 한도와 자정) 는 목록 아래 한 줄
  $('obHints').innerHTML = stopNote ? `<p class="ob-hint">${esc(stopNote)}</p>` : '';
}

// 링크. 친구에게는 미리보기가 붙는 /s/<코드> (보기 권한, 편집 키 없음), 편집 링크는 # 뒤 키
const base = () => location.href.split('#')[0];
export const viewShareUrl = () => new URL('s/' + code(), base()).href;
const editUrl = () => base() + '#' + code() + '/' + editKey();

async function copyText(text, msgEl, label) {
  try { await navigator.clipboard.writeText(text); say(msgEl, `${label}를 복사했어요.`); }
  catch { say(msgEl, '복사가 막혀 있어요. 아래 주소를 길게 눌러 복사해 주세요.', true); }
}

async function shareView() {
  const url = viewShareUrl();
  const text = t('shareText', state.room?.name);
  if (navigator.share) {
    try { await navigator.share({ title: t('shareTitle'), text, url }); say($('obShareMsg'), '보냈어요. 친구는 순위와 그래프만 볼 수 있어요.'); return; }
    catch (e) { if (e?.name === 'AbortError') return; }
  }
  await copyText(url, $('obShareMsg'), '보기 링크');
}

/** 친구가 볼 화면 미리보기: 지금 방 멤버를 레벨 순으로 셋까지 */
function previewRows(members) {
  const top = members.map((m) => ({ m, p: m.series?.[m.series.length - 1] })).filter((x) => x.p).sort((a, b) => b.p.lv - a.p.lv || b.p.rate - a.p.rate).slice(0, 3);
  if (!top.length) return '<li class="ob-pv-none">닉네임을 넣으면 여기에 친구가 볼 순위가 미리 나와요.</li>';
  return top.map(({ m, p }, i) => row(i + 1, m.name, m.cls, t('previewLv', p), '', state.room.members.indexOf(m))).join('');
}

const row = (rank, name, cls, lv, gain, ci) => `<li><span class="ob-medal ob-m${rank}">${rank}</span><span class="ob-av" style="--c:${COLORS[Math.max(0, ci) % COLORS.length]}">${esc((cls || name || '?').slice(0, 1))}</span><span class="ob-who"><b>${esc(name)}</b><small>${esc(lv)}</small></span>${gain ? `<span class="ob-gain num">${esc(gain)}</span>` : ''}</li>`;

function panelHtml() {
  return `<div class="ob-card">
  <div class="ob-private">
    <p class="ob-private-h"><span class="ob-lock" aria-hidden="true"></span>이 주소는 내 편집 링크 <span class="ob-badge">나만</span></p>
    <p class="ob-p">이 브라우저에 저장했어요. 다른 기기는 링크를 복사해 가세요. 단톡방엔 올리지 마세요.</p>
    <button type="button" id="obCopyEdit">편집 링크 복사 (나만)</button>
    <p class="msg" id="obEditMsg" aria-live="polite"></p>
  </div>
  <div class="ob-step" id="obStep1">
    <h2 class="ob-h"><span class="ob-n">1</span><span id="obStep1T">${t('step1')}</span> <small class="ob-count num" id="obCount"></small></h2>
    <p class="ob-p" id="obHelp">${esc(t('nickHelp'))}</p>
    <textarea id="obNicks" rows="2" maxlength="400" placeholder="${esc(t('nickPlaceholder'))}" aria-label="${esc(t('nickAria'))}" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
    <button type="button" id="obAdd" class="primary ob-wide">방에 넣기</button>
    <p class="msg" id="obAddMsg" aria-live="polite"></p>
    <ul class="ob-status" id="obStatus" aria-live="polite"></ul>
    <div id="obHints"></div>
  </div>
  <div class="ob-step" id="obStep2">
    <h2 class="ob-h"><span class="ob-n">2</span>단톡방에 보기 링크 보내기</h2>
    <p class="ob-p">친구는 이 링크로 순위와 그래프만 봐요. 닉네임 추가나 설정은 못 해요.</p>
    <div class="ob-link"><span class="ob-tag">보기 링크</span><code id="obViewUrl" class="ob-url"></code></div>
    <div class="ob-btns"><button type="button" id="obShare" class="primary">친구에게 보내기</button><button type="button" id="obCopyView">보기 링크 복사</button></div>
    <p class="msg" id="obShareMsg" aria-live="polite"></p>
    <div class="ob-friend"><p class="ob-friend-h">친구가 열면 보이는 화면</p><ol class="ob-rows" id="obFriendPv"></ol><p class="ob-friend-f" id="obFriendNote"></p></div>
  </div>
  <button type="button" id="obDone" class="ob-done">다 했어요, 접기</button>
</div>`;
}

function mountPanel() {
  const el = $('onboard');
  if (el.dataset.ready) return;
  el.innerHTML = panelHtml() + '<div class="ob-note hide" id="obIntro"></div><div class="ob-note hide" id="obFirst"></div>';
  el.dataset.ready = '1';
  $('obAdd').onclick = addAll;
  $('obNicks').onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) addAll(); };
  $('obShare').onclick = shareView;
  $('obCopyView').onclick = () => copyText(viewShareUrl(), $('obShareMsg'), '보기 링크');
  $('obCopyEdit').onclick = () => copyText(editUrl(), $('obEditMsg'), '편집 링크');
  $('obDone').onclick = () => { userOpen = false; paint(); };
  // 머리의 친구 추가 아이콘: 칸을 열고 닫음. 친구가 있는 방은 평소 접혀 있음
  $('addFriends').onclick = () => { userOpen = !userOpen; paint(); if (userOpen) $('obNicks').focus(); };
  el.addEventListener('click', (e) => { if (e.target.id === 'obIntroOk') { store.set(introKey(), '1'); paint(); } });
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
    if (!adding) { userOpen = false; rows = []; stopNote = ''; $('obNicks').value = ''; $('obStatus').innerHTML = ''; $('obHints').innerHTML = ''; say($('obAddMsg'), ''); }
  }
  // 게임이 바뀌어도 (메이플 방 -> 롤토체스 방) 입력 칸 글자를 따라감
  $('obStep1T').textContent = t('step1');
  $('obHelp').textContent = t('nickHelp');
  $('obNicks').placeholder = t('nickPlaceholder');
  $('obNicks').setAttribute('aria-label', t('nickAria'));
  const demo = isDemo(), canEdit = Boolean(r.canEdit) && !demo;
  // 편집 링크로 연 방은 이 브라우저에 기억 (보기 링크와 모의 방은 키가 없어 저장 안 됨)
  if (canEdit && editKey()) rememberRoom(mineStore, { code: code(), editKey: editKey(), name: r.name });
  const members = visible();
  // 친구 추가 칸은 보여 줄 순위가 아직 없는 빈 방, 넣는 중, 사용자가 연 동안만 앞에 둠. 친구가 있으면 순위가 첫 화면 (사용자 2026-12-20)
  // 빈 방 판정은 숨긴 멤버도 센 실제 수 (모두 숨긴 방이 접을 수 없는 칸으로 남지 않게)
  const open = canEdit && (r.members.length === 0 || adding || userOpen);
  el.classList.toggle('hide', false);
  const af = $('addFriends');
  af.setAttribute('aria-expanded', String(open));
  af.setAttribute('aria-controls', 'onboard');
  el.querySelector('.ob-card').classList.toggle('hide', !open);
  if (open) {
    // 빈 방 순위 카드의 「닉네임 추가」 (rank.js) 는 숨은 한 명 칸 대신 여기 붙여 넣기 칸으로
    const rankAdd = $('rankAdd');
    if (rankAdd) rankAdd.onclick = () => { $('obNicks').scrollIntoView({ block: 'center' }); $('obNicks').focus(); };
  }
  if (open) {
    $('obCount').textContent = `${members.length}/${MAX_MEMBERS}명`;
    $('obViewUrl').textContent = viewShareUrl();
    $('obFriendPv').innerHTML = previewRows(members);
    $('obFriendNote').textContent = members.length ? firstDay() ? t('friendFirst') : t('friendDaily') : '';
    $('obStep2').classList.toggle('ob-later', !members.length);
    $('obDone').classList.toggle('hide', !members.length);
  }
  // 보기 링크로 처음 온 친구
  const intro = !canEdit && !demo && store.get(introKey()) !== '1';
  $('obIntro').classList.toggle('hide', !intro);
  if (intro) $('obIntro').innerHTML = t('introHtml');
  // 기록 첫날 (멤버는 있는데 날짜가 하루뿐). 모의 첫날 방도 같은 안내
  const first = members.length > 0 && firstDay() && !open;
  $('obFirst').classList.toggle('hide', !first);
  if (first) {
    const b = recordBounds();
    $('obFirst').innerHTML = t('firstHtml', esc(shortDate(b.last)));
  }
}
const firstDay = () => { const b = recordBounds(); return Boolean(b.first) && b.first === b.last; };

afterRender.push(paint);

// ---- 첫 화면 ----

/** 「내 방」 줄. 이 브라우저에 저장된 편집 링크를 한 번에 열기. 비면 칸 자체를 숨김 */
function paintMine() {
  const el = $('obMine');
  if (!el) return;
  const list = readMine(mineStore);
  el.classList.toggle('hide', !list.length);
  el.innerHTML = list.length ? '<p class="ob-mine-h">내 방</p><ul>' + list.map((e) => `<li data-code="${e.code}"><a href="#${e.code}/${e.editKey}"><b>${esc(e.name)}</b><small>${agoLabel(e.savedAt)}</small></a><button type="button" class="ob-forget" data-code="${e.code}" title="이 기기에서 잊기" aria-label="${esc(e.name)} 이 기기에서 잊기">잊기</button></li>`).join('') + '</ul>' : '';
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
    small.outerHTML = `<span class="ob-gone-i" role="img" aria-label="${esc(st.text)}" title="${esc(st.text)}">${WARN_SVG}</span>`;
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
    const top = d.medals?.today?.[0];
    el.innerHTML = ms.map((m, k) => row(k + 1, m.name, m.cls, `Lv.${m.e.lv}`, gain(m) > 0n ? m.e.todayGainText : '쉼', m.i)).join('');
    $('obPvFoot').textContent = top ? `예시 방의 ${shortDate(d.today)} 순위예요. 매일 새벽 새로 정해져요.` : '매일 새벽 순위가 새로 정해져요.';
  } catch {
    el.closest('.ob-preview')?.classList.add('hide');
  }
}

async function seasonDefault() {
  try {
    const s = await fetch('api/demo/settings').then((r) => r.json());
    if (s.defaultSeasonStart) $('obSeason').textContent = `시즌 기록은 ${shortDate(s.defaultSeasonStart)} 부터 세요 (모든 방 같음). 바꾸려면 방을 만든 뒤 관리 탭에서.`;
  } catch { /* 문구 기본값 그대로 */ }
}

async function create(e) {
  e?.preventDefault();
  // 운영자 비밀은 서버가 요구할 때만 입력 칸을 보임
  const secret = $('createSecret').value;
  $('make').disabled = true;
  say($('startMsg'), '방을 만드는 중이에요.');
  try {
    const r = await api(API, 'POST', { name: $('roomName').value, game: pick.id }, secret ? { 'X-Create-Secret': secret } : {});
    location.hash = r.code + '/' + r.editKey;
  } catch (err) {
    if (err.message === 'create_secret') $('createSecret').classList.remove('hide');
    say($('startMsg'), ERR[err.message] || '방을 못 만들었어요. 잠시 뒤 다시 눌러 주세요.', true);
  } finally { $('make').disabled = false; }
}

// ---- 게임 고르기 (방 만들기 위) ----
const PICK_REASON = '아직 열리지 않았어요';
const picked = pickStore({ getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) });

function paintPick(list) {
  const el = $('gamePick');
  el.innerHTML = list.map((g) => {
    const on = g.id === pick.id;
    return `<button type="button" role="radio" class="ob-game${on ? ' on' : ''}" data-id="${esc(g.id)}" data-game="${esc(g.id)}" aria-checked="${on}"${g.available ? '' : ` disabled title="${PICK_REASON}"`}>${esc(Object.hasOwn(TABLE, g.id) ? TABLE[g.id].short : g.name)}</button>`;
  }).join('');
}

/** 게임 목록을 받아 둘 이상이면 고르기 줄을 보임. 기억한 게임이 있으면 그것, 없으면 메이플 */
async function gamePicker() {
  let list = [];
  try { list = await fetch('api/games').then((r) => (r.ok ? r.json() : [])); } catch { /* 목록 없음 = 메이플 하나 */ }
  if (!Array.isArray(list) || list.length < 2) return;
  const el = $('gamePick');
  pick.id = pickGame(list, picked.get());
  // 이미 방이 열렸으면 (주소로 바로 들어옴) 그 방의 게임 글자를 건드리지 않음
  if (!state.room) useGame(pick.id);
  document.querySelector('.ob-preview')?.classList.toggle('hide', pick.id !== 'maple');
  el.classList.remove('hide');
  paintPick(list);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-id]');
    if (!b || b.disabled || b.dataset.id === pick.id) return;
    pick.id = b.dataset.id;
    picked.set(pick.id);
    useGame(pick.id);
    // 예시 방은 메이플 것뿐
    document.querySelector('.ob-preview')?.classList.toggle('hide', pick.id !== 'maple');
    paintPick(list);
  });
}

// Node 시험 (src/screen-onboard.test.ts) 이 parseNicknames 만 불러도 끝나게 문서가 있을 때만
if (typeof document !== 'undefined' && $('obCreate')) {
  $('obCreate').addEventListener('submit', create);
  landingPreview();
  seasonDefault();
  gamePicker();
  paintMine();
  $('obMine').addEventListener('click', (e) => { const b = e.target.closest('.ob-forget'); if (b) { forgetRoom(mineStore, b.dataset.code); paintMine(); } });
  window.addEventListener('hashchange', paintMine);
  if (state.room) paint();
}
