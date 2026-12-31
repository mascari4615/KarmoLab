// 방 첫 화면과 전체 기록 네 쪽 붙이기와 누르기. 글은 home-view.js 와 all-view.js, 모양은 css/home.css 와 css/all.css
// - 같은 글이면 다시 안 그림 (최근 판을 채우는 동안 3초마다 다시 읽어도 초점과 펼친 자리가 유지됨)
// - 펼침은 방이나 게임이 바뀌면 처음으로. 고른 친구와 뒤로 갔을 때의 스크롤은 이 탭이, 「나」 는 이 기기가 기억 (remember.js)
import { $, esc, say, state, homeScreen, code, render, isAll, allView, isUs, visible, roomHash, usAsk, deepAsk, gameWhen, usWhen, lastPoint } from './core.js';
import { townOf } from './towns.js';
import { safeStore, readMap, writeMap, meKey, serverMe, startRow, meControl } from './remember.js';
import { TABLE, currentGame } from './games.js';
import { derived, retryDerived } from './derived.js';
import { account, retryAccount } from './account.js';
import { spotlight, retrySpotlight } from './spotlight.js';
import { tftHome, mapleHome } from './home-view.js';
import { kstToday } from './tftrecent.js';
import { lolHome } from './lol-view.js';
import { steamHome } from './steam-view.js';
import { loaHome } from './loa-view.js';
import { allPage, nav } from './all-view.js';
import { usHome, usWho } from './us-view.js';
import { whenNav, whenPage } from './when-view.js';
import { crew, who, usClick, usSubmit } from './us.js';
import { deep, copyDeep, goBack as leaveDeep, opened, retryDeep, setAsk } from './deep.js';
import { deepPage } from './deep-view.js';
import { knowClick, knowOf, knowSubmit } from './know.js';
import { openPeople } from './people.js';
import { openClaim } from './claim.js';

const box = $('home');
const fresh = () => ({ me: '', op: 0, all: false, duos: false, more: false, mode: '', kind: '', realm: '', by: '', run: '', sort: '', rank: '', gear: '', ga: '', gb: '', same: false, pick: '', gm: null, pair: '', party: '', ch: '', log: false, tap: false, filt: false, help: false, news: false, talk: '', react: '', draft: {}, err: null, n: {} });
let ui = fresh(), where = '', last = '', page = '', entered = false;
const device = safeStore(() => localStorage), tab = safeStore(() => sessionStorage);
const PICKED = 'maple-room-picked', SCROLLS = 'maple-room-scroll';
/** 이 기기에서 「나」 로 둔 친구 (게임 -> 멤버 id). 로그인으로 정한 나가 있으면 그쪽 */
const myIds = () => (code() ? readMap(device, meKey(code())) : {});
/** 이 화면에서 「나」 로 둔 친구. 본인 확인이 기기에서 고른 것보다 먼저 */
const selfOf = () => serverMe(state.room.members) || myIds()[currentGame()];
/** 화면에 걸린 그림 (마을, 게임 그림) 을 온 화면 뒤에 흐리게. 내려도 아래 카드가 그 그림 위에 있게 */
const back = document.createElement('div');
back.id = 'back';
if (box) document.body.prepend?.(back);
function light(src) {
  document.body.classList.toggle('lit', Boolean(src));
  if (src) back.style.setProperty('--pic', `url("${src}")`);
}
/** 그리는 동안만 그 친구를 나로 (방 자료를 그대로 둬 방 편집과 계정 확인이 섞이지 않게) */
function drawAs(id, draw) {
  const m = serverMe(state.room.members) ? null : state.room.members.find((x) => x.id === id);
  if (!m) return draw();
  const was = m.mine;
  m.mine = true;
  try { return draw(); } finally { m.mine = was; }
}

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

/** 지금 그려져 있는 화면 (방, 게임, 쪽) */
let drawn = '', told = '';
function paint() {
  const us = isUs(), game = us ? 'us' : currentGame(), ask = us ? null : deepAsk(), when = us || ask ? '' : gameWhen();
  const key = `${code()}|${game}`;
  if (key !== where) { where = key; ui = fresh(); last = ''; if (!us) ui.me = startRow(state.room.members, readMap(tab, PICKED)[key], myIds()[game]); }
  // 쪽을 옮기면 더 펼친 줄은 처음으로, 고른 친구는 그대로
  const view = ask ? 'deep' : when ? 'when' : isAll() ? `all/${allView()}` : us ? usAsk().who : '';
  if (view !== page) { entered = view === 'deep'; page = view; ui.n = {}; ui.deep = {}; ui.ch = ''; }
  const asked = us ? usAsk() : null;
  // 새로 받은 링크의 이야깃거리는 전에 고른 달보다 먼저
  if (asked?.s && asked.s !== ui.link) ui.ym = '';
  ui.link = asked?.s ?? '';
  const d = ask ? deep() : us ? (asked.who ? who() : crew()) : when ? crew() : game === 'maple' ? derived() : null;
  const marked = (state.room.roster ?? []).filter((m) => m.mine).map((m) => m.id);
  const mineSet = new Set(marked.length ? marked : Object.values(myIds()));
  const known = code() ? knowOf(us ? '' : game) : null;
  ui.know = known && { ...known, self: selfOf() };
  // 장비 쪽과 순위표 아래만 쓰는 묶음
  if (game === 'maple' && ['all/gear', 'all/board'].includes(view)) Object.assign(ui, { acc: account(), spot: view === 'all/gear' ? spotlight() : null });
  const drawBody = () => (ask ? deepPage(game, d, ask, ui) : when ? whenPage(game, d, when, ui) : us ? (asked.who ? usWho(d, ui, mineSet) : usHome(d, ui, undefined, mineSet)) : game === 'lol' ? lolHome(state.room, ui) : game === 'steam' ? steamHome(state.room, ui) : game === 'loa' ? loaHome(state.room, ui) : isAll() ? allPage(game, allView(), state.room, d, ui) : nav(game, 'home') + (game === 'tft' ? tftHome(state.room, ui) : mapleHome(state.room, d, ui)));
  const mine = us ? '' : myIds()[game] ?? '', drawnBody = drawAs(mine, drawBody);
  // 제목이 없는 화면에는 화면 읽기용 제목 (방 이름과 게임)
  const plain = code() && !us && !ask && !when && !isAll() && visible().length ? whenNav(game, '', { last: kstToday(Date.now()).slice(0, 7), seasons: game === 'maple' || game === 'tft' }, 'h-in w-now') : '';
  const body = /<h1/.test(drawnBody) ? drawnBody : `<h1 class="a-sr">${esc(state.room.name)}, ${us ? '우리' : TABLE[game].short}</h1>${plain}${drawnBody}`;
  const control = us || ask || when || isAll() || !code() ? '' : meControl(state.room.members, ui, mine), html = body + control;
  document.body.dataset.game = game;
  if (html === last) { ui.force = false; return; }
  // 댓글을 쓰는 중에는 저절로 다시 그리지 않음 (한글 조합이 끊기지 않게). 보내기 같은 직접 동작은 그림
  const spot = `${key}|${view}|${when || (us ? usWhen() : '')}`;
  if (!ui.force && spot === drawn && document.activeElement?.matches?.('#home input')) return;
  ui.force = false;
  drawn = spot;
  const focus = box.contains(document.activeElement) ? document.activeElement.dataset.key : '';
  const art = box.querySelector('.h-art')?.getAttribute('src');
  box.innerHTML = body;
  light(box.querySelector('.map,.h-art,.dp-art>.bg')?.getAttribute('src') ?? box.querySelector('[data-pic]')?.dataset.pic ?? (code() && !us && game === 'maple' && visible().length ? townOf(Math.max(...visible().map((m) => lastPoint(m)?.lv ?? 0))) : ''));
  // 고른 친구의 단추 (통계 자세히) 옆에. 줄 사이에 끼면 순위가 벌어짐
  if (control) (box.querySelector('.dp-go') ?? box.querySelector(`:is(.h-fr,.m-row)[data-key="${CSS.escape(`me:${ui.me}`)}"]`))?.insertAdjacentHTML('afterend', control);
  last = html;
  const now = box.querySelector('.h-art');
  if (now && now.getAttribute('src') !== art) now.classList.add('in');
  // 링크로 받은 이야깃거리는 그 자리로 한 번. 해 화면에서는 맨 위에 크게
  if (us && asked.s && asked.s !== told && d?.stories && !d.when.year) { told = asked.s; box.querySelector('.s-all')?.scrollIntoView({ block: 'start', behavior: 'instant' }); }
  for (const img of box.querySelectorAll('.h-spr img')) img.complete ? measure(img) : img.addEventListener('load', () => measure(img), { once: true });
  // 나로 두기는 누르면 열쇠가 바뀌므로 같은 자리의 단추로
  if (focus) (box.querySelector(`[data-key="${CSS.escape(focus)}"]`) ?? (focus.startsWith('mine:') ? box.querySelector('[data-key^="mine:"]') : null))?.focus({ preventScroll: true });
  // 상세를 열거나 누른 조건이 사라지면 이름으로
  if (ask && d && ((entered && !d.wait) || (focus && !box.contains(document.activeElement)))) { entered = false; box.querySelector('.dp-in h1, .dp-art h1')?.focus({ preventScroll: true }); }
}
homeScreen.render = () => { paint(); settle(); };

// 뒤로, 앞으로 가면 그 주소에서 보던 자리로. 새로 연 주소는 지금처럼 맨 위
// - 한 번 본 방문 기록에는 seen 을 적어 둠: popstate 는 새 링크에서도 와서 그것만으로는 못 가름
// - 자료가 늦게 오면 화면이 짧아 못 내려가므로 닿을 때까지 그릴 때마다 다시. 사람이 움직이면 그만둠
const WAIT_MS = 6000;
const scrolls = readMap(tab, SCROLLS);
let here = location.hash, want = null;
const seen = () => { if (!history.state?.seen) history.replaceState({ ...(history.state || {}), seen: true }, ''); };
const goBack = () => { const y = scrolls[location.hash]; want = y > 0 ? { y, hash: location.hash, until: Date.now() + WAIT_MS } : null; };
function settle() {
  if (!want) return;
  if (want.hash !== location.hash || Date.now() > want.until) { want = null; return; }
  const { y } = want;
  scrollTo({ top: y, behavior: 'instant' });
  if (document.documentElement.scrollHeight - innerHeight >= y) want = null;
}
// 그린 뒤에도 글꼴이나 늦은 자료로 화면이 길어짐
if (box && typeof ResizeObserver !== 'undefined') new ResizeObserver(settle).observe(box);
addEventListener('popstate', (e) => { if (location.hash === here) return; here = location.hash; want = null; if (e.state?.seen) goBack(); });
addEventListener('hashchange', () => { here = location.hash; seen(); });
// 내리면 머리와 메뉴가 위에 붙음. 그때만 메뉴에 바탕 (css .down)
const down = () => document.body.classList.toggle('down', scrollY > 8);
addEventListener('scroll', down, { passive: true });
addEventListener('scroll', () => { if (!want && location.hash === here) scrolls[here] = Math.round(scrollY); }, { passive: true });
for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(type, () => { want = null; }, { passive: true });
addEventListener('pagehide', () => writeMap(tab, SCROLLS, scrolls));
// 다른 페이지에서 뒤로 왔거나 새로고침
if (history.state?.seen && performance.getEntriesByType?.('navigation')[0]?.type !== 'navigate') goBack();
seen();
// 같은 방 안에서 쪽만 바뀌면 방을 다시 받기 전에 바로 그림 (받은 뒤 값이 같으면 그대로)
let at = roomHash();
addEventListener('hashchange', () => { const same = at === roomHash(); at = roomHash(); if (same && state.room) render(); });

box.addEventListener('click', (e) => {
  const key = e.target.closest('[data-key]')?.dataset.key;
  if (!key) return;
  const [k, v] = key.split(':');
  if (k === 'nav' || k === 'when') { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.target.closest('a')?.hash !== location.hash) addEventListener('hashchange', () => scrollTo({ top: 0, behavior: 'instant' }), { once: true }); return; }
  // 챌섭 표 고르기: 지나쳐 내려왔으면 새 표의 머리로. 늘 불러서 초점을 따라가던 부드러운 스크롤도 멈춤
  if (k === 'guide') { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.target.closest('a')?.hash !== location.hash) addEventListener('hashchange', () => { const go = () => { const lay = box.querySelector('.c-lay'); if (lay) scrollTo({ top: Math.min(scrollY, scrollY + lay.getBoundingClientRect().top - 8), behavior: 'instant' }); }; go(); requestAnimationFrame(go); }, { once: true }); return; }
  if (k === 'deep') { if ((e.ctrlKey || e.metaKey || e.shiftKey) && e.target.closest('a')) return; deepClick(key.split(':').slice(1), e); return; }
  if (k === 'us') { if ((e.ctrlKey || e.metaKey || e.shiftKey) && e.target.closest('a')) return; usClick(key.split(':').slice(1), ui); return; }
  if (k === 'kn') { knowClick(key.split(':').slice(1), ui); return; }
  if (k === 'people') { openPeople(); return; }
  if (k === 'snap') { import('./snap.js').then((m) => m.saveShot()).then((ok) => { if (!ok) throw new Error('empty'); }).catch(() => say($('msg'), '그림 저장 실패', true)); return; }
  if (k === 'add') { $('addFriends').click(); return; }
  if (k === 'claim') { openClaim(); return; }
  if (k === 'me') { ui.me = v; ui.tap = true; ui.ch = ''; ui.log = false; writeMap(tab, PICKED, { ...readMap(tab, PICKED), [where]: v }); }
  else if (k === 'mine') { writeMap(device, meKey(code()), { ...myIds(), [currentGame()]: v }); dispatchEvent(new Event('kgg-room')); }
  // 닫기 단추도 같은 열쇠라 닫으면 초점이 챔피언 그림으로 돌아감
  else if (k === 'ch') { const to = key.slice(3); ui.ch = ui.ch === to ? '' : to; }
  else if (k === 'op') ui.op = ui.op === Number(v) ? 0 : Number(v);
  else if (k === 'gm') ui.gm = e.target.closest('[data-key]').getAttribute('aria-expanded') === 'true' ? 0 : Number(v);
  else if (k === 'pick') { ui.pick = v; ui.gm = null; ui.n = {}; }
  else if (k === 'sort' || k === 'pair' || k === 'mode' || k === 'kind' || k === 'realm' || k === 'by' || k === 'party' || k === 'rank' || k === 'gear' || k === 'run') { ui[k] = v; delete ui.n.duel; }
  else if (k === 'fun') ui.fun = { ...ui.fun, [v]: (ui.fun?.[v] ?? 0) + 1 };
  else if (k === 'n') ui.n = { ...ui.n, [v]: (ui.n[v] ?? 0) + 1 };
  else if (k === 'ga' || k === 'gb') return;
  else if (k === 'again') { retryAccount(); retrySpotlight(); render(); return; }
  else if (k === 'retry') { retryDerived(); render(); return; }
  else ui[k] = !ui[k];
  // 누른 것은 글 칸에 초점이 남아 있어도 그림
  ui.force = true;
  paint();
  if (k === 'fun') box.querySelector(`[data-key="${CSS.escape(key)}"]`)?.closest('.f-card').classList.add('in');
  // 마지막 「더 보기」 는 사라지니 새로 보인 줄 앞으로
  if (k === 'n' && !box.contains(document.activeElement)) box.querySelector(`[data-from="${CSS.escape(v)}"]`)?.focus({ preventScroll: true });
});
/** 카드 상세 누르기 (data-key 의 deep: 뒤) */
const redraw = () => { here = location.hash; ui.force = true; paint(); };
async function deepClick([what, k, ...rest], e) {
  const v = rest.join(':'), my = ui.deep ?? {};
  if (what === 'open') { opened(); addEventListener('hashchange', () => scrollTo({ top: 0, behavior: 'instant' }), { once: true }); return; }
  if (what === 'back') { if (leaveDeep()) e.preventDefault(); return; }
  if (what === 'pick' || what === 'title') return;
  if (what === 'send') { if (await copyDeep(box.querySelector('h1')?.lastChild?.textContent ?? '')) { ui.sent = 'deep'; setTimeout(() => { if (ui.sent === 'deep') { ui.sent = ''; paint(); } }, 2500); } }
  else if (what === 'retry') retryDeep();
  else if (what === 'set') { setAsk(asked(k, v)); ui.deep = { m: my.m, o: my.o }; }
  else if (what === 'flip') { setAsk({ [k]: deepAsk()[k] === v ? '' : v }); ui.deep = { m: my.m, o: my.o }; }
  else if (what === 'g') ui.deep = { ...my, g: e.target.closest('button').ariaExpanded === 'true' ? '-' : k };
  else if (what === 'bar') ui.deep = { ...my, g: k };
  else if (what === 'n') ui.deep = { ...my, n: { ...my.n, [k]: (my.n?.[k] ?? 0) + 1 } };
  else ui.deep = { ...my, [what]: k };
  redraw();
  // 막대를 누르면 그 판으로
  if (what === 'bar') box.querySelector(`[data-play="${CSS.escape(k)}"]`)?.scrollIntoView({ block: 'center', behavior: 'instant' });
}
/** 사람을 바꾸면 그 사람에게 없을 수 있는 조건은 뺌 */
const asked = (k, v) => ({ [k]: v, ...(k === 'id' ? { f: '', ...(currentGame() === 'steam' ? {} : { c: '' }) } : {}) });
box.addEventListener('change', (e) => { const [k, what, at] = (e.target.dataset?.key ?? '').split(':'); if (k === 'ga' || k === 'gb') { ui[k] = e.target.value; if (ui.ga === ui.gb) ui[k === 'ga' ? 'gb' : 'ga'] = ''; paint(); return; } if (k !== 'deep' || what !== 'pick') return; setAsk(asked(at, e.target.value)); ui.deep = { m: ui.deep?.m, o: ui.deep?.o }; redraw(); });
// 펼친 챔피언은 Esc 로도 닫힘 (팝업이 떠 있으면 팝업 먼저)
addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.ch && !document.querySelector('dialog[open]')) { ui.ch = ''; paint(); } });
// 우리 화면의 익명 댓글. 쓰던 글은 다시 그려도 남음
box.addEventListener('input', (e) => { const at = e.target.closest('form[data-us],form[data-line]')?.dataset, id = at?.us ?? at?.line; if (id) ui.draft = { ...ui.draft, [id]: e.target.value }; });
box.addEventListener('submit', (e) => { const id = e.target.dataset.us; if (id) { e.preventDefault(); usSubmit(id, ui); } if (e.target.dataset.line) { e.preventDefault(); knowSubmit(e.target.dataset.line, ui); } });
// 쓰는 동안 미룬 그리기. 화면 안의 단추를 누른 것이면 그 단추가 그림
box.addEventListener('focusout', (e) => { if (e.target.matches('input') && !box.contains(e.relatedTarget)) setTimeout(() => state.room && paint(), 400); });
// 고르기 전에 큰 그림을 미리 받음
const preload = (e) => { const src = e.target.closest?.('[data-art]')?.dataset.art; if (src) new Image().src = src; };
box.addEventListener('pointerover', preload);
box.addEventListener('focusin', preload);
// 그림을 못 받으면: 큰 그림은 티어 색 바탕, 마을은 하늘, 나머지는 빈 칸
box.addEventListener('error', (e) => {
  const img = e.target;
  if (img.tagName !== 'IMG') return;
  if (img.classList.contains('h-art')) { img.parentElement.classList.add('noart'); light(''); }
  // 아이템 그림은 한 번 더 받아 봄. 다 안 되면 빈 칸 그림 (css 의 .c-pic:empty)
  if (img.parentElement?.classList.contains('c-pic')) { if (img.dataset.again) img.remove(); else { img.dataset.again = '1'; const { src } = img; setTimeout(() => { img.src = src; }, 1500); } return; }
  if (!img.isConnected || img.closest('.av')) return; // 얼굴은 face.js 가 글자로 바꿈
  const un = img.closest('.h-un'), spr = img.closest('.h-spr'), row = img.parentElement.classList.contains('h-fr');
  const spare = document.createElement(un ? 'b' : 'span');
  if (un) spare.textContent = img.alt.slice(0, 2).trim();
  else if (spr) { spr.classList.add('none'); spare.className = 'av'; spare.style.setProperty('--c', '#c5cad6'); spare.textContent = [...spr.dataset.name][0]; }
  else if (row) spare.className = 'h-ph';
  else { img.remove(); return; }
  img.replaceWith(spare);
}, true);
