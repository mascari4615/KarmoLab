/** 할머니 말씀 따라 하기. 한여름 시골 마당, 평상 앞에 고추 소쿠리와 바닷물 대야와 상추 상자.
 *  할머니 차례엔 마당이 어두워지고 할머니가 파리채로 하나씩 내리침. 내 차례엔 해가 들고 내가 가운데로 나감 */
import { T, pix, mat, mesh, loft, mix } from '../kit.mjs';
import { paint, fade, plain, skinOf, stack, shell, grid, around, ball, person } from '../who.mjs';
import { sky, lights, word } from '../town.mjs';
import { Folk } from '../skin.mjs';
import { GAMES } from '../../games.mjs';
import { BTN, INK } from '../../ui.mjs';

const IX = [-1.22, 0, 1.22], IZ = 1.06, FY = 0.36, SZ = 1.15; // 물건 셋의 자리, 평상 높이, 사람 크기
const NAME = ['고추', '바닷물', '상추'];
let sd = 11; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
const lerp = (a, b, k) => a + (b - a) * k, sat = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { const k = sat(x); return k * k * (3 - 2 * k); };
const tile = (tex, x, y) => { tex.repeat.set(x, y); return tex; };
const box = (w, h, d, m, p) => mesh(new T.BoxGeometry(w, h, d), m, p);
const flat = (w, h, m, p) => { const o = mesh(new T.PlaneGeometry(w, h), m, p); o.rotation.x = -Math.PI / 2; return o; };
const pen = (g, col, w, pts) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(pts[0], pts[1]); if (pts.length === 6) g.quadraticCurveTo(...pts.slice(2)); else for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke(); };
const dab = (g, col, x, y, r, q = r) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, r, q, 0, 0, 7); g.fill(); };
/** 같은 재료인 도형 여럿을 하나로. [도형, 자리, 돌림, 크기] */
const fuse = (list) => {
  const A = { position: [], normal: [], uv: [], color: [] }, I = [], o = new T.Group(); let n = 0;
  for (const [geo, p = [0, 0, 0], r = [0, 0, 0], k = 1] of list) {
    o.position.set(...p); o.rotation.set(...r); if (k.length) o.scale.set(...k); else o.scale.setScalar(k); o.updateMatrix();
    const g = geo.clone().applyMatrix4(o.matrix); for (const a in A) if (g.attributes[a]) for (const v of g.attributes[a].array) A[a].push(v);
    for (const i of g.index.array) I.push(i + n); n += g.attributes.position.count;
  }
  const g = new T.BufferGeometry(); for (const a in A) if (A[a].length) g.setAttribute(a, new T.Float32BufferAttribute(A[a], a === 'uv' ? 2 : 3)); g.setIndex(I); return g;
};

// ------------------------------------------------------------ 할머니
const flower = (g, x, y, r, c, mid = '#f4d36a') => { for (let i = 0; i < 5; i += 1) dab(g, c, x + Math.cos(i * 1.257) * r, y + Math.sin(i * 1.257) * r, r * 0.72); dab(g, mid, x, y, r * 0.55); };
const bloom = (base, w = 128, h = 64, n = 5, low = 0) => paint(w, h, (g) => { // 몸뻬 꽃무늬
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h / 11; y += 1) for (let x = 0; x < w / 13; x += 1) { const a = x * 13 + (y % 2) * 6.5 + 2, b = y * 11 + 3, k = (x * 3 + y * 5) % n; dab(g, '#7f9f6b', a + 4.6, b + 2, 2.4, 1.1); flower(g, a, b, 2.5, ['#e893a8', '#f3e4cf', '#e9b061', '#c79bd6', '#e893a8'][k]); }
  if (low) { g.fillStyle = fade(g, h, [[0.4, 'rgba(60,40,90,0)'], [1, `rgba(60,40,90,${low})`]]); g.fillRect(0, 0, w, h); }
});
const SKIN = '#efcaa4', FOLD = '#b9805f';
/** 할머니 얼굴. calm 근엄, call 호통, mad 등짝, good 흐뭇, eye 째려봄 */
const look = (k) => paint(88, 70, (g, W, H) => {
  const sh = mix(SKIN, '#b45f6a', 0.3); g.fillStyle = fade(g, H, [[0, sh], [0.34, sh], [0.5, SKIN], [0.86, SKIN], [1, sh]]); g.fillRect(0, 0, W, H);
  for (const s of [-1, 1]) { const q = g.createRadialGradient(44 + s * 27, 56, 1, 44 + s * 27, 56, 9); q.addColorStop(0, 'rgba(226,96,96,.55)'); q.addColorStop(1, 'rgba(226,96,96,0)'); g.fillStyle = q; g.fillRect(44 + s * 27 - 10, 46, 20, 20); }
  for (const [y, w] of [[25.5, 9], [28.8, 11], [32, 7]]) pen(g, FOLD, 1.1, [44 - w, y + 0.6, 44, y - 1.2, 44 + w, y + 0.6]); // 이마 주름
  for (const s of [-1, 1]) {
    const x = 44 + s * 18.5, up = k === 'eye' && s > 0 ? -4 : 0;
    pen(g, '#857b88', 4, k === 'good' ? [x - s * 8, 35.5, x + s, 31.5, x + s * 9, 36] : k === 'mad' ? [x - s * 10.5, 41, x + s * 9, 32.5] : [x - s * 9, 38.6 + up, x + s, 34.6 + up, x + s * 9.6, 35.6 + up]);
    for (const j of [0, 1, 2]) pen(g, FOLD, 1, [x + s * 12.6, 44 + j * 2.4, x + s * 16, 42.6 + j * 3.6]); // 눈가
    if (k === 'good') pen(g, INK, 3.4, [x - 8.4, 46.6, x, 38.6, x + 8.4, 46.6]);
    else if (k === 'mad') { dab(g, INK, x, 47, 9.4, 8.6); dab(g, '#fffaf0', x, 47, 7.6, 6.8); dab(g, INK, x - 2, 47, 2.4, 2.8); for (const j of [-1, 0, 1]) pen(g, '#e0707a', 0.9, [x + s * 7, 47 + j * 2, x + s * 3.6, 47 + j * 1.2]); pen(g, INK, 3.6, [x - s * 9.6, 43.6, x + s * 9.6, 38.6]); }
    else { const w = k === 'call' ? 1.25 : 1; pen(g, INK, 3.4, [x - s * 8.6, 43.4, x + s * 0.6, 41.6, x + s * 9.4, 43.8]); dab(g, INK, x + (k === 'eye' ? -4 : 0), 46.2, 3.7, 3.7 * w); dab(g, '#fff', x - 1.2 + (k === 'eye' ? -4 : 0), 45, 1.1, 1.1); pen(g, FOLD, 1.2, [x - 6, 51.4, x, 53.4, x + 6.4, 51]); }
    pen(g, FOLD, 1.3, [44 + s * 8.4, 51.4, 44 + s * 14, 54.6, 44 + s * 12.6, 62]); // 팔자 주름
  }
  pen(g, mix(FOLD, SKIN, 0.3), 1.4, [41.4, 52, 44, 53.8, 46.6, 52]);
  if (k === 'good') { pen(g, '#96364a', 2.4, [36, 57.4, 44, 65, 52, 57.4]); } else if (k === 'call' || k === 'mad') {
    const m = k === 'mad' ? 1.24 : 1; g.fillStyle = '#7d2a3c'; g.beginPath(); g.roundRect(44 - 8.4 * m, 56, 16.8 * m, 9.8, 4); g.fill(); dab(g, '#e07a80', 44, 64.2, 4.6, 1.8);
    g.fillStyle = '#fffaf0'; g.fillRect(44 - 5.6 * m, 56, 3.6, 3); g.fillRect(48.4, 56, 3.4, 3); g.fillStyle = '#f0b52e'; g.fillRect(42.6, 56, 3.9, 3.4); // 금니
  } else pen(g, '#8a3a48', 2.3, k === 'eye' ? [38, 60.4, 45, 58.8, 50, 61.6] : [37.6, 61, 44, 57.6, 50.4, 61]);
  if (k === 'mad') { g.save(); g.translate(68, 27); for (let i = 0; i < 4; i += 1) { g.rotate(Math.PI / 2); pen(g, '#d2323f', 2, [1.6, 6, 1.8, 1.8, 6, 1.6]); } g.restore(); }
});
const curl = stack(Array.from({ length: 5 }, (_, i) => { const a = 0.16 + (i / 4) * 2.82; return [Math.cos(a) * 1.02, Math.sin(a) * 1.04, Math.sin(a) * 1.04]; }), 8);
const bead = (r, n = 6) => stack([[r, 0.001, 0.001], [r * 0.6, r * 0.8, r * 0.8], [-r * 0.1, r, r], [-r * 0.7, r * 0.7, r * 0.7], [-r, 0.001, 0.001]], n);
const gran = () => {
  const perm = skinOf(paint(64, 32, (g, w, h) => { // 롤로 만 자국. 돌돌 말린 결
    g.fillStyle = fade(g, h, [[0, '#d5cfda'], [0.4, '#b3abbb'], [1, '#6f6480']]); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i += 1) for (const [c, o, lw] of [['#665a78', 0.9, 2.2], ['#efeaf2', -0.3, 1.2]]) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); for (let a = 0.6; a < 10.4; a += 0.3) g.lineTo(8 + i * 16 + Math.cos(a) * a * 0.62, 14 + o + Math.sin(a) * a * 0.98); g.stroke(); }
  })), dark = skinOf(plain('#6f6480'));
  const pants = skinOf(bloom('#5d4468', 48, 24));
  const coat = paint(128, 64, (g) => { // 누빔 조끼, 고무줄, 몸뻬
    g.drawImage(bloom('#5d4468').image, 0, 0); g.fillStyle = '#d8a95c'; g.fillRect(0, 0, 128, 33); g.lineWidth = 0.8;
    for (let x = -40; x < 170; x += 8) { pen(g, '#b98740', 0.8, [x, 0, x + 33, 33]); pen(g, '#b98740', 0.8, [x + 33, 0, x, 33]); pen(g, '#ecc988', 0.6, [x + 1, 0, x + 34, 33]); }
    g.fillStyle = '#f0b9c4'; g.beginPath(); g.moveTo(52, 0); g.lineTo(76, 0); g.lineTo(64, 19); g.fill(); pen(g, '#a9713a', 2.4, [52, 0, 64, 19, 64, 33]); pen(g, '#a9713a', 2.4, [76, 0, 64, 19]);
    for (const y of [23, 29]) dab(g, '#7d4f34', 67, y, 1.7); g.fillStyle = '#a9713a'; g.fillRect(0, 31.4, 128, 2.4); g.fillStyle = '#3f2d4c'; g.fillRect(0, 33.8, 128, 1.6);
    g.fillStyle = '#c39348'; g.fillRect(78, 20, 12, 9); pen(g, '#a9713a', 1, [78, 20, 90, 20]); g.fillStyle = fade(g, 64, [[0.55, 'rgba(50,30,80,0)'], [1, 'rgba(50,30,80,.4)']]); g.fillRect(0, 0, 128, 64);
  });
  const p = person({
    id: 'granny', skin: SKIN, eye: 'nap', iris: '#4a3a3a', mouth: 'line', arm: '#f0b9c4', sleeve: bloom('#f0cdd0', 48, 24), shoe: '#cf8a9c', leg: '#5d4468', cuff: 0.115, coat,
    body: [[0.47, 0.11, 0.11], [0.43, 0.22, 0.19], [0.28, 0.3, 0.26], [0.17, 0.315, 0.275], [0.15, 0.28, 0.24], [0.06, 0.37, 0.32], [-0.05, 0.36, 0.31], [-0.08, 0.28, 0.24]],
    build({ head, part }) {
      const S = [0.71, 0.6, 0.61], L = [];
      part(head, shell([0.7, 0.585, 0.6], (d) => (Math.abs(d) < 50 ? 0.28 : Math.abs(d) < 100 ? -0.02 : -0.36), { n: 24, m: 5 }), dark);
      for (const [y, from, step, r, k] of [[0.58, 0, 180, 0.27, 0.25], [0.47, 0, 51.4, 0.262, 0.92], [0.28, 0, 32.7, 0.232, 1], [0.05, 60, 30, 0.222, 1], [-0.18, 80, 33, 0.2, 1], [-0.36, 130, 50, 0.19, 1]]) for (let d = from; d <= 180; d += step) for (const s of d && d < 180 ? [-1, 1] : [1]) { const [x, yy, z] = around(s * d, y, S), a = (s * d * Math.PI) / 180, up = -Math.max(0, y) * 1.3; L.push([curl, [x * k, yy, z * k - 0.03], [up * Math.cos(a), a * (y > 0.4 ? 0.6 : 1), -up * Math.sin(a) * 0.5], r * (0.95 + ((d * 7) % 5) * 0.025)]); }
      part(head, fuse(L), perm);
      for (const s of [-1, 1]) part(head, ball(0.05), skinOf(plain('#6fae9d')), [s * 0.66, -0.27, 0.2]); // 옥 귀걸이
    },
  });
  for (const l of p.legs) { const b = new T.Mesh(stack([[0.04, 0.15, 0.15], [-0.07, 0.17, 0.165], [-0.13, 0.14, 0.14], [-0.15, 0.1, 0.1]], 10), pants); l.a.add(b); }
  const F = Object.fromEntries(['calm', 'call', 'mad', 'good', 'eye'].map((k) => [k, look(k)]));
  p.face = (k) => { p.skull.material.map = F[k]; };
  return p;
};
/** 파리채. 손에서 -y 로 1 만큼 뻗음 */
const swat = (col) => {
  const net = skinOf(pix(30, 36, (g, d) => { const lo = mix(col, '#5a3f78', 0.34), hi = mix(col, '#ffffff', 0.45); d(0, 0, col, 30, 36); for (let y = 3; y < 33; y += 4) for (let x = 3; x < 27; x += 4) { g.clearRect(x, y, 3, 3); d(x - 1, y - 1, hi, 4, 1); } for (const y of [0, 35]) for (const x of [0, 29]) g.clearRect(x, y, 1, 1); d(1, 1, hi, 28, 1); d(0, 34, lo, 30, 1); d(28, 1, lo, 1, 34); d(12, 15, '#4a3c44', 4, 3); d(11, 14, '#cfd6e6', 2, 2); d(16, 14, '#cfd6e6', 2, 2); }));
  net.alphaTest = 0.5;
  const g = new T.Group(), stick = skinOf(paint(8, 48, (q, w, h) => { q.fillStyle = '#e9e2d4'; q.fillRect(0, 0, w, h); q.fillStyle = '#b8ab98'; q.fillRect(5, 0, 3, h); q.fillStyle = '#7d6f8a'; q.fillRect(0, 36, w, 12); q.fillStyle = '#a598b2'; for (let y = 37; y < 48; y += 3) q.fillRect(0, y, w, 1); })); // 손잡이엔 전기 테이프
  g.add(new T.Mesh(stack([[0.08, 0.024, 0.024], [-0.2, 0.024, 0.024], [-0.56, 0.018, 0.018]].reverse(), 6), stick));
  for (const z of [-0.012, 0.012]) g.add(new T.Mesh(grid(3, 4, (i, j) => [(i / 3 - 0.5) * 0.5, -0.5 - (j / 4) * 0.56, z + Math.sin((j / 4) * Math.PI) * 0.03, i / 3, 1 - j / 4]), net));
  g.children.forEach((x) => { x.castShadow = true; });
  return g;
};

// ------------------------------------------------------------ 마당
const yard = () => {
  const g = new T.Group(), one = (c) => mat(pix(2, 2, (q, d) => d(0, 0, c, 2, 2)));
  const soil = mat(tile(pix(128, 128, (q, d) => { // 싸리비로 쓴 흙바닥
    d(0, 0, '#dcc39c', 128, 128); for (let k = 0; k < 7; k += 1) for (let i = 0; i < 6; i += 1) { q.strokeStyle = i % 2 ? '#e6d0ac' : '#cfb48b'; q.lineWidth = 1; q.beginPath(); q.arc((k * 37) % 128, 20 + k * 19, 16 + i * 4, 3.5, 5.6); q.stroke(); }
    for (let i = 0; i < 70; i += 1) { const x = Math.floor(R() * 126), y = Math.floor(R() * 126); d(x, y, i % 3 ? '#c9ad83' : '#efe0c2', 1 + (i % 2), 1); if (i % 9 === 0) { d(x, y, '#b7a68f', 3, 2); d(x, y, '#d9ccb8', 2, 1); } }
  }), 5, 4)); g.add(flat(26, 20, soil, [0, 0, -2]));
  g.add(flat(4.5, 1.62, mat(pix(144, 52, (q, d) => { // 멍석
    for (let y = 0; y < 52; y += 1) for (let x = 0; x < 144; x += 1) { const k = (x + (y >> 1) * 3) % 6; d(x, y, k < 1 ? '#a98446' : k < 3 ? '#d2ad68' : '#c39b55'); }
    for (let x = 0; x < 144; x += 1) { d(x, 0, x % 4 < 2 ? '#8a6a3a' : '#b48c4c', 1, 3); d(x, 49, x % 4 < 2 ? '#8a6a3a' : '#b48c4c', 1, 3); } for (let y = 0; y < 52; y += 1) for (const x of [0, 141]) d(x, y, y % 4 < 2 ? '#8a6a3a' : '#b48c4c', 3, 1);
    for (let i = 0; i < 26; i += 1) d(Math.floor(R() * 140), Math.floor(R() * 50), '#ecd397', 4, 1);
  })), [0, 0.012, 1.14]));
  { // 평상
    const wood = (w, h, n) => mat(pix(w, h, (q, d) => { for (let i = 0; i < n; i += 1) { const y = Math.round((i / n) * h), k = Math.round(h / n), c = ['#c08d58', '#b98450', '#c89662', '#b27d4b'][i % 4]; d(0, y, c, w, k); d(0, y, mix(c, '#ffffff', 0.22), w, 1); d(0, y + k - 1, '#7a5236', w, 1); for (let j = 0; j < 9; j += 1) d(Math.floor(R() * w), y + 2 + Math.floor(R() * Math.max(1, k - 4)), mix(c, '#6a4028', 0.28), 6 + (j % 5) * 4, 1); for (const x of [5, w - 7]) { d(x, y + (k >> 1), '#5d4a4a', 2, 2); d(x, y + (k >> 1), '#a99a94', 1, 1); } } }));
    const top = wood(160, 64, 8), side = wood(160, 8, 1), leg = wood(8, 16, 1);
    g.add(box(4.9, 0.09, 2.0, [side, side, top, side, side, side], [0, FY - 0.045, -0.68])); g.add(box(4.7, 0.12, 0.08, side, [0, 0.24, 0.24]));
    for (const x of [-2.2, -0.75, 0.75, 2.2]) g.add(box(0.13, 0.3, 0.13, leg, [x, 0.15, 0.2]));
  }
  { // 슬레이트 지붕 집. 창호문, 툇마루, 처마에 마늘
    const wall = mat(pix(224, 112, (q, d) => {
      d(0, 0, '#f3e6cd', 224, 112); for (let i = 0; i < 60; i += 1) d(Math.floor(R() * 220), Math.floor(R() * 100), i % 2 ? '#eadabd' : '#faf0dc', 5, 1); d(0, 94, '#c7b9a4', 224, 18); for (let x = 0; x < 224; x += 16) d(x, 94, '#ab9c88', 1, 18); d(0, 94, '#dccfbb', 224, 2);
      for (const x of [0, 70, 150, 217]) { d(x, 0, '#8a5b3c', 7, 112); d(x, 0, '#a87450', 2, 112); d(x + 6, 0, '#5f3c2a', 1, 112); } d(0, 0, '#8a5b3c', 224, 7); d(0, 6, '#5f3c2a', 224, 1);
      const door = (x, w) => { d(x, 20, '#7a4e34', w, 74); d(x + 3, 23, '#fff8e4', w - 6, 50); for (let i = x + 3; i < x + w - 3; i += 6) d(i, 23, '#9a6a48', 1, 50); for (let y = 23; y < 73; y += 7) d(x + 3, y, '#9a6a48', w - 6, 1); d(x + 3, 73, '#94623f', w - 6, 18); d(x + 5, 76, '#7a4e34', w - 10, 12); d(x + 9, 40, '#f0dfb8', 7, 7); d(x + w - 6, 56, '#4a4048', 2, 4); };
      door(80, 32); door(113, 32); d(163, 26, '#7a4e34', 40, 34); d(166, 29, '#cfe6ea', 34, 28); d(182, 29, '#7a4e34', 2, 28); d(168, 31, '#eef8f8', 5, 24);
      d(16, 30, '#ffffff', 26, 34); d(16, 30, '#d8a95c', 26, 6); word(q, '8', 29, 49, 17, '#5a5470'); for (let y = 58; y < 63; y += 2) for (let x = 19; x < 40; x += 3) d(x, y, '#b9b2c4', 2, 1); d(28, 27, '#4a4048', 2, 3); // 달력
    }));
    const roof = mat(pix(128, 48, (q, d) => { for (let x = 0; x < 128; x += 1) { const k = x % 6; d(x, 0, ['#7f9aa8', '#93adb9', '#a4bcc6', '#8ea8b4', '#728c9b', '#5f7887'][k], 1, 48); } for (const y of [15, 31]) { d(0, y, '#54697a', 128, 1); d(0, y + 1, '#a4bcc6', 128, 1); } for (let i = 0; i < 40; i += 1) d(Math.floor(R() * 124), Math.floor(R() * 46), i % 2 ? '#86a08c' : '#6d8794', 3, 2); d(76, 17, '#c08a6a', 20, 14); for (let x = 76; x < 96; x += 3) d(x, 17, '#a06e54', 1, 14); }));
    g.add(box(6.4, 2.75, 2, [wall, wall, wall, wall, wall, wall], [4.0, 1.38, -4.9]));
    const rf = box(7.2, 0.08, 1.9, [roof, roof, roof, roof, roof, roof], [4.0, 2.98, -4.2]); rf.rotation.x = 0.42; g.add(rf);
    g.add(box(5.4, 0.1, 0.7, mat(pix(96, 16, (q, d) => { for (let x = 0; x < 96; x += 12) { d(x, 0, x % 24 ? '#b07d50' : '#a87448', 12, 16); d(x, 0, '#6f482f', 1, 16); } })), [4.0, 0.5, -3.6]));
    const clove = stack([[0.13, 0.012, 0.012], [0.07, 0.03, 0.03], [0.0, 0.09, 0.09], [-0.09, 0.02, 0.02]], 6), L = []; for (let i = 0; i < 11; i += 1) L.push([clove, [Math.sin(i * 2.2) * 0.1, -i * 0.085, Math.cos(i * 2.2) * 0.07], [0, i, Math.sin(i * 2.2) * 0.9]]);
    const gar = mat(pix(16, 16, (q, d) => { d(0, 0, '#f4ecdf', 16, 16); d(0, 0, '#c9b48c', 16, 5); for (let x = 1; x < 16; x += 4) d(x, 5, '#d7b9c2', 1, 11); })); for (const x of [2.05, 2.55]) g.add(mesh(fuse(L), gar, [x, 2.45, -3.72]));
  }
  { // 돌담과 호박 넝쿨
    const st = mat(tile(pix(96, 40, (q, d) => { d(0, 0, '#7d7468', 96, 40); for (let y = 0; y < 5; y += 1) for (let x = 0; x < 8; x += 1) { const a = x * 12 + (y % 2) * 6, c = ['#b7ac9c', '#a69a8a', '#c6bcab', '#9c9388'][(x * 3 + y * 5) % 4], w = 10 + ((x + y) % 2); for (const o of [0, -96]) { d(a + o, y * 8 + 1, c, w, 6); d(a + o + 1, y * 8, c, w - 2, 1); d(a + o + 1, y * 8 + 1, mix(c, '#ffffff', 0.35), w - 4, 1); d(a + o, y * 8 + 6, mix(c, '#4a3a50', 0.25), w, 1); } } }), 3, 1));
    g.add(box(9, 1.15, 0.4, st, [-4.4, 0.57, -5.4]));
    const leaf = mat(pix(64, 48, (q, d) => { for (let i = 0; i < 26; i += 1) { const x = 5 + R() * 50, y = 6 + R() * 32, c = ['#4c8f47', '#62a852', '#7cbd60', '#3e7a42'][i % 4]; for (let a = -5; a <= 5; a += 1) for (let b = -4; b <= 4; b += 1) if (a * a / 25 + b * b / 16 < 1 - ((a + b) % 3 === 0 ? 0.25 : 0)) d(Math.round(x + a), Math.round(y + b), b < -1 ? mix(c, '#ffffff', 0.18) : c); d(Math.round(x), Math.round(y - 2), mix(c, '#ffffff', 0.4), 1, 5); } for (const [x, y] of [[16, 14], [44, 22]]) { d(x, y, '#f4b23c', 6, 5); d(x + 1, y - 1, '#ffd15e', 4, 3); } }), { alphaTest: 0.5 });
    g.add(mesh(fuse([-6.6, -5.1, -3.5, -2.2, -0.7].map((x, i) => [new T.PlaneGeometry(1.9, 1.25), [x, 0.95 + (i % 2) * 0.14, -5.16 + (i % 2) * 0.05], [-0.12, 0, (i % 3 - 1) * 0.12]])), leaf));
    const pk = mat(pix(48, 24, (q, d) => { for (let x = 0; x < 48; x += 1) d(x, 0, x % 6 < 1 ? '#c9702c' : x % 6 < 4 ? '#f0a045' : '#e08a36', 1, 24); d(0, 18, '#b96428', 48, 6); })); g.add(mesh(loft([[0.32, 0.06, 0.06], [0.36, 0.22, 0.22], [0.18, 0.4, 0.4], [0, 0.26, 0.26]], 14), pk, [-1.15, 1.13, -5.4]));
  }
  { // 장독대
    const slab = mat(pix(96, 16, (q, d) => { d(0, 0, '#b3aa9e', 96, 16); d(0, 0, '#cdc5b9', 96, 3); for (let x = 0; x < 96; x += 14 + (x % 5)) d(x, 0, '#8d8478', 1, 16); }));
    g.add(box(3.4, 0.26, 1.5, slab, [-3.35, 0.13, -3.7]));
    const jar = mat(pix(96, 64, (q, d) => { const C = ['#8a4f35', '#7b442f', '#6c3a2a', '#592f25']; for (let y = 0; y < 64; y += 1) d(0, y, C[Math.min(3, y >> 4)], 96, 1); d(0, 0, '#a5674a', 96, 3); for (const y of [16, 18, 46]) d(0, y, '#4c2820', 96, 1); q.strokeStyle = '#a5674a'; q.lineWidth = 1.4; for (let x = -8; x < 100; x += 24) { q.beginPath(); q.moveTo(x, 38); q.quadraticCurveTo(x + 8, 22, x + 16, 34); q.quadraticCurveTo(x + 19, 40, x + 24, 38); q.stroke(); } d(34, 8, '#e3b797', 4, 26); d(34, 38, '#c28a68', 3, 9); }));
    const body = loft([[1, 0.3, 0.3], [0.97, 0.36, 0.36], [0.92, 0.32, 0.32], [0.72, 0.47, 0.47], [0.45, 0.46, 0.46], [0.15, 0.34, 0.34], [0, 0.28, 0.28]], 13), lid = loft([[0.2, 0.0, 0.0], [0.19, 0.08, 0.08], [0.12, 0.1, 0.1], [0.1, 0.34, 0.34], [0.03, 0.4, 0.4], [0, 0.39, 0.39]], 13);
    const J = []; for (const [x, z, k] of [[-4.5, -4, 1.15], [-3.45, -4.05, 1.3], [-2.4, -3.95, 1.0], [-3.95, -3.35, 0.72], [-2.95, -3.3, 0.62], [-2.2, -3.25, 0.5]]) J.push([body, [x, 0.26, z], [0, 0, 0], k], [lid, [x, 0.26 + k * 0.97, z], [0, 0, 0], k]); g.add(mesh(fuse(J), jar));
  }
  { // 해바라기
    const head = mat(pix(40, 40, (q, d) => { for (let i = 0; i < 40; i += 1) for (let j = 0; j < 40; j += 1) { const x = i - 19.5, y = j - 19.5, r = Math.hypot(x, y), a = Math.atan2(y, x), e = 14.5 + Math.abs(Math.sin(a * 8)) * 5; if (r < e) d(i, j, r < 8.6 ? ((i + j) % 2 ? '#6d4630' : '#8a5c3a') : r < 10 ? '#d98a2c' : Math.abs(Math.sin(a * 8)) < 0.3 ? '#e3a02e' : '#fbcf4c'); } }), { alphaTest: 0.5 }), stem = one('#5f9a4c'), lf = mat(pix(16, 16, (q, d) => { for (let y = 0; y < 16; y += 1) { const w = Math.round(Math.sin((y / 15) * Math.PI) * 6); d(8 - w, y, '#6fae54', w * 2, 1); } d(8, 1, '#a5d07c', 1, 13); }), { alphaTest: 0.5 });
    const S = [], H = [], F = []; for (const [x, z, h] of [[-5.75, -4.5, 2.7], [-5.05, -4.75, 3.05], [-2.0, -5, 2.62], [-1.45, -4.9, 2.1]]) { S.push([loft([[h, 0.035, 0.035, 0, 0.05], [0, 0.05, 0.05]], 6), [x, 0, z]]); H.push([new T.PlaneGeometry(0.95, 0.95), [x, h, z + 0.12], [0.12, 0.1, x]]); for (const [y, s] of [[0.5, 1], [0.68, -1]]) F.push([new T.PlaneGeometry(0.42, 0.55), [x + s * 0.24, h * y, z + 0.06], [0.2, 0, -s * 1.1]]); }
    g.add(mesh(fuse(S), stem)); g.add(mesh(fuse(H), head)); g.add(mesh(fuse(F), lf));
  }
  return g;
};
const hills = (c, hi, seed, tea) => pix(256, 64, (q, d) => { for (let x = 0; x < 256; x += 1) { const h = 26 + Math.sin(x * 0.031 + seed) * 13 + Math.sin(x * 0.077 + seed * 2) * 6 + Math.sin(x * 0.4) * 1.2; d(x, Math.round(64 - h), c, 1, 64); for (let y = Math.round(64 - h); y < 64; y += 1) { const k = (x * 7 + y * 13 + ((x * y) % 7)) % 11; if (tea && y > 44) { if ((y + (x >> 4)) % 4 < 2) d(x, y, hi); } else if (k < 3) d(x, y, y < 68 - h ? hi : mix(c, '#2a5a50', 0.2)); } } });

// ------------------------------------------------------------ 물건 셋
const chilli = loft([[0.27, 0.012, 0.012, 0.05], [0.18, 0.03, 0.03, 0.012], [0.17, 0.06, 0.06, 0.01], [0.04, 0.058, 0.055, -0.012], [-0.12, 0.036, 0.036, 0.016], [-0.24, 0.004, 0.004, 0.11]], 6);
const sign = (i) => pix(84, 36, (g, d) => { // 골판지에 매직
  d(0, 0, '#cba068', 84, 36); d(0, 0, '#dcb680', 84, 2); d(0, 33, '#a67c48', 84, 3); for (let x = 1; x < 84; x += 4) d(x, 34, '#7d5a34', 2, 1); for (const [x, y] of [[8, 9], [50, 27], [66, 6], [24, 28]]) d(x, y, '#bf935a', 9, 1);
  const c = BTN[i], put = (o, col) => { if (i === 0) { for (let y = -9; y <= 9; y += 1) for (let x = -9; x <= 9; x += 1) if (x * x + y * y < (9 - o) ** 2) d(16 + x, 18 + y, col); } else if (i === 1) d(8 + o, 10 + o, col, 17 - o * 2, 17 - o * 2); else for (let y = 0; y < 17 - o * 2; y += 1) d(Math.round(16 - (y + 1) * 0.55), 9 + o * 1.6 + y, col, Math.round((y + 1) * 1.1) + 1, 1); };
  put(0, mix(c, '#20183a', 0.35)); put(1.4, c); word(g, NAME[i], 55, 19, i === 1 ? 17 : 21, '#33263e'); d(26, 0, 'rgba(250,244,220,.75)', 14, 4); d(60, 0, 'rgba(250,244,220,.75)', 13, 4);
});
const rows = (h, list) => (x, y, z, u, k) => [u, 1 - list[Math.round(k * (list.length - 1))] / h]; // 고리마다 그림의 몇째 줄인지
const thing = (i) => {
  const g = new T.Group(), body = new T.Group(), o = { g, body, ms: [], fly: [] }; g.add(body);
  const lit = (map, q) => { const m = mat(map, { emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0, ...q }); o.ms.push(m); return m; };
  const c = BTN[i], lo = mix(c, '#3a1a50', 0.42), hi = mix(c, '#ffffff', 0.35);
  const toss = (geo, m, n, p0, r, up) => { for (let k = 0; k < n; k += 1) { const a = (k / n) * 6.283 + 0.4, x = new T.Mesh(geo, m); x.castShadow = true; g.add(x); o.fly.push({ x, p: [Math.sin(a) * p0, 0.42, Math.cos(a) * p0 * 0.7], v: [Math.sin(a) * r, up * (0.8 + ((k * 5) % 7) * 0.07), Math.cos(a) * r * 0.5 + 0.25], w: 9 + k * 2, a }); } };
  if (i === 0) { // 빨간 플라스틱 소쿠리에 고추
    const m = lit(pix(120, 32, (q, d) => { d(0, 0, c, 120, 32); d(0, 0, hi, 120, 2); d(0, 5, lo, 120, 1); for (let x = 1; x < 120; x += 6) for (const [y, h] of [[9, 7], [18, 7]]) { d(x, y, lo, 3, h); d(x + 3, y, hi, 1, h); } d(0, 28, lo, 120, 4); for (const x of [14, 47, 88]) d(x, 7, '#f7b9b4', 7, 1); }));
    body.add(mesh(loft([[0.36, 0.56, 0.5], [0.4, 0.61, 0.55], [0.36, 0.62, 0.56], [0.32, 0.58, 0.52], [0.04, 0.42, 0.38], [0, 0.42, 0.38], [0, 0, 0]], 20, rows(32, [3, 1, 4, 6, 28, 31, 31])), m));
    const pm = lit(pix(12, 40, (q, d) => { d(0, 0, '#c4202a', 12, 40); d(0, 0, '#5d9a45', 12, 14); d(0, 12, '#3f7a38', 12, 2); d(4, 15, '#f2685e', 2, 14); d(8, 15, '#8f1428', 2, 25); }));
    const heap = lit(pix(96, 32, (q, d) => { d(0, 0, '#8f1428', 96, 32); for (let k = 0; k < 74; k += 1) { const x = Math.floor(R() * 92), y = Math.floor(R() * 30); for (let j = 0; j < 9; j += 1) { d(x + j, y + ((j * (k % 3)) >> 2), j < 1 ? '#6fae54' : k % 2 ? '#d32f34' : '#b81f2c', 1, 2); if (j > 1 && j < 6) d(x + j, y + ((j * (k % 3)) >> 2), '#f0746a'); } } }));
    body.add(mesh(loft([[0.58, 0.001, 0.001], [0.56, 0.18, 0.17], [0.48, 0.38, 0.34], [0.34, 0.55, 0.49]], 11), heap));
    const L = []; for (let k = 0; k < 23; k += 1) { const a = k * 2.4, r = Math.sqrt(k / 23) * 0.42, w = (k % 2) * 3.14 + Math.sin(k * 5.1) * 0.75; L.push([chilli, [Math.sin(a) * r, 0.64 - r * r * 1.25 + (k % 3) * 0.02, Math.cos(a) * r * 0.88], [0, w, 1.5 + Math.sin(k * 2.3) * 0.14], [1.15, 0.86, 1.15]]); } body.add(mesh(fuse(L), pm)); toss(chilli, pm, 8, 0.24, 1.5, 3.6);
    // 고추 위에 앉은 참새
    const fm = lit(paint(96, 40, (q, w0, h0) => { q.fillStyle = '#f3e8d6'; q.fillRect(0, 0, w0, h0); q.fillStyle = '#a0633f'; q.fillRect(0, 0, w0, 10); for (const x of [-1, 1]) { q.fillStyle = '#a0633f'; q.beginPath(); q.moveTo(48 + x * 50, 0); q.lineTo(48 + x * 21, 0); q.quadraticCurveTo(48 + x * 27, 24, 48 + x * 15, 40); q.lineTo(48 + x * 50, 40); q.fill(); dab(q, '#a0633f', 48 + x * 9, 9, 9, 4.4); dab(q, '#54404a', 48 + x * 16.4, 20.4, 2.5, 2.1); dab(q, INK, 48 + x * 8.4, 16, 2.4, 2.7); dab(q, '#fff', 48 + x * 8.4 - 0.8, 15, 0.9); } for (let k = 0; k < 14; k += 1) dab(q, '#7a4a34', k % 2 ? (k * 5) % 22 : 74 + ((k * 5) % 22), 12 + (k * 3.7) % 26, 2.2, 1); for (const x of [-7, 0, 7]) pen(q, '#dcc9ae', 1, [48 + x - 1.6, 29, 48 + x, 30.6, 48 + x + 1.6, 29]); }));
    const bug = o.pet = new T.Group(), wm = lit(plain('#85513a')), bk = lit(plain('#6b5a62')); bug.add(mesh(loft([[0.17, 0, 0], [0.155, 0.09, 0.09], [0.08, 0.165, 0.16], [-0.03, 0.195, 0.185], [-0.12, 0.155, 0.15], [-0.16, 0.07, 0.07]], 12), fm)); { const n = mesh(loft([[0.12, 0.001, 0.001], [0.05, 0.032, 0.026], [0, 0.046, 0.036]], 6), bk, [0, 0.022, 0.155]); n.rotation.x = 1.75; bug.add(n); const tl = mesh(loft([[0.26, 0.05, 0.012], [0, 0.04, 0.03]], 6), wm, [0, -0.02, -0.14]); tl.rotation.x = -0.75; bug.add(tl); }
    o.wings = [-1, 1].map((x) => { const w = new T.Group(), f = mesh(loft([[0.03, 0.02, 0.05], [-0.06, 0.026, 0.09], [-0.2, 0.004, 0.03]], 6), wm); w.position.set(x * 0.175, 0.04, -0.02); w.add(f); bug.add(w); return w; }); o.seat = [0.06, 0.87, 0.14, 0.12]; g.add(bug);
  } else if (i === 1) { // 파란 고무 대야에 바닷물. 조개 해감 중
    const m = lit(pix(144, 40, (q, d) => { d(0, 0, c, 144, 40); d(0, 0, hi, 144, 5); d(0, 5, lo, 144, 1); for (const y of [15, 30]) { d(0, y, mix(c, '#20183a', 0.18), 144, 1); d(0, y + 1, mix(c, '#ffffff', 0.2), 144, 1); } for (let k = 0; k < 26; k += 1) d(Math.floor(R() * 136), 8 + Math.floor(R() * 28), k % 3 ? '#79aee6' : '#336fb8', 3 + (k % 4) * 2, 1); d(0, 36, lo, 144, 4); d(88, 13, '#c9ccd6', 11, 11); d(88, 13, '#e4e6ec', 11, 1); for (let y = 13; y < 24; y += 2) d(99, y, '#c9ccd6', 1, 1); q.save(); q.scale(0.5, 1); word(q, '할매', 98, 19, 18, '#1f2f56'); q.restore(); }));
    body.add(mesh(loft([[0.4, 0.57, 0.51], [0.44, 0.61, 0.55], [0.44, 0.65, 0.59], [0.39, 0.66, 0.6], [0.36, 0.6, 0.54], [0.04, 0.47, 0.42], [0, 0.45, 0.4], [0, 0, 0]], 22, rows(40, [4, 1, 2, 5, 7, 36, 39, 39])), m));
    const w = lit(pix(64, 64, (q, d) => { d(0, 0, '#5cb4e6', 64, 64); for (let k = 0; k < 34; k += 1) { const x = Math.floor(R() * 58), y = Math.floor(R() * 62), n = 5 + (k % 4) * 3; for (let j = 0; j < n; j += 1) d((x + j) % 64, y + Math.round(Math.sin(j * 0.9) * 1), k % 3 ? '#8fd3f4' : '#e8fbff', 1, k % 5 ? 1 : 2); } for (let k = 0; k < 14; k += 1) d(Math.floor(R() * 58), Math.floor(R() * 60), '#3f96d2', 7, 1); }));
    o.water = mesh(new T.CircleGeometry(1, 22), w); o.water.scale.set(0.585, 0.525, 1); o.water.rotation.x = -Math.PI / 2; o.water.position.y = 0.4; body.add(o.water);
    const sh = lit(pix(24, 12, (q, d) => { for (let x = 0; x < 24; x += 1) d(x, 0, x % 3 ? '#d9c3a0' : '#a9876a', 1, 12); for (const y of [3, 7]) d(0, y, '#8a6a58', 24, 1); })), S = []; for (const [x, z, r] of [[-0.4, 0.1, 0.5], [-0.27, 0.27, 1.4], [0.4, 0.05, 2.4], [0.3, 0.26, 0.2]]) S.push([bead(0.11, 10), [x, 0.42, z], [0.3, r, 0], [1.1, 0.6, 0.85]]); body.add(mesh(fuse(S), sh));
    o.gourd = mesh(loft([[0.13, 0, 0], [0.12, 0.08, 0.08], [0.06, 0.17, 0.17], [-0.03, 0.205, 0.205], [-0.04, 0.18, 0.18]], 14), lit(pix(32, 16, (q, d) => { d(0, 0, '#e3c382', 32, 16); d(0, 13, '#a87f42', 32, 3); for (let x = 2; x < 32; x += 7) d(x, 4 + (x % 3), '#f4dfae', 2, 5); for (let x = 5; x < 32; x += 9) d(x, 8, '#c9a35c', 4, 1); }))); g.add(o.gourd); // 문어가 쓴 박 바가지
    const om = lit(paint(64, 32, (q, w0, h0) => { q.fillStyle = fade(q, h0, [[0, '#dba9ae'], [0.5, '#cf979f'], [1, '#a8707f']]); q.fillRect(0, 0, w0, h0); for (let k = 0; k < 12; k += 1) dab(q, '#b9808c', (k * 17) % 64, 5 + ((k * 7) % 10), 1.1); for (const x of [-1, 1]) { dab(q, '#fffaf0', 32 + x * 5.2, 17, 3.4, 3.6); dab(q, INK, 32 + x * 5, 18, 1.9, 2.1); q.fillStyle = '#c08690'; q.fillRect(32 + x * 5.2 - 4, 12.6, 8, 3.2); pen(q, '#7d4654', 1, [32 + x * 5.2 - 3.8, 15.8, 32 + x * 5.2 + 3.8, 15.8]); } dab(q, '#8a4a5a', 32, 23.4, 2, 1.5); dab(q, '#4a2a38', 32, 23.4, 1, 0.8); }));
    const oc = o.pet = new T.Group(); oc.add(mesh(loft([[0.21, 0, 0], [0.19, 0.1, 0.1], [0.12, 0.185, 0.18], [0.02, 0.205, 0.2], [-0.09, 0.17, 0.165], [-0.15, 0.1, 0.1], [-0.16, 0, 0]], 14), om));
    const tn = loft([[0, 0.055, 0.055], [-0.08, 0.05, 0.05, 0, 0.03], [-0.13, 0.042, 0.042, 0, 0.09], [-0.12, 0.028, 0.028, 0, 0.15], [-0.07, 0.004, 0.004, 0, 0.18]], 6); oc.add(mesh(fuse([0, 1, 2, 3, 4, 5, 6].map((k) => [tn, [Math.sin(k * 0.9) * 0.1, -0.1, Math.cos(k * 0.9) * 0.1], [0, k * 0.9, 0], 1])), om)); o.seat = [0, 0.52, 0.02, 0]; g.add(oc);
    const wet = lit(pix(8, 8, (q, d) => { d(0, 0, '#a9e4fb', 8, 8); d(0, 0, '#ffffff', 8, 3); d(0, 6, '#5cb4e6', 8, 2); })); toss(loft([[0.14, 0.004, 0.004], [0.04, 0.05, 0.05], [-0.03, 0.068, 0.068], [-0.09, 0.004, 0.004]], 7), wet, 10, 0.4, 1.3, 3.5);
  } else { // 초록 상자에 상추
    const face = (w) => lit(pix(w, 34, (q, d) => { d(0, 0, c, w, 34); d(0, 0, hi, w, 3); d(0, 3, lo, w, 1); for (const y of [9, 17, 25]) for (let x = 4; x < w - 5; x += 11) { d(x, y, lo, 8, 4); d(x, y + 4, hi, 8, 1); } d(0, 31, lo, w, 3); for (const x of [0, w - 3]) { d(x, 0, mix(c, '#ffffff', 0.18), 3, 34); d(x + 2, 0, lo, 1, 34); } d((w >> 1) - 9, 7, c, 18, 9); d((w >> 1) - 8, 8, lo, 16, 5); })), F = face(104), S = face(70), dirt = lit(pix(32, 24, (q, d) => { d(0, 0, '#6b4a38', 32, 24); for (let k = 0; k < 60; k += 1) d(Math.floor(R() * 32), Math.floor(R() * 24), k % 2 ? '#543829' : '#86604a', 2, 1); }));
    body.add(box(1.2, 0.4, 0.86, [S, S, dirt, dirt, F, F], [0, 0.2, 0]));
    const rim = lit(pix(4, 4, (q, d) => { d(0, 0, hi, 4, 4); d(0, 2, c, 4, 2); })); for (const z of [-0.43, 0.43]) body.add(box(1.28, 0.07, 0.07, rim, [0, 0.4, z])); for (const x of [-0.6, 0.6]) body.add(box(0.07, 0.07, 0.86, rim, [x, 0.4, 0]));
    const leaf = lit(pix(48, 40, (q, d) => { for (let x = 0; x < 48; x += 1) { const u = (x - 23.5) / 24, top = Math.round(3 + u * u * 13 + Math.sin(x * 0.95) * 1.6 + Math.sin(x * 0.37) * 1.2), low = Math.round(39 - Math.max(0, Math.abs(u) - 0.16) * 25); for (let y = top; y < low; y += 1) { const e = Math.min(y - top, (24 - Math.abs(x - 23.5)) * 1.2); d(x, y, e < 2 ? '#8f5a68' : e < 4 ? '#7fbf52' : (x * 5 + y * 3) % 13 < 2 ? '#c9ee90' : (x * 3 + y * 7) % 17 < 2 ? '#8ccf58' : '#aee372'); } } d(22, 7, '#eefad0', 4, 33); for (const y of [12, 19, 26]) for (let k = 2; k < 16; k += 1) { d(22 - k, y - (k >> 1), '#dcf5b0'); d(25 + k, y - (k >> 1), '#dcf5b0'); } }), { alphaTest: 0.5 });
    const fan = (a0, b0, h, w) => grid(4, 4, (a, b) => { const u = a / 4 - 0.5, v = b / 4, r = a0 + b0 * v, y = b0 ? (Math.sin(r) - Math.sin(a0)) / b0 : v * Math.cos(a0), z = b0 ? (Math.cos(a0) - Math.cos(r)) / b0 : v * Math.sin(a0); return [u * w, y * h, z * h + u * u * 0.16 - 0.04 + Math.sin(a * 2.6 + b) * 0.035 * v, a / 4, v]; });
    const wide = fan(0.35, 1.25, 0.47, 0.5), tall = fan(0.1, 0.7, 0.42, 0.42), L = []; for (const [x, z, k] of [[-0.38, 0.17, 1], [0.0, 0.2, 1.06], [0.38, 0.16, 1], [-0.2, -0.16, 1.14], [0.2, -0.17, 1.12]]) for (let j = 0; j < 9; j += 1) L.push([j < 6 ? wide : tall, [x, 0.37, z], [0, j * 1.047 + (j < 6 ? 0 : j * 1.047 + 0.5) + x * 3, 0], k * (0.94 + (j % 3) * 0.06)]);
    o.leaves = mesh(fuse(L), leaf); body.add(o.leaves); toss(fan(0, 1.1, 0.42, 0.42), leaf, 8, 0.26, 1.35, 3.6);
    // 상추에 붙은 애벌레
    const wm = lit(paint(64, 16, (q, w0, h0) => { q.fillStyle = fade(q, h0, [[0, '#eef0a0'], [0.6, '#d3dd74'], [1, '#93b04c']]); q.fillRect(0, 0, w0, h0); for (const x of [2, 62, 12, 52]) dab(q, '#e2a94a', x, 8, 1.8, 1.8); for (const x of [-1, 1]) { dab(q, INK, 32 + x * 5.4, 7, 1.5, 2.1); dab(q, '#ee9a8a', 32 + x * 9.6, 10, 1.8, 1.1); } pen(q, INK, 0.9, [30.4, 10.6, 33.6, 10.6]); })), W = [[0, 0.05, 0.1, 0.125, 0], [0.11, 0, 0.03, 0.1, 3.14], [0.21, 0.05, 0, 0.1, 3.14], [0.31, 0.04, -0.03, 0.09, 3.14], [0.39, -0.01, -0.06, 0.07, 3.14]], bl = loft([[1, 0, 0], [0.7, 0.72, 0.72], [0.1, 1, 1], [-0.6, 0.8, 0.8], [-1, 0, 0]], 10);
    o.pet = mesh(fuse(W.map(([x, y, z, r, w]) => [bl, [x, y, z], [0, w, 0], r])), wm); o.seat = [0.1, 0.84, 0.24, -0.1]; g.add(o.pet);
  }
  const s = mesh(new T.PlaneGeometry(0.8, 0.343), new T.MeshToonMaterial({ map: sign(i), side: T.DoubleSide })); o.ms.push(Object.assign(s.material, { emissive: new T.Color('#ffffff'), emissiveMap: s.material.map, emissiveIntensity: 0 })); s.position.set(0, 0.15, i === 2 ? 0.52 : 0.6); s.rotation.x = -0.16; g.add(s); o.sign = s;
  g.position.set(IX[i], 0.02, IZ);
  return o;
};
const bubble = (s, col) => { const m = new T.Mesh(new T.PlaneGeometry(1.32, 0.83), new T.MeshBasicMaterial({ map: paint(108, 68, (g) => { // 말풍선. 꼬리는 왼쪽 아래
  const path = (o) => { g.beginPath(); g.roundRect(8 - o, 5 - o, 96 + o * 2, 45 + o * 2, 13); g.fill(); g.beginPath(); g.moveTo(14 - o, 38); g.lineTo(2 - o * 1.2, 63 + o); g.lineTo(34 + o, 47); g.fill(); };
  g.fillStyle = INK; path(2.6); g.fillStyle = '#fffdf6'; path(0); g.font = `900 ${s.length > 3 ? 27 : 31}px 'Gothic A1', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, 56, 29);
}, 4), transparent: true, depthTest: false })); m.renderOrder = 9; return m; };

class Yard {
  constructor() {
    const s = this.s = new T.Scene(); s.background = new T.Color('#bfe4fb');
    this.back = [[sky(), 34, 17, 0, 6.2, -17], [hills('#8fbfa4', '#a9d0ae', 1, 0), 34, 7.5, 0, 2.4, -14], [hills('#6fae6a', '#92c974', 4.2, 1), 30, 6.4, -2, 1.1, -11]].map(([map, w, h, x, y, z], i) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, alphaTest: i ? 0.5 : 0 })); m.position.set(x, y, z); s.add(m); return m; });
    s.add(yard()); this.sun = lights(s, 5.2); this.hemi = s.children.find((x) => x.isHemisphereLight); this.sun.shadow.camera.far = 24;
    this.day = [this.hemi.color.clone(), this.hemi.groundColor.clone()]; this.dusk = new T.Color('#5a4b98'); this.tone = BTN.map((c) => new T.Color(c)); this.mix = new T.Color();
    this.items = [0, 1, 2].map(thing); this.items.forEach((o) => s.add(o.g));
    this.gr = gran(); s.add(this.gr.g); this.gw = swat('#f3c33c'); this.gw.position.y = -0.08; this.gr.arms[0].b.add(this.gw);
    this.tools = new Map(); this.folk = new Folk(s, { scale: SZ, init: (p) => { const w = swat('#ef9bb4'); w.position.y = -0.08; p.arms[0].b.add(w); this.tools.set(p, w); } });
    this.say = [...NAME.map((n, i) => bubble(`${n}!`, BTN[i])), bubble('잘 봐라', INK)]; this.say.forEach((b) => s.add(b));
    // 빨랫줄. 한 짝이 한 번. 할머니가 부르면 흰 양말이 걸리고 맞히면 물이 듦
    const sock = pix(22, 30, (g, d) => { const row = (y, x, w, c) => d(x, y, c, w, 1); for (let y = 0; y < 30; y += 1) { const [x, w] = y < 17 ? [3, 11] : y < 27 ? [3 + (y > 24 ? 1 : 0), 17 - (y > 24 ? y - 23 : 0) - (y < 19 ? 2 : 0)] : [5, 11 - (y - 27) * 2]; row(y, x, w, '#fbf7ef'); row(y, x, 1, '#c9c0cf'); row(y, x + w - 2, 2, '#d9d1dc'); } for (let x = 3; x < 14; x += 2) d(x, 1, '#d3cad8', 1, 4); d(3, 6, '#a99fb4', 11, 1); d(3, 8, '#a99fb4', 11, 1); d(15, 19, '#c9c0cf', 1, 6); d(4, 22, '#d9d1dc', 4, 3); d(9, 14, '#e6dfe8', 3, 2); });
    this.dye = ['#ffffff', ...BTN.map((c) => mix(c, '#ffffff', 0.12))].map((color) => new T.MeshBasicMaterial({ map: sock, color, alphaTest: 0.5, side: T.DoubleSide }));
    const sg = new T.PlaneGeometry(0.29, 0.395); sg.applyMatrix4(new T.Group().matrix.makeTranslation(0.03, -0.2, 0)); const pg = new T.BoxGeometry(0.045, 0.13, 0.05), pm = new T.MeshBasicMaterial({ map: pix(4, 8, (g, d) => { d(0, 0, '#d9ab6c', 4, 8); d(3, 0, '#a87a45', 1, 8); d(0, 3, '#8d95a5', 4, 1); }) });
    this.socks = Array.from({ length: 11 }, () => { const j = new T.Group(), k = new T.Mesh(sg, this.dye[0]), p = new T.Mesh(pg, pm); p.position.z = 0.02; j.add(k, p); s.add(j); return { j, k }; });
    const P = []; for (let i = 0; i <= 14; i += 1) P.push([lerp(-3.2, 3.2, i / 14), 0]); this.rope = mesh(fuse(P.slice(1).map(([x], i) => { const x0 = P[i][0], y0 = this.sag(x0), y1 = this.sag(x); return [new T.BoxGeometry(Math.hypot(x - x0, y1 - y0) + 0.01, 0.022, 0.022), [(x + x0) / 2, (y0 + y1) / 2, 0.5], [0, 0, Math.atan2(y1 - y0, x - x0)]]; })), new T.MeshBasicMaterial({ color: '#5f8fa8' })); s.add(this.rope);
    for (const x of [-1, 1]) s.add(mesh(loft([[3.4, 0.035, 0.035], [0, 0.05, 0.05]], 7), mat(pix(8, 32, (g, d) => { d(0, 0, '#a98458', 8, 32); d(5, 0, '#7f5f3c', 3, 32); for (const y of [7, 19, 27]) d(0, y, '#6d4f32', 8, 1); })), [x * 3.2, 0, 0.5]));
    // 찰싹
    this.hit = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: paint(56, 56, (g) => { for (const [r, c] of [[27, INK], [24.4, '#ff5a5f'], [19, '#ffd84a'], [12.6, '#ffffff']]) { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 20; i += 1) { const a = (i / 20) * 6.2832, q = r * (i % 2 ? 0.56 : 0.86 + ((i * 7) % 5) * 0.035); g.lineTo(28 + Math.cos(a) * q, 28 + Math.sin(a) * q); } g.fill(); } }), transparent: true, depthTest: false })); this.hit.renderOrder = 8; s.add(this.hit);
    const tm = new T.MeshBasicMaterial({ color: '#a9e2fb' }); this.tears = Array.from({ length: 8 }, () => { const m = new T.Mesh(bead(0.055), tm); s.add(m); return m; });
    this.v = new T.Vector3(); this.cam = new T.PerspectiveCamera(33.5, 4 / 3, 0.1, 80);
  }

  sag(x) { return 2.93 + x * x * 0.02; }

  /** 팔과 파리채를 한 줄로 뻗어 끝이 (x, y, z) 에 닿게. k 는 채의 길이를 묶음 */
  aim(p, w, x, y, z, k = 0) {
    p.hips.updateWorldMatrix(true, false); const v = p.hips.worldToLocal(this.v.set(x, y, z)), a = p.arms[0].a; v.sub(a.position); const l = v.length();
    a.quaternion.setFromUnitVectors(DOWN, v.multiplyScalar(1 / l)); w.rotation.y = Math.atan2(FACE.dot(v.set(1, 0, 0).applyQuaternion(a.quaternion)), FACE.dot(v.set(0, 0, 1).applyQuaternion(a.quaternion))); w.scale.set(1, k || Math.max(0.7, Math.min(1.45, (l - 0.3) / 0.8)), 1);
  }

  /** q: me 0 할머니 가운데 ~ 1 내가 가운데, hit 물건마다 맞은 지 몇 초, lit 켜진 물건, dim 어두운 만큼, len 줄 길이, white 걸린 흰 양말, dyed 물든 색 [..], say 말풍선,
   *  gm 할머니 (call calm eye good mad), pm 나 (look ready good slap), k 몇 번째, dt 때린 지, wind 치켜든 만큼, to 다음에 칠 것, b 내가 누른 것, since 누른 지, f 맞은 지 */
  act(t, q, who) {
    const { me = 0, hit = [9, 9, 9], lit = -1, tint = lit, dim = 0, len = 3, white = 0, dyed = [], say = -1, sdt = 9, gm = 'calm', pm = 'look', k = 0, dt = 9, wind = 1, to = 1, b = 1, since = 9, f = 9, leap } = q, slap = pm === 'slap', V = Math.sin;
    // 빛. 할머니 차례엔 마당이 어두워지고 부른 것의 색으로 물듦
    this.mix.copy(this.dusk); if (tint >= 0) this.mix.lerp(this.tone[tint], 0.72); else if (slap) this.mix.lerp(this.tone[0], 0.6 * (1 - ease(f / 0.7))); const flash = tint >= 0 ? 0.5 : 0; // 색은 틈에도 남겨 번쩍이지 않게
    this.hemi.color.copy(this.day[0]).lerp(this.mix, dim); this.hemi.groundColor.copy(this.day[1]).lerp(this.mix, dim); this.hemi.intensity = lerp(1.75, 0.95 + flash, dim); this.sun.intensity = lerp(2.5, 0.28, dim);
    this.back.forEach((m, i) => { m.material.color.set('#ffffff').lerp(this.mix, dim * 0.86).multiplyScalar(1 - dim * 0.3); if (!i) m.material.map.offset.x = (t * 0.004) % 1; });
    // 물건
    this.items.forEach((o, i) => {
      const x = hit[i], on = lit === i, e = Math.exp(-x * 8), sp = Math.cos(x * 26) * e, hop = x < 0.26 ? V((x / 0.26) * Math.PI) * (i === 1 ? 0.27 : 0.4) : x < 0.38 ? V(((x - 0.26) / 0.12) * Math.PI) * 0.07 : 0, z = on ? 1.2 : 1 + 0.2 * Math.exp(-x * 14);
      o.body.scale.set(z * (1 + sp * 0.2), z * (1 - sp * 0.42), z * (1 + sp * 0.2)); o.body.position.y = hop; o.body.rotation.z = slap && i === b ? V(f * 40) * 0.12 * Math.exp(-f * 4) : V(x * 21) * e * 0.12; o.sign.position.y = 0.15 + hop * 0.6; o.sign.rotation.z = V(x * 24) * e * 0.3; o.sign.scale.setScalar(on ? 1.12 : 1);
      const glow = on ? 0.95 : Math.max(0, 0.6 - x * 3); for (const m of o.ms) m.emissiveIntensity = glow;
      for (const p of o.fly) { const T0 = 0.42 * (p.v[1] / 3.4), a = x / T0; p.x.visible = a < 1; if (a < 1) { p.x.position.set(p.p[0] + p.v[0] * x, 0.5 + p.v[1] * x * (1 - a), p.p[2] + p.v[2] * x); p.x.rotation.set(p.w * x, p.a, i === 1 ? 0 : p.w * 0.6 * x); } }
      { // 얹혀 있던 것들도 놀라 튀어 오름
        const a = sat(x / 0.4), up = Math.sin(a * Math.PI) * (i === 1 ? 0.42 : 0.5) + (a < 1 ? 0 : hop), [sx, sy, sz, sr] = o.seat, q = o.pet, z1 = z * (1 + (a < 1 ? 0.12 : 0)); q.position.set(sx * z, sy * z - (z - 1) * 0.12 + up + (i === 1 ? V(t * 2.2) * 0.012 : 0), sz * z); q.scale.set(z1, z1 * (1 + (a < 1 ? 0.2 * Math.cos(a * 6) : 0)), z1);
        if (i === 0) { q.rotation.set(0.06, sr + (V(t * 0.9) > 0.3 ? 0.3 : -0.12), 0); o.wings.forEach((w, k) => { w.rotation.z = (k ? 1 : -1) * (a < 1 ? 1.5 + V(x * 60) * 0.7 : 0.12); }); }
        else if (i === 1) { q.rotation.set(-0.1, V(t * 0.9) * 0.22 + a * (1 - a) * 1.6, V(t * 1.3) * 0.05); { const j = V(sat(x / 0.4) * Math.PI); o.gourd.position.set(q.position.x + j * 0.34, q.position.y + 0.13 * z1 + j * 0.06, q.position.z - 0.02); } o.gourd.scale.setScalar(z); o.gourd.rotation.set(-0.08, t * 0.1, 0.1 + V(t * 1.3) * 0.06 - V(sat(x / 0.4) * Math.PI) * 1.1); o.water.rotation.z = V(t * 0.7) * 0.2; o.water.position.y = 0.4 + V(t * 3) * 0.006; }
        else q.rotation.set(a < 1 ? -a * 6.283 : 0, sr + V(t * 1.1) * 0.12, 0);
      }
      if (o.leaves) o.leaves.rotation.z = V(t * 1.6) * 0.02;
    });
    // 빨랫줄
    const gap = Math.min(0.42, 3.7 / len); this.socks.forEach(({ j, k: m }, i) => { j.visible = i < len; const x = (i - (len - 1) / 2) * gap, c = dyed[i], n = dyed.length, now = i === n - 1 && c !== undefined, w = i === white - 1 ? dt : 9; m.visible = i < white; m.material = this.dye[c === undefined ? 0 : c + 1]; j.position.set(x, this.sag(x) + 0.02, 0.52); j.rotation.z = V(t * 1.9 + i * 0.8) * 0.06 + (slap ? V(t * 38 + i) * 0.22 * Math.exp(-f * 3) : 0); const z = 1 + (now ? 0.5 * Math.exp(-since * 9) : 0) + (w < 1 ? 0.45 * Math.exp(-w * 12) : 0) + (pm === 'ready' && i === n ? Math.abs(V(t * 6)) * 0.12 : 0); j.scale.setScalar(z); });
    // 할머니
    const g = this.gr, hop = V(sat(me) * Math.PI) * 0.3; let gx = lerp(0, 1.8, me), gz = lerp(-0.12, -1.0, me), gy = FY + hop;
    if (slap) { const z = ease(f / 0.05) * (1 - ease((f - 0.62) / 0.16)); gx = lerp(f < 0.3 ? 1.8 : 0, 0.98, z); gz = lerp(f < 0.3 ? -1 : -0.12, 0.08, z); }
    if (leap) { [gx, gy, gz] = leap; gy += V(t * 5) * 0.03; }
    const beat = gm === 'call' ? Math.exp(-dt * 11) : 0, odd = k % 2 ? 1 : -1; if (gm === 'good') gy += Math.abs(V(t * 12)) * 0.06; if (gm === 'call') gy += Math.exp(-dt * 7) * V(Math.min(1, dt / 0.16) * Math.PI) * 0.16;
    g.g.position.set(gx, gy + V(t * 2.4) * 0.008, gz); g.g.rotation.set(0, slap ? -0.55 : leap ? -0.25 : me * -0.3 * (1 - dim), leap ? 0.16 : 0); g.legs.forEach((l, i) => { l.a.rotation.x = leap ? (i ? 0.9 : -0.7) : 0; }); g.g.scale.set(SZ * (1 + beat * 0.07), SZ * (1 - beat * 0.1), SZ);
    g.hips.rotation.set(slap ? 0.12 : beat * 0.2, 0, 0); g.head.rotation.set(gm === 'eye' ? 0.1 + 0.16 * Math.exp(-since * 9) : gm === 'good' ? V(t * 12) * 0.1 : beat * 0.12, gm === 'call' ? IX[lit >= 0 ? lit : to] * 0.17 : 0, gm === 'call' ? odd * 0.07 : gm === 'eye' ? 0.06 + V(t * 1.6) * 0.03 : V(t * 1.4) * 0.03);
    const cry = f % 0.22, smack = slap && f < 0.6; g.face(slap ? (f < 0.62 ? 'mad' : 'calm') : gm === 'call' ? (dt < 0.24 ? 'call' : 'calm') : gm);
    g.arms[1].a.rotation.set(0.1, 0, 0.95 + beat * 0.5); g.arms[1].b.rotation.set(0, 0, -1.9); // 한 손은 허리
    // 나
    this.folk.hide(); const p = this.folk.get(who), w = this.tools.get(p); let px = lerp(-1.62, 0, me), pz = lerp(-1.0, -0.12, me), py = FY + hop, ry = lerp(0.18, 0, me), hx = 0, hz = 0; const lx = IX[lit >= 0 ? lit : 1]; p.sway(t);
    const jab = Math.exp(-since * 13), side = IX[b] / 1.22;
    if (slap) { const z = ease(f / 0.05) * (1 - ease((f - 0.62) / 0.16)); px = lerp(f < 0.3 ? 0 : -1.62, -0.72, z); pz = lerp(f < 0.3 ? -0.12 : -1, -0.2, z); if (smack) { py += V((cry / 0.22) * Math.PI) * 0.26; ry = -0.55; hx = 0.3 * Math.exp(-cry * 9); hz = 0.22 * Math.exp(-cry * 7); } } else { px += side * 0.3 * jab * me; hz = -side * 0.24 * jab * me; hx = 0.24 * jab * me; }
    if (pm === 'good') py += Math.abs(V(since * 11)) * 0.3; if (pm === 'ready') py += Math.abs(V(t * 5.6)) * 0.035;
    const sq = slap && smack ? Math.exp(-cry * 16) * 0.24 : jab * me * 0.13; p.g.position.set(px, py, pz); p.g.rotation.y = ry; p.g.scale.set(SZ * (1 + sq * 0.7), SZ * (1 - sq), SZ * (1 + sq * 0.7)); p.hips.rotation.set(hx, 0, hz);
    p.head.rotation.set(pm === 'look' ? 0.12 : 0.04 + jab * 0.16, pm === 'look' ? (lx - px) * 0.2 : side * 0.34 * Math.exp(-since * 6), pm === 'look' ? V(t * 2) * 0.03 : slap ? V(f * 30) * 0.1 : V(t * 2.8) * 0.03 - side * 0.1 * jab);
    p.arms[1].a.rotation.set(0, 0, slap && f < 0.7 ? 2.2 + V(f * 44) * 0.5 : pm === 'good' ? 1.8 + V(since * 22) * 0.45 : 0.75 + V(t * 5.6) * 0.08 + jab * 0.7);
    p.legs.forEach((l, i) => { l.a.rotation.x = slap && smack ? V(f * 40 + i * 3) * 0.8 : pm === 'good' ? V(since * 11 + i * 3) * 0.5 : 0; });
    if (leap) p.face('wide', 'wavy', 'sweat'); else if (slap && f < 0.74) p.face('ouch', 'wail', 'tear'); else if (pm === 'good') p.face('glad', 'grin'); else if (pm === 'ready') p.face(since < 0.1 ? 'wide' : since < 0.34 ? 'glad' : t % 2.6 < 0.1 ? 'shut' : 'open', since < 0.34 ? 'grin' : 'smile'); else p.face(lit >= 0 && dt < 0.14 ? 'wide' : 'open', lit >= 0 ? 'o' : 'line');
    // 내 파리채. 누른 순간 물건에 닿아 있음
    if (slap && f < 0.7) this.aim(p, w, px - 0.9, py + 1.7 + V(f * 40) * 0.3, pz + 0.3, 1); else if (pm === 'good') this.aim(p, w, px - 0.9, py + 2.0 + V(since * 22) * 0.12, pz + 0.4, 1);
    else { const z = me * (1 - ease((since - 0.05) / 0.16)); this.aim(p, w, lerp(px - lerp(0.62, 0.95, me), IX[b], z), lerp(py + lerp(1.9, 1.5, me) + V(t * 5.6) * 0.06, 0.74 + V(sat(since / 0.05) * 1.5) * 0.25, 1 - (1 - z) ** 4), lerp(pz + 0.62, IZ - 0.02, z), z > 0.02 ? 0 : 1); }
    // 할머니 파리채
    if (leap) this.aim(g, this.gw, gx - 0.95, gy + 2.05, gz + 0.75, 1.2); else if (smack) { const z = ease((cry - 0.045) / 0.06) * (1 - ease((cry - 0.16) / 0.06)); this.aim(g, this.gw, lerp(px + 0.42, gx - 1.0, z), lerp(py + 0.66, FY + 1.9, z), lerp(pz + 0.3, gz + 0.4, z)); }
    else { const z = gm === 'call' ? wind : 1, m = slap ? 0 : me; this.aim(g, this.gw, lerp(IX[to] * (1 - z * 0.1), gx - 1.1, m), lerp(lerp(0.74, 1.24, z), gy + 2.1 + V(t * 3.4) * 0.12 + (gm === 'good' ? V(t * 12) * 0.2 : 0), m), lerp(lerp(IZ, IZ - 0.1, z), gz + 0.8, m), m > 0.5 ? 1 : 0); } // 얼굴을 가리지 않게 낮게 치켜듦
    this.hit.visible = smack && cry < 0.1; this.hit.position.set(px + 0.62, py + 0.72, 0.6); this.hit.scale.setScalar(0.62 + cry * 5); this.hit.rotation.z = Math.floor(f / 0.22) * 0.8;
    this.tears.forEach((m, i) => { const a = (f / 0.4 + i / 8) % 1, s = i % 2 ? 1 : -1; m.visible = slap && f < 0.7 && f / 0.4 + i / 8 > 0.3; m.position.set(px + s * (0.42 + a * 0.75) - 0.1, py + 1.25 + V(a * Math.PI) * 0.4 - a * 0.5, pz + 0.72); m.scale.setScalar(1 - a * 0.5); });
    this.say.forEach((m, i) => { m.visible = i === say; if (i === say) { const z = 1 + Math.exp(-sdt * 26) * 0.5; m.position.set(1.42, 1.98 + (k % 2) * 0.1, 0.35); m.rotation.z = (k % 2 ? -1 : 1) * 0.07; m.scale.setScalar(z); } });
    // 카메라. 할머니 차례엔 낮게 올려다보고 맞을 땐 흔들림
    const c = this.cam, sh = smack ? Math.exp(-cry * 22) * 0.08 : 0; c.position.set(V(t * 90) * sh, lerp(2.42, 2.56, me), lerp(6.35, 6.5, me)); c.lookAt(V(t * 90) * sh, lerp(1.24, 1.26, me) + V(t * 70) * sh, 0);
  }
}
const DOWN = new T.Vector3(0, -1, 0), FACE = new T.Vector3(0, 0.62, 0.78); // 채의 그물이 늘 이쪽을 보게
export const demo = { loop: 3.2, hits: [[0, 1.95], [2, 2.27], [1, 2.6]], d: { list: [[0, 2, 1], [1, 0, 2, 0]], beat: 0.42 } };
// 얼굴, 고추 내리치기, 등짝 맞기 직전. 앞은 넓은 화면, 뒤는 폰
const SHOT = [[[0.12, 1.6, 2.95, 0, 1.34, -0.1, 34, 0.32], [0.1, 1.6, 4.1, 0, 1.1, -0.1, 34, 0]], [[-1.75, 1.6, 4.1, -0.72, 0.72, 1.1, 34, 0.35], [-3.1, 1.9, 4.5, -0.92, 0.62, 1.0, 34, 0]], [[0.3, 2.0, 5.5, 0.5, 1.42, -0.2, 34, 0.35], [0.15, 2.0, 6.0, 0.15, 1.72, -0.2, 34, 0]]];
export const make = () => {
  const y = new Yard(), G = GAMES.granny;
  return {
    s: y.s,
    cam: y.cam,
    set(t, s, d, who, mem) {
      if (mem.t > t || t - mem.t > 0.3) mem.hit = null; mem.t = t; mem.hit ??= [-9, -9, -9]; if (s.bAt !== undefined) mem.hit[s.b] = s.bAt;
      const lamp = G.lamp(s, t, d), B = d.beat, x = (t - s.from) / B, L = d.list[s.i], since = s.bAt === undefined ? 9 : t - s.bAt, mine = mem.hit.map((h) => t - h);
      if (x < 0 && s.bAt === undefined) return y.act(t, { dim: ease(t / 0.2), len: L.length, say: 3, sdt: t, gm: 'calm', to: L[0] }, who);
      if (x < 0) { // 맞힌 직후이거나 등짝 맞는 중
        const left = s.from - t, swap = 1 - ease((0.15 - left) / 0.15), base = { b: s.b, since, hit: mine, dim: 1 - swap, me: swap, len: L.length, to: L[0] };
        if (s.from - s.bAt > 0.6) return y.act(t, { ...base, f: since, dim: Math.max(1 - swap, ease(since / 0.05) * 0.72), pm: 'slap', gm: 'mad', white: left < 0.15 ? 0 : L.length }, who);
        const was = d.list[Math.max(0, s.i - 1)]; return y.act(t, { ...base, pm: left < 0.12 ? 'look' : 'good', gm: left < 0.12 ? 'calm' : 'good', len: left < 0.15 ? L.length : was.length, white: left < 0.15 ? 0 : was.length, dyed: left < 0.15 ? [] : was }, who);
      }
      if (lamp === -1) { const a = t - s.from - L.length * B, q = s.bAt > s.from ? since : 9, m = ease((a + B * 0.26) / (B * 0.26 + 0.06)); return y.act(t, { me: m, dim: 1 - m, len: L.length, white: L.length, dyed: L.slice(0, s.n), gm: a < 0.06 ? 'calm' : 'eye', pm: 'ready', b: s.b ?? 1, since: q, hit: q < 9 ? mine : [9, 9, 9], to: 1 }, who); }
      const k = Math.floor(x), dt = (x - k) * B, off = sat((x - k - 0.74) / 0.26), next = L[k + 1], hit = [0, 1, 2].map((i) => { for (let j = k; j >= 0; j -= 1) if (L[j] === i) return (k - j) * B + dt; return 9; });
      // 치고 나서 튕겨 오르고, 틈에 치켜들었다 다음 것으로 내려옴
      const up = 0.42 * (1 - Math.exp(-dt * 16)), wind = off > 0 ? (off < 0.45 ? lerp(up, 0.85, off / 0.45) : next === undefined ? 0.85 : lerp(0.85, 0, (off - 0.45) / 0.55)) : up;
      const m = next === undefined ? ease((off * B * 0.26) / (B * 0.26 + 0.06)) : 0;
      return y.act(t, { me: m, dim: 1 - m, lit: lamp, tint: L[k], hit, k, dt, wind, to: off > 0.45 && next !== undefined ? next : L[k], len: L.length, white: k + 1, say: lamp, sdt: dt, gm: 'call' }, who);
    },
    shot(beat, t, who, tall) {
      if (beat === 0) y.act(t, { gm: 'eye', dim: 0, len: 3, me: 0, to: 0, pm: 'look' }, who);
      if (beat === 1) { const dt = t % 0.5; y.act(t, { gm: 'call', dim: 0, len: 3, white: 1, k: 0, dt, wind: 0.42 * (1 - Math.exp(-dt * 16)), to: 0, hit: [dt, 9, 9], lit: -1 }, who); }
      if (beat === 2) y.act(t, { me: 1, len: 0, gm: 'mad', pm: 'ready', leap: tall ? [0.5, FY + 1.24, -0.85] : [1.52, FY + 0.45, -0.5] }, who);
      return SHOT[beat][+Boolean(tall)];
    },
    over(t, s, d, { card, pop, oops, GOLD }) {
      const x = (t - s.from) / d.beat, since = s.bAt === undefined ? 9 : t - s.bAt, grow = (k) => 1 + (pop(k) - 1) * 0.5;
      if (x < 0) { if (s.from - s.bAt > 0.6) { if (since < 0.7) oops('찰싹!', 0, since % 0.22); } else if (since < 0.32) card('옳지!', 64, 108, 40, { col: GOLD, z: grow(since), rot: -0.08 }); return; }
      if (G.lamp(s, t, d) !== -1) return;
      const a = t - s.from - d.list[s.i].length * d.beat, z = grow(a); card('내', 40, 92, 38, { col: GOLD, z, rot: -0.08 }); card('차례!', 58, 130, 38, { col: GOLD, z, rot: -0.08 });
    },
  };
};
