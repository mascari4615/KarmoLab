// KarmoMaid 의 마법을 소개 장에서 그대로 돌림. 엔진, 액자, 마법은 packages/karmo-maid/assets 사본 (scripts/build.mjs 가 옮김)
const SPELLS = [['cat', '고양이'], ['snow', '눈'], ['ghost', '유령'], ['owl', '부엉이'], ['plane', '종이비행기']];
const desk = document.querySelector('.desk');
const pick = document.querySelector('.pick');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let frame = null;
let turn = 0;

/** 마법이 보는 세상. 창은 바탕화면에 놓인 그림 둘 */
function world() {
  const box = desk.getBoundingClientRect();
  const windows = [...desk.querySelectorAll('img')].reverse().map((el, id) => {
    const r = el.getBoundingClientRect();
    return { id, l: r.left - box.left, r: r.right - box.left, t: r.top - box.top, b: Math.min(r.bottom - box.top, box.height) };
  });
  const [front, back] = windows;
  const ledges = [
    { id: front.id, l: front.l, r: front.r, y: front.t, base: front.l, window: true },
    { id: back.id, l: back.l, r: back.r, y: back.t, base: back.l, window: true },
    { id: 'floor', l: 0, r: box.width, y: box.height - 1, base: 0, window: false },
  ];
  const now = new Date();
  return {
    w: box.width, h: box.height, floor: box.height - 1, windows, ledges, mouse: { x: -200, y: -200 },
    hour: now.getHours(), minute: now.getMinutes(), second: now.getSeconds(), month: now.getMonth() + 1, day: now.getDate(), weekday: now.getDay(),
    yon: { x: -400, y: 100, w: 100, h: 200, handX: -350, handY: 150 },
  };
}

const text = (path) => fetch(path).then((r) => { if (!r.ok) throw new Error(path); return r.text(); });
const post = (message) => frame?.contentWindow?.postMessage(message, '*');

async function cast(id) {
  const mine = ++turn;
  for (const b of pick.children) b.setAttribute('aria-pressed', String(b.dataset.id === id));
  const [runtime, code] = await Promise.all([text('/magic/runtime.js'), text(`/magic/${id}.js`)]);
  if (mine !== turn) return;
  frame?.remove();
  const el = Object.assign(document.createElement('iframe'), { src: '/magic/frame.html', title: '마법', tabIndex: -1 });
  el.setAttribute('sandbox', 'allow-scripts');
  frame = el;
  const hear = ({ data, source }) => {
    if (source !== el.contentWindow) return;
    if (data.kind === 'ready') {
      post({ kind: 'open', runtime, code });
      post({ kind: 'cast', world: world(), dpr: Math.min(devicePixelRatio || 1, 2) });
    } else if (data.kind === 'done') setTimeout(() => mine === turn && cast(id), 800);
    if (!el.isConnected) removeEventListener('message', hear);
  };
  addEventListener('message', hear);
  desk.append(el);
}

/* 집어서 던지기 */
let held = null;
const at = (e) => { const r = desk.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() }; };
desk.addEventListener('pointerdown', (e) => { held = [at(e)]; post({ kind: 'grab', x: held[0].x, y: held[0].y }); });
addEventListener('pointermove', (e) => { if (!held) return; const p = at(e); held = [...held.slice(-4), p]; post({ kind: 'drag', x: p.x, y: p.y }); });
for (const name of ['pointerup', 'pointercancel']) addEventListener(name, () => {
  if (!held) return;
  const a = held[0]; const b = held.at(-1); const s = Math.max((b.t - a.t) / 1000, 0.016);
  post({ kind: 'drop', x: b.x, y: b.y, vx: (b.x - a.x) / s, vy: (b.y - a.y) / s });
  held = null;
});

if (still) {
  pick.remove();
} else {
  for (const [id, name] of SPELLS) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'k-tab k-in', textContent: name });
    b.dataset.id = id;
    b.addEventListener('click', () => cast(id));
    pick.append(b);
  }
  addEventListener('load', () => cast(SPELLS[0][0]));
  let later;
  addEventListener('resize', () => { clearTimeout(later); later = setTimeout(() => post({ kind: 'world', world: world() }), 150); });
}
