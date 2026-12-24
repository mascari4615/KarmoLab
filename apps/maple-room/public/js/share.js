// 머리의 링크 단추: 누르면 보기 링크를 바로 복사하고, 창에 링크와 (메이플이면) 오늘 요약 글을 보여 줌
// 링크는 /s/<코드> 라 단톡방에 방 이름과 오늘의 한 줄이 미리보기로 붙음. 편집 키는 안 붙임
import { API, api, code, esc, state } from './core.js';
import { viewShareUrl } from './onboard.js';
import { summaryText } from './sections/sharecard.js';

let box = null, note = '', sum = { room: '', text: '' };
async function copy(text, name) {
  try { await navigator.clipboard.writeText(text); note = `${name} 복사됨`; } catch { note = '복사 차단됨, 아래 글을 직접 복사'; }
  if (box?.open) paint();
}
const mapleRoom = () => Boolean(state.room?.games?.some((g) => g.id === 'maple' && g.count > 0));

/** 오늘 요약은 다른 게임을 보는 중에도 만들 수 있게 따로 받음. 멤버가 구경만이거나 기록이 없으면 빈 글 */
async function today() {
  const room = code();
  if (!mapleRoom()) return;
  try {
    const d = await api(`${API}/${room}/derived?game=maple`);
    sum = { room, text: d.news && d.reachForecast && d.relay ? summaryText(d, viewShareUrl()) : '' };
  } catch { sum = { room, text: '' }; }
  if (box?.open && room === code()) paint();
}

function paint() {
  const text = sum.room === code() ? sum.text : '', at = document.activeElement, on = at?.dataset?.share, shut = at?.dataset?.close !== undefined && box.contains(at);
  box.innerHTML = `<header><h2>공유</h2><button type="button" data-close aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></header><p class="p-note ok" role="status">${esc(note)}</p>`
    + `<div class="e-share"><p>${esc(viewShareUrl())}</p><button type="button" data-share="link">링크 복사</button>${text ? `<pre>${esc(text)}</pre><button type="button" data-share="today">메이플 오늘 요약 복사</button>` : ''}</div>`;
  if (on) box.querySelector(`[data-share="${on}"]`)?.focus();
  else if (shut) box.querySelector('[data-close]').focus();
}

export function openShare() {
  if (!state.room || state.room.demo) return;
  if (!box) {
    box = document.createElement('dialog');
    box.id = 'shareBox'; box.className = 'p-box';
    box.setAttribute('aria-label', '공유');
    document.body.append(box);
    box.addEventListener('click', (e) => {
      const what = e.target.closest('[data-share]')?.dataset.share;
      if (e.target === box || e.target.closest('[data-close]')) box.close();
      else if (what) copy(what === 'link' ? viewShareUrl() : sum.text, what === 'link' ? '보기 링크' : '오늘 요약');
    });
    addEventListener('hashchange', () => { if (box.open) box.close(); });
  }
  note = '';
  paint();
  box.showModal();
  copy(viewShareUrl(), '보기 링크');
  today();
}
