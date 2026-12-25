/**
 * 스킨 하나: 옷을 제대로 입은 이등신 아이들. 자리 (딸기 ~ 고양이) 의 느낌은 머리 모양과 옷으로만 냄
 * 면은 적게, 그늘과 솔기와 단추는 작은 그림에 직접 그려 부드럽게 늘림. 빛은 받지 않음
 */
import { T, mix } from './kit.mjs';

const TAU = Math.PI * 2;
const rad = (d) => (d * Math.PI) / 180;
const lerp = (a, b, k) => a + (b - a) * k;
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const INK = '#2f2126';
const ROSE = '#a87468'; // 살의 그늘
const WHITE = '#efe9e0';

/** 같은 아이를 장면마다 다시 그리지 않음. 처음 만들 때 그림과 모양을 차례대로 적어 두고 다음부터는 그 차례로 꺼냄 (폰 메모리) */
const kept = new Map(); // 아이마다 { tape, faces, glass }
let tape = null;
let at = 0;
const once = (fn) => { if (!tape) return fn(); if (at === tape.length) tape.push(fn()); at += 1; return tape[at - 1]; };

// ------------------------------------------------------------ 그림
const paint = (w, h, fn, alpha) => once(() => draw(w, h, fn, alpha));
const draw = (w, h, fn, alpha = false) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round'; fn(g, w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.userData = { alpha };
  return t;
};
const lin = (g, x0, y0, x1, y1, stops) => { const q = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([k, c]) => q.addColorStop(k, c)); return q; };
const rgb = (hex, a = 1) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join()},${a})`;
const glow = (g, x, y, rx, ry, hex, a) => { g.save(); g.translate(x, y); g.scale(rx, ry); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, rgb(hex, a)); q.addColorStop(1, rgb(hex, 0)); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.restore(); };
const path = (g, pts) => { g.beginPath(); g.moveTo(...pts[0]); for (const p of pts.slice(1)) p.length === 2 ? g.lineTo(...p) : p.length === 4 ? g.quadraticCurveTo(...p) : g.bezierCurveTo(...p); };
const line = (g, col, w, pts) => { g.strokeStyle = col; g.lineWidth = w; path(g, pts); g.stroke(); };
const fill = (g, col, pts) => { g.fillStyle = col; path(g, pts); g.fill(); };
const oval = (g, col, x, y, rx, ry = rx) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill(); };
const dim = (col) => mix(mix(col, '#2b2436', 0.42), col, 0.12); // 그 색의 그늘
/** 천. 위아래와 양 끝이 어두움 */
const cloth = (w, h, col, fn, d = dim(col)) => paint(w, h, (g) => {
  g.fillStyle = lin(g, 0, 0, 0, h, [[0, mix(col, d, 0.5)], [0.2, col], [0.6, mix(col, '#ffffff', 0.07)], [1, mix(col, d, 0.42)]]); g.fillRect(0, 0, w, h);
  fn?.(g, w, h, d);
});
const tube = (col, d = dim(col)) => cloth(64, 64, col, (g, w, h) => { g.fillStyle = lin(g, 0, 0, w, 0, [[0, rgb(d, 0.6)], [0.4, rgb(d, 0)], [0.6, rgb(d, 0)], [1, rgb(d, 0.6)]]); g.fillRect(0, 0, w, h); }, d);
/** 솔기. 어두운 줄 옆에 밝은 줄 */
const seam = (g, col, pts) => { line(g, rgb(mix(col, '#ffffff', 0.3), 0.55), 2, pts.map((q) => q.map((v, i) => v + (i % 2 ? 0.6 : 1.8)))); line(g, rgb(dim(col), 0.95), 2, pts); };
const lockArt = (o, k = 1) => paint(64, 128, (g, w, h) => {
  g.fillStyle = lin(g, 0, 0, 0, h, [[0, mix(o.hair, o.hairD, 0.5 * k)], [0.22, o.hair], [0.5, mix(o.hair, '#fff0e6', 0.12)], [0.8, mix(o.hair, o.tip || o.hairD, 0.45)], [1, mix(o.hair, o.tip || o.hairD, o.tip ? 1 : 0.6)]]); g.fillRect(0, 0, w, h);
  g.fillStyle = lin(g, 0, 0, w, 0, [[0, rgb(o.hairD, 0.55)], [0.28, rgb(o.hairD, 0)], [0.7, rgb(o.hairD, 0)], [1, rgb(o.hairD, 0.5)]]); g.fillRect(0, 0, w, h);
});

// ------------------------------------------------------------ 모양
/** 색에 그늘을 구움. 위와 앞이 밝음 */
const geo = (A, U, I, k) => once(() => bake(A, U, I, k));
const bake = (A, U, I, k = 0.5) => {
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(A, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal, V = [];
  for (let i = 0; i < N.count; i += 1) { const v = cl(0.66 + N.getY(i) * 0.34 + N.getZ(i) * 0.2 - N.getX(i) * 0.1), d = (a) => 1 - (1 - a) * (1 - v) * k * 1.6; V.push(d(0.62), d(0.56), d(0.66)); }
  g.setAttribute('color', new T.Float32BufferAttribute(V, 3));
  return g;
};
const sheet = (n, m, at, k) => {
  const A = [], U = [], I = [];
  for (let j = 0; j <= m; j += 1) for (let i = 0; i <= n; i += 1) { const [x, y, z, u, v] = at(i / n, j / m, i, j); A.push(x, y, z); U.push(u, v); }
  for (let j = 0; j < m; j += 1) for (let i = 0; i < n; i += 1) { const a = j * (n + 1) + i, b = a + n + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = geo(A, U, I, k), C = g.attributes.color;
  for (let j = 0; j <= m; j += 1) { const a = j * (n + 1), b = a + n; if (Math.hypot(A[a * 3] - A[b * 3], A[a * 3 + 1] - A[b * 3 + 1], A[a * 3 + 2] - A[b * 3 + 2]) < 1e-4) C.setXYZ(b, C.getX(a), C.getY(a), C.getZ(a)); }
  return g;
};
const round = (deg, p) => { const s = Math.sin(rad(deg)), c = Math.cos(rad(deg)), q = (Math.abs(s) ** p + Math.abs(c) ** p) ** (-1 / p); return [s * q, c * q]; };
/** 고리 쌓기 [높이, 가로, 앞뒤, 옆, 앞]. 앞이 u 0.5 */
export const rings = (R, n = 14, p = 2.4, k) => sheet(n, R.length - 1, (u, v, i, j) => { const [y, rx, rz, cx = 0, cz = 0] = R[j], [s, c] = round(u * 360 - 180, p); return [cx + s * rx, y, cz + c * rz, u, 1 - v]; }, k);
const dome = (r, sy = 1, n = 12) => rings([0, 1, 2, 3, 4, 5, 6].map((i) => { const a = (i / 6) * Math.PI; return [Math.cos(a) * r * sy, Math.sin(a) * r + 1e-4, Math.sin(a) * r + 1e-4]; }), n, 2);
/** 도톰한 판. 테두리 점 [x, y] 을 앞뒤로 살짝 부풀림. 면마다 각이 섬 */
export const slab = (pts, d, puff = 0.03) => {
  const A = [], U = [], I = [], xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), uv = ([x, y]) => [(x - x0) / (x1 - x0), (y - y0) / (y1 - y0)];
  const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
  for (const s of [1, -1]) { const o = A.length / 3; A.push(mx, my, s * (d / 2 + puff)); U.push(...uv([mx, my])); pts.forEach((q) => { A.push(q[0], q[1], (s * d) / 2); U.push(...uv(q)); }); pts.forEach((_, i) => { const a = o + 1 + i, b = o + 1 + ((i + 1) % pts.length); s > 0 ? I.push(o, b, a) : I.push(o, a, b); }); }
  pts.forEach((q, i) => { const r = pts[(i + 1) % pts.length], o = A.length / 3; for (const [t, z] of [[q, 1], [r, 1], [r, -1], [q, -1]]) { A.push(t[0], t[1], (z * d) / 2); const [a, b] = uv(t); U.push(cl(a, 0.03, 0.97), cl(b, 0.03, 0.97)); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); });
  return geo(A, U, I);
};
/** 머리카락 가닥 하나의 테두리 */
const strand = (L, w, lean = 0) => [[-w, 0.06], [0, 0.15], [w, 0.06], [w * 1.12, -L * 0.5], [lean, -L], [-w, -L * 0.5]];
const blade = (len, w) => [[-0.07, 0.04], [0.07, 0.04], [w * 0.62, -len * 0.42], [w * 0.5, -len * 0.72], [0.03, -len], [-w * 0.44, -len * 0.7], [-w * 0.5, -len * 0.36]];

// ------------------------------------------------------------ 얼굴
const HEAD = [[0.5, 0.2, 0.18], [0.44, 0.4, 0.35], [0.3, 0.52, 0.45], [0.06, 0.555, 0.475], [-0.16, 0.55, 0.47], [-0.31, 0.5, 0.435], [-0.42, 0.38, 0.35], [-0.49, 0.2, 0.2], [-0.5, 0.004, 0.004]];
const [FW, FH] = [256, 240]; // 가로 -0.58~0.58, 세로 0.52~-0.52
const Y = (y) => (0.5 - y / 1.04) * FH;
const EY = Y(-0.1);
const eyeFill = (g, o, t, b) => lin(g, 0, t, 0, b, [[0, mix(o.eye, '#1b1016', 0.82)], [0.35, mix(o.eye, '#1b1016', 0.64)], [1, o.eye]]);
/** 위가 평평하고 아래가 둥근 눈. w, h 와 눈꺼풀 [안쪽, 바깥쪽 처짐, 굵기] 로 사람마다 다르게 */
const lidEye = (g, s, o, h = o.eh || 40) => {
  const w = o.ew || 31, [lin0, drop, fat] = o.lid || [21, 2.4, 6], top = -h * 0.42, r = o.square ? 0.42 : 0.3;
  g.fillStyle = eyeFill(g, o, -h * 0.45, h * 0.58);
  path(g, [[-w / 2, top], [w / 2, top], [w / 2 + 1, h * (o.square ? 0.4 : 0.28), w * r, h * 0.58, 0, h * 0.58], [-w * r, h * 0.58, -w / 2 - 1, h * (o.square ? 0.4 : 0.28), -w / 2, top]]); g.fill();
  if (o.shine) { oval(g, '#f6ece4', -w * 0.18, -h * 0.12, w * 0.13, h * 0.13); }
  if (o.under) line(g, rgb(INK, 0.7), 2.4, [[s * w * 0.1, h * 0.7], [s * w * 0.4, h * 0.66]]);
  line(g, INK, fat, [[-s * lin0, top - 0.5], [s * 4, top - 1.8, s * (w / 2 + 5), top + drop]]);
  if (o.lash) line(g, INK, 3.6, [[s * (w / 2 + 3), top + drop], [s * (w / 2 + 9), top + drop + 6]]);
};
const EYES = {
  open: (g, s, o) => (o.own ? o.own(g, s, o) : lidEye(g, s, o)),
  wide: (g, s, o) => { g.fillStyle = eyeFill(g, o, -25, 27); g.beginPath(); g.ellipse(0, 1, (o.ew || 31) * 0.56, 25, 0, 0, TAU); g.fill(); oval(g, '#f6ece4', -4.5, -9, 5, 6.4); oval(g, '#f6ece4', 5, 10, 2.4, 2.8); },
  glad: (g) => line(g, INK, 6.4, [[-17, 8], [0, -17, 17, 8]]),
  shut: (g, s) => { line(g, INK, 5.6, [[-18, 4], [0, 12, 18, 4]]); line(g, INK, 3, [[s * 15, 6], [s * 21, 11]]); },
  ouch: (g, s) => line(g, INK, 6.4, [[s * 16, -13], [-s * 13, 1], [s * 16, 14]]),
  flat: (g, s, o) => { g.save(); g.translate(0, 3); lidEye(g, s, o, 21); g.restore(); },
  sweat: (g, s) => { oval(g, INK, s, 2, 7, 9); line(g, INK, 3.4, [[-s * 13, -20], [s * 12, -14]]); },
};
const LIP = '#7d3a3c';
const MOUTHS = {
  w: (g) => line(g, INK, 3.6, [[-15, -3], [-13, 5, -7, 5], [-1, 5, 0, -2.4], [1, 5, 7, 5], [13, 5, 15, -3]]),
  v: (g) => line(g, INK, 3.6, [[-10, -2], [0, 5], [11, -4]]),
  dot: (g) => oval(g, LIP, 0, 1, 4.4, 3.6),
  pout: (g) => line(g, INK, 3.6, [[-7, 1], [3, 1.6, 10, -4]]),
  frown: (g) => line(g, INK, 3.6, [[-8, 4], [0, -3, 8, 4]]),
  fang: (g) => { line(g, INK, 3.4, [[-13, -2], [-6, 4, 0, 0], [6, 4, 13, -2]]); fill(g, '#fff8f0', [[5, 1.4], [10, 0], [8.4, 7]]); line(g, INK, 1.8, [[5, 1.8], [8.4, 7.4], [10.4, 0]]); },
  o: (g) => { oval(g, LIP, 0, 2, 7, 9); oval(g, '#d98a84', 0, 6, 4.4, 4); },
  grin: (g) => { fill(g, LIP, [[-17, -5], [-8, -1, 0, -4], [8, -1, 17, -5], [16, 16, -16, 16, -17, -5]]); oval(g, '#d98a84', 0, 7, 8, 3.8); line(g, INK, 3.2, [[-18, -6], [-8, -1, 0, -4], [8, -1, 18, -6]]); },
  wail: (g) => { fill(g, LIP, [[-16, 10], [-14, -15, 14, -15, 16, 10], [0, 4, -16, 10]]); line(g, INK, 3, [[-16, 10], [-14, -15, 14, -15, 16, 10]]); },
  wavy: (g) => { g.strokeStyle = INK; g.lineWidth = 3.8; g.beginPath(); for (let x = -18; x <= 18; x += 1) g.lineTo(x, 1 + Math.sin(x * 0.62) * 3.4); g.stroke(); },
  line: (g) => line(g, INK, 3.4, [[-8, 1], [8, 1]]),
};
const SAY = { flat: 'line', cat: 'w' };
const faceArt = (o, eye, mouth, extra) => draw(FW, FH, (g) => {
  const k = o.skin; g.fillStyle = lin(g, 0, Y(0.3), 0, FH, [[0, mix(k, ROSE, 0.42)], [0.26, mix(k, ROSE, 0.1)], [0.5, k], [0.82, k], [1, mix(k, ROSE, 0.36)]]); g.fillRect(0, 0, FW, FH);
  const hot = eye === 'glad' || eye === 'ouch', ex = o.ex || 62;
  for (const s of [-1, 1]) {
    const m = FW / 2;
    g.fillStyle = lin(g, m + s * 82, 0, m + s * 122, 0, [[0, rgb(ROSE, 0)], [1, rgb(ROSE, 0.5)]]); g.fillRect(s < 0 ? 0 : m + 60, 0, m - 60, FH);
    glow(g, m + s * (ex + 18), EY + 36, 31, 17, o.blush || '#e2a48c', hot ? 0.95 : 0.62);
    if (o.hatch || hot) for (const i of [-1, 0, 1]) line(g, rgb('#c56a5c', 0.6), 2.2, [[m + s * (ex + 18) + i * 8 + 2, EY + 31], [m + s * (ex + 18) + i * 8 - 2, EY + 40]]);
    g.save(); g.translate(m + s * ex, EY); (extra.includes('sweat') && !o.own ? EYES.sweat : EYES[eye] || EYES.open)(g, s, o); g.restore();
    if (extra.includes('tear')) { const x = m + s * ex; fill(g, 'rgba(150,200,222,.9)', [[x - 8, EY + 15], [x + 8, EY + 15], [x + 11, FH], [x - 11, FH]]); fill(g, 'rgba(255,255,255,.75)', [[x - 3, EY + 18], [x, EY + 18], [x - 1, FH], [x - 4, FH]]); }
  }
  if (extra.includes('sweat')) { const x = FW / 2 + 92, y = EY - 34; fill(g, '#8cc4dc', [[x, y - 16], [x + 14, y + 6, x + 7, y + 14, x, y + 14], [x - 7, y + 14, x - 14, y + 6, x, y - 16]]); oval(g, '#ffffff', x - 3, y + 5, 2.4, 4); }
  g.save(); g.translate(FW / 2, EY + (o.lip || 43)); (MOUTHS[mouth === 'smile' ? o.mouth : mouth === 'grin' && o.grin ? o.grin : SAY[mouth] || mouth] || MOUTHS.w)(g); g.restore();
});

// ------------------------------------------------------------ 머리카락
/** 앞머리의 아랫선. 오른쪽 (보는 쪽) 끝에서 왼쪽 끝으로. [도, 높이] 는 뾰족한 점, 넷이면 굽은 길을 지나서 */
const FRINGE = {
  sweep: [[80, -0.12], [66, 0, 60, 0.16], [55, 0.02, 44, -0.05], [44, 0.12, 33, 0.24], [27, 0.06, 12, -0.03], [13, 0.03, 10, 0.08], [-10, -0.04, -38, -0.05], [-34, 0, -34, 0.05], [-50, -0.02, -60, -0.16], [-66, -0.06, -80, -0.12]],
  bowl: [[80, -0.06], [58, 0.0, 34, 0.035], [30, 0.05, 27, 0.12], [22, 0.05, 14, 0.04], [-24, 0.02, -58, -0.03], [-70, -0.04, -80, -0.06]],
  part: [[80, -0.16], [64, -0.02, 52, 0.02], [30, 0.1, 4, 0.33], [1, 0.36, -2, 0.33], [-10, 0.12, -30, 0.02], [-34, 0.05, -36, 0.1], [-50, 0.02, -58, -0.04], [-70, -0.06, -80, -0.16]],
  level: [[80, -0.14], [62, -0.12, 50, 0.03], [40, 0.035, 26, 0.03], [25, 0.06, 24, 0.09], [20, 0.04, 14, 0.028], [-6, 0.02, -20, 0.028], [-22, 0.06, -24, 0.08], [-26, 0.04, -30, 0.03], [-40, 0.035, -50, 0.03], [-62, -0.12, -80, -0.14]],
  messy: [[80, -0.14], [68, 0.0, 56, 0.13], [50, 0.0, 38, -0.07], [30, 0.06, 20, 0.16], [14, 0.02, 0, -0.05], [-6, 0.06, -14, 0.14], [-22, 0.02, -32, -0.06], [-40, 0.05, -48, 0.12], [-60, -0.02, -66, -0.12], [-72, -0.08, -80, -0.14]],
  swoop: [[80, -0.2], [66, -0.12, 52, -0.06], [48, 0.08, 40, 0.18], [30, 0.2, 18, 0.2], [0, 0.06, -26, -0.02], [-24, 0.03, -23, 0.07], [-44, -0.02, -60, -0.09], [-68, -0.08, -80, -0.14]],
};
const [HW, HH] = [384, 256];
const fringe = (g, kind, dy = 0) => {
  const x = (d) => ((d + 80) / 160) * HW, y = (v) => (0.5 - v) * HH + dy, P = FRINGE[kind];
  g.beginPath(); g.moveTo(-20, -20); g.lineTo(HW + 20, -20); g.lineTo(HW + 20, y(P[0][1])); g.lineTo(x(P[0][0]), y(P[0][1]));
  for (const p of P.slice(1)) g.quadraticCurveTo(x(p[0]), y(p[1]), x(p[2]), y(p[3]));
  g.lineTo(-20, y(P[P.length - 1][3])); g.closePath();
};
const fringeArt = (o) => paint(HW, HH, (g, w, h) => {
  g.save(); fringe(g, o.fringe); g.clip();
  g.fillStyle = lin(g, 0, 0, 0, h * 0.7, [[0, mix(o.hair, o.hairD, 0.05)], [0.2, o.hair], [0.55, mix(o.hair, '#fff0e6', 0.1)], [1, mix(o.hair, o.hairD, 0.4)]]); g.fillRect(0, 0, w, h);
  for (const [x, wd, col] of o.streak || []) fill(g, lin(g, 0, 0, 0, h * 0.7, [[0, col], [1, mix(col, '#2b2436', 0.25)]]), [[x - wd * 0.5, -10], [x + wd * 0.5, -10], [x + wd * 0.75, h * 0.3, x + wd * 0.5, h], [x - wd * 0.6, h], [x - wd * 0.7, h * 0.3, x - wd * 0.5, -10]]);
  for (const p of FRINGE[o.fringe].slice(1, -1)) { const x = ((p[2] + 80) / 160) * w, y = (0.5 - p[3]) * h, up = Math.max(6, y - 92); if (Math.abs(p[2]) > 70) continue; for (const [k, lw] of [[0.2, 6], [0.3, 2]]) line(g, rgb(o.hairD, k), lw, [[w / 2 + (x - w / 2) * 0.8, up], [x + (x - w / 2) * 0.03, (up + y) / 2, x, y - 3]]); }
  g.globalAlpha = o.gloss ?? 0.4; for (const [x, len] of [[120, 62], [206, 34], [262, 46]]) line(g, mix(o.hair, '#ffffff', 0.55), 5, [[x - len / 2, 45], [x, 36, x + len / 2, 44]]); g.globalAlpha = 1; // 윤기 한 줄
  for (const s of [0, w]) { g.fillStyle = lin(g, s, 0, s ? w - 70 : 70, 0, [[0, rgb(o.hairD, 0.6)], [1, rgb(o.hairD, 0)]]); g.fillRect(0, 0, w, h); }
  g.restore(); fringe(g, o.fringe); g.strokeStyle = rgb(o.hairD, 0.6); g.lineWidth = 2.4; g.stroke();
}, true);
const shadeArt = (o) => paint(HW, HH, (g) => { for (let i = 0; i < 5; i += 1) { fringe(g, o.fringe, 3 + i * 2.6); g.fillStyle = rgb('#8a5550', 0.1); g.fill(); } }, true);
const HP = [[0.59, 0.1, 0.09], [0.572, 0.22, 0.2], [0.535, 0.35, 0.31], [0.47, 0.465, 0.41], [0.36, 0.565, 0.495], [0.1, 0.6, 0.525], [-0.14, 0.6, 0.525], [-0.4, 0.57, 0.5], [-0.8, 0.53, 0.46]];
/** 머리 덮개 위의 한 점 */
const hairAt = (deg, y, o = 0) => { let i = 0; while (i < HP.length - 2 && y < HP[i + 1][0]) i += 1; const a = HP[i], b = HP[i + 1], k = cl((a[0] - y) / (a[0] - b[0])), [s, c] = round(deg, 2.9); return [s * (lerp(a[1], b[1], k) + o), y, c * (lerp(a[2], b[2], k) + o)]; };

// ------------------------------------------------------------ 사람
const BASE = 0.36;
const COAT = [[0.5, 0.07, 0.07], [0.475, 0.135, 0.11], [0.4, 0.165, 0.135], [0.24, 0.185, 0.15], [0.08, 0.235, 0.19], [-0.05, 0.285, 0.23], [-0.065, 0.25, 0.2], [-0.04, 0.1, 0.1]];
export const doll = (o) => {
  if (!kept.has(o)) kept.set(o, { tape: [], faces: new Map(), glass: new Map() });
  const mine = kept.get(o);
  [tape, at] = [mine.tape, 0];
  try { return build(o, mine); } finally { tape = null; }
};
const build = (o, { faces, glass }) => {
  const g = new T.Group(), all = new T.Group(); all.scale.setScalar(0.86); g.add(all);
  const mat = (map) => new T.MeshBasicMaterial({ map, vertexColors: true, side: T.DoubleSide, ...(map.userData.alpha ? { transparent: true } : {}) });
  const put = (to, ge, m, p, r) => { const x = new T.Mesh(ge, m); x.castShadow = !m.transparent; if (p) x.position.set(...p); if (r) x.rotation.set(...r); to.add(x); return x; };
  const knot = (to, p, r) => { const j = new T.Group(); j.position.set(...p); if (r) j.rotation.set(...r); to.add(j); return j; };
  const sways = [], sway = (j, k = 0.05, w = 2.1, ax = 'z') => sways.push([j, j.rotation[ax], k, w, ax]);
  const lock = mat(lockArt(o)), lock2 = mat(lockArt(o, 1.5));
  const hips = knot(all, [0, BASE, 0]), leg = mat(o.legs);
  const legs = [-1, 1].map((s) => { const a = knot(hips, [s * 0.1, 0.05, 0]), in0 = knot(a, [0, 0, 0], [0, s * 0.12, s * 0.05]); put(in0, rings([[0.04, 0.078, 0.082], [-0.18, 0.082, 0.088], [-0.19, 0.092, 0.1, 0, 0.006], [-0.33, 0.092, 0.12, 0, 0.03], [-0.4, 0.09, 0.128, 0, 0.038], [-0.405, 0.004, 0.004, 0, 0.03]], 10, 2.6), leg); return { a }; });
  put(hips, rings(o.body || COAT, 16, 2.7), mat(o.coat));
  const slv = mat(tube(o.sleeve)), cuff = mat(tube(o.cuff || o.sleeve)), skin = mat(paint(16, 16, (q) => { q.fillStyle = lin(q, 0, 0, 0, 16, [[0, o.skin], [1, mix(o.skin, ROSE, 0.35)]]); q.fillRect(0, 0, 16, 16); }));
  const arms = [-1, 1].map((s) => {
    const a = knot(hips, [s * 0.135, 0.43, 0]); put(a, rings([[0.035, 0.03, 0.03], [0.02, 0.066, 0.066], [-0.1, 0.074, 0.074], [-0.2, 0.076, 0.076], [-0.235, 0.05, 0.05]], 9, 2.3), slv);
    const e = knot(a, [0, -0.2, 0], o.elbow?.[s < 0 ? 0 : 1] || [-0.12, 0, 0]); put(e, rings([[0.04, 0.05, 0.05], [0, 0.076, 0.076], [-0.13, 0.082, 0.082]], 9, 2.3), slv); put(e, rings([[-0.115, 0.082, 0.082], [-0.12, 0.092, 0.092], [-0.165, 0.092, 0.092], [-0.166, 0.05, 0.05]], 9, 2.3), cuff);
    const b = knot(e, [0, -0.165, 0]); put(b, rings([[0.01, 0.045, 0.045], [-0.03, 0.06, 0.052], [-0.08, 0.052, 0.046], [-0.1, 0.004, 0.004]], 8), skin);
    return { a, b };
  });
  // 머리. 목에서 돌고, 머리통 가운데는 그 위
  const neck = knot(hips, [0, 0.47, 0]), head = knot(neck, [0, 0.55, 0.01]);
  const faceOf = (e, m, x) => { const id = `${e},${m},${x}`; if (!faces.has(id)) faces.set(id, faceArt(o, e, m, x)); return faces.get(id); };
  const skull = put(head, sheet(28, HEAD.length - 1, (u, v, i, j) => { const [y, rx, rz] = HEAD[j], [s, c] = round(u * 360 - 180, 2.9), x = s * rx, z = c * rz; return [x, y, z, x / 1.16 + 0.5, z < -0.02 ? 0.93 : y / 1.04 + 0.5]; }, 0.18), mat(faceOf('open', 'smile', '')));
  const face = (e = 'open', m = 'smile', x = '') => { skull.material.map = faceOf(e, m, x); seen.forEach((f) => f(x.includes('sweat') ? 'sweat' : e)); };
  const seen = []; // 표정이 바뀔 때 같이 바뀌는 것 (안경)
  const cap = mat(paint(256, 128, (q, w, h) => {
    q.fillStyle = lin(q, 0, 0, 0, h, [[0, mix(o.hair, o.hairD, 0.1)], [0.3, o.hair], [0.5, mix(o.hair, '#fff0e6', 0.08)], [1, mix(o.hair, o.tip || o.hairD, 0.75)]]); q.fillRect(0, 0, w, h);
    for (const [x, y, rx, ry, col] of o.patch || []) oval(q, col, x, y, rx, ry);
    for (let i = 0; i < 9; i += 1) { const x = i * 29 + 8; if (x > 90 && x < 166) continue; for (const [k, lw] of [[0.2, 6], [0.34, 1.8]]) line(q, rgb(o.hairD, k), lw, [[w / 2 + (x - w / 2) * 0.72, 30], [x, 70, x + 4, h]]); }
  }));
  const B = { low: -0.3, tooth: 0.13, flare: 0, ...o.back };
  put(head, sheet(36, 10, (u, v, i) => { const deg = u * 360 - 180, side = cl((Math.abs(deg) - 62) / 10), low = lerp(0.36, B.low - (i % 4 < 2 ? 0 : B.tooth), side), y = 0.59 - (0.59 - low) * (v < 0.4 ? v * v * 1.25 + v * 0.0 : 0.2 + (v - 0.4) * 1.3333); const [x, yy, z] = hairAt(deg, y, lerp(-0.006, Math.max(0, 0.1 - y) * B.flare, side)); return [x, yy, z, u, 1 - v * lerp(0.35, 1, side)]; }, 0.4), cap);
  put(head, sheet(4, 1, (u, v) => [lerp(-0.1, 0.1, u), 0.59, lerp(-0.09, 0.09, v), 0.5, 0.98], 0.2), cap);
  const front = (d) => sheet(30, 10, (u, v) => { const y = 0.51 - v, [x, yy, z] = hairAt(u * 160 - 80, y, d); return [x, yy, z, u, 1 - v]; }, 0.2);
  put(head, front(-0.03), mat(shadeArt(o))).renderOrder = 1; put(head, front(0.012), mat(fringeArt(o))).renderOrder = 2;
  // 얼굴 옆으로 내려오는 가닥 [옆, 길이, 너비, 벌어짐]
  for (const [s, L, w = 0.085, out = 0] of o.side || []) { const j = knot(head, [s * (0.55 + out), 0.2, 0.27], [0.03, s * 0.55, s * (0.05 + out)]); put(j, slab(strand(L, w, 0.02 * s), 0.05, 0.03), lock); sway(j, 0.018); }
  o.build?.({ glass, put, knot, mat, sway, onFace: (f) => seen.push(f), lock, lock2, hips, head, arms, o });
  let top = 0;
  g.updateMatrixWorld(true);
  g.traverse((x) => { const a = x.geometry?.attributes.position; if (a) for (let i = 0; i < a.count; i += 1) top = Math.max(top, new T.Vector3().fromBufferAttribute(a, i).applyMatrix4(x.matrixWorld).y); });
  return { g, top, rest: o.rest || [0.2, 0.2, 0, 0, 0], hips, head: neck, legs, arms, skull, base: BASE, face, sway: (t) => sways.forEach(([j, r, k, w, ax], i) => { j.rotation[ax] = r + Math.sin(t * w + i * 0.9) * k; }) };
};

// ------------------------------------------------------------ 옷감
const shoes = (skinOrTight, shoe, { sock = '', y = 74, sole = '#3a241d', lace = '', cuffed = true } = {}) => paint(64, 128, (g, w, h) => {
  g.fillStyle = lin(g, 0, 0, 0, h, [[0, mix(skinOrTight, '#2b2030', 0.45)], [0.25, skinOrTight], [0.6, mix(skinOrTight, '#ffffff', 0.06)]]); g.fillRect(0, 0, w, h);
  if (sock) { g.fillStyle = sock; g.fillRect(0, y - 26, w, 30); g.fillStyle = 'rgba(60,40,70,.16)'; g.fillRect(0, y - 26, w, 3); g.fillRect(0, y - 20, w, 2); }
  g.fillStyle = lin(g, 0, y, 0, h, [[0, mix(shoe, '#ffffff', 0.1)], [0.5, shoe], [1, mix(shoe, '#20120e', 0.45)]]); g.fillRect(0, y, w, h); g.fillStyle = mix(shoe, '#20120e', 0.5); g.fillRect(0, y - 2, w, 3);
  if (cuffed) { g.fillStyle = mix(shoe, '#ffffff', 0.2); g.fillRect(0, y + 1, w, 5); }
  g.fillStyle = sole; g.fillRect(0, h - 9, w, 9);
  if (lace) for (const q of [y + 14, y + 22, y + 30]) line(g, lace, 1.8, [[26, q], [38, q + 3]]);
  g.fillStyle = lin(g, 0, 0, w, 0, [[0, 'rgba(24,16,24,.5)'], [0.35, 'rgba(24,16,24,0)'], [0.65, 'rgba(24,16,24,0)'], [1, 'rgba(24,16,24,.5)']]); g.fillRect(0, 0, w, h);
});
const [CW, CH] = [512, 256], M = CW / 2;
/** 옷 몸통. 옆구리 그늘과 밑단까지 */
const coat = (col, fn, hem = true) => cloth(CW, CH, col, (g, w, h, d) => {
  for (const x of [M - 128, M + 128]) glow(g, x, h * 0.6, 60, h * 0.8, d, 0.6);
  glow(g, M, 0, 120, 56, d, 0.8);
  if (hem) { seam(g, col, [[0, h - 20], [w, h - 20]]); g.fillStyle = rgb(d, 0.5); g.fillRect(0, h - 6, w, 6); }
  fn?.(g, w, h, d);
});
const button = (g, x, y, col, r = 5) => { oval(g, rgb('#1f1826', 0.4), x + 1, y + 1.6, r + 0.6); oval(g, mix(col, '#1f1826', 0.25), x, y, r); oval(g, col, x - 0.4, y - 0.8, r * 0.82); for (const s of [-1, 1]) oval(g, mix(col, '#1f1826', 0.6), x + s * r * 0.26, y, 0.9); };
const pleats = (g, y, col, n = 26) => { g.fillStyle = lin(g, 0, y, 0, CH, [[0, mix(col, '#1f1826', 0.35)], [0.3, col], [1, mix(col, '#ffffff', 0.05)]]); g.fillRect(0, y, CW, CH); for (let i = 0; i < n; i += 1) { const x = (i / n) * CW; g.fillStyle = rgb('#1f1826', 0.28); g.fillRect(x, y, 5, CH); g.fillStyle = rgb('#ffffff', 0.12); g.fillRect(x + 6, y, 2, CH); } g.fillStyle = rgb('#1f1826', 0.4); g.fillRect(0, y - 2, CW, 4); };
const ringed = (col) => paint(256, 96, (g, w, h) => { const d = dim(col); g.fillStyle = lin(g, 0, 0, 0, h, [[0, mix(col, d, 0.2)], [0.4, col], [1, mix(col, d, 0.8)]]); g.fillRect(0, 0, w, h); for (let x = 4; x < w; x += 15) line(g, rgb(d, 0.42), 2, [[x, 0], [x + 5, h / 2, x - 3, h]]); });
const solid = (col, k = 0.4) => paint(32, 32, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, mix(col, '#ffffff', 0.12)], [0.5, col], [1, mix(col, '#2b2436', k)]]); g.fillRect(0, 0, w, h); });
const HOOD = [[0.5, 0.1, 0.07, 0, -0.13], [0.47, 0.19, 0.12, 0, -0.14], [0.36, 0.17, 0.12, 0, -0.17], [0.2, 0.06, 0.05, 0, -0.17], [0.19, 0.004, 0.004, 0, -0.16]];
const scarf = (q, col, tail) => { q.put(q.hips, rings([[0.555, 0.13, 0.12], [0.545, 0.185, 0.17], [0.48, 0.225, 0.205, 0, 0.012], [0.415, 0.2, 0.18, 0, 0.012], [0.395, 0.12, 0.11]], 16, 2.3), q.mat(ringed(col))); if (tail) { const j = q.knot(q.hips, [-0.085, 0.44, 0.2], [-0.06, 0, -0.1]); q.put(j, slab([[-0.062, 0.03], [0.062, 0.03], [0.072, -0.26], [-0.072, -0.26]], 0.035, 0.012), q.mat(tail)); q.sway(j, 0.05); } };
const collar = (q, map, r = [0.24, 0.21]) => q.put(q.hips, rings([[0.515, 0.12, 0.11], [0.5, 0.17, 0.15], [0.44, ...r]], 16, 2.6), q.mat(map));
const bow = (q, col, y = 0.42, z = 0.19, k = 1) => { const m = q.mat(solid(col)), j = q.knot(q.hips, [0, y, z]); j.scale.setScalar(k); for (const s of [-1, 1]) { q.put(j, slab([[0, 0.02], [s * 0.1, 0.055], [s * 0.11, -0.035], [0, -0.02]], 0.03, 0.02), m); q.put(j, slab([[s * 0.005, -0.01], [s * 0.035, -0.01], [s * 0.075, -0.13], [s * 0.03, -0.14]], 0.02, 0.008), m); } q.put(j, dome(0.026), m); return j; };
const skins = ['#f3e3d3', '#f6e4d2', '#eed9c4', '#f4ebe6', '#f5e0cd', '#efe2da', '#f3dcc6', '#f7ead9'];

// ------------------------------------------------------------ 여덟 명
const DUFFLE = '#4a5064';
const KIDS = [
  { // 딸기: 옆으로 하나 묶은 딸기우유색 머리, 남색 떡볶이 코트
    hair: '#a87f86', hairD: '#5d3f4b', eye: '#8b5a52', fringe: 'sweep', mouth: 'w', side: [[-1, 0.62], [1, 0.86]], sleeve: DUFFLE, cuff: mix(DUFFLE, '#ffffff', 0.12), legs: shoes('#57535c', '#6b4335', { lace: '#e6dac6' }), rest: [0.36, 0.16, 0.06, 0.05, 0.06],
    coat: coat(DUFFLE, (g, w, h, d) => {
      seam(g, DUFFLE, [[M + 16, 0], [M + 18, h]]); for (const s of [-1, 1]) seam(g, DUFFLE, [[M + s * 62, 20], [M + s * 74, 130, M + s * 78, h]]);
      for (const s of [-1, 1]) { const x = M + s * 60 - 22; g.fillStyle = rgb(d, 0.5); g.fillRect(x + 1, 156, 46, 15); g.fillStyle = mix(DUFFLE, '#ffffff', 0.09); g.fillRect(x, 150, 46, 15); line(g, d, 2, [[x, 150], [x + 46, 150], [x + 46, 165], [x, 165], [x, 150]]); oval(g, '#a8957f', x + 23, 157.6, 3); }
      for (const y of [72, 112, 196]) { line(g, '#8f7a66', 3.4, [[M - 12, y], [M + 44, y]]); line(g, '#c7b49c', 1.6, [[M - 12, y - 0.8], [M + 44, y - 0.8]]); oval(g, '#6b4b38', M + 17, y + 1.2, 11, 4.6); oval(g, '#e6dac6', M + 16, y, 10.4, 4); }
    }),
    build(q) {
      q.put(q.hips, rings(HOOD, 12, 2.3), q.mat(tube(DUFFLE)));
      scarf(q, '#e6dac6', paint(64, 128, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#bfae98'], [0.25, '#e6dac6'], [1, '#d6c8b2']]); g.fillRect(0, 0, w, h); for (const y of [74, 88]) { g.fillStyle = '#b8433f'; g.fillRect(0, y, w, 7); } for (let x = 3; x < w; x += 9) line(g, '#a8957f', 2.4, [[x, 108], [x, h]]); }));
      const j = q.knot(q.head, [0.6, 0.26, -0.06], [0, 0.18, 0]);
      for (const [L, w, r, z, m] of [[0.98, 0.36, 0.34, -0.1, q.lock2], [0.8, 0.34, 0.98, -0.02, q.lock2], [1.02, 0.36, 0.62, 0.07, q.lock]]) q.put(q.knot(j, [0.02, 0, z], [0, 0, r]), slab(blade(L, w), 0.09, 0.06), m);
      q.sway(j, 0.06);
      const b = q.knot(j, [0.03, 0.03, 0.14], [0.1, 0.3, 0]); // 딸기 방울
      q.put(b, rings([[0.07, 0.03, 0.03], [0.05, 0.085, 0.075], [-0.02, 0.09, 0.08], [-0.1, 0.045, 0.04], [-0.125, 0.004, 0.004]], 12, 2), q.mat(paint(64, 48, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#cf5c54'], [0.5, '#bf4744'], [1, '#7d2628']]); g.fillRect(0, 0, w, h); for (let y = 0; y < 4; y += 1) for (let x = 0; x < 8; x += 1) oval(g, '#ecd3a2', x * 8 + (y % 2) * 4 + 2, 12 + y * 9, 1, 1.6); })));
      q.put(b, slab([[0, 0.12], [0.03, 0.08], [0.09, 0.075], [0.05, 0.045], [-0.05, 0.045], [-0.09, 0.075], [-0.03, 0.08]], 0.09, 0.02), q.mat(solid('#6f8a5c')));
    },
  },
  { // 병아리: 노란 유치원 모자, 하늘색 원복, 동그란 눈
    hair: '#cdb07a', hairD: '#7d6038', eye: '#7a5236', ew: 27, eh: 44, lid: [12, 1, 3.4], shine: true, ex: 60, fringe: 'bowl', mouth: 'dot', back: { low: -0.26, tooth: 0.05, flare: 0.25 }, side: [[-1, 0.5, 0.1], [1, 0.5, 0.1]], hatch: true, sleeve: '#8fa9bd', cuff: WHITE, legs: shoes('#f3dcc8', '#d9b355', { sock: '#f4f0ea', y: 86, sole: '#efe6d2' }), rest: [0.5, 0.5, 0, 0, 0],
    body: [[0.5, 0.07, 0.07], [0.475, 0.135, 0.11], [0.4, 0.18, 0.15], [0.24, 0.225, 0.185], [0.08, 0.28, 0.23], [-0.02, 0.31, 0.25], [-0.035, 0.27, 0.22], [0, 0.1, 0.1]],
    coat: coat('#8fa9bd', (g, w, h, d) => { for (let i = 0; i < 20; i += 1) line(g, rgb(d, 0.35), 3, [[(i / 20) * w + 6, 70], [(i / 20) * w + 2, h]]); g.fillStyle = rgb(d, 0.4); g.fillRect(0, 62, w, 5); button(g, M, 92, '#f1e7d4', 6); button(g, M, 128, '#f1e7d4', 6); g.fillStyle = mix('#8fa9bd', '#ffffff', 0.12); g.fillRect(M + 34, 150, 52, 44); line(g, d, 2.4, [[M + 34, 150], [M + 34, 194], [M + 86, 194], [M + 86, 150], [M + 34, 150]]); fill(g, '#e2bd5c', [[M - 86, 84], [M - 46, 84], [M - 46, 104], [M - 66, 116], [M - 86, 104]]); line(g, '#8a6a32', 2, [[M - 80, 94], [M - 52, 94]]); line(g, '#8a6a32', 2, [[M - 76, 101], [M - 56, 101]]); }),
    build(q) {
      collar(q, paint(128, 32, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#cfc6bc'], [0.5, '#f6f1ea'], [1, '#e4dbd0']]); g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(80,60,80,.5)'; g.fillRect(w / 2 - 1, 8, 2, h); }), [0.235, 0.205]);
      const hat = q.knot(q.head, [0, 0.42, -0.04], [-0.1, 0, 0]), y = '#dcb75a', m = q.mat(paint(128, 64, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, mix(y, '#ffffff', 0.14)], [0.6, y], [1, mix(y, '#6b4a2a', 0.35)]]); g.fillRect(0, 0, w, h); for (let i = 0; i < 6; i += 1) seam(g, y, [[(i / 6) * w + 11, 0], [(i / 6) * w + 11, h]]); }));
      q.put(hat, rings([[0.3, 0.004, 0.004], [0.29, 0.2, 0.19], [0.22, 0.4, 0.37], [0.08, 0.53, 0.49], [-0.03, 0.57, 0.52]], 20, 2.3), m);
      q.put(hat, rings([[-0.01, 0.56, 0.51], [-0.03, 0.62, 0.57], [-0.09, 0.78, 0.74, 0, 0.02], [-0.1, 0.78, 0.74, 0, 0.02], [-0.06, 0.6, 0.55]], 24, 2.2), q.mat(solid(y, 0.5)));
      q.put(hat, rings([[0.045, 0.555, 0.51], [-0.02, 0.585, 0.535]], 24, 2.3), q.mat(solid('#5f7f9b')));
      q.put(hat, dome(0.045), q.mat(solid('#5f7f9b')), [0, 0.3, 0]);
      const c = q.knot(hat, [0.02, 0.03, 0.53], [-0.12, 0, 0]); q.put(c, slab([[0, 0.085], [0.06, 0.055], [0.07, -0.02], [0.035, -0.07], [-0.035, -0.07], [-0.07, -0.02], [-0.06, 0.055]], 0.02, 0.015), q.mat(paint(48, 48, (g) => { g.fillStyle = '#f6e3a4'; g.fillRect(0, 0, 48, 48); oval(g, INK, 16, 20, 2.8); oval(g, INK, 32, 20, 2.8); fill(g, '#cf7a44', [[19, 25], [29, 25], [24, 32]]); }))); // 병아리반 배지
    },
  },
  { // 개구리: 방울 둘 달린 초록 비니, 카키 점퍼, 노란 장화. 늘 졸림
    hair: '#5c6a5a', hairD: '#2f3a34', eye: '#4c6b4c', ew: 33, eh: 25, lid: [22, 4, 6.4], under: true, fringe: 'messy', mouth: 'line', lip: 40, back: { low: -0.2, tooth: 0.12, flare: 0.1 }, side: [[-1, 0.46, 0.075], [1, 0.5, 0.075]], sleeve: '#7d8a62', cuff: '#4f5a42', legs: shoes('#4b4a55', '#d0a94a', { y: 58, sole: '#8a6a2a' }), rest: [0.14, 0.14, 0, 0, -0.07],
    coat: coat('#7d8a62', (g, w, h, d) => { line(g, '#c9cdb2', 5, [[M, 0], [M, h]]); for (let y = 4; y < h; y += 6) { g.fillStyle = '#6a6f58'; g.fillRect(M - 2, y, 4, 2.4); } g.fillStyle = '#e6d9b0'; g.fillRect(M - 4, 70, 8, 14); for (const s of [-1, 1]) { const x = M + s * 58; fill(g, mix('#7d8a62', '#ffffff', 0.08), [[x - 28, 140], [x + 28, 140], [x + 30, 196], [x - 30, 196]]); line(g, d, 2.4, [[x - 28, 140], [x + 28, 140], [x + 30, 196], [x - 30, 196], [x - 28, 140]]); fill(g, mix('#7d8a62', '#ffffff', 0.14), [[x - 31, 136], [x + 31, 136], [x + 29, 154], [x, 160], [x - 29, 154]]); line(g, d, 2, [[x - 31, 136], [x - 29, 154], [x, 160], [x + 29, 154], [x + 31, 136]]); button(g, x, 150, '#4f5a42', 3.6); } }),
    build(q) {
      scarf(q, '#c8b48c');
      const c = '#6f9160', knit = q.mat(paint(256, 96, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, mix(c, '#ffffff', 0.1)], [0.6, c], [1, mix(c, '#24342a', 0.3)]]); g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 10) for (let y = 4; y < h; y += 8) line(g, rgb(mix(c, '#24342a', 0.6), 0.45), 1.8, [[x, y], [x + 5, y + 5], [x + 10, y]]); })), hat = q.knot(q.head, [0, 0.3, -0.05], [-0.16, 0, 0]);
      q.put(hat, rings([[0.37, 0.004, 0.004], [0.355, 0.22, 0.2], [0.26, 0.46, 0.41], [0.12, 0.6, 0.53], [0.0, 0.64, 0.57]], 22, 2.5), knit);
      q.put(hat, rings([[0.06, 0.64, 0.575], [0.05, 0.665, 0.6], [-0.08, 0.67, 0.605], [-0.09, 0.62, 0.55]], 22, 2.6), q.mat(paint(256, 32, (g, w, h) => { const e = mix(c, '#24342a', 0.2); g.fillStyle = lin(g, 0, 0, 0, h, [[0, mix(e, '#ffffff', 0.16)], [1, mix(e, '#24342a', 0.35)]]); g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 8) line(g, rgb('#24342a', 0.45), 2.6, [[x, 0], [x, h]]); })));
      const pom = q.mat(paint(64, 64, (g, w, h) => { g.fillStyle = mix(c, '#24342a', 0.12); g.fillRect(0, 0, w, h); for (let i = 0; i < 150; i += 1) { const x = (i * 37) % 64, y = (i * 23) % 64; line(g, i % 3 ? mix(c, '#ffffff', 0.25) : mix(c, '#24342a', 0.45), 2, [[x, y], [x + ((i * 7) % 9) - 4, y + 5]]); } }));
      for (const s of [-1, 1]) { const j = q.knot(hat, [s * 0.34, 0.28, 0.1], [0, 0, -s * 0.3]); q.put(j, dome(0.15, 0.95), pom, [0, 0.07, 0]); q.sway(j, 0.06, 2.6); }
    },
  },
  { // 주먹밥: 쌀처럼 하얀 단발, 새까만 교복
    hair: '#d9d3cd', hairD: '#8d8288', eye: '#6d6470', ew: 17, eh: 46, lid: [12, 0.6, 5], square: true, ex: 55, fringe: 'level', mouth: 'line', lip: 41, back: { low: -0.42, tooth: 0.03, flare: 0.32 }, side: [[-1, 0.66, 0.11], [1, 0.66, 0.11]], blush: '#d9a9a4', gloss: 0.8, sleeve: '#34303a', cuff: '#ece6de', legs: shoes('#2f2b34', '#e4ddd4', { y: 88, sole: '#8f8790', cuffed: false }), rest: [0.1, 0.1, 0.1, 0.1, 0],
    coat: coat('#34303a', (g, w, h) => { const c = '#34303a'; seam(g, c, [[M + 10, 0], [M + 10, h]]); for (const y of [60, 98, 136, 174]) button(g, M - 6, y, '#c9a65a', 5.4); for (const s of [-1, 1]) { seam(g, c, [[M + s * 62, 20], [M + s * 72, 130, M + s * 80, h]]); g.fillStyle = '#4a4552'; g.fillRect(M + s * 58 - 18, 168, 36, 6); } g.fillStyle = '#ece6de'; g.fillRect(M + 40, 84, 24, 7); fill(g, '#b8433f', [[M + 47, 91], [M + 57, 91], [M + 52, 100]]); }),
    build(q) {
      q.put(q.hips, rings([[0.56, 0.12, 0.11], [0.555, 0.15, 0.135], [0.46, 0.17, 0.15], [0.45, 0.12, 0.11]], 14, 2.4), q.mat(paint(128, 32, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#ece6de'], [0.16, '#ece6de'], [0.17, '#403b47'], [1, '#26222b']]); g.fillRect(0, 0, w, h); })));
      const m = q.mat(solid('#2c2832', 0.2)); // 김 같은 까만 핀 둘과 매실 한 알
      for (const [y, x, r] of [[0.21, 0.34, 0.5], [0.12, 0.37, 0.42]]) q.put(q.head, slab([[-0.13, 0.026], [0.13, 0.03], [0.13, -0.026], [-0.13, -0.03]], 0.03, 0.02), m, [x, y, 0.5], [0, 0.42, r - 0.3]);
      q.put(q.head, dome(0.055, 0.9), q.mat(solid('#b8433f')), [0.53, 0.2, 0.42]); const up = q.knot(q.head, [0.02, 0.55, 0]); for (const [r, L] of [[0.62, 0.3], [-0.42, 0.22]]) q.put(q.knot(up, [0, 0, 0], [0, 0, -r]), slab([[-0.06, 0], [0.06, 0], [0.07, L * 0.55], [r * 0.2, L], [-0.05, L * 0.55]], 0.07, 0.03), q.lock); q.sway(up, 0.06, 3); // 뻗친 머리
    },
  },
  { // 여우: 끝이 까만 양갈래, 세일러복, 웃는 눈
    hair: '#b87f54', hairD: '#6a3f2c', tip: '#3b2a2c', eye: '#a8672f', ew: 31, eh: 33, lid: [15, -5, 6], lash: true, fringe: 'part', mouth: 'fang', grin: 'grin', side: [[-1, 0.6, 0.075], [1, 0.6, 0.075]], back: { low: -0.24, tooth: 0.12 }, sleeve: '#e9e2d6', cuff: '#46506e', legs: shoes('#f1dac6', '#5a3a30', { sock: '#3a3f58', y: 88 }), rest: [0.12, 0.3, 0.2, 0.2, 0.06],
    coat: coat('#e9e2d6', (g, w, h) => { fill(g, '#46506e', [[M - 74, -4], [M + 74, -4], [M + 6, 92], [M - 6, 92]]); line(g, '#efe9e0', 3, [[M - 62, -4], [M - 4, 82]]); line(g, '#efe9e0', 3, [[M + 62, -4], [M + 4, 82]]); fill(g, '#d9cfc2', [[M - 30, -4], [M + 30, -4], [M, 46]]); pleats(g, 132, '#46506e'); g.fillStyle = '#efe9e0'; g.fillRect(0, 232, w, 4); }, false),
    build(q) {
      collar(q, paint(256, 48, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#333a52'], [1, '#4c5777']]); g.fillRect(0, 0, w, h); g.fillStyle = '#efe9e0'; g.fillRect(0, 34, w, 4); }), [0.25, 0.22]); bow(q, '#b8433f', 0.4, 0.225, 1.25);
      for (const s of [-1, 1]) { const j = q.knot(q.head, [s * 0.52, 0.34, -0.12], [0, s * 0.3, 0]); for (const [L, w, r, z, m] of [[1.0, 0.36, 0.5, -0.05, q.lock2], [1.06, 0.4, 0.26, 0.04, q.lock]]) q.put(q.knot(j, [s * 0.05, 0, z], [0, 0, s * r]), slab(blade(L, w), 0.11, 0.07), m); q.put(j, rings([[0.05, 0.05, 0.05], [0.04, 0.1, 0.1], [-0.04, 0.1, 0.1], [-0.05, 0.05, 0.05]], 10, 2), q.mat(solid('#b8433f')), [s * 0.06, -0.02, 0], [0, 0, s * 0.5]); q.sway(j, 0.06); }
      const m = q.mat(paint(64, 64, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#3b2a2c'], [0.3, '#7d5138'], [0.6, '#b87f54'], [1, '#a8714a']]); g.fillRect(0, 0, w, h); for (const x of [18, 32, 46]) line(g, 'rgba(70,40,34,.35)', 2.4, [[32, 4], [x, 34, x + (x - 32) * 0.4, h]]); })); for (const s of [-1, 1]) { const j = q.knot(q.head, [s * 0.28, 0.5, 0.06], [0, s * 0.25, -s * 0.42]); q.put(j, slab([[-0.17, -0.04], [0.17, -0.04], [0.13, 0.12], [0.03, 0.3], [-0.03, 0.31], [-0.12, 0.13]], 0.13, 0.05), m); q.sway(j, 0.02, 1.7); } // 귀처럼 뻗친 머리
    },
  },
  { // 상어: 머리 양옆으로 튀어나온 커다란 헤드폰, 후드 집업
    hair: '#76848f', hairD: '#3a4652', eye: '#5a7488', ew: 32, eh: 31, lid: [23, 5, 7], fringe: 'swoop', mouth: 'pout', back: { low: -0.16, tooth: 0.11 }, side: [[-1, 0.42, 0.07], [1, 0.36, 0.07]], blush: '#dca79c', sleeve: '#66798a', cuff: '#4a5a69', legs: shoes('#3a3d49', '#e2ddd4', { y: 90, sole: '#b8433f', lace: '#66798a', cuffed: false }), rest: [0.08, 0.08, 0.25, 0.25, -0.05],
    coat: coat('#66798a', (g, w, h, d) => { const c = '#66798a'; fill(g, '#eae5dc', [[M - 26, -4], [M + 26, -4], [M + 12, 92], [M - 12, 92]]); fill(g, '#cfc8be', [[M - 26, -4], [M + 26, -4], [M, 30]]); line(g, '#c7cfd4', 4.6, [[M, 90], [M, h - 24]]); for (let y = 94; y < h - 24; y += 6) { g.fillStyle = '#4b5661'; g.fillRect(M - 1.8, y, 3.6, 2.4); } for (const s of [-1, 1]) { seam(g, c, [[M + s * 26, 0], [M + s * 12, 92]]); line(g, '#efe9e0', 4, [[M + s * 32, 20], [M + s * 34, 60, M + s * 30, 104]]); oval(g, '#c9c2b6', M + s * 30, 106, 3, 4); line(g, d, 3, [[M + s * 40, 150], [M + s * 70, 206]]); } g.fillStyle = rgb(d, 0.55); g.fillRect(0, h - 34, w, 34); for (let x = 0; x < w; x += 8) line(g, rgb('#ffffff', 0.1), 2, [[x, h - 32], [x, h]]); }, false),
    build(q) {
      q.put(q.hips, rings([[0.54, 0.13, 0.11, 0, -0.02], [0.53, 0.2, 0.18, 0, -0.03], [0.45, 0.235, 0.21, 0, -0.04], [0.38, 0.19, 0.18, 0, -0.05]], 14, 2.3), q.mat(tube('#5c6e7e'))); q.put(q.hips, rings(HOOD, 12, 2.3), q.mat(tube('#5c6e7e')));
      const m = q.mat(solid('#e6e1d8')), dk = q.mat(solid('#3f4a56')), rd = q.mat(solid('#b8433f'));
      q.put(q.head, sheet(22, 4, (u, v) => { const a = lerp(-92, 92, u), s = Math.sin(rad(a)), c = Math.cos(rad(a)), b = v * TAU, k = 0.05 * Math.cos(b); return [s * (0.685 + k), -0.02 + Math.max(0, c) ** 0.62 * (0.66 + k), 0.075 * Math.sin(b), u, 0.5 + 0.4 * Math.cos(b)]; }, 0.3), m);
      for (const s of [-1, 1]) { const j = q.knot(q.head, [s * 0.66, -0.04, 0.02], [0, 0, -s * Math.PI / 2]); q.put(j, rings([[0.15, 0.004, 0.004], [0.148, 0.13, 0.13], [0.12, 0.2, 0.2], [0.05, 0.22, 0.22], [0.04, 0.18, 0.18]], 18, 2), m); q.put(j, rings([[0.05, 0.19, 0.19], [0.03, 0.235, 0.235], [-0.05, 0.225, 0.225], [-0.06, 0.15, 0.15]], 18, 2), dk); q.put(j, rings([[0.158, 0.004, 0.004], [0.156, 0.07, 0.07], [0.14, 0.085, 0.085]], 14, 2), rd); }
    },
  },
  { // 문어빵: 만두머리 둘, 뱅글뱅글 안경, 앞치마
    hair: '#9d5c4c', hairD: '#57302c', eye: '#6b4335', fringe: 'bowl', mouth: 'w', lip: 47, back: { low: -0.2, tooth: 0.04 }, side: [[-1, 0.5, 0.06], [1, 0.5, 0.06]], sleeve: '#5a6379', cuff: '#efe6d8', legs: shoes('#efd6c0', '#7a4f38', { sock: '#efe9e0', y: 92, sole: '#4a2f22' }), rest: [0.3, 0.3, 0.3, 0.3, 0], ex: 56,
    own: () => {},
    coat: coat('#5a6379', (g, w, h) => { fill(g, '#efe6d8', [[M - 50, 40], [M + 50, 40], [M + 62, 120], [M + 104, 132], [M + 110, h], [M - 110, h], [M - 104, 132], [M - 62, 120]]); line(g, '#b9ab98', 2.6, [[M - 50, 40], [M + 50, 40], [M + 62, 120], [M + 104, 132], [M + 110, h]]); line(g, '#b9ab98', 2.6, [[M - 50, 40], [M - 62, 120], [M - 104, 132], [M - 110, h]]); g.fillStyle = '#d8cab6'; g.fillRect(M - 104, 124, 208, 9); for (const s of [-1, 1]) line(g, '#e2d6c4', 9, [[M + s * 46, 42], [M + s * 40, -4]]); const r = '#b8493f', y = 176; g.fillStyle = r; g.beginPath(); g.arc(M, y, 22, Math.PI, 0); g.lineTo(M + 22, y + 12); g.lineTo(M - 22, y + 12); g.fill(); for (const x of [-18, -6, 6, 18]) oval(g, r, M + x, y + 15, 6, 8); oval(g, '#f6efe2', M - 8, y - 2, 4); oval(g, '#f6efe2', M + 8, y - 2, 4); oval(g, INK, M - 7, y - 1.4, 1.8); oval(g, INK, M + 7, y - 1.4, 1.8); oval(g, '#7d2628', M, y + 7, 3, 2.6); }),
    build(q) {
      for (const s of [-1, 1]) { const j = q.knot(q.head, [s * 0.44, 0.46, -0.04], [0, 0, -s * 0.5]); q.put(j, dome(0.23, 0.9, 14), q.mat(paint(128, 64, (g, w, h) => { const { hair, hairD } = q.o; g.fillStyle = lin(g, 0, 0, 0, h, [[0, mix(hair, '#fff0e6', 0.12)], [0.5, hair], [1, hairD]]); g.fillRect(0, 0, w, h); for (let i = 0; i < 7; i += 1) line(g, rgb(hairD, 0.5), 2.4, [[i * 20, h], [i * 20 + 26, h * 0.4, i * 20 + 14, 0]]); })), [0, 0.12, 0]); q.put(j, rings([[0.0, 0.17, 0.17], [-0.02, 0.2, 0.2], [-0.07, 0.19, 0.19]], 14, 2), q.mat(solid('#c9a65a'))); q.sway(j, 0.03); }
      const ink = '#4a363a', rim = q.mat(solid('#6b4335')), DRAW = { // 눈 대신 안경알에 표정
        open: (g) => { g.beginPath(); for (let a = 0; a < 17; a += 0.2) g.lineTo(48 + Math.cos(a) * a * 2.15, 48 + Math.sin(a) * a * 2.15); g.stroke(); }, wide: (g) => { for (const r of [5, 17, 30]) { g.beginPath(); g.arc(48, 48, r, 0, TAU); g.stroke(); } },
        glad: (g) => line(g, ink, 8, [[24, 58], [48, 18, 72, 58]]), shut: (g) => line(g, ink, 7, [[24, 46], [48, 62, 72, 46]]), flat: (g) => { line(g, ink, 7, [[20, 42], [76, 42]]); fill(g, ink, [[34, 42], [62, 42], [62, 60, 48, 62], [34, 60, 34, 42]]); }, ouch: (g, s) => line(g, ink, 8, [[48 + s * 22, 28], [48 - s * 18, 48], [48 + s * 22, 68]]), sweat: (g) => oval(g, ink, 48, 50, 7, 9),
      };
      const glass = q.glass, glassOf = (e, s) => { const id = e + (e === 'ouch' ? s : ''); if (!glass.has(id)) glass.set(id, draw(96, 96, (g) => { g.fillStyle = '#f3ede2'; g.fillRect(0, 0, 96, 96); g.strokeStyle = ink; g.lineWidth = 5.4; (DRAW[e] || DRAW.open)(g, s); })); return glass.get(id); };
      for (const s of [-1, 1]) { const j = q.knot(q.head, [s * 0.235, -0.1, 0.5], [0, s * 0.16, 0]), gl = q.mat(glassOf('open', s)); q.put(j, sheet(24, 1, (u, v) => { const a = u * TAU, r = v * 0.175; return [Math.cos(a) * r, Math.sin(a) * r, 0.012, 0.5 + Math.cos(a) * v * 0.48, 0.5 + Math.sin(a) * v * 0.48]; }, 0.1), gl); q.onFace((e) => { gl.map = glassOf(e, s); }); q.put(j, new T.TorusGeometry(0.185, 0.021, 6, 22), rimOf(rim)); q.put(q.head, slab([[0, 0.012], [0.12, 0.012], [0.12, -0.012], [0, -0.012]], 0.02, 0.004), rim, [s < 0 ? -0.53 : 0.41, -0.07, 0.47], [0, s * 0.5, 0]); }
      q.put(q.head, slab([[-0.06, 0.012], [0.06, 0.012], [0.06, -0.012], [-0.06, -0.012]], 0.02, 0.006), rim, [0, -0.085, 0.53]);
    },
  },
  { // 고양이: 삼색 머리, 귀처럼 뻗친 결, 조끼와 치마
    hair: '#ddd0bd', hairD: '#8f7a6c', eye: '#5f8a68', ew: 30, eh: 42, lid: [17, -3, 5], lash: true, shine: true, fringe: 'messy', mouth: 'w', patch: [[60, 30, 58, 60, '#4d4247'], [214, 40, 54, 70, '#b9794e']], streak: [[70, 64, '#5a4d52'], [318, 58, '#c08558']], back: { low: -0.34, tooth: 0.14, flare: 0.12 }, side: [[-1, 0.66, 0.085, 0.02], [1, 0.66, 0.085, 0.02]], sleeve: '#ece5da', cuff: '#ece5da', legs: shoes('#4a4552', '#7b5a4a', { y: 92 }), rest: [0.3, 0.12, 0, 0.1, 0.08],
    coat: coat('#8d849c', (g, w, h) => { const c = '#8d849c'; fill(g, '#ece5da', [[M - 34, -4], [M + 34, -4], [M, 76]]); line(g, '#c9c0b2', 2, [[M, 20], [M, 70]]); for (const s of [-1, 1]) { line(g, '#efe6d6', 4, [[M + s * 38, -4], [M + s * 2, 82]]); line(g, '#5d5470', 3, [[M + s * 45, -4], [M + s * 4, 90]]); } for (let y = 96; y < 140; y += 12) for (let x = (y / 12) % 2 ? 6 : 0; x < w; x += 12) line(g, rgb('#5d5470', 0.3), 2, [[x, y], [x + 6, y + 6], [x + 12, y]]); g.fillStyle = '#6f667f'; g.fillRect(0, 138, w, 12); pleats(g, 150, '#5b5468', 22); for (let x = 0; x < w; x += 46) { g.fillStyle = rgb('#d9cfc2', 0.16); g.fillRect(x, 150, 12, h); } g.fillStyle = rgb('#d9cfc2', 0.2); g.fillRect(0, 196, w, 10); }, false),
    build(q) {
      collar(q, paint(128, 32, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#cfc6bc'], [1, '#f4eee5']]); g.fillRect(0, 0, w, h); }), [0.2, 0.18]); bow(q, '#b9794e', 0.42, 0.185, 0.95);
      for (const [s, c] of [[-1, '#4d4247'], [1, '#b9794e']]) { const j = q.knot(q.head, [s * 0.37, 0.44, 0.0], [0, s * 0.3, -s * 0.36]); q.put(j, slab([[-0.17, -0.02], [0.17, -0.02], [0.06, 0.2], [0.0, 0.26], [-0.08, 0.16]], 0.12, 0.05), q.mat(paint(64, 64, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, mix(c, '#ffffff', 0.08)], [1, c]]); g.fillRect(0, 0, w, h); for (const x of [18, 32, 46]) line(g, rgb('#2b2436', 0.3), 2.4, [[32, 6], [x, 34, x + (x - 32) * 0.4, h]]); }))); q.sway(j, 0.025, 1.7); }
      const j = q.knot(q.head, [-0.5, 0.18, 0.36], [0.02, -0.75, 0.5]); q.put(j, slab([[-0.1, 0], [-0.04, 0.04], [0.04, 0.03], [0.08, 0], [0.13, 0.045], [0.13, -0.045], [0.08, 0], [0.04, -0.03], [-0.04, -0.04]], 0.025, 0.02), q.mat(solid('#7f9bb0'))); // 생선 머리핀
    },
  },
];
/** 고리 모양에는 구운 그늘이 없어서 하얗게 채움 */
function rimOf(m) { const n = m.clone(); n.vertexColors = false; return n; }
export const DOLLS = KIDS.map((k, i) => ({ skin: skins[i], ...k }));
