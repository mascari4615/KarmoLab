// 내 설정 창. 로그인한 계정의 것 (방과 무관). 지금은 디스코드 게임 기록 하나: 기본 꺼짐, 서버 src/routes/discord.ts
// - 글은 discord-view.js, 여는 단추는 session.js 의 톱니바퀴
import { discordHtml } from './discord-view.js';

let box = null, name = '', data = null, busy = false, note = '';
const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
const SAY = { needs_login: '로그인 풀림. 새로고침 뒤 다시 로그인 필요', busy: '저장 실패, 잠시 뒤 다시' };

async function call(body) {
  const res = await fetch('api/discord', body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'error');
  return json;
}

function paint() {
  const on = box.contains(document.activeElement) && document.activeElement.name === 'discordMode';
  box.innerHTML = `<header><h2>내 설정</h2><button type="button" data-close aria-label="닫기">${CLOSE}</button></header><p class="e-me"></p><p class="p-note" role="status"></p><div class="d-body">${discordHtml(data, busy)}</div>`;
  box.querySelector('.e-me').textContent = `${name} 로그인`;
  box.querySelector('.p-note').textContent = note;
  if (on) box.querySelector('[name=discordMode]:checked')?.focus({ preventScroll: true });
}

async function read() {
  data = null; note = ''; paint();
  try { data = await call(); } catch { data = { error: true }; }
  paint();
}

async function choose(mode) {
  if (busy || mode === data?.mode) return;
  if (mode === 'off' && data.all && !confirm('끄면 그동안의 디스코드 게임 기록도 지움. 되돌릴 수 없음')) return paint();
  busy = true; note = '';
  try {
    data = await call({ mode });
    dispatchEvent(new Event('kgg-discord'));
  } catch (e) { note = SAY[e.message] || '저장 실패, 다시 시도'; }
  busy = false;
  paint();
  box.querySelector('[name=discordMode]:checked')?.focus({ preventScroll: true });
}

function mount() {
  box = document.createElement('dialog');
  box.className = 'p-box d-box';
  box.setAttribute('aria-label', '내 설정');
  document.body.append(box);
  box.addEventListener('click', (e) => {
    if (e.target === box || e.target.closest('[data-close]')) box.close();
    else if (e.target.closest('[data-again]')) read();
  });
  box.addEventListener('change', (e) => { if (e.target.name === 'discordMode') choose(e.target.value); });
  addEventListener('hashchange', () => { if (box.open) box.close(); });
}

export function openSettings(who) {
  if (!box) mount();
  name = who;
  box.showModal();
  read();
}
