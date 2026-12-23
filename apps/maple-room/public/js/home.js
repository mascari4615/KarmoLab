// 방 첫 화면과 전체 기록 네 쪽 붙이기와 누르기. 글은 home-view.js 와 all-view.js, 모양은 css/home.css 와 css/all.css
// - 같은 글이면 다시 안 그림 (최근 판을 채우는 동안 3초마다 다시 읽어도 초점과 펼친 자리가 유지됨)
// - 고른 친구와 펼침은 이 탭에서만 기억. 방이나 게임이 바뀌면 처음으로
import { $, state, homeScreen, code, render, isAll, allView, isPlain, isUs, roomHash } from './core.js';
import { currentGame, isOnePage } from './games.js';
import { derived, retryDerived } from './derived.js';
import { tftHome, mapleHome } from './home-view.js';
import { lolHome } from './lol-view.js';
import { steamHome } from './steam-view.js';
import { allPage, nav } from './all-view.js';
import { usHome } from './us-view.js';
import { crew, usClick, usSubmit } from './us.js';
import { openPeople } from './people.js';
import { openClaim } from './claim.js';

const box = $('home');
const fresh = () => ({ me: '', op: 0, all: false, duos: false, more: false, mode: '', kind: '', realm: '', by: '', sort: '', pick: '', gm: null, pair: '', filt: false, news: false, talk: '', react: '', draft: {}, err: null, n: {} });
let ui = fresh(), where = '', last = '', page = '';

/** 캐릭터 그림 (넥슨 300x300, 발 자리는 늘 같음) 에서 머리 끝까지 높이. 말풍선이 머리 바로 위에 오게 */
const FOOT = 201;
const heights = new Map();
function measure(img) {
  const set = (h) => img.parentElement?.style.setProperty('--h', h);
  const known = heights.get(img.src);
  if (known) { set(known); return; }
  if (!img.naturalWidth) return;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  let top = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 60) { top = Math.floor(i / 4 / c.width); break; }
  const h = Math.min(130, Math.max(50, FOOT - top));
  heights.set(img.src, h);
  set(h);
}

function paint() {
  const us = isUs(), game = us ? 'us' : currentGame();
  const key = `${code()}|${game}`;
  if (key !== where) { where = key; ui = fresh(); last = ''; }
  // 쪽을 옮기면 더 펼친 줄은 처음으로, 고른 친구는 그대로
  const view = isAll() ? `all/${allView()}` : '';
  if (view !== page) { page = view; ui.n = {}; }
  const d = us ? crew() : game === 'maple' ? derived() : null;
  const html = us ? usHome(d, ui, undefined, new Set((state.room.roster ?? []).filter((m) => m.mine).map((m) => m.id))) : game === 'lol' ? lolHome(state.room, ui) : game === 'steam' ? steamHome(state.room, ui) : isAll() ? allPage(game, allView(), state.room, d, ui) : nav(game, 'home') + (game === 'tft' ? tftHome(state.room, ui) : mapleHome(state.room, d, ui));
  document.body.dataset.game = game;
  if (html === last) return;
  // 댓글을 쓰는 중에는 저절로 다시 그리지 않음 (한글 조합이 끊기지 않게). 보내기 같은 직접 동작은 그림
  if (us && !ui.force && document.activeElement?.matches?.('#home input')) return;
  ui.force = false;
  const focus = box.contains(document.activeElement) ? document.activeElement.dataset.key : '';
  const art = box.querySelector('.h-art')?.getAttribute('src');
  box.innerHTML = html;
  last = html;
  const now = box.querySelector('.h-art');
  if (now && now.getAttribute('src') !== art) now.classList.add('in');
  for (const img of box.querySelectorAll('.h-spr img')) img.complete ? measure(img) : img.addEventListener('load', () => measure(img), { once: true });
  if (focus) box.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}
homeScreen.render = paint;
// 옛 구역 화면 (더보기) 에도 같은 탭 줄
homeScreen.bar = () => {
  const el = $('moreNav');
  document.body.dataset.game = currentGame();
  const html = isOnePage(currentGame()) ? '' : nav(currentGame(), 'more');
  if (el && el.innerHTML !== html) el.innerHTML = html;
};
// 같은 방 안에서 쪽만 바뀌면 방을 다시 받기 전에 바로 그림 (받은 뒤 값이 같으면 그대로)
let at = roomHash();
addEventListener('hashchange', () => { const same = at === roomHash(); at = roomHash(); if (same && state.room && isPlain()) render(); });

box.addEventListener('click', (e) => {
  const key = e.target.closest('[data-key]')?.dataset.key;
  if (!key) return;
  const [k, v] = key.split(':');
  if (k === 'nav') { if (!e.ctrlKey && !e.metaKey && !e.shiftKey) addEventListener('hashchange', () => scrollTo({ top: 0, behavior: 'instant' }), { once: true }); return; }
  if (k === 'us') { usClick(key.split(':').slice(1), ui); return; }
  if (k === 'people') { openPeople(); return; }
  if (k === 'claim') { openClaim(); return; }
  if (k === 'me') ui.me = v;
  else if (k === 'op') ui.op = ui.op === Number(v) ? 0 : Number(v);
  else if (k === 'gm') ui.gm = e.target.closest('[data-key]').getAttribute('aria-expanded') === 'true' ? 0 : Number(v);
  else if (k === 'pick') { ui.pick = v; ui.gm = null; ui.n = {}; }
  else if (k === 'sort' || k === 'pair' || k === 'mode' || k === 'kind' || k === 'realm' || k === 'by') { ui[k] = v; delete ui.n.duel; }
  else if (k === 'fun') ui.fun = { ...ui.fun, [v]: (ui.fun?.[v] ?? 0) + 1 };
  else if (k === 'n') ui.n = { ...ui.n, [v]: (ui.n[v] ?? 0) + 1 };
  else if (k === 'retry') { retryDerived(); render(); return; }
  else ui[k] = !ui[k];
  paint();
  if (k === 'fun') box.querySelector(`[data-key="${CSS.escape(key)}"]`)?.classList.add('in');
  // 마지막 「더 보기」 는 사라지니 새로 보인 줄 앞으로
  if (k === 'n' && !box.contains(document.activeElement)) box.querySelector(`[data-from="${CSS.escape(v)}"]`)?.focus({ preventScroll: true });
});
// 우리 화면의 익명 댓글. 쓰던 글은 다시 그려도 남음
box.addEventListener('input', (e) => { const id = e.target.closest('form[data-us]')?.dataset.us; if (id) ui.draft = { ...ui.draft, [id]: e.target.value }; });
box.addEventListener('submit', (e) => { const id = e.target.dataset.us; if (id) { e.preventDefault(); usSubmit(id, ui); } });
// 고르기 전에 큰 그림을 미리 받음
const preload = (e) => { const src = e.target.closest?.('[data-art]')?.dataset.art; if (src) new Image().src = src; };
box.addEventListener('pointerover', preload);
box.addEventListener('focusin', preload);
// 그림을 못 받으면: 큰 그림은 티어 색 바탕, 마을은 하늘, 나머지는 빈 칸
box.addEventListener('error', (e) => {
  const img = e.target;
  if (img.tagName !== 'IMG') return;
  if (img.classList.contains('h-art')) img.parentElement.classList.add('noart');
  if (!img.isConnected || img.closest('.av')) return; // 얼굴은 face.js 가 글자로 바꿈
  const un = img.closest('.h-un'), spr = img.closest('.h-spr'), row = img.parentElement.classList.contains('h-fr');
  const spare = document.createElement(un ? 'b' : 'span');
  if (un) spare.textContent = img.alt.slice(0, 2).trim();
  else if (spr) { spr.classList.add('none'); spare.className = 'av'; spare.style.setProperty('--c', '#c5cad6'); spare.textContent = [...spr.dataset.name][0]; }
  else if (row) spare.className = 'h-ph';
  else { img.remove(); return; }
  img.replaceWith(spare);
}, true);
