/** 분식집. 쟁반에 깐 주문서에 음식 모양이 그려져 있고, 그 자리를 채우면 나감. 뒤에 철판, 어묵 통, 튀김 채반, 그 뒤에 앞치마 두른 사람 */
import { T, pix, mat, mesh, mix } from '../kit.mjs';
import { paint, fade, stack, grid, around, skinOf, plain, HEAD } from '../who.mjs';
import { Folk } from '../skin.mjs';
import { BTN } from '../../ui.mjs';
const [INK, KO, PI] = ['#3a2c44', "'Gothic A1', sans-serif", Math.PI];
const TY = 0.36; // 솥이 놓인 단의 높이
const cl = (x) => Math.max(0, Math.min(1, x)), out = (k) => 1 - (1 - cl(k)) ** 3, lerp = (a, b, k) => a + (b - a) * k;
const say = (g, s, x, y, px, col, al = 'center') => { g.font = `900 ${px}px ${KO}`; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y); };
const blob = (g, col, x, y, r, q = r, a = 0) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, r, q, a, 0, 7); g.fill(); };
const pen = (g, col, w, pts) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.stroke(); };
let sd = 11; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
/** 버튼과 같은 표시. 동그라미, 네모, 세모 */
const mark = (g, b, x, y, r, col) => { g.fillStyle = col; g.beginPath(); if (b === 0) g.arc(x, y, r, 0, 7); else if (b === 1) g.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8); else { g.moveTo(x, y - r); g.lineTo(x + r * 1.1, y + r * 0.85); g.lineTo(x - r * 1.1, y + r * 0.85); } g.fill(); };

/** 모서리가 둥근 네모 고리를 쌓음. rings: [높이, 가로, 앞뒤, 모서리]. 순서는 who.mjs 의 stack 과 같음 */
const tub = (rings, c = 4) => {
  const D = []; for (const [a, x, z] of [[-PI, -1, -1], [-PI / 2, -1, 1], [0, 1, 1], [PI / 2, 1, -1]]) for (let i = 0; i <= c; i += 1) { const q = a + (i / c) * PI / 2; D.push([x, z, Math.sin(q), Math.cos(q)]); } D.push(D[0]);
  const [, W, H, Q] = rings.reduce((a, b) => (b[1] > a[1] ? b : a)), L = [0]; D.forEach(([x, z, u, v], i) => { if (i) { const [x0, z0, u0, v0] = D[i - 1]; L.push(L[i - 1] + Math.hypot((x - x0) * (W - Q) + (u - u0) * Q, (z - z0) * (H - Q) + (v - v0) * Q)); } }); // 둘레를 따라 고르게
  return grid(D.length - 1, rings.length - 1, (i, j) => { const [y, w, d, r] = rings[j], [x, z, u, v] = D[i]; return [x * (w - r) + u * r, y, z * (d - r) + v * r, L[i] / L.at(-1), 1 - j / (rings.length - 1)]; });
};

// ------------------------------------------------------------ 음식. 고리 하나로 입체와 주문서의 그림자를 같이 만듦
const FOLD = [[0.215, 0.05], [0.19, 0.122], [0.095, 0.128], [0.07, 0.084], [0.045, 0.13], [-0.05, 0.13], [-0.075, 0.084], [-0.1, 0.128], [-0.195, 0.122], [-0.22, 0.05]];
const RING = [
  [[0.24, 0.02, 0.02], [0.225, 0.075, 0.07], [0.18, 0.112, 0.1], [0.08, 0.124, 0.11, 0.01], [-0.08, 0.124, 0.11, 0.01], [-0.18, 0.112, 0.1], [-0.225, 0.075, 0.07], [-0.24, 0.02, 0.02]],
  FOLD.map(([y, r], i) => [y, r, 0.078, i > 3 && i < 6 ? 0.014 : -0.006]),
  [[0.14, 0.03, 0.03], [0.1, 0.06, 0.06], [0.06, 0.066, 0.07, 0.012], [0.01, 0.094, 0.09, -0.008], [-0.05, 0.088, 0.09, 0.012], [-0.11, 0.112, 0.095, -0.008], [-0.17, 0.098, 0.09, 0.008], [-0.23, 0.08, 0.07, -0.004], [-0.265, 0.02, 0.02]],
];
const EXTRA = [[], [[[0.31, 0.016, 0.016], [-0.3, 0.016, 0.016]]], [[[0.225, 0.001, 0.02], [0.3, 0.085, 0.012], [0.285, 0.12, 0.016], [0.19, 0.06, 0.028], [0.11, 0.032, 0.03]]]]; // 꼬치, 새우 꼬리
const TURN = [PI / 2 - 0.22, PI / 2 + 0.18, -PI / 2 + 0.24];
const ART = [
  () => paint(64, 32, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#ee5a35'], [0.5, '#e0402c'], [1, '#c22b25']]); g.fillRect(0, 0, w, h); g.globalAlpha = 0.5; for (let i = 0; i < 9; i += 1) blob(g, '#a81f22', R() * w, R() * h, 4, 1.6, R()); g.globalAlpha = 0.9; for (const x of [25, 57]) { pen(g, '#ffc7a4', 2.1, [[x, 7], [x - 0.6, 17]]); blob(g, '#ffd9bd', x - 0.6, 21, 1); } g.globalAlpha = 1; for (let i = 0; i < 7; i += 1) blob(g, '#fbe7b4', 5 + ((i * 23) % 56), 5 + ((i * 11) % 22), 1.1, 0.7, i); for (const [x, y] of [[37, 9], [14, 20], [40, 24]]) { g.fillStyle = '#6da04f'; g.fillRect(x, y, 3.4, 1.8); } }),
  () => paint(64, 32, (g, w, h) => { g.fillStyle = '#eec584'; g.fillRect(0, 0, w, h); for (let i = 0; i < 3; i += 1) { const y = 2.4 + i * 10.4; g.fillStyle = '#d99c55'; g.fillRect(0, y, w, 5.6); g.fillStyle = '#c17d3c'; g.fillRect(0, y + 1.4, w, 2.2); g.fillStyle = '#fae0ab'; g.fillRect(0, y + 6.4, w, 1.8); } for (let i = 0; i < 16; i += 1) blob(g, i % 3 ? '#b9763a' : '#fff0cc', R() * w, R() * h, 1.5, 0.8); }),
  () => paint(64, 32, (g, w, h) => { g.fillStyle = '#f0b045'; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i += 1) blob(g, ['#d98c2b', '#ffd777', '#c8761f', '#ffe7a3', '#f6bf55'][i % 5], R() * w, R() * h, 1.1 + R() * 1.7, 0.9 + R(), R() * 3); for (let i = 0; i < 6; i += 1) blob(g, '#a85a18', R() * w, R() * h, 1.2, 0.8); }),
];
const EXART = [null, () => plain('#d9b980'), () => paint(32, 16, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#c93f2c'], [0.5, '#ee6a44'], [1, '#f39a5c']]); g.fillRect(0, 0, w, h); for (let x = 1; x < w; x += 4) pen(g, '#a93224', 0.8, [[x, 0], [x, 9]]); })];
const HINT = [[[-0.05, -0.12, -0.075, 0, -0.05, 0.1]], [[-0.08, -0.07, 0, -0.045, 0.08, -0.07], [-0.08, 0.075, 0, 0.1, 0.08, 0.075]], [[-0.05, -0.02, -0.04, -0.045, -0.02, -0.03], [0.03, 0.03, 0.045, 0.01, 0.06, 0.03], [-0.06, 0.1, -0.045, 0.075, -0.025, 0.095], [0.02, 0.15, 0.035, 0.125, 0.055, 0.145], [0.0, 0.225, 0.01, 0.2, 0.03, 0.215]]]; // 그림자 속 결
const CRUST = [-1, 1].flatMap((k) => Array.from({ length: 6 }, (_, i) => { const y = -0.09 + i * 0.062 + (k > 0 ? 0.024 : 0), r = 0.036 + ((i * 3 + k) % 3) * 0.006; return [k * (0.062 + Math.sin((i + 0.6) / 6.4 * PI) * 0.034), y, r]; })).concat([[0, 0.262, 0.042], [0.045, 0.245, 0.036], [-0.045, 0.24, 0.036]]);
/** 주문서 위 음식 그림자. 그림의 한 점은 0.0104 */
const U = 96;
const shade = (g, b, x, y, k, fill, line, lw) => {
  g.save(); g.translate(x, y); g.rotate(-TURN[b]); g.scale(k * U, k * U); g.fillStyle = fill; g.strokeStyle = line; g.lineWidth = (lw * 2) / (k * U); g.lineJoin = 'round';
  const path = (r) => { const p = [...r.map(([h, a, , c = 0]) => [c + a, -h]), ...[...r].reverse().map(([h, a, , c = 0]) => [c - a, -h])], n = p.length; g.beginPath(); p.forEach(([x0, y0], i) => { const [x1, y1] = p[(i + 1) % n], [x2, y2] = p[(i + 2) % n]; if (!i) g.moveTo((x0 + x1) / 2, (y0 + y1) / 2); g.quadraticCurveTo(x1, y1, (x1 + x2) / 2, (y1 + y2) / 2); }); g.closePath(); };
  const crust = (d) => { if (b === 2) for (const [x0, y0, r] of CRUST) { g.beginPath(); g.arc(x0, y0, r + d, 0, 7); g.fill(); } }; // 튀김옷은 둘레가 울퉁불퉁
  for (const r of [...EXTRA[b], RING[b]]) { path(r); g.stroke(); } g.fillStyle = line; crust(g.lineWidth / 2); g.fillStyle = b === 2 ? mix(fill, line, 0.4) : fill; for (const r of EXTRA[b]) { path(r); g.fill(); } g.fillStyle = fill; path(RING[b]); g.fill(); crust(0);
  g.globalAlpha = 0.5; g.lineWidth = 0.022; for (const q of HINT[b]) { g.beginPath(); g.moveTo(q[0], q[1]); g.quadraticCurveTo(...q.slice(2)); g.stroke(); }
  g.restore();
};

// ------------------------------------------------------------ 주문서. 세로 세 칸이 버튼 셋
const CW = 1.08, CH = 0.99, HH = 0.25; // 칸 너비, 높이, 머리
const SPOT = [[], [[0, 0, 1.5]], [[-0.12, 0.18, 1.24], [0.12, -0.18, 1.24]], [[-0.262, 0.178, 1], [0.262, 0.178, 1], [0, -0.178, 1]], [[-0.262, 0.178, 1], [0.262, 0.178, 1], [-0.262, -0.178, 1], [0.262, -0.178, 1]]]; // 개수마다 놓는 자리
const BIG = [1, 0.95, 0.96]; // 음식마다 크기 맞춤
const BY = -HH / 2; // 칸 가운데에서 본 음식 자리 가운데
const slip = (b, n, done) => paint(104, 95, (g, w, h) => {
  const c = BTN[b], hh = HH * U;
  g.fillStyle = !n ? '#c9c0b8' : done ? mix(c, '#ffffff', 0.5) : '#fffdf4'; g.fillRect(0, 0, w, h);
  if (!n) { g.globalAlpha = 0.6; for (let i = 0; i < 11; i += 1) pen(g, '#aea39e', 3, [[i * 18 - 70, h + 2], [i * 18 - 6 + (i % 3), hh - 2]]); g.globalAlpha = 1; }
  if (n && !done) { g.globalAlpha = 0.5; for (let y = hh + 12; y < h; y += 12) pen(g, '#e6d8c6', 0.8, [[0, y], [w, y]]); g.globalAlpha = 1; }
  for (const [x, y, k] of SPOT[n]) shade(g, b, w / 2 + x * U, h / 2 - (BY + y) * U, k * BIG[b], done ? mix(c, '#ffffff', 0.25) : mix(c, '#ffffff', 0.72), done ? mix(c, INK, 0.25) : c, 2.6);
  g.fillStyle = n ? c : '#9b9097'; g.fillRect(0, 0, w, hh); g.fillStyle = n ? mix(c, INK, 0.3) : '#857a84'; g.fillRect(0, hh - 2, w, 2);
  mark(g, b, 17, hh / 2 - 0.4, 7.4, '#ffffff'); if (!n) say(g, '안 시킴', 62, hh / 2 + 0.6, 17, '#e4dcdc');
  g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
}, 2);
const digit = (n) => paint(64, 28, (g, w, h) => { if (n) { say(g, `${n}`, 24, h / 2 + 2, 24, '#ffffff'); say(g, '개', 43, h / 2 + 2.6, 16, '#ffffff'); } else { g.lineCap = 'round'; pen(g, '#ffffff', 6, [[20, 14], [29, 22], [45, 6]]); } });

class Snack {
  constructor() {
    const s = this.s = new T.Scene(); s.background = new T.Color('#3d3c6e');
    s.add(new T.HemisphereLight('#fff0e0', '#c79ab8', 1.9)); const sun = new T.DirectionalLight('#ffe0b4', 2.3); sun.position.set(-3.5, 8, 6); sun.castShadow = true; sun.shadow.mapSize.setScalar(1024); Object.assign(sun.shadow.camera, { left: -4.2, right: 4.2, top: 4.2, bottom: -4.2, near: 0.1, far: 30 }); sun.shadow.bias = -0.003; sun.shadow.normalBias = 0.02; s.add(sun);
    const put = (geo, m, pos, rot, to = s) => { const x = mesh(geo, m, pos); if (rot) x.rotation.set(...rot); to.add(x); return x; };
    this.meat = ART.map((f) => skinOf(f())); this.bits = EXART.map((f) => f && skinOf(f()));
    this.body = RING.map((r, b) => (b < 2 ? stack(r, 8) : grid(9, r.length - 1, (i, j) => { const [y, rx, rz, cx = 0] = r[j], a = (i / 9) * PI * 2 - PI, k = 1 + Math.sin((i % 9) * 2.3 + j * 2.1) * 0.17; return [cx + Math.sin(a) * rx * k, y, Math.cos(a) * rz * k, i / 9, 1 - j / (r.length - 1)]; }))); this.bit = EXTRA.map((r) => r.map((q) => stack(q, 4)));
    this.steel = mat(paint(64, 32, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#e6e8ee'], [0.5, '#c3c8d4'], [1, '#9aa1b4']]); g.fillRect(0, 0, w, h); g.globalAlpha = 0.4; for (let i = 0; i < 26; i += 1) pen(g, i % 2 ? '#ffffff' : '#8790a6', 0.6, [[R() * w, R() * h], [R() * w, R() * h]].map(([x, y], j, a) => [j ? a[0][0] + 9 : x, j ? a[0][1] : y])); g.globalAlpha = 1; }));
    this.place(put); this.pots(put); this.trays = [this.tray(put), this.tray(put)];
    this.wet = [['#ff8a5c', '#e2412c', '#b8231f'], ['#fff0c4', '#f0c070', '#c98f3c'], ['#ffe9a4', '#f2b548', '#b9701f']].map((c, b) => new T.MeshBasicMaterial({ map: paint(24, 16, (g, w, h) => { g.fillStyle = fade(g, h, c.map((x, i) => [i / 2, x])); g.fillRect(0, 0, w, h); if (b < 2) blob(g, '#ffffff', 12, 6, 2, 1.4); else for (let i = 0; i < 9; i += 1) blob(g, i % 2 ? '#c98327' : '#fff0ba', R() * w, R() * h, 2, 1.4); }) }));
    const drop = stack([[0.085, 0.004], [0.045, 0.032], [0, 0.052], [-0.04, 0.042], [-0.058, 0.004]].map(([y, r]) => [y, r, r]), 7), crumb = stack([[0.05, 0.02, 0.02, 0.01], [0.02, 0.05, 0.04], [-0.03, 0.04, 0.05, 0.012], [-0.05, 0.01, 0.01]], 5); this.drops = Array.from({ length: 16 }, () => { const x = new T.Mesh(drop, this.wet[0]); s.add(x); return x; }); this.spit = [drop, drop, crumb];
    this.people();
    this.cam = new T.PerspectiveCamera(32, 4 / 3, 0.1, 80);
    this.from = [0, 1, 2].map((b) => { const g = this.trays[0].g; this.seat(g, 0); g.updateMatrixWorld(true); return g.worldToLocal(new T.Vector3((b - 1) * 1.42, 0.95, -0.4)); }); // 쟁반에서 본 솥 자리
  }

  food(b) { const g = new T.Group(), m = new T.Mesh(this.body[b], this.meat[b]); m.castShadow = true; g.add(m); for (const e of this.bit[b]) g.add(new T.Mesh(e, this.bits[b])); return g; }

  /** 해 질 녘 동네와 주황 천막 */
  place(put) {
    const far = pix(640, 288, (g, d) => {
      g.fillStyle = fade(g, 288, [[0, '#33356a'], [0.4, '#4d4685'], [0.56, '#7a629f'], [0.63, '#b0809f'], [0.67, '#dda08f'], [0.7, '#f0bd92']]); g.fillRect(0, 0, 640, 288);
      for (const [x, y, w] of [[60, 150, 70], [420, 162, 90], [250, 171, 60], [560, 146, 54]]) for (let i = 0; i < 3; i += 1) d(x + i * 9, y + i * 2, i ? '#a98bb4' : '#8d74a6', w - i * 20, 1); // 구름
      for (let j = -9; j <= 9; j += 1) for (let i = -9; i <= 9; i += 1) if (i * i + j * j < 84 && (i - 5) ** 2 + (j + 3) ** 2 > 62) d(470 + i, 92 + j, '#ffe9b8');
      const row = (y0, col, lit, w0, h0, odds) => { for (let x = -4; x < 640;) { const w = w0 + Math.floor(R() * w0), h = h0 * (0.45 + R()), top = Math.round(y0 - h), on = mix(col, lit, 0.72), off = mix(col, '#2a2450', 0.16); d(x, top, col, w, 288); d(x, top, mix(col, '#f0a890', 0.3), w, 1); if (R() < 0.6) for (let k = 0; k < 7; k += 1) d(x - 1 + k * 2, top - 1 - k, mix(col, '#b0606a', 0.45 - k * 0.03), Math.max(1, w + 2 - k * 4), 1); else { d(x + 4, top - 7, mix(col, '#2a2450', 0.2), 8, 7); d(x + 4, top - 8, mix(col, '#f0a890', 0.4), 8, 1); d(x + w - 7, top - 9, off, 1, 9); } for (let yy = top + 5; yy < top + 70; yy += 11) for (let xx = x + 4; xx < x + w - 7; xx += 11) { const q = R() < odds; d(xx, yy, q ? on : off, 6, 6); if (q) d(xx + 3, yy, mix(col, lit, 0.4), 1, 6); } x += w + 1; } };
      row(196, '#9474a2', '#ffdcab', 20, 22, 0.25);
      d(150, 128, '#8b6a96', 14, 130); d(150, 128, '#b86a72', 14, 6); d(150, 138, '#b86a72', 14, 3); [...'목욕탕'].forEach((ch, i) => { g.font = `900 11px ${KO}`; g.textAlign = 'center'; g.fillStyle = '#f0d2c4'; g.fillText(ch, 157, 154 + i * 12); }); // 목욕탕 굴뚝
      row(214, '#6a578e', '#ffd894', 26, 22, 0.3);
      for (const x of [214, 508]) { d(x, 140, '#453c6c', 3, 150); d(x - 11, 148, '#453c6c', 25, 2); d(x - 8, 157, '#453c6c', 19, 2); } for (const y of [148, 157]) for (let x = 0; x < 640; x += 1) { const k = ((x - 214 + 588) % 294) / 294; d(x, y + Math.round(Math.sin(k * PI) * 11), '#5a4c7e'); }
    });
    const bg = new T.Mesh(new T.PlaneGeometry(34, 15.3), new T.MeshBasicMaterial({ map: far })); bg.position.set(0, 2.05, -9.5); this.s.add(bg);
    const floor = mat(pix(64, 64, (g, d) => { d(0, 0, '#8d7f98', 64, 64); for (let y = 0; y < 64; y += 16) for (let x = (y / 16) % 2 ? 0 : 8; x < 72; x += 16) { d(x - 8, y, '#75688a', 16, 1); d(x - 8, y, '#75688a', 1, 16); d(x - 7, y + 1, '#a093a8', 14, 1); } for (let i = 0; i < 40; i += 1) d(Math.floor(R() * 64), Math.floor(R() * 64), i % 2 ? '#7f7290' : '#9d90a6', 2, 1); })); floor.map.repeat.set(7, 5); put(new T.PlaneGeometry(26, 16), floor, [0, -1.9, -1.2], [-PI / 2, 0, 0]);
    // 천막 천. 이은 자리와 바느질, 물 자국
    const cloth = (w, h, fn) => paint(w, h, (g) => { g.fillStyle = fade(g, h, [[0, '#f09a4c'], [0.55, '#e5823a'], [1, '#cc672f']]); g.fillRect(0, 0, w, h); g.globalAlpha = 0.14; for (let i = 0; i < 9; i += 1) blob(g, '#8a3a24', R() * w, h * (0.5 + R() * 0.5), 9, 4); g.globalAlpha = 1; fn(g); }, 2);
    const seam = (g, x, h) => { pen(g, '#b9592a', 1, [[x, 0], [x, h]]); for (let y = 1; y < h; y += 4) pen(g, '#ffd2a0', 0.7, [[x + 2, y], [x + 2, y + 2]]); };
    const hem = (words) => mat(cloth(448, 56, (g) => {
      for (let x = 0; x < 448; x += 64) seam(g, x, 56); g.fillStyle = '#fbf0dc'; g.fillRect(0, 44, 448, 3);
      words.forEach(([w, x]) => { say(g, w, x + 1, 32.6, 21, '#a34a22'); say(g, w, x, 31.2, 21, '#fff6e2'); });
      g.globalCompositeOperation = 'destination-out'; for (let x = 0; x <= 448; x += 32) { g.beginPath(); g.moveTo(x - 9, 60); g.quadraticCurveTo(x - 2, 55, x, 49); g.quadraticCurveTo(x + 2, 55, x + 9, 60); g.fill(); } g.globalCompositeOperation = 'source-over';
    }), { alphaTest: 0.5 });
    const quiet = (x) => { x.castShadow = false; return x; };
    this.hem = quiet(put(new T.PlaneGeometry(7.4, 0.92), hem([['달빛', 132], ['분식', 314]]), [0, 2.36, -2.05])); quiet(put(new T.PlaneGeometry(7.4, 0.92), hem([]), [0, 3.3, 2.5]));
    const roof = mat(cloth(160, 64, (g) => { for (let x = 0; x < 160; x += 32) seam(g, x, 64); })); const rf = quiet(put(new T.PlaneGeometry(7.4, 4.7), roof, [0, 3.36, 0.2], [-PI / 2 + 0.14, 0, 0])); rf.receiveShadow = false;
    const skirt = mat(cloth(160, 40, (g) => { for (let x = 16; x < 160; x += 32) seam(g, x, 40); g.fillStyle = '#fbf0dc'; g.fillRect(0, 3, 160, 3); })); quiet(put(new T.PlaneGeometry(7, 2.7), skirt, [0, -0.62, -2.1]));
    for (const x of [-1, 1]) { // 걷어서 묶은 옆 천과 기둥
      const fold = grid(14, 6, (i, j) => { const k = i / 14, y = j / 6, tie = 1 - Math.exp(-(((y - 0.62) / 0.24) ** 2)) * 0.62; return [x * (3.32 - (1 - k) * 1.15 * tie), 2.7 - y * 2.9, -1.95 + Math.sin(k * 22) * 0.08 * (0.4 + tie), k, 1 - y]; }, 0.5);
      quiet(put(fold, skinOf(cloth(64, 64, (g) => { for (let i = 0; i < 9; i += 1) { g.globalAlpha = 0.25; pen(g, '#8a3a24', 3, [[i * 8 + 3, 0], [32 + (i * 8 - 29) * 0.5, 38], [i * 8 + 3, 64]]); } g.globalAlpha = 1; g.fillStyle = '#f7ecd6'; g.fillRect(0, 37, 64, 4); g.fillStyle = '#c9b48e'; g.fillRect(0, 40, 64, 1.4); }))));
      for (const z of [-2, 2.45]) put(stack([[3.5, 0.05, 0.05], [-1.9, 0.05, 0.05]], 8), this.steel, [x * 3.35, 0, z]);
    }
    // 알전구
    const wire = new T.LineBasicMaterial({ color: '#2c2440' }), sag = (x) => 2.02 + (x / 3.4) ** 2 * 0.5, W = []; for (let i = 0; i <= 16; i += 1) { const x = (i / 16 - 0.5) * 6.6; W.push(new T.Vector3(x, sag(x), -1.9)); } this.s.add(new T.Line(new T.BufferGeometry().setFromPoints(W), wire));
    const glow = new T.SpriteMaterial({ map: paint(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, 'rgba(255,226,150,.75)'); q.addColorStop(0.35, 'rgba(255,196,104,.26)'); q.addColorStop(1, 'rgba(255,180,90,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }, 2), transparent: true, depthWrite: false });
    const lamp = new T.MeshBasicMaterial({ map: paint(16, 16, (g) => { g.fillStyle = '#ffe9a6'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#fffbe6'; g.fillRect(0, 5, 16, 7); }) }), cap = skinOf(plain('#4a4256'));
    this.bulbs = [-2.3, -1.3, 1.3, 2.3].map((x) => { const g = new T.Group(); g.position.set(x, sag(x), -1.88); g.add(new T.Mesh(stack([[0.01, 0.035, 0.035], [-0.09, 0.045, 0.045]], 8), cap), new T.Mesh(stack([[-0.09, 0.045, 0.045], [-0.15, 0.085, 0.085], [-0.21, 0.095, 0.095], [-0.28, 0.06, 0.06], [-0.3, 0.004, 0.004]], 7), lamp)); const h = new T.Sprite(glow); h.position.y = -0.18; h.scale.setScalar(1.05); g.add(h); this.s.add(g); return g; });
    // 앞 판과 불 올린 단
    const top = mat(paint(128, 48, (g, w, h) => { g.fillStyle = '#c9ccd8'; g.fillRect(0, 0, w, h); g.globalAlpha = 0.5; for (let i = 0; i < 60; i += 1) { const x = R() * w, y = R() * h; pen(g, i % 2 ? '#e8eaf0' : '#a4a9bd', 0.7, [[x, y], [x + 6 + R() * 10, y + R() * 2 - 1]]); } g.globalAlpha = 0.5; for (const [x, y] of [[20, 30], [70, 40], [104, 26]]) blob(g, '#c9826a', x, y, 3, 1.4); g.globalAlpha = 1; }, 2));
    put(new T.BoxGeometry(6.3, 0.16, 2.1), top, [0, -0.36, 1.25]); put(new T.BoxGeometry(6.3, 0.09, 1.25), top, [0, 0.315, -0.45]);
    const knob = mat(paint(192, 24, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#a6abbd'], [1, '#8086a0']]); g.fillRect(0, 0, w, h); for (let x = 0; x <= w; x += 32) { pen(g, '#6b7088', 1, [[x, 0], [x, h]]); blob(g, '#4a4860', x + 16, 12, 6); pen(g, '#ffffff', 1.4, [[x + 16, 12], [x + 19, 8]]); } }, 2)); put(new T.BoxGeometry(6.2, 0.7, 1.1), knob, [0, -0.07, -0.46]);
    const front = mat(paint(224, 56, (g, w, h) => { g.fillStyle = '#b98a5e'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 14) { g.fillStyle = y % 28 ? '#c4966a' : '#b28257'; g.fillRect(0, y, w, 13); pen(g, '#7d5640', 1, [[0, y + 13.4], [w, y + 13.4]]); for (let i = 0; i < 5; i += 1) pen(g, '#a3744c', 0.8, [[R() * w, y + 3 + R() * 7], [R() * w, y + 3 + R() * 7]].map(([x, yy], j, a) => [j ? a[0][0] + 24 : x, j ? a[0][1] : yy])); } g.fillStyle = '#fbf3df'; g.fillRect(64, 8, 96, 36); g.strokeStyle = '#8a5a40'; g.lineWidth = 1.4; g.strokeRect(65.5, 9.5, 93, 33); say(g, '딱 맞게 드려요', 112, 27, 13, '#b9483a'); }, 2)); put(new T.PlaneGeometry(6.2, 1.5), front, [0, -1.16, 2.25]);
    this.things(put);
  }

  /** 자잘한 살림. 종이컵, 휴지, 주문서 꽂이 */
  things(put) {
    const cup = mat(paint(64, 24, (g, w, h) => { g.fillStyle = '#fbf8f2'; g.fillRect(0, 0, w, h); for (let i = 0; i < 8; i += 1) { blob(g, '#c98a5a', i * 8 + 4, 13, 2.4, 1.6); blob(g, '#e8b98c', i * 8 + 4, 12.4, 1.2, 0.8); } g.fillStyle = '#ddd4d0'; g.fillRect(0, 0, w, 2); }));
    const cg = stack([[0.24, 0.158, 0.158], [0.21, 0.145, 0.145], [0, 0.11, 0.11]], 9); for (let i = 0; i < 6; i += 1) put(cg, cup, [-2.34 + Math.sin(i * 9) * 0.014, 0.36 + i * 0.095, -0.66]); put(cg, cup, [-2.2, 0.36, -0.1]);
    const mus = mat(paint(48, 32, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#f4cf55'], [1, '#d9a733']]); g.fillRect(0, 0, w, h); g.fillStyle = '#fff8e4'; g.fillRect(14, 9, 20, 13); say(g, '간장', 24, 15.8, 9, '#5a3a2c'); })); put(stack([[0.52, 0.012, 0.012], [0.42, 0.03, 0.03], [0.36, 0.05, 0.05], [0.32, 0.1, 0.1], [0, 0.11, 0.11]], 9), mus, [2.24, 0.36, -0.86]);
    const wood = mat(plain('#a8764c')), nail = new T.MeshBasicMaterial({ color: '#7a7f95' }); this.spike = new T.Group(); this.spike.position.set(2.3, 0.36, -0.18); this.s.add(this.spike);
    put(stack([[0.07, 0.15, 0.13], [0, 0.17, 0.15]], 16, 5), wood, null, null, this.spike); this.spike.add(new T.Mesh(stack([[0.86, 0.002, 0.002], [0.82, 0.012, 0.012], [0.05, 0.012, 0.012]], 6), nail));
    const bill = [0, 1, 2].map((k) => mat(paint(32, 24, (g, w, h) => { g.fillStyle = ['#fffbee', '#fdf1dc', '#f6efe6'][k]; g.fillRect(0, 0, w, h); BTN.forEach((c, i) => { g.fillStyle = c; g.fillRect(2 + i * 9.6, 3, 8.6, 5); for (let y = 0; y < 2; y += 1) pen(g, '#b9a9a4', 1, [[3 + i * 9.6, 13 + y * 5], [9 + i * 9.6, 13 + y * 5]]); }); })));
    const card = grid(4, 1, (i, j) => { const u = i / 4 - 0.5; return [u * 0.44, Math.abs(u) ** 2 * 0.16, (j - 0.5) * 0.34, i / 4, 1 - j]; }); this.bills = Array.from({ length: 14 }, (_, i) => { const m = mesh(card, bill[i % 3], [0, 0.09 + i * 0.05, 0]); m.rotation.y = 0.5 + Math.sin(i * 7.3) * 0.5; m.rotation.z = Math.sin(i * 4.1) * 0.1; this.spike.add(m); return m; });
  }

  /** 철판, 어묵 통, 튀김 채반. 앞면에 버튼 색과 표시 */
  pots(put) {
    const flat = (geo, rx, y0, y1) => { const a = geo.attributes; for (let i = 0; i < a.uv.count; i += 1) a.uv.setXY(i, a.position.getX(i) / rx / 2 + 0.5, (a.position.getY(i) - y0) / (y1 - y0)); return geo; }; // 앞에서 곧게 비춘 그림
    const name = ['떡볶이', '어묵', '튀김'];
    const label = (b, fn) => mat(paint(176, 52, (g, w, h) => {
      const c = BTN[b]; g.fillStyle = fade(g, h, [[0, mix(c, '#ffffff', 0.16)], [0.35, c], [1, mix(c, INK, 0.26)]]); g.fillRect(0, 0, w, h); fn?.(g, w, h, c);
      const tw = name[b].length * 31, x = w / 2 + 13; say(g, name[b], x + 1.4, 28.6, 34, mix(c, INK, 0.55)); say(g, name[b], x, 26.8, 34, '#ffffff'); mark(g, b, x - tw / 2 - 17, 26.4, 10.4, '#ffffff');
    }, 2));
    const chip = (g, w, h) => { for (const [x, y, r] of [[10, h - 6, 5], [w - 16, h - 5, 7], [w - 10, 18, 3], [42, h - 1, 4], [5, 16, 2.6]]) { blob(g, '#f4ece4', x, y, r + 1.3, r * 0.7 + 1); blob(g, '#6a5a66', x, y, r, r * 0.6); blob(g, '#a8664a', x + 1, y + 0.4, r * 0.5, r * 0.3); } };
    const drip = (g, w) => { g.fillStyle = '#a3201f'; for (const [x, l] of [[13, 24], [28, 12], [122, 7], [w - 24, 28], [w - 15, 15]]) { g.beginPath(); g.roundRect(x, -4, 5.4, l + 4, 2.7); g.fill(); pen(g, '#e87458', 1, [[x + 1.6, 1], [x + 1.6, l - 5]]); } };
    const dark = mat(paint(16, 32, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#8f8794'], [0.4, '#5b5162'], [1, '#3a3040']]); g.fillRect(0, 0, w, h); }));
    this.pot = [0, 1, 2].map((b) => { const g = new T.Group(); g.position.set((b - 1) * 1.42, TY, -0.45); this.s.add(g); return g; });
    const pot = (b) => (geo, m, pos, rot) => put(geo, m, pos, rot, this.pot[b]);
    { // 네모난 떡볶이 철판
      const at = pot(0); at(flat(tub([[0.4, 0.66, 0.5, 0.17], [0, 0.6, 0.44, 0.14]]), 0.67, 0, 0.4), label(0, (g, w, h) => { chip(g, w, h); drip(g, w); })); at(tub([[0.2, 0.56, 0.4, 0.12], [0.44, 0.61, 0.45, 0.14], [0.465, 0.66, 0.5, 0.17], [0.44, 0.71, 0.55, 0.2], [0.39, 0.7, 0.54, 0.2], [0.38, 0.65, 0.5, 0.16]]), this.steel);
      for (const x of [-1, 1]) at(new T.TorusGeometry(0.09, 0.024, 4, 7, PI), this.steel, [x * 0.7, 0.36, 0], [0, PI / 2, x * -PI / 2]);
      const sauce = mat(paint(128, 96, (g, w, h) => { g.fillStyle = '#d23a22'; g.fillRect(0, 0, w, h); for (let i = 0; i < 16; i += 1) { g.globalAlpha = 0.5; blob(g, i % 2 ? '#ee6233' : '#b22a1e', R() * w, R() * h, 12, 5, R() * 3); } g.globalAlpha = 1; for (let i = 0; i < 24; i += 1) { g.save(); g.translate(6 + ((i * 41) % 118), 6 + ((i * 27) % 86)); g.rotate((i * 1.7) % 3); g.fillStyle = '#8f1d1a'; g.beginPath(); g.roundRect(-12, -4, 25, 11, 5); g.fill(); g.fillStyle = '#ea5433'; g.beginPath(); g.roundRect(-12, -5.6, 24, 10, 5); g.fill(); pen(g, '#ffc09a', 1.8, [[-7, -3], [4, -3]]); g.restore(); } for (let i = 0; i < 26; i += 1) { g.save(); g.translate(R() * w, R() * h); g.rotate(R() * 3); g.fillStyle = i % 3 ? '#6fae4e' : '#d6ecab'; g.fillRect(-3, -1.4, 6, 2.6); g.restore(); } }));
      at(new T.PlaneGeometry(1.18, 0.86), sauce, [0, 0.33, 0], [-PI / 2, 0, 0]);
      this.boil = [[-0.36, 0.12, 0.5], [0.1, 0.2, -0.6], [0.38, 0.02, 1.2], [-0.1, -0.12, 0.2], [-0.4, -0.22, -0.7], [0.3, -0.24, 0.1]].map(([x, z, r]) => { const f = at(this.body[0], this.meat[0], [x, 0.37, z], [PI / 2 - 0.1, 0, r]); f.scale.setScalar(0.86); return f; });
      const egg = skinOf(paint(32, 16, (g, w, h) => { g.fillStyle = '#fff6e6'; g.fillRect(0, 0, w, h); g.fillStyle = '#f5b13c'; g.fillRect(0, 0, w, 7.4); g.fillStyle = '#ffcf6a'; g.fillRect(0, 0, w, 3.4); })), eg = stack([[0.05, 0.001, 0.001], [0.05, 0.12, 0.1], [-0.03, 0.105, 0.09], [-0.07, 0.04, 0.03]], 10); this.eggs = [[0.42, 0.27, 0.3], [-0.16, 0.06, -0.2]].map(([x, z, r]) => at(eg, egg, [x, 0.38, z], [0.5, r, 0]));
    }
    { // 칸막이 있는 어묵 통
      const at = pot(1); at(flat(tub([[0.4, 0.64, 0.46, 0.07], [0, 0.62, 0.44, 0.06]], 3), 0.65, 0, 0.4), label(1, (g, w, h) => { chip(g, w, h); for (const x of [7, w - 7]) for (const y of [8, 30]) { blob(g, '#25589a', x, y + 0.8, 2.4); blob(g, '#cfe0f4', x, y, 2); } })); at(tub([[0.2, 0.57, 0.4, 0.04], [0.42, 0.58, 0.41, 0.04], [0.44, 0.66, 0.49, 0.08], [0.39, 0.67, 0.5, 0.08], [0.38, 0.63, 0.45, 0.06]], 3), this.steel);
      const soup = mat(paint(96, 64, (g, w, h) => { g.fillStyle = '#d9a75c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 26; i += 1) { g.globalAlpha = 0.5; blob(g, i % 2 ? '#edc57e' : '#bb853f', R() * w, R() * h, 7, 3); } g.globalAlpha = 0.8; for (let i = 0; i < 18; i += 1) { g.strokeStyle = '#fff0c4'; g.lineWidth = 0.9; g.beginPath(); g.arc(R() * w, R() * h, 1.6 + R() * 2.4, 0, 7); g.stroke(); } g.globalAlpha = 1; for (const [x, y] of [[48, 14], [74, 46]]) { blob(g, '#fbf3dc', x, y, 9, 6); blob(g, '#efe0b8', x, y + 0.6, 6, 3.8); } })); at(new T.PlaneGeometry(1.14, 0.8), soup, [0, 0.33, 0], [-PI / 2, 0, 0]); for (const x of [-0.19, 0.19]) at(new T.BoxGeometry(0.02, 0.1, 0.8), this.steel, [x, 0.36, 0]);
      this.dip = [[-0.42, 0.2, 0.55], [-0.32, -0.2, 0.3], [0.02, 0.12, -0.5], [0.35, 0.2, -0.45], [0.43, -0.18, -0.6]].map(([x, z, r]) => { const f = this.food(1); f.position.set(x, 0.37, z); f.rotation.set(-0.75, 0, r); f.scale.setScalar(0.95); this.pot[1].add(f); return f; });
    }
    { // 대나무 채반에 종이를 깔고 수북이. 앞에 초록 천
      const weave = mat(paint(128, 32, (g, w, h) => { g.fillStyle = '#d3a867'; g.fillRect(0, 0, w, h); for (let y = 0; y < 5; y += 1) for (let x = 0; x < 17; x += 1) { g.fillStyle = (x + y) % 2 ? '#e8c587' : '#bb8b4d'; g.beginPath(); g.roundRect(x * 8 + ((y % 2) * 4) - 4, y * 6.4 + 0.6, 7, 5, 1.6); g.fill(); pen(g, '#94683a', 0.6, [[x * 8 + ((y % 2) * 4) - 3, y * 6.4 + 5.4], [x * 8 + ((y % 2) * 4) + 2, y * 6.4 + 5.4]]); } }));
      const at = pot(2); at(stack([[0.39, 0.62, 0.46], [0.42, 0.68, 0.52], [0.38, 0.71, 0.55], [0.34, 0.68, 0.52], [0, 0.54, 0.42]], 26, 2.6), weave);
      const oil = mat(paint(48, 48, (g, w, h) => { g.fillStyle = '#fbf4e4'; g.fillRect(0, 0, w, h); g.globalAlpha = 0.6; for (let i = 0; i < 12; i += 1) blob(g, '#ecd29a', R() * w, R() * h, 4, 3); g.globalAlpha = 1; })); at(stack([[0.46, 0.65, 0.49], [0.3, 0.4, 0.3], [0.3, 0.001, 0.001]], 18, 2.6), oil);
      at(flat(grid(16, 3, (i, j) => { const a = (i / 16 - 0.5) * 2.3, y = 0.44 - (j / 3) * (0.42 + (i % 4 === 0 ? 0.02 : 0)), r = 1.05 - j * 0.03 + Math.sin(i * 1.3) * 0.008 * j, q = (Math.abs(Math.sin(a)) ** 2.6 + Math.abs(Math.cos(a)) ** 2.6) ** (-1 / 2.6); return [Math.sin(a) * q * 0.7 * r, y, Math.cos(a) * q * 0.54 * r, i / 16, 1 - j / 3]; }), 0.72, 0.01, 0.44), label(2, (g, w, h, c) => { for (let x = 0; x < w; x += 14) { g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(x, 0, 7, h); } g.fillStyle = mix(c, '#ffffff', 0.72); g.fillRect(0, h - 7, w, 2.2); for (let x = 2; x < w; x += 7) pen(g, '#ffffff', 1, [[x, h - 3], [x + 3.4, h - 3]]); }));
      this.pile = [[-0.36, 0.16, 0.4, 0], [0.0, 0.22, -0.3, 0], [0.36, 0.14, 0.7, 0], [-0.3, -0.14, -0.6, 0], [0.34, -0.16, -0.2, 0], [-0.14, 0.02, 0.1, 1], [0.18, 0.0, 2.7, 1]].map(([x, z, r, h]) => { const f = this.food(2); f.position.set(x, 0.43 + h * 0.13, z); f.rotation.set(PI / 2 - 0.3, 0, r + PI / 2); f.scale.setScalar(1.15); this.pot[2].add(f); return f; });
    }
    // 다 담으면 덮는 뚜껑. 튀김은 보자기
    const shiny = (c) => mat(paint(96, 32, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#f2f3f7'], [0.4, '#cfd3de'], [0.8, '#a7adc0'], [1, '#8b91a8']]); g.fillRect(0, 0, w, h); g.globalAlpha = 0.6; for (const x of [40, 47, 78]) { g.fillStyle = '#ffffff'; g.fillRect(x, 6, 3, 20); } g.globalAlpha = 1; g.fillStyle = c; g.fillRect(0, 24, w, 8); }));
    const knobs = BTN.map((c) => mat(plain(c))), knob = stack([[0.15, 0.001, 0.001], [0.15, 0.1, 0.07], [0.09, 0.13, 0.09], [0.04, 0.06, 0.045], [0, 0.07, 0.05]], 10);
    const ging = mat(paint(96, 48, (g, w, h) => { g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, w, h); g.globalAlpha = 0.5; g.fillStyle = BTN[2]; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 4, h); for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 4); g.globalAlpha = 1; for (let x = 1; x < w; x += 4) pen(g, BTN[2], 1, [[x, h - 2], [x + 2, h - 2]]); }));
    this.lid = [0, 1, 2].map((b) => {
      const g = new T.Group(); this.s.add(g); const at = (geo, m, y = 0) => put(geo, m, [0, y, 0], null, g);
      if (b === 0) { at(tub([[0.18, 0.001, 0.001, 0.001], [0.18, 0.24, 0.16, 0.14], [0.13, 0.52, 0.38, 0.2], [0.04, 0.69, 0.53, 0.21], [-0.03, 0.72, 0.56, 0.21]], 5), shiny(BTN[0])); at(knob, knobs[0], 0.17); }
      if (b === 1) { at(tub([[0.07, 0.001, 0.001, 0.001], [0.07, 0.6, 0.43, 0.06], [0.03, 0.68, 0.51, 0.09], [-0.05, 0.69, 0.52, 0.09]], 3), shiny(BTN[1])); at(knob, knobs[1], 0.06); }
      if (b === 2) { at(grid(24, 5, (i, j) => { const a = (i / 24) * PI * 2 - PI, k = j / 5, r = Math.sin(Math.min(1, k * 1.25) * PI / 2), y = 0.27 * Math.cos(Math.min(1, k * 1.25) * PI / 2) - Math.max(0, k - 0.79) * (0.6 + (i % 2 ? 0.3 : 0)); return [Math.sin(a) * 0.76 * r, y, Math.cos(a) * 0.6 * r, (i / 24) * 2, 1 - k]; }, 0.5), ging); at(knob, knobs[2], 0.23); }
      return g;
    });
    const wisp = new T.SpriteMaterial({ map: paint(32, 48, (g) => { g.lineCap = 'round'; for (const [w, a] of [[9, 0.12], [6, 0.18], [3, 0.3]]) { g.strokeStyle = `rgba(255,250,244,${a})`; g.lineWidth = w; g.beginPath(); for (let y = 5; y < 44; y += 1) g.lineTo(16 + Math.sin(y * 0.17) * 6 * (1 - y / 70), y); g.stroke(); } }), transparent: true, depthWrite: false });
    this.steam = [0, 1, 2].flatMap((b) => [0, 1, 2].map((k) => { const x = new T.Sprite(wisp.clone()); this.s.add(x); return [b, k, x]; }));
  }

  /** 누런 양은 쟁반 하나. 주문서 세 칸과 그 위의 음식 */
  tray(put) {
    const g = new T.Group(); this.s.add(g);
    this.gold ||= mat(paint(192, 32, (q, w, h) => { q.fillStyle = fade(q, h, [[0, '#f3d483'], [0.3, '#dcb055'], [0.62, '#c7963f'], [1, '#d8b05c']]); q.fillRect(0, 0, w, h); q.globalAlpha = 0.65; for (let x = 0; x < w; x += 12) { q.strokeStyle = '#a87830'; q.lineWidth = 0.9; q.beginPath(); q.arc(x + 6, 7, 2.6, 0, 7); q.stroke(); pen(q, '#fff0b8', 0.8, [[x + 1, 9], [x + 3, 5]]); } q.globalAlpha = 0.5; for (let i = 0; i < 12; i += 1) pen(q, '#8f6a34', 0.7, [[i * 16, 20], [i * 16 + 7, 20 + (i % 3)]]); q.globalAlpha = 1; })); this.gold.map.repeat.set(3, 1);
    this.dish ||= tub([[0.01, 1.7, 0.54, 0.1], [0.1, 1.75, 0.585, 0.15], [0.12, 1.78, 0.612, 0.17], [0.08, 1.8, 0.63, 0.19], [-0.03, 1.69, 0.53, 0.1]], 6);
    this.under ||= mat(paint(192, 64, (q, w, h) => { q.fillStyle = '#d3a44c'; q.fillRect(0, 0, w, h); q.globalAlpha = 0.6; q.strokeStyle = '#a97c33'; for (const k of [4, 8]) { q.lineWidth = 1.4; q.strokeRect(k, k, w - k * 2, h - k * 2); } for (let i = 0; i < 40; i += 1) { const x = R() * w, y = R() * h; pen(q, i % 2 ? '#f0cf84' : '#a97c33', 0.8, [[x, y], [x + 8, y + 2]]); } for (let a = 0; a < 8; a += 1) blob(q, '#b98a3c', w / 2 + Math.cos(a * 0.785) * 12, h / 2 + Math.sin(a * 0.785) * 12, 6, 3.4, a * 0.785); q.globalAlpha = 1; })); this.flat ||= new T.PlaneGeometry(3.36, 1.04);
    const o = { g }; put(this.dish, this.gold, null, [PI / 2, 0, 0], g); put(this.flat, this.under, [0, 0, -0.03], [0, PI, 0], g);
    this.base ||= mat(paint(336, 104, (q, w, h) => { q.fillStyle = '#fff6e2'; q.fillRect(0, 0, w, h); for (let x = 6; x < w; x += 11) blob(q, '#d8b47c', x, 1.4, 1.8); q.globalAlpha = 0.35; blob(q, '#e9a850', 326, 96, 13, 8); blob(q, '#e9a850', 6, 60, 6, 9); q.globalAlpha = 1; }));
    this.slips ||= [0, 1, 2].map((b) => [0, 1, 2, 3, 4].map((n) => [slip(b, n, false), n ? slip(b, n, true) : null])); this.digits ||= [0, 1, 2, 3, 4].map(digit);
    put(new T.PlaneGeometry(3.38, 1.07), this.base, [0, 0, 0.035], null, g);
    const pg = this.pg ||= new T.PlaneGeometry(CW, CH), dg = this.dg ||= new T.PlaneGeometry(0.64, 0.28); this.at ||= (b) => [(b - 1) * (CW + 0.035), -0.015];
    o.col = [0, 1, 2].map((b) => put(pg, mat(this.slips[b][1][0]), [...this.at(b), 0.045], null, g)); o.num = [0, 1, 2].map((b) => { const m = new T.Mesh(dg, new T.MeshBasicMaterial({ map: this.digits[1], transparent: true })); m.position.set(this.at(b)[0] + 0.12, this.at(b)[1] + CH / 2 - HH / 2, 0.055); g.add(m); return m; });
    o.top = new T.Group(); g.add(o.top); o.food = [0, 1, 2].map((b) => [0, 1, 2, 3].map(() => { const f = this.food(b); o.top.add(f); return f; }));
    return o;
  }

  seat(g, dy) { g.position.set(0, 0.135 + dy, 1.3); g.rotation.set(-0.8, 0, 0); g.scale.setScalar(1); }

  /** 쟁반 하나를 주문 o, 담은 수 n 의 모습으로. last 는 막 날아가는 음식의 [버튼, 지난 때] */
  fill(tr, o, n, last, t) {
    for (let b = 0; b < 3; b += 1) {
      const done = o[b] > 0 && n[b] >= o[b], left = o[b] - n[b], fresh = last && last[0] === b ? last[1] : 9;
      tr.col[b].material.map = this.slips[b][o[b]][done ? 1 : 0];
      const m = tr.num[b]; m.visible = o[b] > 0; m.material.map = this.digits[Math.max(0, left)]; m.scale.setScalar(1 + Math.max(0, 0.16 - fresh) * 2.2 + (left > 0 ? Math.max(0, Math.sin(t * 6)) * 0.07 : 0));
      tr.food[b].forEach((f, k) => {
        f.visible = k < n[b] && k < o[b]; if (!f.visible) return;
        const [x, y, z0] = SPOT[o[b]][k], z = z0 * BIG[b], [cx, cy] = this.at(b), age = k === n[b] - 1 ? fresh : 9, a = cl(0.22 + age / 0.15), land = age - 0.117, A = this.from[b], tx = cx + x, ty = cy + BY + y;
        const sq = land > 0 && land < 0.16 ? Math.sin((land / 0.16) * PI) * 0.26 : 0;
        f.position.set(lerp(A.x, tx, a), lerp(A.y, ty, a), lerp(A.z, 0.1, a) + Math.sin(a * PI) * 0.4); f.rotation.set((1 - a) * 5, 0, TURN[b] + (1 - a) * 3); f.scale.set(z * (1.06 + sq), z * (1.06 + sq), z * (1 - sq * 1.5)); f.scale.multiplyScalar(1 + (1 - a) * 0.3);
      });
    }
  }

  /** 앞치마, 고무장갑, 집게와 국자, 엎었을 때 머리에 얹히는 것. 한 벌만 만들어 지금 나온 사람에게 입힘 */
  people() {
    this.folk = new Folk(this.s);
    const pink = skinOf(paint(32, 16, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#f7b3be'], [0.3, '#ea8a9d'], [1, '#cf667f']]); g.fillRect(0, 0, w, h); g.fillStyle = '#fbd3d8'; g.fillRect(0, 2, w, 1.6); })), glove = stack([[0.09, 0.125, 0.125], [0.0, 0.1, 0.1], [-0.07, 0.102, 0.1], [-0.13, 0.07, 0.07], [-0.155, 0.004, 0.004]], 8);
    const print = skinOf(paint(64, 48, (g, w, h) => { g.fillStyle = '#56486e'; g.fillRect(0, 0, w, h); for (let i = 0; i < 15; i += 1) { const x = 4 + ((i * 25) % 60), y = 5 + ((i * 17) % 42), c = ['#f0a3b0', '#f6d98a', '#f3eee4'][i % 3]; for (let a = 0; a < 5; a += 1) blob(g, c, x + Math.cos(a * 1.257) * 2, y + Math.sin(a * 1.257) * 2, 1.5); blob(g, '#c9604f', x, y, 1.1); blob(g, '#86a871', x + 4, y + 2.4, 1.6, 0.8, 0.6); } g.fillStyle = '#f3e6cf'; g.fillRect(0, 0, w, 2.6); g.fillRect(0, h - 2.6, w, 2.6); g.fillRect(0, 0, 1.6, h); g.fillRect(w - 1.6, 0, 1.6, h); }));
    const tin = skinOf(plain('#c3c9d8')), leg = stack([[0, 0.02, 0.014], [-0.36, 0.034, 0.014], [-0.47, 0.03, 0.01]], 5), rod = stack([[0, 0.022, 0.022], [-0.38, 0.02, 0.02]], 5), bowl = stack([[0.06, 0.15, 0.15], [-0.05, 0.12, 0.12], [-0.1, 0.03, 0.03]], 9), grip = skinOf(plain('#d9584e'));
    const on = (to, geo, m, pos, rot) => { const x = new T.Mesh(geo, m); if (pos) x.position.set(...pos); if (rot) x.rotation.set(...rot); x.castShadow = true; to.add(x); return x; };
    this.bib = new T.Mesh(grid(8, 3, (i, j) => { const k = j / 3, a = (i / 8 - 0.5) * (1.7 + k * 1.1), y = 0.42 - k * 0.45; return [Math.sin(a) * lerp(0.235, 0.475, k), y, Math.cos(a) * lerp(0.225, 0.405, k), i / 8, 1 - k]; }), print);
    this.gear = [0, 1].map((i) => { const g = new T.Group(); on(g, glove, pink); if (i) { on(g, rod, grip, [0, -0.08, 0.05]); on(g, bowl, tin, [0, -0.52, 0.05], [0.5, 0, 0]); } else for (const k of [-1, 1]) on(g, leg, tin, [k * 0.014, -0.08, 0.05], [0, 0, k * 0.14]); return g; });
    this.sauce = [['#d43521', '#f2785a'], ['#c98d45', '#f7d798'], ['#d98f2e', '#ffdd86']].map(([c, l], b) => { const m = skinOf(paint(48, 40, (g, w, h) => { blob(g, c, 24, 16, 15, 10); for (const [x, y, r] of [[10, 9, 5], [38, 8, 6], [40, 22, 4], [7, 21, 3], [30, 6, 5]]) blob(g, c, x, y, r); if (b < 2) for (const [x, l2] of [[16, 34], [25, 39], [33, 30]]) { g.fillStyle = c; g.beginPath(); g.roundRect(x - 2.4, 14, 4.8, l2 - 14, 2.4); g.fill(); } blob(g, l, 18, 12, 5, 1.8, -0.3); })); m.alphaTest = 0.5; return m; });
    const M = this.mess = { face: new T.Group(), hat: new T.Group() };
    M.smear = on(M.face, grid(8, 5, (i, j) => { const [x, y, z] = around(18 + (i / 8) * 46, -0.2 - (j / 5) * 0.24, HEAD.map((v) => v * 1.05)); return [x, y, z, i / 8, 1 - j / 5]; }), this.sauce[0]);
    M.drop = [0, 1, 2].map((b) => { const f = this.food(b); f.position.set(-0.46, -0.28, 0.54); f.rotation.set(0.1, -0.55, [0.9, 0.5, -0.6][b]); f.scale.setScalar(0.92); M.face.add(f); return f; }); // 볼에 붙은 것
    const pan = new T.Group(); pan.scale.setScalar(0.42); pan.rotation.x = PI; on(pan, this.dish, this.gold); on(pan, this.flat, this.under, [0, -0.03, 0], [PI / 2, 0, 0]); M.hat.add(pan);
    M.on = [[-0.42, 0.1, 0.5], [0.05, 0.04, 1.4], [0.45, 0.12, -0.5]].map(([x, z, r], b) => { const f = this.food(b); f.position.set(x, 0.1, z); f.rotation.set(PI / 2 - 0.35, 0.1, r); f.scale.setScalar(1.1); M.hat.add(f); return f; });
  }

  /** 스킨마다 머리 크기와 키가 달라 턱과 꼭대기를 재서 맞춤 */
  fit(p) {
    if (p.snack) return p.snack;
    p.g.position.set(0, 0, 0); p.g.scale.setScalar(1); p.g.updateMatrixWorld(true); p.skull.geometry.computeBoundingBox(); const b = p.skull.geometry.boundingBox, chin = p.skull.localToWorld(new T.Vector3(0, b.min.y, 0)).y;
    return (p.snack = { chin, crown: p.skull.worldToLocal(new T.Vector3(0, p.top, 0)).y, x: b.max.x / HEAD[0], y: b.max.y / HEAD[1], z: b.max.z / HEAD[2], s: Math.max(1, Math.min(1.42, 1.62 / (p.top - chin))) });
  }

  /** t 초의 모습 전부 */
  go(t, s, d, who, mem = {}) {
    const N = d.list.length, o = d.list[s.i], sore = t - s.over, hurt = sore >= 0 && sore < 0.6, won = s.score > 0 ? t - s.at : 9, tap = s.keyAt > s.over ? t - s.keyAt : 9, b = Math.max(0, s.key), born = s.score > 0 ? won : t, dir = b - 1;
    if (hurt) mem.q = b; else { mem.n = [...s.n]; mem.i = s.i; } // 엎기 직전에 담겨 있던 것과 무엇을 넘치게 했는지. 상태에는 남지 않아 적어 둠
    const had = (mem.i === s.i && mem.n ? mem.n : o).map((x, j) => Math.min(4, j === b ? o[j] + 1 : x));
    // 지금 쟁반
    const [now, off] = this.trays, last = tap < 0.4 ? [b, tap] : null;
    const up = hurt ? out((sore - 0.4) / 0.14) : 1, jump = won < 0.16 ? out(0.35 + won / 0.16) : 1;
    this.seat(now.g, (up - 1) * 1.7 + (jump - 1) * 0.3 - (tap > 0.1 && tap < 0.3 ? Math.sin(((tap - 0.1) / 0.2) * PI) * 0.045 : 0)); now.g.visible = !hurt || sore > 0.4; now.g.rotation.z = Math.sin(t * 1.3) * 0.004; this.fill(now, o, s.n, last, t);
    // 나가는 쟁반
    off.g.visible = false; off.g.add(off.top); this.seat(off.g, 0);
    if (won < 0.31 && !hurt) { const p = d.list[(s.i - 1 + N) % N], k = out((won - 0.05) / 0.26); off.g.visible = true; this.fill(off, p, p, [b, won + 0.09], t); off.g.position.x += k * 3.9; off.g.position.y += k * 0.8 + 0.03; off.g.position.z += 0.06; off.g.rotation.z = -k * 0.7; off.g.scale.setScalar(1 - k * 0.5); }
    // 사람
    this.folk.hide(); const p = this.folk.get(who), F = this.fit(p), S = F.s, w = tap < 1 ? Math.exp(-tap * 9) : 0;
    p.sway(t); const mess = sore >= 0.28 && sore < 1.75, sit = mess ? Math.exp(-(sore - 0.28) * 9) : 0;
    const cheer = won < 0.5 && !hurt, hop = cheer ? Math.abs(Math.sin(won * 9)) * 0.14 : 0;
    const flat = mess ? lerp(Math.min(1, 1.4 / ((p.top - F.chin) * S)), 1, out((sore - 1.4) / 0.2)) : 1, H = S * flat * (1 - sit * 0.24 - w * 0.06), Y = 0.74 - F.chin * H; // 쟁반에 눌린 만큼 납작하게. 턱은 그 자리
    p.g.position.set(dir * 0.36 * w, Y + hop - w * (dir ? 0.05 : 0.13) + Math.abs(Math.sin(t * 5)) * 0.025 - sit * 0.06, -1.42); p.g.scale.set(S * (1 + sit * 0.16 + w * 0.05 + (1 - flat) * 0.4), H, S); p.g.rotation.z = -dir * 0.13 * w;
    p.head.rotation.set(-0.13, dir * 0.2 * w, -dir * 0.12 * w + Math.sin(t * 2.4) * 0.025);
    const use = b === 1 ? s.keys % 2 : b ? 1 : 0; p.hips.add(this.bib);
    p.arms.forEach((a, i) => {
      const sd = i ? 1 : -1, k = i === use ? w : w * 0.2; a.b.add(this.gear[i]);
      a.a.rotation.set(lerp(-0.35, -1.45, k), 0, lerp(sd * (2.05 + Math.sin(t * 5 + i) * 0.08), (b === 1 ? 0.35 : -0.2) * -sd, k));
      if (cheer && tap > 0.1) a.a.rotation.set(-0.2, 0, sd * (2.3 + Math.sin(t * 30) * 0.14)); if (hurt) a.a.rotation.set(-0.3, 0, sd * (sore < 0.28 ? 2.2 + Math.sin(t * 50) * 0.3 : 0.6));
    });
    if (hurt && sore < 0.28) { p.face('wide', 'o'); p.head.rotation.x = -0.3; p.g.position.x = Math.sin(t * 70) * 0.03; } else if (hurt) { p.face('ouch', 'wavy'); p.head.rotation.x = -0.02; } else if (mess) { p.face(t % 1.1 < 0.1 ? 'shut' : 'flat', 'line', 'sweat'); p.head.rotation.x = -0.05; } else if (cheer) p.face('glad', 'grin'); else if (tap < 0.12) p.face('open', 'o'); else p.face(t % 2.7 < 0.1 ? 'shut' : 'open', 'smile', t > 7.5 ? 'sweat' : '');
    const M = this.mess; p.skull.add(M.face, M.hat); M.face.visible = M.hat.visible = mess;
    if (mess) { const k = cl((sore - 1.35) / 0.4), q = mem.q ?? b; M.face.scale.set(F.x, F.y, F.z); M.face.visible = k < 0.6; M.hat.position.set(k * k * 1.3, F.crown + 0.03 - k * k * 1.5, 0.05); M.hat.rotation.set(0.42 + sit * 0.3, 0.1, 0.1 + Math.sin(t * 6) * 0.05 - k * 1.5); M.smear.material = this.sauce[q]; M.on.forEach((f, j) => { f.visible = j === q || o[j] > 0; }); M.drop.forEach((f, j) => { f.visible = j === q; f.position.y = -0.28 - k * 0.3; }); }
    // 엎어지는 쟁반이 돌며 머리로, 음식은 사방으로
    if (hurt && sore < 0.6) {
      const k = cl(sore / 0.28); this.fill(off, o, [0, 0, 0], null, t); off.g.visible = k < 1; const [sx, sy, sr] = mem.up || [1.5, 0.55, 0.6], w1 = Math.sin(k * PI), si = dir > 0 ? -1 : 1; off.g.position.set(w1 * sx * si, lerp(0.14, Math.min(2.2, Y + p.top * S), k) + w1 * sy, lerp(1.3, -1.4, k)); off.g.rotation.set(-0.8 - k * 3.9, 0, -si * w1 * sr); off.g.scale.setScalar(lerp(1, 0.5, k));
      this.s.add(off.top); off.food.forEach((l, j) => l.forEach((f, i) => {
        f.visible = i < had[j]; if (!f.visible) return;
        const a = sore, own = j === b && i === had[j] - 1, sx = own ? dir * 1.42 : (j - 1) * 1.1 + ((i % 2) - 0.5) * 0.5, side = Math.sin(j * 5.1 + i * 2.3), v = 5 + ((j * 3 + i * 2) % 4) * 0.7;
        f.position.set(sx + (side * 1.5 - sx * 0.35) * a * 1.7, 0.4 + v * a - 10.5 * a * a, lerp(own ? -0.4 : 1.2, 0.4 + (i % 3) * 0.4, cl(a * 2))); f.rotation.set(a * 9 + i, a * 5, a * (11 + i) + j); f.scale.setScalar(1.2);
      }));
    }
    this.drops.forEach((x, k) => {
      x.visible = hurt ? sore < 0.5 : tap < 0.22 && k < 7; if (!x.visible) return; x.material = this.wet[b]; x.geometry = this.spit[b];
      const c = k * (hurt ? 2.4 : 0.9), a = hurt ? sore : tap + 0.03, v = hurt ? 0.7 + ((k * 5) % 7) * 0.36 : 1.1, vy = hurt ? 3.2 + ((k * 7) % 11) * 0.27 : 2.1 + (k % 3) * 0.5, gy = hurt ? 11 : 8;
      x.position.set(dir * 1.42 + Math.cos(c) * (0.3 + a * v * 1.6), TY + 0.45 + vy * a - gy * a * a, -0.45 + (hurt ? 0.4 : 0) + Math.sin(c) * (0.3 + a * 1.3)); x.rotation.z = -Math.cos(c) * 0.5 + (vy > gy * a * 2 ? PI : 0); x.scale.setScalar(hurt ? 0.7 + (k % 4) * 0.35 : 1.2 * (1 - a * 2.4));
    });
    // 솥과 뚜껑. 다 담은 솥은 닫히고, 닫힌 솥을 누르면 뚜껑이 열림
    this.pot.forEach((q, j) => {
      const me = j === b && tap < 0.3 ? Math.exp(-tap * 14) * Math.cos(tap * 26) : 0, boom = j === b && hurt ? Math.max(0, 1 - sore / 0.5) : 0; q.scale.set(1 + me * 0.1 + boom * 0.12, 1 - me * 0.26 + boom * 0.22 * Math.abs(Math.sin(sore * 30)), 1 + me * 0.1); q.rotation.z = boom * Math.sin(sore * 60) * 0.06;
      const L = this.lid[j], top = TY + [0.46, 0.44, 0.42][j]; let k; L.rotation.set(0, 0, 0); L.scale.setScalar(1);
      if (j === b && hurt && sore < 0.55) { const a = sore; L.visible = true; (j === 1 ? this.dip : j === 2 ? this.pile : []).forEach((f) => { f.visible = true; }); L.position.set(q.position.x + (dir || 1) * a * 2, top + 7 * a - 9.5 * a * a, -0.45 + a * 1.8); L.rotation.set(a * 9, 0, a * 7 + 0.3); return; }
      if (o[j] === 0) k = j === b && sore < 0.75 && sore >= 0 ? (sore - 0.55) / 0.12 : 1; else if (s.n[j] >= o[j]) k = j === b && tap < 0.4 ? (tap - 0.03) / 0.1 : 1; else k = hurt ? 1 - sore / 0.1 : 1 - born / 0.1;
      k = cl(k); L.visible = k > 0; if (j === 1) this.dip.forEach((f) => { f.visible = k < 0.9; }); if (j === 2) this.pile.forEach((f) => { f.visible = k < 0.9; }); const thud = j === b && tap > 0.13 && tap < 0.27 ? Math.sin(((tap - 0.13) / 0.14) * PI) : 0; L.position.set(q.position.x, top + (1 - k) * 0.4 + thud * 0.05 + (k === 1 ? Math.max(0, Math.sin(t * 9 + j * 2)) * 0.012 : 0), -0.45 - (1 - k) * 0.2); L.rotation.z = (1 - k) * 0.5; L.scale.setScalar(0.3 + k * 0.7);
    });
    this.boil.forEach((f, k) => { f.position.y = 0.37 + Math.sin(t * 5 + k * 1.9) * 0.02; }); this.eggs.forEach((f, k) => { f.position.y = 0.38 + Math.sin(t * 4 + k * 3) * 0.018; }); this.dip.forEach((f, k) => { f.position.y = 0.37 + Math.sin(t * 3 + k * 1.4) * 0.02; });
    this.steam.forEach(([j, k, x]) => { const a = (t * 0.55 + k / 3 + j * 0.21) % 1; x.visible = !this.lid[j].visible; x.position.set((j - 1) * 1.42 + (j === 1 ? (k % 2 ? 0.56 : -0.56) : Math.sin(k * 2.4 + j) * 0.32), 1 + a * 0.75, -0.3); x.scale.set(0.34 + a * 0.2, 0.5 + a * 0.3, 1); x.material.opacity = Math.sin(a * PI) * (j === 1 ? 0.45 : 0.8); });
    this.bills.forEach((m, k) => { m.visible = k < s.score; m.position.y = 0.09 + k * 0.05 + (k === s.score - 1 && won < 0.2 ? (0.2 - won) * 4 : 0); });
    this.bulbs.forEach((g, k) => { g.rotation.z = Math.sin(t * 1.4 + k) * 0.05; });
    const q = hurt && sore < 0.4 ? 1 - sore / 0.4 : 0; this.cam.position.set(Math.sin(t * 95) * 0.07 * q, 2.6 + Math.cos(t * 80) * 0.05 * q, 6.2); this.cam.lookAt(0, 0.75, 0);
  }
}
export const demo = { loop: 4.2, hits: [[0, 0.5], [0, 0.85], [1, 1.25], [2, 1.95], [2, 2.45]], d: { list: [[2, 1, 0], [0, 1, 1], [1, 1, 1]] } };
/** 컷 셋. 솥, 얼굴, 엎는 순간. [넓은 화면, 폰] */
const SHOT = [
  [[-1.5, 1.35, 2.3, -0.55, 0.9, -0.6, 38, 0.42], [-1.75, 2.2, 1.9, -1.42, 0.45, -0.5, 40]],
  [[0.45, 1.65, 1.2, 0.02, 1.32, -1.42, 38, 0.46], [0.35, 1.55, 1.1, 0, 0.95, -1.42, 42]],
  [[0, 1.75, 4.3, 0, 1.75, -0.6, 36, 0.52], [0, 1.9, 5, 0, 1.2, -0.6, 38]],
];
export const make = () => {
  const r = new Snack();
  return {
    s: r.s,
    cam: r.cam,
    set(t, s, d, who, mem) { r.go(t, s, d, who, mem); },
    shot(beat, t, who, tall) {
      const s = { i: 0, n: [0, 0, 0], over: -9, at: 0, score: 0, key: 1, keyAt: -9, keys: 0 }, d = { list: [[3, 2, 2]] };
      if (beat === 2) Object.assign(s, { over: t + 1 - 0.15 - (t % 0.7) * 0.06, key: 0 });
      r.go(t + 1, s, d, who, { i: 0, n: [2, 2, 1], up: [0.25, 1.25, 0.2] }); if (beat < 2) r.trays[0].g.visible = false; if (!beat) r.folk.hide(); // 첫 컷은 사람 없이 김만 오름
      return SHOT[beat][tall ? 1 : 0];
    },
    over(t, s, d, { card, oops, pop, GOLD }) {
      const x = t - s.over, w = s.score > 0 ? t - s.at : 9;
      if (x >= 0 && x < 0.6) oops('넘쳤다', 0, x);
      else if (w < 0.5) card('나가요!', 326, 100 - w * 20, 30, { col: GOLD, z: Math.min(1.25, pop(w)), rot: -0.08 });
    },
  };
};
