// 디스코드 로그인. 계정 서버 (auth.mascari4615.com) 에서 일회용 표를 받아 우리 서버에 건넴 (src/routes/session.ts)
// - 로그인 왕복 주소에는 # 뒤 (방 코드, 편집 키) 를 싣지 않고 이 탭의 sessionStorage 에 두었다가 되돌림
// - 계정 서버가 안 되면 로그인만 실패하고 나머지 화면은 그대로
const AUTH = 'https://auth.mascari4615.com';
const SAVED_HASH = 'karmogg-login-hash';
const JSON_POST = { method: 'POST', headers: { 'Content-Type': 'application/json' } };

function login() {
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

function note(text) {
  const s = document.createElement('span');
  s.textContent = text;
  return s;
}

async function paint(box, failed) {
  let account = null;
  let available = false;
  try { ({ account, available } = await (await fetch('api/session')).json()); } catch { /* 로그인 불가로 보임 */ }
  if (account) {
    // KarmoGG 세션만 끝냄. 계정 서버는 이 출처에 표 받기만 허용, KarmoLab 로그인은 그대로
    const out = button('로그아웃', async () => {
      await fetch('api/session/logout', { ...JSON_POST, body: '{}' });
      location.reload();
    });
    box.replaceChildren(note(account.displayName), out);
  } else if (!available) box.replaceChildren(note('로그인 일시 불가'));
  else box.replaceChildren(...(failed ? [note('로그인 실패, 다시 시도 필요')] : []), button('디스코드 로그인', login));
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
  if (box) start(box, takeReturn());
}
