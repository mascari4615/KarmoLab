// 디스코드 로그인. 계정 서버 (auth.mascari4615.com) 에서 일회용 표를 받아 우리 서버에 건넴 (src/routes/session.ts)
// - 로그인 왕복 주소에는 # 뒤 (방 코드, 편집 키) 를 싣지 않고 이 탭의 sessionStorage 에 두었다가 되돌림
// - 계정 서버가 안 되면 로그인만 실패하고 나머지 화면은 그대로
import { currentGame } from './games.js';
import { code, esc, state } from './core.js';
import { faceAvatar } from './face.js';
import { meKey, readMap, safeStore } from './remember.js';
import { openSettings } from './settings.js';

const AUTH = 'https://auth.mascari4615.com';
const SAVED_HASH = 'karmogg-login-hash';
const JSON_POST = { method: 'POST', headers: { 'Content-Type': 'application/json' } };

/** 로그인한 계정 이름. 로그아웃이면 빈 글자 */
export let accountName = '';
export let canLogin = false;

export function login() {
  try { sessionStorage.setItem(SAVED_HASH, location.hash); } catch { /* 저장 못 하면 첫 화면으로 돌아옴 */ }
  location.assign(`${AUTH}/auth/discord?return=${encodeURIComponent(location.origin + location.pathname)}`);
}

/** 돌아온 주소 정리. 동기로 끝내야 main.js 의 첫 route() 가 방 주소를 봄 */
function takeReturn() {
  const result = new URLSearchParams(location.search).get('kl_login');
  if (!result) return '';
  let hash = location.hash;
  try { hash = sessionStorage.getItem(SAVED_HASH) || hash; sessionStorage.removeItem(SAVED_HASH); } catch { /* 없음 */ }
  history.replaceState(history.state, '', location.pathname + hash);
  return result;
}

/** 표 받기 (계정 서버) -> 건네기 (우리 서버) */
async function exchange() {
  const res = await fetch(`${AUTH}/auth/ticket`, { ...JSON_POST, credentials: 'include', body: JSON.stringify({ aud: 'karmogg' }), signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('ticket');
  const { ticket } = await res.json();
  const done = await fetch('api/session', { ...JSON_POST, body: JSON.stringify({ ticket }) });
  if (!done.ok) throw new Error('session');
}

function button(text, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.onclick = onClick;
  return b;
}

/** 디스코드 로고. 글자색을 따라감 */
export function loginButton() {
  const b = button('디스코드 로그인', login);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z');
  svg.append(path);
  b.prepend(svg);
  return b;
}

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
// Lucide settings, log-out (ISC)
const GEAR = icon('<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>');
const LEAVE = icon('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>');

/** 내 얼굴: 이 방의 나 (로그인으로 정한 나 먼저, 없으면 이 기기에서 고른 나) 의 그림. 지금 보는 게임 먼저, 없으면 이름 첫 글자 */
function faceHtml() {
  const members = (state.room?.members ?? []).filter((m) => m.image);
  const here = new Set(code() ? Object.values(readMap(safeStore(() => localStorage), meKey(code()))) : []);
  const mine = [...members.filter((m) => m.mine), ...members.filter((m) => here.has(m.id))];
  const m = mine.find((x) => (x.game ?? 'maple') === currentGame()) ?? mine[0];
  const first = esc([...accountName][0] ?? '');
  // 그림을 못 받을 때의 글자도 계정 이름 첫 글자
  return m ? faceAvatar(m, null).replace(/data-fb="[^"]*"/, () => `data-fb="${first}"`) : `<span class="av" style="--c:var(--acc)" aria-hidden="true">${first}</span>`;
}

/** 얼굴 하나를 누르면 내 설정과 로그아웃. 폰의 방 메뉴 안에서는 펼친 채로 (home.css) */
function accountMenu(name, logout) {
  const open = button('', () => show(pop.hidden));
  open.className = 'kl-btn';
  open.setAttribute('aria-haspopup', 'true');
  const pop = document.createElement('div');
  pop.className = 'kl-pop';
  const show = (on) => { pop.hidden = !on; open.setAttribute('aria-expanded', String(on)); };
  // 창을 닫으면 창을 열기 전 초점으로 돌아감. 숨는 줄 대신 남아 있는 단추에 초점을 둠
  const set = button('내 설정', () => { show(false); (open.offsetParent ? open : document.getElementById('headMenu'))?.focus(); openSettings(name); }), out = button('로그아웃', logout);
  set.insertAdjacentHTML('afterbegin', GEAR);
  out.insertAdjacentHTML('afterbegin', LEAVE);
  const who = document.createElement('p');
  who.className = 'kl-who';
  pop.append(who, set, out);
  let last = '';
  const paintFace = () => {
    const face = faceHtml();
    if (face === last) return;
    last = face;
    open.innerHTML = `${face}<span>${esc(name)}</span>`;
    who.innerHTML = `${face}<span>${esc(name)}</span>`;
  };
  open.title = open.ariaLabel = `${name}, 내 계정`;
  paintFace();
  show(false);
  addEventListener('kgg-room', paintFace);
  addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target) && !open.contains(e.target)) show(false); });
  for (const el of [open, pop]) el.addEventListener('focusout', (e) => { if (e.relatedTarget && !pop.contains(e.relatedTarget) && e.relatedTarget !== open) show(false); });
  addEventListener('hashchange', () => show(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { show(false); open.focus(); } });
  return [open, pop];
}

function note(text) {
  const s = document.createElement('span');
  s.textContent = text;
  return s;
}

async function paint(box, failed) {
  let account = null;
  let available = false;
  try { ({ account, available } = await (await fetch('api/session')).json()); } catch { /* 로그인 불가로 보임 */ }
  accountName = account?.displayName ?? '';
  canLogin = available;
  dispatchEvent(new Event('kgg-account'));
  if (account) {
    // KarmoGG 세션만 끝냄. 계정 서버는 이 출처에 표 받기만 허용, KarmoLab 로그인은 그대로
    box.replaceChildren(...accountMenu(account.displayName, async () => {
      await fetch('api/session/logout', { ...JSON_POST, body: '{}' });
      location.reload();
    }));
  } else if (!available) box.replaceChildren(note('로그인 일시 불가'));
  else box.replaceChildren(...(failed ? [note('로그인 실패, 다시 시도 필요')] : []), loginButton());
}

async function start(box, result) {
  if (result === 'ok') {
    box.replaceChildren(note('로그인 확인 중'));
    // 성공하면 다시 열어 모든 화면이 로그인 상태로 받게 함 (kl_login 은 이미 지워 되풀이 없음)
    try { await exchange(); location.reload(); return; } catch { /* 아래 실패 표시 */ }
  }
  await paint(box, Boolean(result));
}

if (typeof document !== 'undefined') {
  const box = document.getElementById('klAccount');
  if (box) {
    const room = document.getElementById('room'), home = box.nextElementSibling;
    const place = () => {
      const bar = room.classList.contains('hide') ? null : room.querySelector('.room-head .head-act:not(.hide)');
      if (bar && box.parentElement !== bar) bar.append(box);
      else if (!bar && box.nextElementSibling !== home) home.before(box);
    };
    if (room && home) { new MutationObserver(place).observe(room, { attributes: true, attributeFilter: ['class'], subtree: true }); place(); }
    start(box, takeReturn());
  }
}
