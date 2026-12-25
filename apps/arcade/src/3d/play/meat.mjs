/** 삼겹살 뒤집기. 밤 고깃집 화로에 색이 다른 불판 셋, 그 뒤에 집게 든 사람 */
import { T, pix, mat, mesh, loft, mix } from '../kit.mjs';
import { stack, paint } from '../who.mjs';
import { word } from '../town.mjs';
import { Folk } from '../skin.mjs';
import { GAMES } from '../../games.mjs';
import { BTN } from '../../ui.mjs';
const { sin, cos, min, max, abs, floor, PI } = Math;
const lim = (v, a = 0, b = 1) => min(b, max(a, v));
const TILT = 0.42, GY = 0.86, GZ = 0.78, GAP = 1.15; // 화로가 기운 만큼과 자리
const ON = 0.88, OFF = 1.12; // 완벽한 때
/** 익은 단계 열셋. 노릇한 때 앞뒤로 색이 확 바뀜 */
const STEP = [0, 0.14, 0.28, 0.42, 0.56, 0.72, 0.8, ON, 1, OFF, 1.21, 1.3, 1.4];
const stepOf = (p) => { let k = 0; while (k < 12 && p >= STEP[k + 1]) k += 1; return k; };
// [살, 비계, 껍질, 금]
const TONE = [
  ['#ec7584', '#fff0ea', '#f0bfa0', '#c24d62'], ['#ea7f88', '#ffefe6', '#efbf9f', '#c25462'], ['#e58c8a', '#fdebdc', '#eabd98', '#bd5f60'], ['#dc9a8c', '#fae5ce', '#e4b88c', '#b56e5e'], ['#d3a08a', '#f8dfbc', '#dfb07c', '#a87058'],
  ['#d0a086', '#f6dcb2', '#dcab74', '#a06a50'], ['#cd9a76', '#f5d6a2', '#d6a264', '#985f42'], ['#d2661f', '#ffdc6a', '#dc8c30', '#7e3210'], ['#c65a18', '#ffd052', '#d07c26', '#702a0c'],
  ['#8e4c26', '#c98a3c', '#8a5226', '#4c2414'], ['#6c3a24', '#9c6632', '#6c4022', '#381a12'], ['#3a2a2a', '#5a463c', '#3a2a26', '#1c1418'], ['#26202a', '#3a3238', '#262028', '#120e16'],
];
const geo = (P, U, I) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; };
const wob = (y, a) => sin(y * 0.11 + a) * 1.7 + sin(y * 0.29 + a * 2.3) * 0.9;
/** 삼겹살 한 장의 그림. 왼쪽 반이 윗면, 오른쪽 반이 불판 자국 난 아랫면 */
const meatArt = (k) => paint(128, 80, (g) => {
  const [L, F, S, D] = TONE[k], gold = k === 7 || k === 8, char = k > 10;
  const pen = (c, w, ps) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); ps.forEach(([x, y]) => g.lineTo(x, y)); g.stroke(); };
  const dab = (c, x, y, r, q = r, a = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, q, a, 0, 7); g.fill(); };
  for (const under of [0, 1]) {
    g.save(); g.translate(under * 64, 0); g.beginPath(); g.rect(0, 0, 64, 80); g.clip(); if (under) { g.translate(64, 0); g.scale(-1, 1); }
    g.fillStyle = F; g.fillRect(0, 0, 64, 80);
    for (let i = 0; i < 26; i += 1) dab(mix(F, i % 2 ? L : '#ffffff', i % 2 ? 0.16 : 0.5), 5 + (i * 23) % 56, (i * 31) % 80, 2.2, 0.8, 1.4);
    for (const [x, w, a] of [[14, 12.5, 1], [33, 11.5, 2.6], [50, 11.5, 4.1]]) { // 살코기 세 줄
      const edge = (dx, s) => { for (let j = 0; j <= 20; j += 1) { const y = (s > 0 ? j : 20 - j) * 4; g.lineTo(x + dx + wob(y, a + (dx ? 1.3 : 0)), y); } };
      g.beginPath(); edge(0, 1); edge(w, -1); g.closePath(); g.fillStyle = L; g.fill(); g.strokeStyle = mix(L, D, 0.45); g.lineWidth = 1.1; g.stroke();
      g.save(); g.clip(); for (let i = 0; i < 17; i += 1) { const y = i * 5 + (a * 3) % 5, o = (i * 7) % 5; pen(mix(L, i % 3 ? D : '#ffffff', i % 3 ? 0.34 : 0.3), 0.8, [[x + o, y], [x + o + 4, y + 2.6], [x + o + 7, y + 2.2]]); }
      for (let i = 0; i < 4; i += 1) pen(F, 1, [[x + 2 + i * 2.4, 6 + i * 19 + a * 2], [x + 4 + i * 2, 13 + i * 19 + a * 2], [x + 3 + i * 2.6, 18 + i * 19 + a * 2]]);
      if (!under) { const o = 0.9 + min(k, 9) * 0.16; for (let i = 0; i < 6; i += 1) { const y = 9 + i * 13 + a * 1.6, q = [[x + 1.4, y + 4], [x + w - 1.6, y - 2.4]]; pen(mix(F, L, 0.25), o + 1.2, q.map(([p, z]) => [p, z + 0.9])); pen(D, o, q); } } g.restore();
    }
    g.fillStyle = S; g.beginPath(); g.moveTo(0, 0); for (let y = 0; y <= 80; y += 4) g.lineTo(4.4 + wob(y, 0.4) * 0.5, y); g.lineTo(0, 80); g.fill(); pen(mix(S, D, 0.5), 0.9, Array.from({ length: 21 }, (_, j) => [4.6 + wob(j * 4, 0.4) * 0.5, j * 4])); // 껍질
    if (under) { g.globalAlpha = lim(k / 9, 0.06) * 0.8; for (let i = 0; i < 4; i += 1) pen(D, 3.4, [[0, i * 23 - 2], [64, i * 23 + 9]]); g.globalAlpha = 1; } // 불판 자국
    if (k > 4) { // 가장자리부터 눌음
      const q = lim((k - 4) / 5, 0.2) * (gold ? 0.8 : 1), c = gold ? '#a84c12' : D; for (let i = 0; i < 44; i += 1) { const u = i / 44, r = 2.4 + ((i * 13) % 5) * 0.8; g.globalAlpha = 0.62 * q; const [x, y] = u < 0.25 ? [u * 256, 0] : u < 0.5 ? [64, (u - 0.25) * 320] : u < 0.75 ? [(u - 0.5) * 256, 80] : [0, (u - 0.75) * 320]; dab(c, x, y, r * 1.5, r * 1.5); } g.globalAlpha = 1;
    }
    if (gold) for (let i = 0; i < 15; i += 1) { const x = 6 + (i * 37) % 54, y = 4 + (i * 53) % 74, r = 0.8 + (i % 3) * 0.55; dab('#a4500f', x, y + 0.4, r + 0.6); dab('#ffe89a', x, y, r); dab('#ffffff', x - 0.3, y - 0.4, r * 0.4); } // 기름 물집
    if (k > 2 && k < 11) { g.globalAlpha = gold ? 0.95 : 0.55; for (const [x, y, l] of [[9, 14, 15], [28.4, 34, 19], [47.6, 8, 13], [46.6, 52, 16], [10, 56, 12]]) { pen('#fffbe8', gold ? 1.7 : 1.1, [[x, y], [x + 0.9, y + l * 0.5], [x + 0.3, y + l]]); dab('#fffbe8', x + 0.4, y + l + 3, gold ? 1 : 0.6); } g.globalAlpha = 1; } // 윤기
    if (k === 9 || k === 10) for (let i = 0; i < 14; i += 1) { g.globalAlpha = 0.5; dab('#1e1216', (i * 29) % 64, (i * 47) % 80, 3 + (i % 4) * 1.5, 2 + (i % 3), i); g.globalAlpha = 1; }
    if (char) { for (let i = 0; i < 15; i += 1) { const x = (i * 27) % 62, y = (i * 43) % 78; pen(k > 11 ? '#ff7a2c' : '#d9502a', k > 11 ? 1.5 : 1, [[x, y], [x + 5, y + 3], [x + 6, y + 8], [x + 11, y + 10]]); pen('#6d6670', 0.9, [[x + 3, y - 3], [x + 8, y - 2], [x + 10, y + 2]]); } for (let i = 0; i < 24; i += 1) dab('#8d8690', (i * 19) % 64, (i * 37) % 80, 0.7); }
    if (k < 11) for (let i = 0; i < 16; i += 1) { g.fillStyle = i % 3 ? '#4a3230' : '#ffffff'; g.fillRect(8 + (i * 31) % 50, 5 + (i * 23) % 70, 0.9, 0.9); } // 소금과 후추
    g.restore();
  }
});
/** 휘어지는 고기 한 장. 점마다 [가로 -1~1, 세로 -1~1, 위아래] 를 갖고 있다가 bend 로 모양을 냄 */
const slab = (NX = 9, NB = 4, NZ = 12) => {
  const a = [], P = [], U = [], I = [], n = NX + NB + 3;
  for (let j = 0; j <= NZ; j += 1) for (let i = 0; i < n; i += 1) {
    const top = i <= NX || i === n - 1, x = i === n - 1 ? -1 : top ? (i / NX) * 2 - 1 : 1 - ((i - NX - 1) / NB) * 2, z = -cos((j / NZ) * PI) * 0.42 + ((j / NZ) * 2 - 1) * 0.58;
    a.push(x, z, (top ? 1 : -1) * (1 - abs(x) ** 7 * 0.45) * (j && j < NZ ? min(1, 0.55 + min(j, NZ - j) * 0.3) : 0)); P.push(0, 0, 0);
    U.push(i === n - 1 ? 1 : top ? (x + 1) / 4 : 0.5 + (1 - x) / 4, 0.985 - ((z + 1) / 2) * 0.97);
  }
  for (let j = 0; j < NZ; j += 1) for (let i = 0; i < n - 1; i += 1) { const p = j * n + i, q = p + n; I.push(p, q, p + 1, q, q + 1, p + 1); }
  const g = geo(P, U, I); g.userData.a = a;
  return g;
};
/** w, l 반 너비와 반 길이, h 두께, curl 가장자리가 말린 만큼, wave 울퉁불퉁, ph 그 흐름, flop 앞뒤로 접힘 */
const bend = (m, { w = 0.42, l = 0.5, h = 0.07, curl = 0, wave = 0, ph = 0, flop = 0 }) => {
  const g = m.geometry, a = g.userData.a, A = g.attributes.position.array, k = 1 - abs(curl) * 0.35;
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i], z = a[i + 1];
    A[i] = x * w * (1 - z ** 8 * 0.13) * k * (1 + sin(z * 7 + 1) * 0.025); A[i + 2] = z * l * (1 - x ** 8 * 0.08) * k;
    A[i + 1] = curl * (x * x * 0.62 + z * z * 0.7 + x * z * 0.18) + wave * (sin(z * 5.2 + ph) * 0.6 + sin(x * 3.4 - ph * 1.3) * 0.5) + flop * z * z + a[i + 2] * h;
  }
  g.attributes.position.needsUpdate = true; g.computeVertexNormals();
};
/** 익은 정도에서 나오는 모양 */
const shapeOf = (p, t, i) => {
  if (p >= 1.3) return { w: 0.36, l: 0.42, h: 0.05, curl: 0.1, wave: 0.06, ph: i * 2 };
  if (p >= OFF) return { w: 0.39, l: 0.45, h: 0.07, curl: 0.24, wave: 0.035, ph: i };
  if (p >= ON) return { w: 0.43, l: 0.49, h: 0.1, curl: 0.27 + sin(t * 34 + i) * 0.045, wave: 0.035, ph: t * 26 };
  const k = lim(p / ON); return { w: 0.43 - k * 0.03, l: 0.51 - k * 0.04, h: 0.062 + k * 0.025, curl: k * k * 0.07, wave: 0.008 + k * 0.022, ph: t * (3 + k * 9) + i * 2 };
};
/** 모서리가 둥근 네모 고리를 쌓은 틀. [높이, 가로, 앞뒤, 모서리] */
const tray = (rings, q = 5) => {
  const P = [], U = [], I = [], n = 4 * (q + 1) + 1, m = rings.length - 1;
  rings.forEach(([y, rx, rz, R], j) => { for (let i = 0; i < n; i += 1) { const c = floor(i / (q + 1)) % 4, a = ((i % (q + 1)) / q) * PI / 2, [u, w] = [[-sin(a), -cos(a)], [-cos(a), sin(a)], [sin(a), cos(a)], [cos(a), -sin(a)]][c], x = (c > 1 ? 1 : -1) * (rx - R) + u * R, z = (c % 3 ? 1 : -1) * (rz - R) + w * R; P.push(x, y, z); U.push(0.5 + Math.atan2(x, z) / PI / 2 || 0, 1 - j / m); } U[U.length - 2] = 1; });
  for (let j = 0; j < m; j += 1) for (let i = 0; i < n - 1; i += 1) { const a = j * n + i, b = a + n; I.push(a, b, a + 1, b, b + 1, a + 1); }
  return geo(P, U, I);
};
const flat = (c, o) => new T.MeshBasicMaterial({ color: c, ...o });
const puffArt = (c, lt, dk) => paint(32, 32, (g) => { const B = [[16, 18, 10], [9, 19, 6.4], [23, 19, 6.6], [12, 12, 6.4], [20, 11, 7]]; const lay = (col, o, dx, dy) => { g.fillStyle = col; for (const [x, y, r] of B) { g.beginPath(); g.arc(x + dx, y + dy, r + o, 0, 7); g.fill(); } }; lay(dk, 1, 0, 0.6); lay(c, 0, 0, 0); g.save(); g.beginPath(); for (const [x, y, r] of B) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); } g.clip(); lay(lt, -3.4, -1.6, -2); g.restore(); });
const wispArt = (w) => paint(24, 48, (g) => { for (const [c, k] of [['#e4c79a', w + 2], ['#ffffff', w]]) { g.strokeStyle = c; g.lineWidth = k; g.beginPath(); g.moveTo(11, 45); g.bezierCurveTo(1, 34, 21, 28, 12, 17); g.bezierCurveTo(7, 10, 13, 3, 18, 7); g.bezierCurveTo(20, 10, 16, 12, 15, 10); g.stroke(); } });
const outlined = (g, s, x, y, px, c, o) => { for (let a = 0; a < 8; a += 1) word(g, s, x + Math.round(cos(a * PI / 4) * 2), y + Math.round(sin(a * PI / 4) * 2), px, o); word(g, s, x, y, px, c); };
/** 가게 안. 뒤로 갈수록 어둡고 색을 죽임 */
const room = (s) => {
  const wall = mesh(new T.PlaneGeometry(30, 6.2), new T.MeshBasicMaterial({ map: pix(300, 124, (g, d) => {
    d(0, 0, '#5b4a50', 300, 124); for (let x = 0; x < 300; x += 12) d(x, 0, '#55454c', 6, 124); // 줄무늬 벽지
    d(0, 74, '#3c2b30', 300, 50); for (let x = 0; x < 300; x += 15) { d(x, 76, '#4a3536', 13, 46); d(x, 76, '#5a4140', 13, 1); for (let i = 0; i < 4; i += 1) d(x + 2 + (i * 5 + x) % 10, 80 + i * 9, '#412d30', 1, 8); } d(0, 72, '#6d4f46', 300, 3);
    for (const [cx, k] of [[70, 1], [150, 1.1], [232, 1]]) { g.globalCompositeOperation = 'lighter'; for (let r = 44; r > 6; r -= 7) { g.fillStyle = 'rgba(70,42,18,.16)'; g.beginPath(); g.ellipse(cx, 26, r * 1.1 * k, r * 0.8, 0, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over'; }
    for (const [x, y, w, h] of [[40, 8, 5, 30], [118, 5, 4, 24], [210, 10, 6, 34]]) { g.fillStyle = 'rgba(40,24,30,.16)'; g.fillRect(x, y, w, h); g.fillRect(x + 1, y + h, w - 2, 7); } // 기름때 흐른 자국
  }) }), [0, 3.0, -4.6]); wall.material.map.repeat.x = 2; wall.material.map.offset.x = 0.5; wall.castShadow = false; s.add(wall);
  const fl = mesh(new T.PlaneGeometry(30, 14), new T.MeshBasicMaterial({ map: pix(150, 70, (g, d) => { d(0, 0, '#4a4048', 150, 70); for (let y = 0; y < 70; y += 10) for (let x = 0; x < 150; x += 10) { d(x, y, ['#4e444b', '#463c45', '#524850'][(x * 3 + y * 7) / 10 % 3 | 0], 9, 9); d(x, y, '#5a4f56', 9, 1); } }) }), [0, 0, 2.3]); fl.material.map.repeat.set(2, 2); fl.rotation.x = -PI / 2; s.add(fl);
  // 나무 메뉴판
  const board = (n, won, x, tape) => { const m = mesh(new T.PlaneGeometry(0.62, 1.3), new T.MeshBasicMaterial({ map: pix(40, 84, (g, d) => {
    d(0, 0, '#9c7648', 40, 84); d(1, 1, '#c09a62', 38, 82); for (let i = 0; i < 9; i += 1) d(4 + i * 4, 1 + (i * 17) % 30, '#b28b54', 1, 50); d(18, 4, '#3a2a30', 4, 4); d(19, 5, '#e8d8b0', 2, 2);
    [...n].forEach((c, i) => word(g, c, 20, 18 + i * (n.length > 3 ? 13 : 16), n.length > 3 ? 14 : 16, '#3a2428'));
    if (tape) { d(4, 66, '#efe6cc', 32, 13); d(2, 65, 'rgba(255,255,255,.4)', 6, 5); d(33, 74, 'rgba(255,255,255,.4)', 6, 5); } word(g, won, 20, 73, 11, tape ? '#c43f3c' : '#5a2a2a');
  }) }), [x, 1.86, -4.5]); m.rotation.z = sin(x * 5) * 0.025; m.castShadow = false; s.add(m); };
  board('삼겹살', '14.0', -3.42, 1); board('목살', '14.0', -2.72); board('냉면', '7.0', 1.38); board('볶음밥', '3.0', 2.02, 1);
  // 음료 냉장고
  const fr = mesh(new T.BoxGeometry(1.15, 2.5, 0.7), [0, 1, 2, 3, 4, 5].map((f) => new T.MeshBasicMaterial({ map: f === 4 ? pix(60, 130, (g, d) => {
    d(0, 0, '#5b7f86', 60, 130); d(0, 0, '#79a0a4', 60, 3); d(3, 4, '#c94f4a', 54, 15); word(g, '음료수', 30, 12, 14, '#fff3d8'); d(4, 22, '#2c3c46', 52, 98); d(6, 24, '#bcd8d2', 48, 94);
    for (let y = 0; y < 4; y += 1) { for (let x = 0; x < 6; x += 1) { const c = [['#4f9a62', '#e8f2e6'], ['#a8683a', '#f2e0b0'], ['#4f9a62', '#e8f2e6'], ['#d8a03c', '#fff3d0']][y]; const a = 7 + x * 8; d(a + 2, 28 + y * 23, c[0], 3, 5); d(a, 32 + y * 23, c[0], 7, 13); d(a, 37 + y * 23, c[1], 7, 4); d(a + 1, 33 + y * 23, 'rgba(255,255,255,.5)', 1, 11); } d(6, 46 + y * 23, '#7e9c9c', 48, 2); } d(4, 22, 'rgba(255,255,255,.14)', 14, 98); d(50, 60, '#d8e4e2', 3, 24);
  }) : pix(2, 2, (g, d) => d(0, 0, '#46646c', 2, 2)) })), [2.93, 1.2, -4.1]); fr.castShadow = false; s.add(fr);
  // 뒷자리 드럼통 상과 의자
  const drum = new T.MeshBasicMaterial({ map: pix(64, 32, (g, d) => { d(0, 0, '#74463f', 64, 32); d(0, 9, '#5a3532', 64, 2); d(0, 21, '#5a3532', 64, 2); d(0, 0, '#8d5a4c', 64, 2); for (let i = 0; i < 9; i += 1) d((i * 23) % 60, (i * 11) % 28, '#633b37', 4, 2); }) }), steel = new T.MeshBasicMaterial({ map: pix(16, 16, (g, d) => { d(0, 0, '#8f8a90', 16, 16); d(0, 4, '#a8a2a4', 16, 3); d(0, 11, '#7a757e', 16, 2); }) }), red = new T.MeshBasicMaterial({ map: pix(8, 8, (g, d) => { d(0, 0, '#8e3f42', 8, 8); d(0, 0, '#a95452', 8, 2); }) });
  for (const [x, z] of [[-2.7, -2.9], [2.0, -3.1]]) { const add = (g, m, p) => { const o = new T.Mesh(g, m); o.position.set(x + p[0], p[1], z + p[2]); s.add(o); }; add(loft([[1, 0.44, 0.44], [0, 0.42, 0.42]], 14), drum, [0, 0, 0]); add(loft([[1.06, 0.001, 0.001], [1.06, 0.72, 0.72], [1, 0.72, 0.72]], 18), steel, [0, 0, 0]); add(loft([[1.08, 0.001, 0.001], [1.08, 0.24, 0.24]], 12), flat('#e0703a'), [0, 0, 0]); for (const a of [-0.95, 0.95]) add(loft([[0.6, 0.001, 0.001], [0.6, 0.24, 0.24], [0.5, 0.25, 0.25], [0.48, 0.1, 0.1], [0, 0.16, 0.16]], 10), red, [a, 0, 0.3]); }
};
/** 천장에서 내려온 은박 연통. 끝에 나팔 */
const hose = (m, tin) => { const r = []; for (let i = 0; i <= 26; i += 1) { r.push([2.6 - i * 0.1, 0.135 + (i % 2) * 0.03, 0.135 + (i % 2) * 0.03, sin(i * 0.22) * 0.12]); } const x = sin(26 * 0.22) * 0.12, g = new T.Group(); g.add(mesh(loft(r, 10), m), mesh(loft([[0.02, 0.16, 0.16, x], [-0.12, 0.17, 0.17, x], [-0.3, 0.36, 0.36, x], [-0.36, 0.37, 0.37, x]], 14), tin)); return g; };
class Meat {
  constructor() {
    const s = this.s = new T.Scene(); s.background = new T.Color('#2c2028');
    s.add(new T.HemisphereLight('#fff0dc', '#a9809c', 1.75)); const sun = new T.DirectionalLight('#ffe6be', 2.4); sun.position.set(-3, 8, 5); sun.castShadow = true; sun.shadow.mapSize.setScalar(1024); Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6, near: 0.1, far: 20 }); sun.shadow.bias = -0.003; sun.shadow.normalBias = 0.02; s.add(sun);
    room(s);
    const tin = mat(pix(32, 16, (g, d) => { d(0, 0, '#b9bcc4', 32, 16); d(4, 0, '#e6e8ec', 5, 16); d(18, 0, '#8f929e', 6, 16); d(0, 12, '#9a9ca8', 32, 1); d(26, 3, '#a58a72', 3, 9); })), foil = mat(pix(16, 54, (g, d) => { for (let y = 0; y < 54; y += 2) { d(0, y, '#cfd2d8', 16, 1); d(0, y + 1, '#8f93a0', 16, 1); d(3, y, '#f4f6f8', 3, 1); } }));
    for (const [x, y, z] of [[-1.38, 2.34, -1.75]]) { const h = hose(foil, tin); h.position.set(x, y, z); s.add(h); }
    // 스텐 상
    const top = mat(pix(128, 64, (g, d) => { d(0, 0, '#93a0b4', 128, 64); for (let i = 0; i < 90; i += 1) d((i * 37) % 128, (i * 23) % 64, i % 2 ? '#a3b0c2' : '#8693a8', 9 + (i % 5) * 4, 1); for (const [x, y] of [[20, 40], [100, 46], [88, 14]]) for (let a = 0; a < 40; a += 1) d(Math.round(x + cos(a / 6.4) * 6), Math.round(y + sin(a / 6.4) * 4), '#7d899e'); }));
    const tb = mesh(new T.BoxGeometry(6.2, 0.12, 2.9), top, [0, 0.36, 1.0]); s.add(tb);
    const G = this.G = new T.Group(); G.position.set(0, GY, GZ); G.rotation.x = TILT; s.add(G);
    // 화로와 숯불
    const iron = mat(pix(128, 24, (g, d) => { d(0, 0, '#4a4248', 128, 24); d(0, 0, '#6a5f64', 128, 2); for (let i = 0; i < 30; i += 1) d((i * 41) % 128, 3 + (i * 7) % 19, i % 3 ? '#403840' : '#7a4d3e', 3 + (i % 3) * 2, 1); for (let x = 4; x < 128; x += 12) { d(x, 5, '#7d7278', 2, 2); d(x + 1, 6, '#352d35'); } }));
    G.add(mesh(tray([[-0.03, 1.8, 0.7, 0.16], [-0.09, 1.84, 0.74, 0.18], [-0.42, 1.74, 0.64, 0.16], [-0.5, 1.6, 0.5, 0.1]]), iron));
    const coal = new T.Mesh(new T.PlaneGeometry(3.5, 1.34), new T.MeshBasicMaterial({ map: pix(140, 54, (g, d) => { d(0, 0, '#5a1c18', 140, 54); for (let i = 0; i < 150; i += 1) { const x = (i * 47) % 138, y = (i * 29) % 52; d(x, y, ['#ff8a35', '#ffb94f', '#e2502a', '#8c2b20'][i % 4], 6, 4); d(x + 1, y + 1, ['#ffd27a', '#fff0b0', '#ff8a3c', '#c2452c'][i % 4], 3, 1); } }) })); coal.rotation.x = -PI / 2; coal.position.y = -0.02; G.add(coal);
    // 법랑 불판 셋. 테두리와 앞의 표가 버튼 색
    const floorArt = mat(pix(54, 66, (g, d) => { d(0, 0, '#4b434b', 54, 66); for (let y = 0; y < 66; y += 6) { d(0, y, '#5d545b', 54, 1); d(0, y + 1, '#544b53', 54, 1); d(0, y + 4, '#3b343d', 54, 2); } for (let i = 0; i < 26; i += 1) d((i * 19) % 52, (i * 31) % 64, i % 2 ? '#6b5650' : '#3a2f35', 4, 1); d(0, 0, '#38313a', 54, 2); d(0, 0, '#38313a', 2, 66); d(52, 0, '#38313a', 2, 66); d(0, 63, '#38313a', 54, 3); }));
    const foam = [0, 1].map((q) => mat(paint(72, 84, (g) => {
      const at = (a, r) => { const e = (abs(cos(a)) ** 5 + abs(sin(a)) ** 5) ** -0.2; return [36 + cos(a) * e * 33 * r, 42 + sin(a) * e * 39 * r]; };
      for (const [c, r] of [['#7a4a1e', 0.98], ['#b9792a', 0.93], ['#8f5a26', 0.8]]) { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 60; i += 1) { const a = (i / 60) * PI * 2; g.lineTo(...at(a, r + sin(i * 1.9 + q * 2) * 0.03 + sin(i * 0.7) * 0.02)); } g.fill(); }
      for (let i = 0; i < 84; i += 1) { const [x, y] = at((i * 0.618 + q * 0.13) * PI * 2, 0.78 + ((i * 7 + q * 3) % 9) * 0.02), k = 1 + ((i * 7 + q * 2) % 6) * 0.42; for (const [c, o, m] of [['#96591c', 0.15, k + 0.6], ['#f3b844', 0, k], ['#ffe9a6', -k * 0.16, k * 0.62], ['#fffdf0', -k * 0.34, k * 0.26]]) { g.fillStyle = c; g.beginPath(); g.arc(x + o, y + o, m, 0, 7); g.fill(); } }
    }), { alphaTest: 0.5 }));
    this.foam = foam;
    this.steps = STEP.map((_, k) => meatArt(k)); this.gold = mat(this.steps[8]);
    const geoDrop = stack([[1, 0.001, 0.001], [0.55, 0.62, 0.62], [-0.2, 0.9, 0.9], [-0.8, 0.5, 0.5], [-0.95, 0.001, 0.001]], 7), oil = flat('#ffd65c'), oil2 = flat('#fff3bd');
    const A = this.art = { wisp: wispArt(2.4), curl: wispArt(4.6), grey: puffArt('#9d929c', '#b9aeb4', '#6f6470'), dark: puffArt('#3c3440', '#5b5060', '#1f1824'), white: puffArt('#fffaf0', '#ffffff', '#e0cdb8') };
    A.fire = pix(16, 24, (g, d) => { for (let y = 0; y < 24; y += 1) for (let x = 0; x < 16; x += 1) { const k = y / 23, w = 7.4 * (k < 0.75 ? k ** 0.8 * 1.15 : 1 - (k - 0.75) * 1.7), u = abs(x - 7.5 + sin(y * 0.6) * 1.4 * (1 - k)); if (u < w) d(x, y, u < w * 0.38 && k > 0.42 ? '#fff0a0' : u < w * 0.7 && k > 0.22 ? '#ffb13c' : '#f0602c'); } });
    A.say = pix(64, 34, (g) => outlined(g, '치익!', 32, 18, 24, '#fff6cf', '#7a2f12'));
    const spr = (map) => { const o = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false })); o.renderOrder = 3; s.add(o); return o; }; // 앞머리도 비치는 재료라 그보다 나중에
    this.pans = [0, 1, 2].map((i) => {
      const c = BTN[i], g = new T.Group(), o = { g }; g.position.set((i - 1) * GAP, 0, 0); G.add(g); o.at = new T.Vector3((i - 1) * GAP, GY + 0.1, GZ);
      const rim = mat(paint(128, 32, (q) => { q.fillStyle = mix(c, '#2a1a30', 0.35); q.fillRect(0, 0, 128, 8); q.fillStyle = mix(c, '#ffffff', 0.35); q.fillRect(0, 8, 128, 8); q.fillStyle = c; q.fillRect(0, 16, 128, 16); q.fillStyle = mix(c, '#2a1a30', 0.2); q.fillRect(0, 28, 128, 4); for (let k = 0; k < 40; k += 1) { q.fillStyle = mix(c, '#ffffff', 0.3); q.fillRect((k * 29) % 128, 17 + (k * 7) % 11, 0.8, 0.8); } for (const x of [9, 47, 71, 104]) { q.fillStyle = '#f2ece4'; q.beginPath(); q.ellipse(x, 15, 2.2, 1.9, 0, 0, 7); q.fill(); q.fillStyle = '#3a3038'; q.beginPath(); q.ellipse(x, 15, 1.4, 1.2, 0, 0, 7); q.fill(); } })); // 이 빠진 법랑
      g.add(mesh(tray([[0.03, 0.475, 0.59, 0.12], [0.13, 0.49, 0.605, 0.14], [0.155, 0.545, 0.66, 0.18], [0.13, 0.57, 0.68, 0.2], [0, 0.53, 0.64, 0.17]]), rim)); const f = mesh(new T.PlaneGeometry(0.98, 1.2), floorArt, [0, 0.04, 0]); f.rotation.x = -PI / 2; f.castShadow = false; g.add(f);
      // 앞에 단 표. 버튼과 같은 모양
      const tag = pix(48, 24, (q, d) => { d(0, 0, mix(c, '#2a1a30', 0.45), 48, 24); d(1, 1, c, 46, 22); d(1, 1, mix(c, '#ffffff', 0.4), 46, 2); d(1, 20, mix(c, '#2a1a30', 0.25), 46, 3); for (const x of [4, 42]) { d(x, 10, '#f4ead8', 3, 3); d(x + 1, 11, '#5a4a50', 2, 2); } for (let y = -7; y <= 7; y += 1) for (let x = -8; x <= 8; x += 1) if ([x * x + y * y < 50, abs(x) < 7 && abs(y) < 7, abs(x) < (y + 8) * 0.56 && y < 6][i]) d(24 + x, 12 + y, '#fffaf0'); });
      const side = mat(pix(2, 2, (q, d) => d(0, 0, mix(c, '#2a1a30', 0.3), 2, 2))); o.tag = mesh(new T.BoxGeometry(0.66, 0.33, 0.05), [side, side, side, side, mat(tag), side], [0, 0, 0.72]); o.tag.rotation.x = -0.5; g.add(o.tag);
      o.foam = mesh(new T.PlaneGeometry(1, 1.18), foam[0], [0, 0.052, 0]); o.foam.rotation.x = -PI / 2; o.foam.castShadow = false; g.add(o.foam);
      o.m = mesh(slab(), mat(this.steps[0])); g.add(o.m);
      o.fly = mesh(slab(), mat(this.steps[7])); s.add(o.fly);
      o.drops = Array.from({ length: 8 }, (_, k) => { const d = new T.Mesh(geoDrop, k % 3 ? oil : oil2); s.add(d); return d; });
      o.smoke = Array.from({ length: 6 }, () => spr(A.wisp)); o.fire = [0, 1, 2].map(() => spr(A.fire)); o.say = spr(A.say);
      return o;
    });
    // 상 위의 물건
    this.green = mat(paint(64, 64, (g) => {
      g.fillStyle = '#79b152'; g.fillRect(0, 0, 64, 64); for (let i = 5; i > 0; i -= 1) { g.fillStyle = mix('#cfe39a', '#79b152', i / 5); g.beginPath(); g.ellipse(32, 40, 5 + i * 3.6, 9 + i * 4.4, 0, 0, 7); g.fill(); }
      const vein = (c, w, q) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...q[0]); g.quadraticCurveTo(...q[1], ...q[2]); g.stroke(); };
      for (let i = 0; i < 6; i += 1) for (const s of [-1, 1]) { const y = 54 - i * 8; vein('#649c46', 1.6, [[32 + s * 2, y + 1], [32 + s * 13, y - 3], [32 + s * 26, y - 14]]); vein('#bfdc8c', 0.9, [[32, y], [32 + s * 13, y - 4], [32 + s * 25, y - 15]]); vein('#95c268', 0.7, [[32 + s * 13, y - 5], [32 + s * 15, y - 11], [32 + s * 14, y - 15]]); }
      g.fillStyle = '#f3f7d8'; g.beginPath(); g.moveTo(28, 64); g.quadraticCurveTo(31, 30, 32, 6); g.quadraticCurveTo(33, 30, 37, 64); g.fill();
      g.globalAlpha = 0.55; for (let i = 0; i < 44; i += 1) { const a = i * 0.143, q = 27.6 + (i % 4) * 1.3; if (sin(a) > 0.8) continue; g.fillStyle = i % 3 ? '#8e5058' : '#6f7a44'; g.beginPath(); g.ellipse(32 + cos(a) * q, 32 + sin(a) * q, 4, 2.4, a * 1.7, 0, 7); g.fill(); } g.globalAlpha = 1;
    }));
    const round = (N, M, at) => { const P = [], U = [], I = []; for (let j = 0; j <= M; j += 1) for (let i = 0; i <= N; i += 1) { const [x, y, z, u, v] = at((i / N) * PI * 2, j / M); P.push(x, y, z); U.push(u, v); } for (let j = 0; j < M; j += 1) for (let i = 0; i < N; i += 1) { const a = j * (N + 1) + i, b = a + N + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } return geo(P, U, I); };
    const leaf = round(20, 4, (a, r) => { const f = r > 0.7 ? sin(a * 7) * 0.075 * (r - 0.5) * 2 : 0; return [sin(a) * r * (0.5 + f * 0.5), r * r * 0.17 + f, cos(a) * r * 0.62, 0.5 + sin(a) * r * 0.49, 0.5 - cos(a) * r * 0.49]; }); // 가장자리가 너풀거리는 잎
    const bask = mat(pix(48, 12, (g, d) => { d(0, 0, '#c9a05c', 48, 12); for (let x = 0; x < 48; x += 4) for (let y = 0; y < 12; y += 4) { d(x, y, (x + y) % 8 ? '#e0bd7c' : '#a87c40', 3, 3); } d(0, 0, '#8f6634', 48, 1); }));
    const B = new T.Group(); B.position.set(-1.86, 0.42, -0.12); s.add(B); B.add(mesh(loft([[0.2, 0.5, 0.36], [0.16, 0.52, 0.38], [0, 0.4, 0.3]], 14), bask)); // 쌈 소쿠리
    [[-0.2, 0.22, 0, 0.5, 0.3, 0.2], [0.18, 0.24, 0.04, -0.6, -0.5, -0.2], [0, 0.34, -0.08, 0.2, 1.3, 0.1], [0.02, 0.28, 0.12, 0.9, 2.2, 0]].forEach(([x, y, z, a, b, c]) => { const m = mesh(leaf, this.green, [x, y, z]); m.rotation.set(a, b, c); m.scale.setScalar(0.86); B.add(m); });
    const chili = mat(pix(4, 16, (g, d) => { d(0, 0, '#4c9a3c', 4, 16); d(1, 0, '#8fd06a', 1, 16); d(0, 14, '#c8d890', 4, 2); })); for (const [x, r] of [[0.2, -1.1], [0.32, -1.3]]) { const m = mesh(loft([[0.5, 0.005, 0.005, 0.05], [0.3, 0.035, 0.035, 0.01], [0, 0.045, 0.045]], 7), chili, [x, 0.3, 0.2]); m.rotation.set(0.6, 0, r); B.add(m); }
    const glass = mat(pix(64, 64, (g, d) => { d(0, 0, '#3f9a62', 64, 64); d(20, 0, '#8fdca0', 3, 64); d(47, 0, '#2c7a4c', 6, 64); d(0, 32, '#f7f4ea', 64, 22); d(0, 32, '#e2574f', 64, 2); d(0, 52, '#3f86d8', 64, 2); word(g, '사이다', 32, 43, 13, '#2f8a5b'); d(0, 0, '#d9dce2', 64, 4); for (let x = 0; x < 64; x += 4) d(x, 0, '#a7abb8', 1, 4); }));
    const bt = mesh(loft([[1.02, 0.001, 0.001], [1.02, 0.07, 0.07], [0.96, 0.075, 0.075], [0.95, 0.055, 0.055], [0.78, 0.06, 0.06], [0.6, 0.16, 0.16], [0, 0.165, 0.165]], 14, (x, y, z, u) => [u, y / 1.02]), glass, [1.72, 0.42, -0.2]); s.add(bt);
    const cup = mat(pix(32, 24, (g, d) => { d(0, 0, '#cfd3da', 32, 24); d(13, 0, '#f6f8fa', 4, 24); d(22, 0, '#a4a9b6', 4, 24); d(0, 0, '#eef0f4', 32, 2); d(0, 19, '#aeb2be', 32, 1); })); s.add(mesh(loft([[0.05, 0.001, 0.001], [0.05, 0.13, 0.13], [0.3, 0.155, 0.155], [0.3, 0.165, 0.165], [0, 0.13, 0.13]], 14), cup, [2.12, 0.42, 0.05]));
    const sauce = mat(pix(24, 24, (g, d) => { d(0, 0, '#a8552c', 24, 24); for (let i = 0; i < 30; i += 1) d((i * 11) % 24, (i * 17) % 24, i % 3 ? '#c06c38' : '#f2dc9a', 2, 1); })); const dish = mat(pix(4, 4, (g, d) => { d(0, 0, '#f3efe6', 4, 4); d(0, 3, '#c9bfb8', 4, 1); })); const dz = [-1.35, 0.42, 0.12]; s.add(mesh(loft([[0.1, 0.17, 0.17], [0.12, 0.2, 0.2], [0, 0.13, 0.13]], 14), dish, dz)); { const m = mesh(new T.CircleGeometry(0.17, 14), sauce, [dz[0], 0.52, dz[2]]); m.rotation.x = -PI / 2; s.add(m); }
    // 집게
    const st = mat(pix(16, 64, (g, d) => { d(0, 0, '#dfe2e8', 16, 64); d(3, 0, '#ffffff', 3, 64); d(12, 0, '#9ca1b0', 4, 64); d(0, 0, '#b6bac6', 16, 5); for (let y = 0; y < 8; y += 2) d(0, y, '#7f8496', 16, 1); d(0, 40, '#e9b33c', 16, 16); for (let y = 41; y < 56; y += 3) d(0, y, '#c98d24', 16, 1); }));
    this.tongs = new T.Group(); s.add(this.tongs); this.jaw = [-1, 1].map((q) => { const a = new T.Group(); this.tongs.add(a); const m = mesh(stack([[1.16, 0.012, 0.05], [1.12, 0.02, 0.075], [0.98, 0.022, 0.062], [0.5, 0.018, 0.05, q * 0.05], [0.12, 0.018, 0.046, q * 0.03], [0, 0.014, 0.03]], 10, 4), st); m.rotation.x = PI / 2; a.add(m); return a; });
    // 숯검정과 쌈. 사람마다 하나씩
    const soot = paint(88, 70, (g) => { // 눈 둘레만 하얗게 남은 검댕
      const b = (x, y, rx, ry, a, k = 0) => { g.globalAlpha = a; g.beginPath(); g.ellipse(x, y, rx, ry, k, 0, 7); g.fill(); }; g.fillStyle = '#2b2129';
      for (let i = 0; i < 4; i += 1) b(44, 44, 46 - i * 4, 34 - i * 4, 0.2); for (const [x, y, rx, ry, k] of [[12, 58, 13, 9, 0.5], [77, 56, 13, 10, -0.5], [44, 64, 20, 8, 0], [44, 27, 30, 7, 0.1], [44, 49, 6, 4, 0]]) for (let i = 0; i < 3; i += 1) b(x, y, rx - i * 2, ry - i * 1.4, 0.24, k);
      g.globalCompositeOperation = 'destination-out'; for (const q of [-1, 1]) for (let i = 0; i < 4; i += 1) { b(44 + q * 19.5, 43, 13.5 - i * 1.2, 11.5 - i * 1.1, 0.5, q * 0.2); } b(44, 56, 6, 3.4, 0.4); g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 0.7; g.strokeStyle = '#2b2129'; g.lineWidth = 2; for (const [x, y] of [[63, 58], [15, 57], [38, 24]]) for (let i = 0; i < 3; i += 1) { g.beginPath(); g.moveTo(x + i * 4, y); g.lineTo(x + i * 4 - 3, y + 6); g.stroke(); } g.globalAlpha = 1;
    });
    const bun = round(18, 6, (a, k) => { const f = k > 0.75 ? sin(a * 6) : 0, r = [0.02, 0.62, 0.9, 1, 0.94, 0.9, 1.12][Math.round(k * 6)] * (1 + f * 0.13 + sin(a * 3 + k * 5) * 0.05); return [sin(a) * r * 0.2, -0.2 + k * 0.32 + f * 0.035, cos(a) * r * 0.2, 0.5 + sin(a) * (0.08 + k * 0.4), 0.1 + k * 0.8]; }); // 오므린 상추
    const wet = flat('#bfeaff'), dropG = stack([[0, 0.02, 0.02], [-0.05, 0.018, 0.018], [-0.1, 0.034, 0.034], [-0.14, 0.036, 0.036], [-0.17, 0.018, 0.018], [-0.175, 0.002, 0.002]], 8);
    const bite = slab(3, 1, 4), garlic = flat('#fff3d2'); bend({ geometry: bite }, { w: 0.15, l: 0.17, h: 0.045, wave: 0.05 });
    const put = (g, m, pos, to) => { const o = new T.Mesh(g, m); if (pos) o.position.set(...pos); to?.add(o); return o; };
    this.soot = put(new T.BufferGeometry(), new T.MeshBasicMaterial({ map: soot, transparent: true, depthWrite: false })); this.soot.scale.setScalar(1.012); this.soot.renderOrder = 0.5;
    this.ssam = new T.Group(); put(bun, this.green, 0, this.ssam); put(bite, this.gold, [0.02, 0.1, 0], this.ssam).rotation.set(1.2, 0.3, 0.2); for (const [x, y, q] of [[-0.09, 0.14, 0.06], [0.1, 0.12, 0.08]]) put(dropG, garlic, [x, y, q], this.ssam);
    this.drool = put(dropG, wet); this.leaf = mesh(leaf, this.green, [0, -0.18, 0.16]); this.leaf.rotation.x = PI / 2 - 0.2; this.leaf.scale.setScalar(0.62);
    this.folk = new Folk(s, { scale: 1.25, tint: '#fff2e4', init: (p) => {
      let top = 0, z = 0; const A = p.skull.geometry.attributes.position; for (let i = 0; i < A.count; i += 1) top = max(top, A.getY(i)); for (let i = 0; i < A.count; i += 1) if (abs(A.getY(i) + top * 0.6) < top * 0.2) z = max(z, A.getZ(i)); // 입은 머리통의 아래쪽 앞. 스킨마다 머리통이 다름
      p.lip = [0, -top * 0.6, z]; p.brow = [0, top * 0.16, z * 1.2];
    } });
    this.burst = Array.from({ length: 8 }, () => spr(A.dark));
    this.cam = new T.PerspectiveCamera(31, 4 / 3, 0.1, 80);
    this.v = new T.Vector3(); this.w = new T.Vector3();
  }
  /** 고기 셋의 모습과 사람. o: { p, since, say, seen, land } 셋, tap 마지막 누름 [자리, 지난 때] */
  draw(t, o, who, tap = [-1, 9]) {
    const { pans, art, v, w } = this;
    this.cam.position.set(0, 3.75, 5.75); this.cam.lookAt(0, 1.42, 0);
    this.folk.hide();
    const p = this.folk.get(who), { soot, ssam, drool, leaf } = this; p.head.scale.set(1, 1, 1); p.g.scale.setScalar(min(1.25, 2.42 / p.top)); // 키 큰 모자는 조금 작게
    if (this.held !== p) { this.held = p; const h = p.skull.parent; h.add(soot, ssam, drool); p.arms[1].b.add(leaf); soot.geometry = p.skull.geometry; soot.position.copy(p.skull.position); ssam.position.set(0, p.lip[1] - 0.05, p.lip[2] + 0.08); drool.position.set(0.07, p.lip[1], p.lip[2] + 0.005); }
    let last = -1, lt = 9; o.forEach((q, i) => { if (q.say && q.since < lt) { lt = q.since; last = i; } });
    const word0 = last >= 0 && lt < { '완벽': 1.15, '애매': 1.05, '생고기': 1, '숯': 1.6 }[o[last].say] ? o[last].say : '';
    // 급한 고기 쪽을 봄. 방금 없어진 고기도 잠깐은 셈
    let sum = 0.02, look = 0; o.forEach((q, i) => { const k = lim(q.p, 0, 1.3) ** 4 + (q.say ? Math.exp(-q.since * 9) : 0); sum += k; look += k * (i - 1); }); look = look / sum;
    const hot = max(...o.map((q) => (q.p < OFF ? q.p : 0))), ripe = o.some((q) => q.p >= ON && q.p < OFF), late = o.some((q) => q.p >= OFF), hit = tap[0] < 0 ? 0 : 1 - lim((tap[1] - 0.05) / 0.17), tx = tap[0] - 1;
    p.g.position.set(look * 0.2 + (hit ? tx * 0.2 * hit : 0), 0.56 + abs(sin(t * 4)) * 0.03 - hit * 0.09, -0.86 + hit * 0.12);
    p.g.rotation.set(0.05 + hit * 0.16, look * 0.12, -look * 0.03); p.sway(t);
    p.head.rotation.set(-0.12 - hit * 0.1, look * 0.24, -look * 0.07 + sin(t * 1.7) * 0.03);
    const [L, R] = p.arms; L.a.rotation.set(-1.15 - hit * 0.45 + sin(t * 4) * 0.05, 0, -0.55 + hit * (0.3 + tx * 0.4)); R.a.rotation.set(-0.95 + sin(t * 4 + 1) * 0.06, 0, 0.85);
    soot.visible = ssam.visible = false;
    drool.visible = hot > 0.6 && !word0; if (drool.visible) { const k = lim((hot - 0.6) / 0.35), d = (t * 1.4) % 1; drool.scale.set(0.9 + k * 0.5, 0.4 + k * 1.1 + d * 0.35 * k, 0.9 + k * 0.5); }
    // 표정
    if (word0 === '완벽') {
      if (lt < 0.24) p.face('wide', 'o'); else if (lt < 1.15) { const c = lt - 0.24, n = floor(c / 0.24), k = 1 - ((c / 0.24) % 1); p.face('glad', lt < 0.9 ? 'smile' : 'grin'); p.head.scale.set(1 + k * 0.07, 1 - k * 0.1, 1 + k * 0.07); ssam.visible = n < 3; ssam.scale.setScalar([1.2, 0.9, 0.58, 0.01][min(3, n)] * (1 + k * 0.12)); p.g.position.y += abs(sin(c * 13)) * 0.09; L.a.rotation.z = -1.1; R.a.rotation.set(-1.1, 0, 1.1 + k * 0.25); } else p.face('glad', 'grin');
    } else if (word0 === '애매') { if (lt < 0.24) p.face('open', 'o'); else { p.face('flat', 'line'); p.head.rotation.z += 0.09; p.head.scale.y = 1 - abs(sin(lt * 9)) * 0.03 * (lt < 1); } } else if (word0 === '생고기') {
      if (lt < 0.13) p.face('wide', 'o'); else { p.face('ouch', 'wail', lt > 0.45 ? 'tear' : ''); const k = lt - 0.13; p.head.rotation.x = -0.12 - 0.42 * Math.exp(-k * 9) * cos(k * 22); p.head.rotation.z = sin(t * 34) * 0.05; L.a.rotation.set(-1.1 + sin(t * 30) * 0.35, 0, -0.9); R.a.rotation.set(-1.1 - sin(t * 30) * 0.35, 0, 0.9); p.g.position.z -= 0.12 * lim(1 - k * 2); }
    } else if (word0 === '숯') { // 까맣게 그을리고 무표정
      if (lt < 0.3) { p.face('ouch', 'o'); p.head.rotation.x = -0.35 * (1 - lt / 0.3) - 0.12; L.a.rotation.z = -1.2; R.a.rotation.z = 1.3; } else p.face(lt % 0.7 < 0.12 ? 'shut' : 'flat', lt > 0.62 && lt < 0.85 ? 'o' : 'line');
    } else if (late) { p.face('wide', 'wavy', 'sweat'); p.head.rotation.z += sin(t * 28) * 0.03; } else if (ripe) p.face('wide', 'grin'); else p.face(t % 3.1 < 0.1 ? 'shut' : 'open', hot > 0.7 ? 'o' : 'smile');
    if (last >= 0 && o[last].say === '숯' && lt < 2.2) { soot.visible = true; soot.material.opacity = lim((2.2 - lt) / 0.5) * lim(lt / 0.1); }
    p.g.updateMatrixWorld(true);
    pans.forEach((q, i) => {
      const { p: k, since, say, seen, land } = o[i], n = stepOf(k), on = k >= ON && k < OFF, burn = k >= 1.3, x = q.at.x, tapped = tap[0] === i ? hit : 0;
      // 불판 위의 고기. 앞에서 던져져 철썩 떨어지고, 노릇하면 들썩임
      const m = q.m; m.visible = !o[i].bare && (k >= 0 || since > 0.1 || !say); m.material.map = this.steps[n]; m.material.emissive.set(on ? '#4a2000' : '#000000'); m.material.emissiveIntensity = 0.6 + sin(t * 30) * 0.4;
      const fall = k < 0 ? lim(land / 0.16) : 0, sq = k >= 0 && land < 0.35 ? Math.exp(-land * 14) * cos(land * 38) : 0, hop = on ? abs(sin(t * 15 + i)) * 0.07 : 0;
      const sh = shapeOf(k, t, i); sh.h *= 1 - sq * 0.4; sh.w *= 1 + sq * 0.1 + tapped * 0.06; sh.l *= 1 + sq * 0.08; sh.wave += tapped * 0.06 + abs(sq) * 0.04; if (fall) { sh.flop = -fall * 0.35; } bend(m, sh);
      m.position.set((on ? sin(t * 41 + i) * 0.012 : 0), 0.12 + hop + fall * 0.55 + sin(fall * PI) * 0.2, fall * 0.75); m.rotation.set(fall * 1.1, (i - 1) * 0.05 + (on ? sin(t * 19) * 0.03 : 0), 0); m.scale.setScalar(1);
      q.foam.visible = k > 0.72 && !burn; if (q.foam.visible) { const f = on ? 1 : 0.86; q.foam.scale.set(f, f, 1); q.foam.material = this.foam[floor(t * (on ? 14 : 6)) % 2]; }
      const bump = on ? abs(sin(t * 15 + i)) : 0; q.tag.position.set(0, bump * 0.09 - tapped * 0.06 - 0.02, 0.74 + bump * 0.03); q.tag.scale.setScalar(1 + bump * 0.16);
      // 튀는 기름
      q.drops.forEach((d, j) => { const need = on ? 8 : k > 0.42 && !burn ? 3 : 0; d.visible = j < need; if (!d.visible) return; const a = (t * (on ? 2.1 : 1.5) + j * 0.37 + i * 0.21) % 1, th = j * 2.4 + i + floor(t * 2.1 + j * 0.37 + i * 0.21) * 1.7, r = on ? 0.42 + a * 0.36 : 0.36 + a * 0.12, h = on ? 0.62 : 0.2; d.position.set(x + sin(th) * r, q.at.y + 0.1 + sin(a * PI) * h * (0.6 + (j % 3) * 0.25) - cos(th) * r * 0.36, q.at.z + cos(th) * r * 0.8); d.scale.setScalar((on ? 0.052 : 0.026) * (1.15 - a * 0.5) * (j % 3 ? 1 : 0.75)); d.rotation.z = a < 0.5 ? -sin(th) * 0.6 : PI - sin(th) * 0.6; });
      // 김. 실오라기, 굵게 말린 김, 잿빛, 검은 연기
      q.smoke.forEach((d, j) => { const kind = burn ? 3 : k >= OFF ? 2 : on ? 1 : 0, cnt = [2, 3, 4, 6][kind]; d.visible = k > 0.1 && j < cnt; if (!d.visible) return; const a = (t * [0.55, 1.3, 0.9, 1.1][kind] + j / cnt + i * 0.3) % 1; d.material.map = [art.wisp, art.curl, art.grey, art.dark][kind]; d.material.opacity = [0.42, 0.95, 0.85, 0.95][kind] * min(1, (1 - a) * 2.2, a * 8); const c = kind < 2; d.position.set(x + (j - (cnt - 1) / 2) * [0.42, 0.34, 0.2, 0.14][kind] + sin(t * 3 + j * 2) * 0.03 + (c ? 0 : a * [-0.25, -1.05, 0.4][i]), q.at.y + 0.32 + a * [0.35, 0.42, 0.7, 1][kind], q.at.z - 0.42); const z = [0.2, 0.3, 0.26, 0.34][kind] * (0.75 + a * (c ? 0.3 : 1.1)); d.scale.set(c ? z * (j % 2 ? 1 : -1) : z, c ? z * 1.9 : z, 1); });
      q.fire.forEach((d, j) => { d.visible = burn; d.position.set(x + (j - 1) * 0.3, q.at.y + 0.24 + (j === 1 ? 0.06 : 0), q.at.z - 0.15 + (j % 2) * 0.1); const z = 0.3 + abs(sin(t * 17 + j * 2 + i)) * 0.14; d.scale.set(0.27 * (sin(t * 23 + j) > 0 ? 1 : -1), z, 1); });
      q.say.visible = on; q.say.position.set(x + (i === 1 ? 0.42 : 0) + sin(t * 50) * 0.012, q.at.y + 0.62 + sin(t * 43) * 0.012, q.at.z - 0.3); { const z = 1 + max(0, 1 - (k - ON) * 14) * 0.6; q.say.scale.set(0.66 * z, 0.35 * z, 1); } q.say.material.rotation = 0.1;
      // 날아가는 고기
      const f = q.fly; f.visible = false;
      if (say && since < 1.1) {
        f.material.map = this.steps[say === '생고기' ? 1 : seen ?? { '완벽': 8, '애매': 6, '숯': 12 }[say]]; f.scale.setScalar(1); const mine = i === last;
        p.skull.localToWorld(v.set(...p.lip)); const h0 = o[i].bare ? 0 : 0.14, u = lim(h0 + (since / (say === '생고기' ? 0.14 : 0.25)) * (1 - h0)), y0 = q.at.y + 0.14, z0 = q.at.z;
        if (say === '숯') { const a = since / 0.6; f.visible = a < 1; bend(f, { w: 0.36, l: 0.42, h: 0.05, curl: 0.12, wave: 0.07, ph: i }); f.position.set(x + (i - 1) * a * 0.5 + a * 0.1, y0 + 3.4 * a * (0.85 - a), z0 + a * 1.5); f.rotation.set(since * 17, since * 3, since * 5); } else if (say === '생고기') {
          p.skull.localToWorld(v.set(...p.brow)); const g = max(0, since - 0.5), sl = Math.exp(-(since - 0.14) * 16) * cos((since - 0.14) * 44); f.visible = since < 1 && mine; if (u < 1) { bend(f, { flop: -0.3, wave: 0.05, ph: t * 30 }); f.position.set(x + (v.x - x) * u, y0 + (v.y - y0) * u + sin(u * PI) * 0.35, z0 + (v.z - z0) * u); f.rotation.set(u * PI / 2, 0, 0); } else { bend(f, { curl: -0.11, w: 0.5 * (1 + sl * 0.25), l: 0.42 * (1 + sl * 0.2) + g * 0.3, h: 0.06, wave: 0.012 + abs(sl) * 0.05, ph: t * 8 }); f.position.set(v.x, v.y + 0.12 - g * g * 5.5 - g * 0.3, v.z + 0.04 + g * 0.3); f.rotation.set(PI / 2 + p.head.rotation.x + g * 0.8, p.head.rotation.y, 0.16 + g); }
        } else { const e = u; f.visible = u < 1; if (u < 1) { const z = 1 - e * e * 0.5; bend(f, { h: 0.09, curl: 0.2, wave: 0.03, flop: sin(since * 26) * 0.22, ph: t * 20 }); f.scale.setScalar(z); f.position.set(x + (v.x - x) * e + sin(e * PI) * (o[i].bare ? [-0.5, 0, 0.7] : [-0.3, 0.75, 0.3])[i], y0 + (v.y - y0) * e + sin(e * PI) * 0.55, z0 + (v.z + 0.1 - z0) * e); f.rotation.set(-since * 25, 0, (v.x - x) * 0.5 * sin(e * PI)); } else if (say === '애매' && mine) { const c = floor((since - 0.25) / 0.2) / 4, l = 0.36 * (1 - c); f.visible = c < 1; bend(f, { w: 0.15, l, h: 0.05, wave: 0.04, ph: t * 6 }); f.position.set(v.x + 0.03, v.y - l * 1.05 + 0.02, v.z + 0.07); f.rotation.set(PI / 2 - 0.1, 0, sin(t * 7) * 0.12); } } // 물고 있다가 조금씩 빨아들임
      }
      if (say && since < 0.5 && since > 0.1 && k < 0.2 && land < 0.3) q.smoke.forEach((d, j) => { d.visible = true; d.material.map = art.white; d.material.opacity = 0.7 * (1 - land / 0.3); d.position.set(x + sin(j * 1.05) * (0.3 + land * 0.9), q.at.y + 0.2 + land * 0.5, q.at.z + 0.1 + cos(j * 1.05) * 0.3); d.scale.setScalar(0.12 + land * 0.4); }); // 떨어질 때 치익
    });
    // 숯이 되면 터지는 연기와 기침
    this.burst.forEach((d, j) => { const a = (lt - j * 0.02) / 0.62; d.visible = word0 === '숯' && a > 0 && a < 1; if (d.visible) { const k = 1 - (1 - a) ** 2.4, x = pans[last].at.x, q = (j / 8) * PI * 2 + 0.4; d.position.set(x + (p.g.position.x - x) * k + sin(q) * 1.15 * k * k, pans[last].at.y + 0.3 + k * 1.1 + cos(q) * 0.75 * k * k, 0.3 - k * 0.2); d.scale.setScalar(0.34 + k * 0.42); d.material.map = j % 3 ? art.dark : art.grey; d.material.opacity = min(1, (1 - a) * 2); d.material.rotation = j; } });
    if (word0 === '숯' && lt > 0.62 && lt < 1.2) { const d = this.burst[0], a = (lt - 0.62) / 0.58; p.skull.localToWorld(v.set(...p.lip)); d.visible = true; d.position.set(v.x + a * 0.3, v.y - 0.02 + a * 0.12, v.z + 0.12 + a * 0.3); d.scale.setScalar(0.14 + a * 0.34); d.material.map = art.dark; d.material.opacity = 1 - a; }
    // 집게. 누르면 그 자리로 바로 꽂혔다가 휙 올라감
    const tg = this.tongs; p.arms[0].b.localToWorld(v.set(0, -0.08, 0.04)); w.set(v.x - 0.32, v.y + 0.75, v.z + 0.62); if (hit) { const k = tap[1] < 0.05 ? 1 : hit, a = pans[tap[0]].at; w.x += (a.x + 0.05 - w.x) * k; w.y += (a.y + 0.28 + (1 - k) * 0.9 - w.y) * k; w.z += (a.z - 0.15 - w.z) * k; }
    tg.position.copy(v); tg.lookAt(w); tg.scale.set(1.15, 1.15, max(0.95, v.distanceTo(w) / 1.16)); const op = hit ? 0.05 + (1 - hit) * 0.14 : 0.07 + abs(sin(t * 6)) * 0.13; this.jaw[0].rotation.y = -op; this.jaw[1].rotation.y = op;
    if (word0 === '숯' && lt < 0.3) { this.cam.position.x = sin(t * 95) * 0.05 * (1 - lt / 0.3); }
    return p;
  }
}
const RAW = { p: 0.1, since: 9, say: '', land: 9 };
export const demo = { loop: 4.3, hits: [[0, 2.08], [1, 3.2]], d: { cook: [[1.9, 9, 9], [2.95, 9, 9], [6, 9, 9]] } }; // 노릇한 채로 반 초쯤 보여 주고 누름
export const make = () => {
  const r = new Meat();
  return {
    s: r.s,
    cam: r.cam,
    set(t, s, d, who, mem) {
      const near = mem.t !== undefined && t >= mem.t && t - mem.t < 0.4; mem.t = t; mem.seen ??= []; mem.was ??= [];
      r.draw(t, [0, 1, 2].map((i) => {
        const p = GAMES.meat.prog(s, i, t, d), say = s.say[i], since = say ? t - s.sayAt[i] : 9, land = p < 0 ? s.from[i] - t : say || s.n[i] ? t - s.from[i] : 9;
        if (mem.was[i]?.n !== s.n[i]) mem.seen[i] = near && mem.was[i]?.n === s.n[i] - 1 && say !== '숯' && say !== '완벽' ? stepOf(mem.was[i].p) : undefined; // 뒤집힌 고기가 얼마나 익었었나
        mem.was[i] = { n: s.n[i], p };
        return { p, say, since, land, seen: mem.seen[i] };
      }), who, [s.key, t - s.keyAt]);
    },
    shot(beat, t, who, tall) {
      if (beat === 0) { r.draw(t, [0.12, 0.05, 0.1].map((p) => ({ ...RAW, p: p + t * 0.1 })), who); return [0.5, 2.3, 2.5, 0, tall ? 0.8 : 0.72, 0.62, 30, 0.36]; }
      if (beat === 1) { r.draw(t, [0.6, 0.98, 0.5].map((p) => ({ ...RAW, p })), who); return tall ? [-0.35, 2.35, 2.95, 0, 1.6, -0.5, 33] : [-0.35, 2.5, 3.3, 0, 1.8, -0.5, 33, 0.42]; }
      r.draw(t, [0.12, 0.01, 0.1].map((k) => ({ p: -1, since: k + (t % 1) * 0.012, say: '완벽', land: 1, bare: 1 })), who); return tall ? [0.5, 2.7, 5.6, 0, 1.45, 0, 30] : [1.4, 2.5, 4.3, 0, 1.6, 0, 32, 0.45];
    },
    over(t, s, d, { card, pop, oops, RED, GOLD }) {
      const err = s.stun ? t - s.stun + 0.3 : 9, say = (i) => (s.say[i] === '숯' ? '탔다' : s.say[i]), X = (i) => 200 + (i - 1) * 122;
      let bad = -1;
      for (let i = 0; i < 3; i += 1) { const x = t - s.sayAt[i]; if (abs(x - err) < 0.01) bad = i; else if (s.say[i] && x < 0.75) card(say(i), X(i), 272, 30, { z: pop(x), col: { '완벽': GOLD, '애매': '#fff' }[s.say[i]] || RED }); }
      if (bad >= 0 && err < 0.75) oops(say(bad), 0, err);
      const x = t - s.keyAt; if (s.key >= 0 && x < 0.4 && abs(s.keyAt - s.sayAt[s.key]) > 0.01) card('아직', X(s.key), 272, 24, { z: pop(x), col: '#fff' }); // 생고기를 벌써 건드림
    },
  };
};
