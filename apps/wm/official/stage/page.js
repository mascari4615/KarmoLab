// The page: which scene is on, who says what, what a touch does. The words are in the document, the picture is in picture.js.
import { Picture } from './picture.js'; import { STEPS, CAST } from './steps.js';
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)], html = document.documentElement;
const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches || !!navigator.connection?.saveData;
const scenes = $$('[data-step]'), talk = $('.talk'), replies = JSON.parse($('#replies').textContent), params = new URLSearchParams(location.search);
export const picture = new Picture({ view: $('.view'), steps: STEPS, cast: CAST, quiet, stillUrl: (n, shape) => `/site/stills/${n}-${shape}.webp` });

// ---- a spoken line: name and words over the picture, no box
let timers = [];
export function say(who, words, { seconds = 0, live = false } = {}) { hush(); talk.setAttribute('aria-live', live ? 'polite' : 'off'); talk.dataset.who = who; $('b', talk).textContent = replies.names[who]; $('span', talk).textContent = words; talk.classList.add('on'); if (seconds) timers.push(setTimeout(hush, seconds * 1000)); }
export function hush() { timers.forEach(clearTimeout); timers = []; talk.classList.remove('on'); }
// the lines of a scene, one after the other. A press brings the next one at once
let queue = [];
function next() { const l = queue.shift(); if (!l) return false; say(l.dataset.who, l.textContent); if (l.dataset.act) picture.stage?.act(l.dataset.who, JSON.parse(l.dataset.act)); if (queue.length) timers.push(setTimeout(next, (l.dataset.for || 2.4) * 1000)); return true; }

// ---- the scene in the middle of the window is the one that is on
let on = null;
export function enter(scene) {
  if (scene === on) return; on = scene; for (const s of scenes) s.classList.toggle('on', s === scene); hush(); queue = $$('.line', scene); const name = scene.dataset.step;
  if (location.hash !== '#' + scene.id && (location.hash || scene !== scenes[0])) history.replaceState(null, '', '#' + scene.id); picture.go(name).then(() => { if (on === scene) next(); });
}
const watch = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) enter(e.target); }, { rootMargin: '-50% 0px -50% 0px' }); scenes.forEach(s => watch.observe(s));
// keyboard focus in a scene that is not on brings the window there
addEventListener('focusin', (e) => { const s = e.target.closest?.('[data-step]'); if (s && s !== on) s.scrollIntoView(); });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && on !== scenes[0]) { location.hash = scenes[0].id; return; } if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const cells = $$('.menu a, .menu button', on); if (!cells.length) return; const i = cells.indexOf(document.activeElement), d = e.key === 'ArrowDown' ? 1 : -1; cells[(i < 0 ? (d > 0 ? 0 : cells.length - 1) : i + d + cells.length) % cells.length].focus(); e.preventDefault();
});

// ---- touch: a doll answers with her face and one of her written lines, in turn
const turn = {};
export function poke(who) { const said = replies.poke[who] || [], n = turn[who] = (turn[who] ?? -1) + 1; picture.stage?.react(who, n); if (said.length) say(who, said[n % said.length], { seconds: 3.6, live: true }); }
const over = (e) => picture.stage && html.classList.contains('live') && !e.target.closest?.('a,button,.plate') ? picture.stage.who(e.clientX, e.clientY) : null;
addEventListener('pointermove', (e) => { if (e.pointerType === 'touch' || !picture.stage) return; picture.stage.point(e.clientX, e.clientY); html.classList.toggle('over', !!over(e)); }, { passive: true });
addEventListener('pointerdown', (e) => { picture.stage?.point(e.clientX, e.clientY); picture.skip(); }, { passive: true }); document.addEventListener('pointerleave', () => picture.stage?.point(null));
addEventListener('click', (e) => { if (e.target.closest('a,button,input,summary')) return; const w = over(e); if (w) poke(w.name); else next(); });
let left = 0; document.addEventListener('visibilitychange', () => {
  picture.pause(document.hidden); if (document.hidden) { left = Date.now(); return; } if (!left || Date.now() - left < 4000 || !picture.stage?.here('yon')) return;
  picture.stage.act('yon', { express: 'neutral', hold: 3 }); say('yon', replies.back[Math.floor(Math.random() * replies.back.length)], { seconds: 3.6, live: true });
});
let sized = 0; addEventListener('resize', () => { cancelAnimationFrame(sized); sized = requestAnimationFrame(() => picture.resize()); });

// ---- the 3D comes after the page is readable. ?still keeps the pictures
html.classList.add('js'); if (!on) enter(scenes.find(s => '#' + s.id === location.hash) || scenes[0]);
if (params.has('shoot')) import('./shoot.js').then(m => m.shooter(picture, '/site/a'));
export const live = params.has('shoot') || quiet || params.has('still') || !window.WebGL2RenderingContext ? Promise.resolve() : new Promise(r => (document.readyState === 'complete' ? r() : addEventListener('load', r, { once: true }))).then(() => new Promise(r => (window.requestIdleCallback || setTimeout)(r, { timeout: 600 }))).then(() => import('./live.js')).then(m => picture.start((p) => m.make(p, { base: '/site/a' }))).then(() => { if (!params.has('lazy')) for (const p of ['house', 'field']) picture.load(p); });
