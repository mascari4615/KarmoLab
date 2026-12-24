// 무대와 배치. 창 크기에 맞춘 배율과 가장자리, 하늘과 캐릭터 (scene/), 대사 한 줄, 마우스와 창 상태.
// 무엇을 보일지는 app.js 가 정하고 여기는 그것을 화면에 올림. WebGL 을 못 쓰는 PC 는 그림 두 장 (배경, 캐릭터) 으로
import { skyAt, snowy } from './scene/hours.js';
import { openScene } from './scene/scene.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const stageEl = $('stage');
const sideEl = $('side');
const mainEl = $('main');
const headEl = $('head');
const heroEl = $('hero');
const starEl = $('star');
const mascotEl = $('mascot');
const hitEl = $('mascotHit');
const sayEl = $('say');

/** 투명 창에서 판까지의 여백 */
const MARGIN = 24;
/** 제목 줄 아래 끝 */
const TOP = 78;
/** 본문이 가져야 하는 폭. 캐릭터는 그 나머지에 들어가고, 이 키보다 작아지면 안 섬 */
const BODY = 540;
const TALL = 420;
const SKY = { day: 'img/sky-village.webp', dusk: 'img/sky-twilight.webp', night: 'img/sky-dusk.webp', flow: 'img/sky-flow.png' };

const scene = openScene($('scene'), SKY);
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
const dark = window.matchMedia('(prefers-color-scheme: dark)');
let zoom = 1;
let slim = false;
let narrow = false;
/** 저장된 설정을 받기 전에는 빈 값 */
let mode = '';
let moving = true;
export const moves = () => moving && !still.matches;

/* ---------- 배치 ---------- */

/** 가장자리가 부드럽게 사라지는 마스크. 무대 (WebGL) 는 직접 번지게 그려서 배경 그림에만 씀 */
function softMask(w, h, inset, blur) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><filter id="f" x="-10%" y="-10%" width="120%" height="120%">' +
    '<feGaussianBlur stdDeviation="' + blur + '"/></filter><rect x="' + inset + '" y="' + inset + '" width="' + (w - inset * 2) + '" height="' + (h - inset * 2) +
    '" fill="#fff" filter="url(#f)"/></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}

/**
 * 판 안 내용의 배율. 1292x772 로 그린 배치를 창에 맞춰 줄이고 키움. 0.7 아래로는 글자가 안 읽혀서
 * 더 작은 창은 배율을 멈추고 배치를 줄임: 목록은 아이콘만, 캐릭터는 작아지다가 쉼
 */
export function fit() {
  const w = Math.max(1, window.innerWidth - MARGIN * 2);
  const h = Math.max(1, window.innerHeight - MARGIN * 2);
  zoom = Math.min(1.2, Math.max(0.7, Math.min(w / 1292, h / 772) * 0.88));
  const W = w / zoom;
  const H = h / zoom;
  stageEl.style.setProperty('--z', zoom.toFixed(4));
  root.dataset.side = slim || W < 1340 ? 'slim' : 'wide';
  /* 큰 창에서도 캐릭터가 판 높이의 3/4. 본문 폭이 먼저 */
  const tall = Math.round(Math.min(Math.max(Math.min(660, H * 0.92), H * 0.75), (W - mainEl.offsetLeft - 52 - BODY) * 1.5));
  const alone = tall < TALL;
  root.dataset.size = alone ? 'small' : W < 1340 ? 'mid' : 'wide';
  root.style.setProperty('--figh', tall + 'px');
  root.style.setProperty('--figw', Math.round((tall * 2) / 3) + 'px');
  const s = Math.max(zoom, 0.5);
  const inset = Math.round(24 * s);
  $('rim').style.inset = inset + 'px';
  /* 크기 조절 손잡이는 흐린 띠 전체 (사용자 2026-11-03 "정말 흐리멍텅해지는 곳에서 조절") */
  root.style.setProperty('--band', MARGIN + inset + Math.round(20 * s) + 'px');
  if (scene) {
    scene.resize(w, h, [inset, Math.round(11 * s)]);
    scene.place({ right: 40 * zoom, bottom: 16 * zoom, height: tall * zoom });
  }
  if (root.dataset.scene !== 'on') heroEl.style.webkitMaskImage = heroEl.style.maskImage = softMask(w, h, inset, Math.round(11 * s));
  if (alone !== narrow) {
    narrow = alone;
    figure(wanted);
  }
  seat();
}

/** 글자가 실제로 찬 네모 (무대 기준). 칸은 넓어도 글자는 한쪽에만 있음 */
const range = document.createRange();
function wordsIn(el) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let box = null;
  while (walk.nextNode()) {
    range.selectNode(walk.currentNode);
    const r = range.getBoundingClientRect();
    if (!r.width) continue;
    box = box ? [Math.min(box[0], r.left), Math.min(box[1], r.top), Math.max(box[2], r.right), Math.max(box[3], r.bottom)] : [r.left, r.top, r.right, r.bottom];
  }
  return box && box.map((v) => v - MARGIN);
}
/** 본문 자리를 하늘에 알림. 글자 뒤를 가라앉힐 곳, 그리고 제목 줄과 앱 이름 사이 빈 하늘에 별자리 자리 */
export function seat() {
  /* 새 소식은 플레이 바 아래에 머리글과 두 줄 (120) 이 들어갈 때만 */
  mainEl.toggleAttribute('data-low', mainEl.offsetHeight - headEl.offsetHeight - 18 - $('acts').offsetHeight < 120);
  if (!scene) return;
  const [W, H] = [stageEl.offsetWidth || 1, stageEl.offsetHeight || 1];
  /* 머리글이 길면 칸 위로 자람 */
  const top = mainEl.offsetTop + Math.min(0, headEl.offsetTop);
  scene.room((sideEl.offsetLeft + sideEl.offsetWidth) / W, (mainEl.offsetLeft + mainEl.offsetWidth) / W, top / H, [headEl, $('list'), $('bar'), $('dlBtn'), sayEl].map(wordsIn).filter(Boolean));
  const room = top - TOP;
  const size = Math.min(264, room * 0.8, mainEl.offsetWidth * 0.8);
  const x = mainEl.offsetLeft + Math.min(mainEl.offsetWidth, 660) / 2;
  const y = TOP + room * 0.48;
  const fits = size > 110;
  scene.emblemAt(x * zoom, y * zoom, fits ? size * zoom : 0);
  starEl.hidden = !fits || !starEl.textContent;
  Object.assign(starEl.style, { left: x + 'px', top: y + 'px', width: size + 'px', height: size + 'px' });
}

/** 목록 접기. 좁은 창에서는 이 값과 상관없이 접힘 */
export function rail(on) {
  slim = on;
  fit();
}

/* ---------- 하늘 ---------- */

/** 하늘과 글자색을 지금 시각에 맞춤. next 는 hours.js SKIES */
export function sky(next = mode, first = false) {
  if (!next) return;
  mode = next;
  const now = new Date();
  const s = skyAt(mode, now, dark.matches);
  root.dataset.ink = s.ink;
  root.dataset.sky = s.name;
  heroEl.style.backgroundImage = 'url(' + SKY[s.name] + ')';
  const hour = now.getHours();
  if (scene) scene.weather(s, { now: first, snow: snowy(now), late: hour >= 1 && hour < 5 ? 1 : hour === 0 || hour === 5 ? 0.5 : 0 });
}
window.setInterval(() => sky(), 60 * 1000);
dark.addEventListener('change', () => sky());

/* ---------- 캐릭터 ---------- */

let wanted = null;
let figureTurn = 0;
function stand(on) {
  mascotEl.hidden = hitEl.hidden = !on;
  root.dataset.figure = on ? 'on' : 'none';
}
stand(false);
/** from: { key, image, rig, who, side }. image 가 아직 없으면 자리만 비워 둠. null 이면 아무도 안 섬 */
export function figure(from) {
  wanted = from;
  const turn = ++figureTurn;
  const who = narrow ? null : from;
  stand(!!who);
  if (!who || !who.image) {
    mascotEl.hidden = hitEl.hidden = true;
    if (scene) void scene.cast(null);
    return;
  }
  mascotEl.src = who.image;
  if (scene) void scene.cast(who).catch(() => turn === figureTurn && stand(false));
}
mascotEl.addEventListener('error', () => stand(false));

/* ---------- 대사 ---------- */

let sayTimer = 0;
/** 대사 한 줄. 움직임을 켠 화면에서는 한 글자씩 나오고 그동안 입이 움직임 */
export function say(name = '', line = '', slow = true) {
  window.clearTimeout(sayTimer);
  sayEl.hidden = !line;
  if (!line) return;
  const [who, on, off] = ['b', 'span', 'span'].map((t) => document.createElement(t));
  who.textContent = name;
  off.className = 'yet';
  sayEl.replaceChildren(who, on, off);
  off.textContent = line;
  seat();
  const chars = [...line];
  /* 글자마다 나올 때 (밀리초). 문장 부호 뒤는 숨을 쉼. 화면이 바빠 늦어도 시각대로 따라잡음 */
  let end = 0;
  const due = chars.map((_, i) => (end += /[.,?!]/.test(chars[i - 1] || '') ? 190 : 38));
  const from = performance.now();
  const step = () => {
    const now = slow && moves() ? performance.now() - from : end;
    const n = due.filter((t) => t <= now).length;
    on.textContent = chars.slice(0, n).join('');
    off.textContent = chars.slice(n).join('');
    if (n < chars.length) sayTimer = window.setTimeout(step, due[n] - now);
  };
  step();
  if (slow && moves() && scene) scene.speak(end / 1000);
}

/* ---------- 마우스와 창 ---------- */

window.addEventListener('pointermove', (e) => scene && scene.point(e.clientX - MARGIN, e.clientY - MARGIN));
root.addEventListener('pointerleave', () => scene && scene.point(null));
window.addEventListener('pointerdown', () => scene && scene.pluck());
window.addEventListener('keydown', () => scene && scene.touch());

let shown = true;
let gaming = false;
/** 창이 안 보이면 멈추고, 다른 창을 보는 동안은 천천히. 게임을 켜고 다른 창을 보면 게임에 양보해 그 장면에서 멈춤 */
export function awake(next = {}) {
  if ('shown' in next) shown = next.shown;
  if ('gaming' in next) gaming = next.gaming;
  const away = !document.hasFocus();
  if (scene) scene.run(!shown || document.hidden ? 'off' : gaming && away ? 'hold' : 'on', away);
}
/* 오래 숨어 있던 창은 하늘부터 지금 시각으로 */
window.addEventListener('focus', () => {
  awake({ shown: true });
  sky();
});
window.addEventListener('blur', () => awake());
document.addEventListener('visibilitychange', () => {
  awake();
  if (!document.hidden) sky();
});

/** 화면 움직임. 시스템의 움직임 줄이기가 켜져 있으면 늘 끔 */
export function motion(on = moving) {
  moving = on;
  root.dataset.motion = moves() ? 'on' : 'off';
  if (scene) scene.motion(moves());
}
still.addEventListener('change', () => motion());

/** 앱 차례 i 의 하늘 자리로 고개를 돌림 */
export const turn = (i) => scene && scene.turn(i);
/** 앱 별자리. mask 는 로고 주소 (없으면 안 뜸), hours 는 쓴 시간 */
export const emblem = (mask, hours) => (scene ? scene.emblem(mask, hours).catch(() => {}) : Promise.resolve());
/** 별자리의 별 수. 아직 안 떴거나 무대가 없으면 0 */
export const stars = () => (scene ? scene.stars : 0);
/** 별자리에 마우스를 올렸을 때 나올 글 */
export function star(text) {
  if (starEl.textContent === text) return;
  const span = document.createElement('span');
  span.textContent = text;
  starEl.replaceChildren(...(text ? [span] : []));
  seat();
}
/** 창을 띄우면 뒤를 가라앉힘. '' 평소, 'dim' 창, 'calm' 설정 */
export function shade(kind) {
  root.dataset.shade = kind;
  if (scene) scene.shade(kind);
}
/** 캐릭터의 몸짓. nod, shake, smile, start */
export const react = (name, v) => scene && scene.react(name, v);
/** 화면의 한 곳을 잠깐 봄 */
export function glance(el, sec = 1.4) {
  if (!scene || !el) return;
  const r = el.getBoundingClientRect();
  scene.glance(r.left + r.width / 2 - MARGIN, r.top + r.height / 2 - MARGIN, sec);
}

window.addEventListener('resize', fit);
new ResizeObserver(seat).observe(mainEl);
void document.fonts.ready.then(seat);
if (scene) {
  /* 하늘이 다 그려진 뒤에 그림 한 장짜리 배경을 치움. 켤 때 빈 창이 비치지 않게. 그래픽 장치를 잃으면 다시 그림으로 */
  scene.tell = (on) => {
    if (on) root.dataset.scene = 'on';
    else {
      delete root.dataset.scene;
      fit();
    }
  };
}
