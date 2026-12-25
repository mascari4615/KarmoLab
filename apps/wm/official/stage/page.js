// The page as the game: which screen is on, where the cursor is, who says what. The words are in the document, the picture is in picture.js.
// A screen is a <section> with an address. Six of them are scenes on the way down the page, the others belong to one of the six (answers, close views) or lie over them (the menu).
import { Picture } from './picture.js'; import { STEPS, CAST, DOOR, THINGS, LEADS } from './steps.js'; import { spots } from './spots.js'; import { SHAPES } from './shapes.js'; import MARKS from './marks.json';
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)], html = document.documentElement, ASSETS = '/official/assets/', BASE = ASSETS + 'scenes/', params = new URLSearchParams(location.search);
const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches || !!navigator.connection?.saveData, talk = $('.talk'), view = $('.view'), pokes = JSON.parse($('#pokes').textContent);
const scenes = $$('main > [data-step]'), screens = $$('main section'), menu = $('#menu'), sceneOf = (s) => s.parentElement.closest('section') || s;
export const picture = new Picture({ view, steps: STEPS, cast: CAST, quiet, stillUrl: (n) => `${BASE}${STEPS[n].still || n}-${SHAPES.find(([, media]) => !media || matchMedia(media).matches)[0]}.webp` }); picture.door = DOOR;
{ const first = $('picture img', view), url = picture.url_('title'); first.src = url; picture.url = new URL(url, location).pathname; for (const s of $$('source', view)) s.remove(); } // from here on the picture is chosen by script

// ---- a spoken line: name and words over the picture, no box
let timers = [], queue = [];
const later = (f, s) => timers.push(setTimeout(f, s * 1000));
export function hush() { timers.forEach(clearTimeout); timers = []; queue = []; talk.classList.remove('on'); html.classList.remove('speaking'); }
function say({ who, words, act, seconds }, last) {
  timers.forEach(clearTimeout); timers = []; $('b', talk).textContent = pokes.names[who]; $('span', talk).textContent = words; talk.classList.add('on'); html.classList.add('speaking'); if (act) perform(who, act);
  if (queue.length) later(next, seconds || 2.4); else if (last) later(hush, last);
}
// the next line, for a press or by itself. false: nothing was waiting
let stay = 0; function next() { const l = queue.shift(); if (l) say(l, stay); return !!l; }
function speak(lines, seconds = 0) { hush(); queue = lines; stay = seconds; next(); }
function perform(who, { sleep, ...act }) { const st = picture.stage; if (!st || !picture.isLive(picture.shown)) return; if (sleep) { st.dolls[who].awake = .5; return; } st.act(who, act); }

// ---- the cursor: always exactly one amber cell. Arrows and the pointer move it and it stays where it was left
let on = null, below = scenes[0], byKey = false, woke = false;
const CELLS = '.flags a, .cells a, .tiles a', cells = () => $$(CELLS, $('.pin', on)), cell = () => cells().find(c => c.classList.contains('on'));
function cursor(c, focus) { if (!c) return; for (const x of cells()) x.classList.toggle('on', x === c); const things = picture.stage?.things; if (things) things.lit = c.dataset.mark || null; if (focus) c.focus({ preventScroll: true }); }

// ---- names planted on what they are about: who, and what in the room or the landscape. They stand where the framing has them, live or still
let flags = [], beat = 0;
const frame = () => { const s = STEPS[picture.step], sh = picture.shot(s), w = innerWidth, h = view.clientHeight, [fx, fy] = sh.focus, A = sh.aspect; return w / h > A ? (x, y) => [x * w, y * w / A + (h - w / A) * fy, w / A] : (x, y) => [x * h * A + (w - h * A) * fx, y * h, h]; };
const known = (step) => MARKS[step]?.[picture.tall ? 'tall' : 'wide'] || {}, seen = () => picture.shown === picture.step && picture.isLive(picture.shown);
// everything that answers on this screen, in window pixels: { x, y, r, foot: [x, y] }
function where() {
  if (!STEPS[picture.step].shot) return {}; const now = seen(), W = innerWidth, H = view.clientHeight, f = now ? (x, y) => [x * W, y * H, H] : frame();
  return Object.fromEntries(Object.entries(now ? spots(picture.stage, picture.step, picture.tall) : known(picture.step)).map(([name, [x, y, r, fx, fy]]) => { const [px, py, h] = f(x, y); return [name, { x: px, y: py, r: r * h, foot: f(fx, fy) }]; }));
}
function plant() {
  cancelAnimationFrame(beat); if (!flags.length) return; const all = where(), W = innerWidth, u = picture.tall ? 1 : Math.min(W / 1280, innerHeight / 720), edge = 12;
  for (const g of flags) { const p = all[g.name]; g.el.hidden = !p || p.foot[0] < 0 || p.foot[0] > W; if (g.el.hidden) continue; g.w ||= g.a.offsetWidth; g.h ||= g.a.offsetHeight; const [x, y] = p.foot, up = g.up * u, dx = Math.min(Math.max(g.side > 0 ? 0 : -g.w, edge - x), W - edge - g.w - x), top = Math.max(edge - y, -up - g.h); g.el.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`; g.el.style.setProperty('--dx', dx.toFixed(1) + 'px'); g.el.style.setProperty('--up', Math.max(0, -top - g.h).toFixed(1) + 'px'); }
  if (html.classList.contains('live')) beat = requestAnimationFrame(plant);
}
function name() { flags = on === menu ? [] : $$('.flags a', $('.pin', on)).map(a => { const t = THINGS[a.dataset.mark]; return { a, el: a.parentElement, name: a.dataset.mark, up: t.up, side: t.side, ...(picture.tall && t.tall && { up: t.tall.up ?? t.up, side: t.tall.side ?? t.side }) }; }); plant(); }

// ---- a screen comes on
export function enter(s) {
  if (s === on) return; const from = on === menu ? below : on, fresh = !from || sceneOf(from) !== sceneOf(s) && s !== menu && on !== menu, travels = from && s !== menu && !picture.same(STEPS[from.dataset.step], STEPS[s.dataset.step]); on = s; hush();
  for (const x of screens) { x.classList.toggle('is', x === s); } html.classList.toggle('menu', s === menu); html.classList.remove('drowsy', 'nods');
  html.classList.toggle('comes', !!from && fresh); html.style.setProperty('--late', from && s !== menu && !travels ? '620ms' : '0ms'); html.style.setProperty('--wait', !travels || quiet ? '0ms' : STEPS[s.dataset.step].by === 'door' && picture.opens(picture.shown) ? '2500ms' : !woke && $('.pin > .dark', s) ? '3000ms' : STEPS[s.dataset.step].first && picture.isLive(s.dataset.step) ? '1900ms' : '420ms'); cells().forEach((c, i) => (c.closest('.flag') || c).style.setProperty('--i', i));
  if (s === menu) { picture.pause(true); history.replaceState({ ...history.state, below: below.id }, ''); $('.esc', menu).href = $('.here', menu).href = '#' + below.id; portrait(); } else {
    below = s; if (STEPS[s.dataset.step].place === 'film') poster(); picture.pause(false); picture.go(s.dataset.step).then(() => { if (on === s) { plant(); if (!queue.length && !talk.classList.contains('on')) speak($$('.line', $('.pin', s)).map(l => ({ who: l.dataset.who, words: $('span', l).textContent, act: l.dataset.act && JSON.parse(l.dataset.act) }))); } });
    ahead(s); }
  // the cursor starts on the first thing to do, or on the cell that led away from here, to another screen or to a window
  const list = cells(); name(); cursor(list.find(c => from && from !== s && s !== menu && sceneOf(from) === s && c.hash === '#' + from.id) || list.find(c => c.getAttribute('href') === history.state?.left) || (picture.tall && list.find(c => 'tall' in c.dataset)) || list.find(c => c.classList.contains('first')) || list[0], byKey); if (!byKey) document.activeElement?.blur?.(); measure(); drowse();
  // the browser drops the focus after it went to an address: put it back on the cursor for the keyboard
  if (byKey) requestAnimationFrame(() => requestAnimationFrame(() => { if (byKey && on === s && !on.contains(document.activeElement)) cell()?.focus({ preventScroll: true }); }));
}
const measure = () => { const pin = $('.pin', on), top = (el) => innerHeight - el.getBoundingClientRect().top, nav = $('.cells, .tiles', pin), note = $('.note', pin); html.style.setProperty('--nav', top(nav) + 'px'); /* the note stands on the cells, so it is measured after them. On the title of a phone it is up in the sky */ const over = note && picture.tall ? top(note) : 0; html.style.setProperty('--up', Math.max(top(nav), over < innerHeight * .7 ? over : 0) + 'px'); };
// the menu shows where you are: the face or the place of this screen, cut out of its still picture
function portrait() {
  const el = $('.here i', menu), step = below.dataset.step, film = STEPS[step].place === 'film', m = known(step), [x, y, r] = film ? [.62, .52, .3] : m[$('.line', $('.pin', below))?.dataset.who] || m.ring || m.yon || [.4, .55, .3], A = film ? 16 / 9 : picture.shot(STEPS[step]).aspect;
  const h = Math.min(8, Math.max(1.05, .3 / (r || .3))), w = h * A, at = (p, size) => Math.min(1, Math.max(0, (p * size - .5) / (size - 1))) * 100; el.style.backgroundImage = `url(${film ? BASE + 'fight-m.webp' : picture.url_(step)})`; el.style.backgroundSize = `${w * 100}% ${h * 100}%`; el.style.backgroundPosition = `${at(x, w)}% ${at(y, h)}%`;
}
// the first picture of the film is fetched one scene before it
const poster = () => { const film = $('video', view); if (!film.poster) film.poster = `${BASE}fight${picture.tall ? '-tall' : ''}.webp`; };
// the pictures one press away
function ahead(s) {
  if (document.readyState !== 'complete') return; const next = cells().filter(c => c.hash && c.pathname === location.pathname && c.origin === location.origin).map(c => document.getElementById(c.hash.slice(1))?.dataset.step).filter(Boolean);
  if (next.some(n => STEPS[n].place === 'film')) poster(); if (!picture.isLive(s.dataset.step)) for (const n of next) if (STEPS[n].place !== 'film') new Image().src = picture.url_(n);
}

// ---- where we are = the address and the scroll position. Links, the back button and the wheel all end up here
let moved = -1e4; const stretch = () => scenes[1].offsetTop - scenes[0].offsetTop;
function asks() { const s = document.getElementById(decodeURIComponent(location.hash.slice(1))); return screens.includes(s) ? s : scenes[0]; }
// a new address decides, and the scroll position follows it. The browser must not put an old position back by itself: that looks like a new scroll and traps the back button
history.scrollRestoration = 'manual';
function follow() {
  const s = asks(), under = s === menu && !on && screens.find(x => x !== menu && x.id === history.state?.below), to = sceneOf(under || s); from = null; // the menu opens again over the screen it was opened on
  if ((s !== menu || under) && Math.abs(scrollY - to.offsetTop) > 1) scrollTo(0, to.offsetTop); if (under) enter(under); enter(s);
}
// a new scroll position decides when it left the scene of the address. One go at the wheel or one flick is one scene, however far it went: the picture rests when the scrolling does
let from = null, still = 0, finger = false; for (const kind of ['touchstart', 'touchend', 'touchcancel']) addEventListener(kind, (e) => { if (kind === 'touchstart') from = null; /* a new swipe counts from the scene now on */ finger = e.touches.length > 0; }, { passive: true });
const settle = () => { if (finger) { still = setTimeout(settle, 160); return; } from = null; const top = sceneOf(below).offsetTop; if (on !== menu && Math.abs(scrollY - top) > 1) scrollTo(0, top); };
function sync() {
  from ??= scenes.indexOf(sceneOf(below)); clearTimeout(still); still = setTimeout(settle, 160);
  const asked = asks(), here = scenes[Math.max(0, from - 1, Math.min(scenes.length - 1, from + 1, Math.round(scrollY / stretch())))];
  if (asked === menu && (on !== menu || here === sceneOf(below))) { enter(menu); return; }
  const s = asked !== menu && sceneOf(asked) === here ? asked : here;
  if (s !== asked) { const now = performance.now(); history[now - moved < 900 ? 'replaceState' : 'pushState'](null, '', s === scenes[0] ? location.pathname + location.search : '#' + s.id); moved = now; } enter(s); // one entry for one go at the wheel
}
addEventListener('scroll', sync, { passive: true }); addEventListener('hashchange', follow); addEventListener('popstate', follow);
const goTo = (i) => { from = Math.max(0, Math.min(scenes.length - 1, i)); scrollTo(0, scenes[from].offsetTop); };

// ---- keys, as in the game: arrows move the cursor, Enter and Space press it, Escape goes back or opens the menu
addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return; byKey = true; if (hurry() && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return; } const list = cells(), now = list.indexOf(cell()), turn = { ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  if (turn) { if (on === menu) cursor(beside(list, list[now], turn), true); else if (flags.length) cursor(beside(list, list[now], turn), true); else if (turn[1]) cursor(list[(now + turn[1] + list.length) % list.length], true); }
  else if (e.key === 'Enter' || e.key === ' ') { const a = document.activeElement; if (e.repeat) { e.preventDefault(); return; } if (e.key === 'Enter' && a?.matches?.('a') && on.contains(a)) return; (a?.matches?.('a') && on.contains(a) ? a : cell())?.click(); }
  else if (e.key === 'Escape') ($('.esc', $('.pin', on)) || $('.esc[href="#menu"]')).click();
  else if (e.key === 'PageDown') goTo(scenes.indexOf(sceneOf(below)) + 1); else if (e.key === 'PageUp') goTo(scenes.indexOf(sceneOf(below)) - 1); else if (e.key === 'Home') goTo(0); else if (e.key === 'End') goTo(scenes.length - 1); else return;
  e.preventDefault();
});
const middle = (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
function beside(list, c, [dx, dy]) { const [x, y] = middle(c); let best = c, least = 1e9; for (const o of list) { if (o === c) continue; const [ox, oy] = middle(o), along = (ox - x) * dx + (oy - y) * dy, across = Math.abs((ox - x) * dy) + Math.abs((oy - y) * dx); if (along > 4 && along + across * 2 < least) { least = along + across * 2; best = o; } } return best; }
addEventListener('pointerdown', () => { byKey = false; }, { capture: true, passive: true });
addEventListener('focusin', (e) => { if (byKey && cells().includes(e.target)) cursor(e.target); }); // the Tab key moves the same cursor

// ---- the fourth doll has no voice. She nods, she pokes: the whole view does it
const MOVES = { nod: [[{ transform: 'none' }, { transform: 'translateY(-3.6%) scale(1.08)', offset: .24 }, { transform: 'none', offset: .5 }, { transform: 'translateY(-2.2%) scale(1.05)', offset: .72 }, { transform: 'none' }], 640], poke: [[{ transform: 'none' }, { transform: 'scale(1.05)', offset: .35 }, { transform: 'none' }], 260] };
const gesture = (name) => { if (!quiet && MOVES[name]) view.animate(MOVES[name][0], { duration: MOVES[name][1], easing: 'ease-in-out' }); };

// ---- touch. A doll answers with her face and one of her written lines, in turn; a place in the picture is a way there
const turnOf = {};
export function poke(who) {
  said = true;  const own = pokes[below.id]?.[who] || pokes.any[who], key = below.id + who, n = turnOf[key] = (turnOf[key] ?? -1) + 1; if (picture.isLive(picture.shown)) picture.stage.react(who, n);
  speak(own[n % own.length].map(([w, words], i) => ({ who: w, words, seconds: 1.9, act: i && { express: { yon: 'angry', ring: 'surprised' }[w] || 'happy', hold: 2 } })), 3.2);
}
function under(x, y) { // what is there: { who }, { cell } or { go }
  if (on === menu || picture.shown !== picture.step) return null; const all = where();
  if (seen()) { const w = picture.stage.who(x, y); if (w) return { who: w.name }; const mob = picture.stage.mob(x, y); if (mob >= 0) return { mob }; } else for (const [who, p] of Object.entries(all)) if (!THINGS[who].c && Math.abs(x - p.x) < p.r * 1.25 && y > p.y - p.r * 1.35 && y < p.y + p.r * 2.6) return { who };
  for (const n of STEPS[picture.step].things || []) { const p = all[n]; if (!p || Math.hypot(x - p.x, y - p.y) > Math.max(26, p.r * 1.1)) continue; const c = cells().find(c => c.dataset.mark === n); return c ? { cell: c } : LEADS[n] ? { go: LEADS[n] } : null; } return null;
}
// a press ends what is still running. While the words on the dark or the way through the door are on, that is all it does
let held = false; const hurry = () => { const was = !!picture.holding; picture.skip(); html.style.setProperty('--wait', '0ms'); return was; };
const free = (e) => !e.target.closest?.('a, button'); let last = 0, at = '';
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' || at === (at = e.clientX + ',' + e.clientY)) return; stir(); byKey = false; // a pointer that rests while a new screen comes under it does not choose
  const c = e.target.closest?.(CELLS); if (c && on.contains(c)) cursor(c); html.classList.toggle('drowsy', !quiet && !!c && 'wake' in c.dataset);
  picture.stage?.point(e.clientX, e.clientY); if (performance.now() - last < 60) return; last = performance.now(); const u = free(e) ? under(e.clientX, e.clientY) : null; html.classList.toggle('over', !!u); if (flags.length) cursor(u?.cell || (u?.who && cells().find(c => c.dataset.mark === u.who)));
}, { passive: true });
addEventListener('pointerdown', (e) => { at = e.clientX + ',' + e.clientY; picture.stage?.point(e.clientX, e.clientY); held = hurry(); stir(); }, { passive: true }); document.addEventListener('pointerleave', () => picture.stage?.point(null));
addEventListener('click', (e) => {
  if (held && e.detail) { held = false; e.preventDefault(); return; }
  const a = e.target.closest('a'); if (a) { if (e.metaKey || e.ctrlKey || e.shiftKey) return; if (a.matches(CELLS)) cursor(a); if (a.dataset.do) gesture(a.dataset.do); if (a.matches(CELLS) && a.pathname !== location.pathname) history.replaceState({ ...history.state, left: a.getAttribute('href') }, ''); if (dive(a)) { e.preventDefault(); return; } if (a.matches('#menu .esc, #menu .here') && opened) { e.preventDefault(); history.back(); } return; }
  const u = under(e.clientX, e.clientY); if (u?.mob >= 0) { picture.stage.place.poke(u.mob); return; } if (u?.go) { location.hash = u.go; return; } if (u?.cell) { u.cell.click(); return; } if (!u) { next(); return; }
  const c = cells().find(c => c.dataset.mark === u.who) || (u.who === 'yon' && cells().find(c => c.dataset.do === 'poke')); if (c) c.click(); else poke(u.who);
});
// a press without a pointer or a key comes from a screen reader or a switch: the focus has to follow there as well
let opened = false; addEventListener('click', (e) => { if (e.isTrusted && !e.detail) byKey = true; if (e.target.closest('a')?.hash === '#menu') opened = true; }, true);

// ---- nothing happens for a while on the title: Yon says it by herself, then your own eyelids grow heavy, and Ring sees it. The first cell is what to do about it
let idle = 0, times = 0, said = false; const stir = () => { if (on === scenes[0]) drowse(); };
setTimeout(() => { if (said || on !== scenes[0] || scrollY > 1 || document.hidden || talk.classList.contains('on')) return; said = true; speak(pokes.alone.map(([who, words]) => ({ who, words, seconds: 2.2 })), 3); }, 3200);
function drowse() { clearTimeout(idle); html.classList.remove('nods'); if (quiet || on !== scenes[0] || times) return; idle = setTimeout(() => { if (on !== scenes[0] || document.hidden) return; times++; html.classList.add('nods'); idle = setTimeout(() => { html.classList.remove('nods'); if (picture.isLive('title')) picture.stage.act('ring', { express: 'surprised', hold: 1.4, clip: 'Victory' }); drowse(); }, 1500); }, 11000); }

// ---- somebody comes back to the tab, and Yon noticed
let left = 0; document.addEventListener('visibilitychange', () => {
  if (on !== menu) picture.pause(document.hidden); if (document.hidden) { left = Date.now(); return; } if (!left || Date.now() - left < 4000 || on === menu || !CAST[STEPS[below.dataset.step].cast]?.yon) return;
  if (picture.isLive(picture.shown)) picture.stage.act('yon', { express: 'neutral', hold: 3 }); speak([{ who: 'yon', words: pokes.away[Math.floor(Math.random() * pokes.away.length)] }], 3.4);
});

// ---- into a thing whose name leads to a page of its own: the picture comes towards you, then the page is there
function dive(a) {
  if (quiet || !a.closest('.flags') || a.pathname === location.pathname) return false; const p = where()[a.dataset.mark]; if (!p) return false; view.style.transformOrigin = `${p.x}px ${p.y}px`; view.animate([{ transform: 'none' }, { transform: 'scale(1.9)' }], { duration: 380, easing: 'cubic-bezier(.5, 0, .85, .5)', fill: 'forwards' }); setTimeout(() => { location.href = a.href; }, 300); return true;
}
addEventListener('pageshow', (e) => { if (e.persisted) { view.getAnimations().forEach(x => x.cancel()); view.style.transformOrigin = ''; } });

// ---- before the eyes open: who it is that wakes. Words on the dark, once
picture.on.shut = (step) => {
  const el = $('.dark', document.getElementById(step) || menu); if (!el || woke) return; woke = true; el.style.opacity = 1; const done = () => { el.style.opacity = ''; }; if (quiet) return new Promise(r => { picture.running.push({ finish: r }); setTimeout(r, 1800); }).then(done);
  return picture.play(el, [{ opacity: 0 }, { opacity: 1, offset: .16 }, { opacity: 1, offset: .86 }, { opacity: 0 }], 2300).then(done);
};

// ---- Ring does not stand there, she comes running. The things in the room say hello one after the other
picture.on.arrive = (step, live, fresh) => { plant(); if (!live || !fresh || quiet) return; if (step === 'outside') picture.stage.arrive('ring', picture.tall ? [-2, .5] : [-2.6, 2.2], .62); if (step === 'house') picture.stage.things?.hello(STEPS.house.things); };

let sized = 0; addEventListener('resize', () => { cancelAnimationFrame(sized); sized = requestAnimationFrame(() => { picture.resize(); measure(); name(); }); });
follow(); const loaded = () => { follow(); if (on !== menu) ahead(on); document.fonts.load('700 16px Pretendard', $('main').textContent).catch(() => {}); }; if (document.readyState === 'complete') loaded(); else addEventListener('load', loaded); // the letters of the other screens
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => location.reload());

// ---- the web game has a cell only while it is open
{ const nav = $('#title nav'), { play, status, game } = nav.dataset; fetch(status, { cache: 'no-store' }).then(r => r.json()).then(({ open }) => { if (!open) return; $('.first', nav).after(Object.assign(document.createElement('a'), { className: 'plate wide', href: game, textContent: play })); measure(); }).catch(() => {}); }

// ---- the 3D comes after the page is readable and after the next two pictures, which it would hold up on a slow line. ?still keeps the pictures
const beyond = { ...DOOR, picture: (shape) => `${BASE}door-${shape}.webp` };
const news = { logo: $('h1 img').src, picture: BASE + 'fight-m.webp', title: $('#fight h2').textContent, lines: $$('#back .info p').map(p => p.textContent) };
if (SHOOT) import('./shoot.js').then(m => m.shooter(picture, ASSETS, beyond, news));
const able = () => { const gl = window.WebGL2RenderingContext && document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl && !/2g|3g/.test(navigator.connection?.effectiveType || ''); };
export const live = SHOOT || quiet || params.has('still') || !able() ? Promise.resolve() : new Promise(r => (document.readyState === 'complete' ? r() : addEventListener('load', r, { once: true }))).then(() => Promise.all(['wake', 'house'].map(n => Object.assign(new Image(), { src: picture.url_(n) }).decode().catch(() => {})))).then(() => new Promise(r => (window.requestIdleCallback || setTimeout)(r, { timeout: 600 }))).then(() => import('./live.js')).then(m => picture.start((p) => m.make(p, { base: ASSETS, door: beyond, news }))).then(() => plant());
// the room is fetched when somebody is about to wake there, or has looked at the title for a while
const room = () => picture.load('house'); live.then(() => { setTimeout(room, 9000); if (woken) room(); }); let woken = false; for (const kind of ['pointerover', 'focusin']) $('[data-wake]').addEventListener(kind, () => { woken = true; if (picture.stage) room(); }, { once: true });
picture.on.live = () => plant();
