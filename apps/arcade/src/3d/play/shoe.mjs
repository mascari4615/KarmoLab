/** 신발 날리기. 노을 진 운동장. 카메라 쪽으로 뛰어오다가, 멈춰서 발을 뒤로 빼고, 날아간 신발을 깽깽이로 쫓아감 */
import { T, pix, mat, mesh, loft, mix } from '../kit.mjs';
import { ball, paint, fade, plain, skinOf, stack, grid, person } from '../who.mjs';
import { word } from '../town.mjs';
import { Folk } from '../skin.mjs';
import { GAMES } from '../../games.mjs';
import { BTN, INK, ctx } from '../../ui.mjs';
const U = 0.55, STEP = 0.8, P = 9.6; // 1m 의 길이, 한 걸음, 길가 풍경이 되풀이되는 길이
const O = [0.34, 0.4], LIFT = 0.12; // 신발이 떠나는 자리, 신발이 커서 몸을 든 만큼
const cl = (x) => Math.max(0, Math.min(1, x)), ez = (x) => { const k = cl(x); return k * k * (3 - 2 * k); }, out = (x) => 1 - (1 - cl(x)) ** 3, L = (a, b, k) => a + (b - a) * k;
const flat = (map, o) => new T.MeshBasicMaterial({ map, side: T.DoubleSide, ...o });
const dot1 = (c) => pix(2, 2, (g, d) => d(0, 0, c, 2, 2));
/** 같은 도형을 여러 자리에 한 덩어리로. [x, y, z, 돌림, 크기, 높이] */
const many = (geo, list) => {
  const { position: A, normal: M, uv: V } = geo.attributes, X = [], N = [], W = [], I = [], ix = geo.index.array;
  for (const [x, y, z, r = 0, k = 1, h = k] of list) {
    const c = Math.cos(r), s = Math.sin(r), b = X.length / 3;
    for (let i = 0; i < A.count; i += 1) { const [a, e] = [A.getX(i) * k, A.getZ(i) * k]; X.push(a * c + e * s + x, A.getY(i) * h + y, e * c - a * s + z); N.push(M.getX(i) * c + M.getZ(i) * s, M.getY(i), M.getZ(i) * c - M.getX(i) * s); W.push(V.getX(i), V.getY(i)); }
    for (const i of ix) I.push(i + b);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(X, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(W, 2)); g.setIndex(I); return g;
};
let sd = 11; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
/** 버튼의 흰 무늬: 동그라미, 네모, 세모 */
const sign = (g, b, x, y, r, col = '#fff', rim = INK, w = r * 0.42) => { g.beginPath(); if (b === 0) g.arc(x, y, r, 0, 7); else if (b === 1) g.rect(x - r * 0.88, y - r * 0.88, r * 1.76, r * 1.76); else { g.moveTo(x, y - r * 1.05); g.lineTo(x + r * 1.1, y + r * 0.85); g.lineTo(x - r * 1.1, y + r * 0.85); g.closePath(); } g.lineJoin = 'round'; if (rim) { g.lineWidth = w; g.strokeStyle = rim; g.stroke(); } g.fillStyle = col; g.fill(); };

// ------------------------------------------------------------ 하늘과 운동장
const dusk = () => pix(256, 160, (g, d) => {
  const C = ['#8b97ca', '#9ba0ce', '#aea9d1', '#c1b1d0', '#d3b8cb', '#e3bfc4', '#efc7bb', '#f6d0b4', '#fadab3', '#fce4ba', '#fdecca'];
  C.forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, 160); for (let x = 0; x <= 256; x += 1) g.lineTo(x, i ? 6 + i * 7.6 + Math.round(Math.sin(x * 0.0736 + i) * 1.6 + Math.sin(x * 0.196 + i * 2) * 0.9) : 0); g.lineTo(256, 160); g.fill(); });
  for (const [cx, cy, w] of [[44, 44, 40], [158, 28, 56], [226, 66, 34], [104, 84, 46], [196, 100, 36]]) { // 아래가 납작한 뭉게구름
    const b = Array.from({ length: 9 }, (_, i) => { const u = i / 4 - 1; return [cx + u * w, cy - (1 - u * u) * w * (0.12 + R() * 0.1), w * (0.1 + (1 - Math.abs(u)) * 0.13 * (0.6 + R() * 0.8))]; });
    for (let y = cy - w; y <= cy; y += 1) for (let x = Math.floor(cx - w * 1.2); x < cx + w * 1.2; x += 1) { let q = 0, l = 0; for (const [bx, by, r] of b) { const [dx, dy] = [x - bx, y - by], k = Math.max(0, 1 - (dx * dx + dy * dy) / (r * r)); q += k; l += (k * (dx * 0.4 - dy)) / r; } l /= q || 1; if (q > 0 || (y > cy - 3 && Math.abs(x - cx) < w * 1.02)) d((x + 256) % 256, y, l > 0.35 ? '#fff4e4' : l > -0.15 ? '#fbdfd0' : '#e9bfc0'); }
  }
});
const dirt = () => pix(128, 128, (g, d) => {
  d(0, 0, '#d3c4b5', 128, 128);
  for (let i = 0; i < 560; i += 1) d(Math.floor(R() * 128), Math.floor(R() * 128), ['#cab9a9', '#ddd0c3', '#cfbeae'][i % 3], 1 + (i % 4), 1);
  for (let i = 0; i < 26; i += 1) { const [x, y] = [Math.floor(R() * 124), Math.floor(R() * 124)]; d(x, y + 1, '#b9a08d', 3, 1); d(x, y, i % 2 ? '#f0e4d6' : '#c8b09c', 2, 1); } // 잔돌
  g.strokeStyle = 'rgba(170,140,120,.3)'; g.lineWidth = 1; for (let i = 0; i < 6; i += 1) { g.beginPath(); g.arc(20 + i * 20, 150 - (i % 3) * 60, 60 + i * 7, 3.6, 5.4); g.stroke(); } // 비로 쓴 자국
});
const school = () => { // 앞이 +z
  const g = new T.Group(), wall = '#e6ddd6';
  const front = pix(300, 104, (c, d) => {
    d(0, 0, wall, 300, 104); for (let i = 0; i < 260; i += 1) d(Math.floor(R() * 300), Math.floor(R() * 104), i % 2 ? '#ddd2ca' : '#efe8e1', 3, 1);
    for (let f = 0; f < 3; f += 1) { const y = 16 + f * 29; d(0, y + 21, '#c9aaa3', 300, 3); d(0, y + 24, '#b0958f', 300, 1);
      for (let x = 6; x < 296; x += 24) { if (x > 122 && x < 170) continue; d(x, y, '#fffaf2', 19, 17); d(x + 1, y + 1, '#8f92b2', 17, 14); d(x + 1, y + 1, (x + f) % 5 < 2 ? '#f1d3a8' : '#c3a9b4', 17, 6 + ((x * 3 + f * 5) % 6)); d(x + 3, y + 2, '#ffe9bd', 3, 9); d(x + 9, y, '#fffaf2', 1, 16); if ((x * 7 + f) % 11 < 4) { d(x + 2, y + 9, '#fff', 5, 6); d(x + 3, y + 10, ['#c98079', '#86a6c0', '#d9c07c'][x % 3], 3, 2); } d(x - 1, y + 16, '#b39a94', 21, 1); } }
    d(122, 0, '#dccdc3', 50, 104); d(122, 0, '#bfa79c', 1, 104); d(171, 0, '#bfa79c', 1, 104); // 가운데 계단실
    for (let j = -11; j <= 11; j += 1) for (let i = -11; i <= 11; i += 1) { const r = i * i + j * j; if (r < 126) d(147 + i, 20 + j, r > 96 ? '#8a5f5c' : '#fffdf6'); } d(146, 13, '#3a2c3c', 2, 8); d(147, 20, '#3a2c3c', 6, 2); for (const [x, y] of [[147, 11], [147, 28], [138, 20], [155, 20]]) d(x, y, '#c0604f', 1, 1);
    for (let y = 40; y < 76; y += 17) { d(130, y, '#fffaf2', 34, 12); d(131, y + 1, '#efd3aa', 32, 10); for (let x = 138; x < 162; x += 8) d(x, y, '#fffaf2', 1, 12); }
    d(128, 80, '#6d5a78', 38, 24); d(130, 82, '#f0dcb8', 16, 22); d(149, 82, '#f0dcb8', 15, 22); d(137, 82, '#6d5a78', 1, 22); d(156, 82, '#6d5a78', 1, 22);
    word(c, '바르게', 62, 8, 13, '#4d7f6b'); word(c, '튼튼하게', 236, 8, 13, '#4d7f6b');
  });
  const side = mat(dot1('#cfc2bb')), roof = mat(dot1('#a98f8e'));
  g.add(mesh(new T.BoxGeometry(27, 9.4, 4), [side, side, roof, side, mat(front), side], [0, 4.7, -2])); g.add(mesh(new T.BoxGeometry(5.4, 1.4, 1), [side, side, roof, side, mat(pix(72, 18, (c, d) => { d(0, 0, '#dccdc3', 72, 18); d(0, 0, '#bfa79c', 72, 2); word(c, '달빛초', 36, 11, 14, '#8a4f4a'); })), side], [-0.05, 10, -0.6]));
  const con = mat(pix(32, 16, (c, d) => { d(0, 0, '#cfc3bd', 32, 16); d(0, 0, '#e4dad3', 32, 2); for (let i = 0; i < 20; i += 1) d(Math.floor(R() * 32), Math.floor(R() * 16), '#bfb1ac', 2, 1); })), blue = mat(dot1('#7f9cb5')), pole = mat(dot1('#e9e4e6'));
  g.add(mesh(new T.BoxGeometry(5.6, 0.9, 2.2), con, [0, 0.45, 2.6])); g.add(mesh(new T.BoxGeometry(6, 0.24, 2.6), blue, [0, 3.5, 2.6])); // 조회대
  g.add(mesh(many(new T.BoxGeometry(0.12, 2.6, 0.12), [[-2.6, 2.2, 3.5], [2.6, 2.2, 3.5], [-2.6, 2.2, 1.7], [2.6, 2.2, 1.7]]), pole));
  g.add(mesh(many(loft([[11, 0.05, 0.05], [0, 0.09, 0.09]], 6), [[4.6, 0, 1.6], [6, 0, 1.6], [7.4, 0, 1.6]]), pole));
  [['#ffffff', '#4d7f6b'], ['#5f8fbb', '#ffffff'], ['#ecd693', '#5f7fa0']].forEach(([a, b], i) => g.add(mesh(new T.PlaneGeometry(1.25, 0.84), mat(pix(24, 16, (c, d) => { d(0, 0, a, 24, 16); for (let y = -4; y <= 4; y += 1) for (let x = -4; x <= 4; x += 1) if (x * x + y * y < 24 && (x - 2) ** 2 + (y + 1) ** 2 > 11) d(12 + x, 8 + y, b); })), [5.25 + i * 1.4, 10.3 - (i % 2) * 0.2, 1.6])));
  return g;
};
/** 멀리 보이는 동네. 아파트와 산 */
const far = () => pix(512, 80, (g, d) => {
  for (let x = 0; x < 512; x += 1) { const h = 34 + Math.sin(x * 0.0245) * 12 + Math.sin(x * 0.061 + 2) * 6; d(x, 80 - h, '#cdb7c9', 1, h); }
  for (const [x, w, h, n] of [[20, 26, 50, '101'], [52, 26, 56, '102'], [90, 34, 44, ''], [150, 22, 60, '103'], [178, 22, 60, '104'], [250, 40, 38, ''], [310, 26, 54, '105'], [342, 26, 48, '106'], [420, 24, 58, '201'], [450, 24, 52, '202']]) { d(x, 80 - h, '#bba5bf', w, h); d(x + w - 4, 80 - h, '#ac96b4', 4, h); d(x, 80 - h, '#d9c6d0', w, 1); for (let y = 88 - h; y < 76; y += 5) for (let i = x + 3; i < x + w - 6; i += 5) d(i, y, (i * 7 + y * 3) % 9 < 3 ? '#f3dcb8' : '#a48eae', 3, 2); if (n) word(g, n, x + w / 2 - 2, 87 - h, 8, '#f3dcd4'); }
  for (let x = 0; x < 512; x += 15) { const h = 14 + ((x * 7) % 9); d(x, 80 - h, ['#b9a0ab', '#c4aba6', '#ab98ac'][x % 3], 14, h); d(x + 1, 78 - h, ['#94809b', '#a3868e'][x % 2], 12, 2); d(x + 4, 86 - h, x % 4 ? '#917c9a' : '#f3dfba', 4, 4); }
});

// ------------------------------------------------------------ 신발
const RED0 = '#7d2033', upperArt = (b) => paint(128, 64, (g, w, h) => {
  const c = BTN[b], dk = mix(c, '#3a2050', 0.42); g.fillStyle = fade(g, h, [[0, mix(c, '#ffffff', 0.14)], [0.5, c], [1, mix(c, '#3a2050', 0.14)]]); g.fillRect(0, 0, w, h);
  g.globalAlpha = 0.2; g.fillStyle = dk; for (let y = 2; y < h; y += 3) for (let x = (y % 2) * 2; x < w; x += 4) g.fillRect(x, y, 2, 1); g.globalAlpha = 1; // 천의 결
  g.fillStyle = dk; g.fillRect(0, 0, w, 7); g.fillStyle = mix(c, '#ffffff', 0.5); for (let x = 1; x < w; x += 5) g.fillRect(x, 9, 3, 1);
  g.fillStyle = '#fbf3e4'; g.beginPath(); g.roundRect(55, 5, 18, 37, 4); g.fill(); g.fillStyle = '#e6d8c6'; g.fillRect(55, 5, 2, 36); g.fillRect(71, 5, 2, 36); // 혀와 끈
  for (let i = 0; i < 4; i += 1) { const y = 13 + i * 8; for (const s of [-1, 1]) { g.fillStyle = dk; g.beginPath(); g.arc(64 + s * 11, y, 1.8, 0, 7); g.fill(); g.strokeStyle = '#b9a694'; g.lineWidth = 3.8; g.beginPath(); g.moveTo(64 + s * 11, y); g.lineTo(64 - s * 8, y + 6); g.stroke(); g.strokeStyle = '#ffffff'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(64 + s * 11, y - 0.4); g.lineTo(64 - s * 8, y + 5.6); g.stroke(); } }
  g.fillStyle = '#fbf3e4'; g.beginPath(); g.ellipse(64, 60, 21, 17, 0, 0, 7); g.fill(); g.strokeStyle = '#d9c7b2'; g.lineWidth = 1; g.beginPath(); g.ellipse(64, 60, 18, 14, 0, 0, 7); g.stroke(); // 고무 코
  g.fillStyle = '#fbf3e4'; g.fillRect(0, 54, w, 10); g.fillStyle = dk; g.fillRect(0, 58, w, 2);
  for (const x of [26, 102]) { g.fillStyle = '#fffdf6'; g.save(); g.translate(x, 34); g.rotate(-0.05); g.fillRect(-11, -8, 22, 15); g.strokeStyle = '#c9b8a2'; g.lineWidth = 0.7; g.strokeRect(-9.8, -6.8, 19.6, 12.6); g.font = "900 12px 'Gothic A1', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#4a4058'; g.fillText('3-2', 0, 0.6); g.restore(); } // 학년 반
  g.globalAlpha = 0.5; g.fillStyle = '#a9835f'; for (let i = 0; i < 30; i += 1) g.fillRect((i * 37) % w, 50 + ((i * 11) % 13), 2 + (i % 3), 1.4); g.globalAlpha = 1; // 흙때
});
/** 밑창. 앞쪽에 버튼 무늬가 크게 */
const soleArt = (b) => paint(56, 92, (g, w, h) => {
  const c = BTN[b], dk = mix(c, '#3a2050', 0.35); g.fillStyle = '#fbf3e4'; g.fillRect(0, 0, w, h); g.fillStyle = c; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 21); g.fill();
  g.strokeStyle = dk; g.lineWidth = 2; for (let y = 8; y < h; y += 6) { if (y > 12 && y < 50) continue; g.beginPath(); for (let x = 6; x <= w - 6; x += 4) g.lineTo(x, y + ((x / 4) % 2 ? 2 : -1)); g.stroke(); }
  sign(g, b, 28, 30, 15, '#fffaf0', INK, 4.4);
  g.fillStyle = '#fbf3e4'; g.beginPath(); g.roundRect(17, 65, 22, 13, 3); g.fill(); g.font = "900 11px 'Gothic A1', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = dk; g.fillText('230', 28, 72.4);
  g.fillStyle = '#f2a6bd'; g.beginPath(); g.ellipse(41, 58, 5, 3.6, 0.5, 0, 7); g.fill(); g.fillStyle = '#ffd3df'; g.fillRect(38, 56, 3, 1.4); // 밟은 껌
  g.globalAlpha = 0.45; g.fillStyle = '#b48d68'; for (let i = 0; i < 26; i += 1) g.fillRect((i * 23) % w, (i * 41) % h, 3, 1.6); g.globalAlpha = 1;
});
const plate = (y, n = 12) => { const g = grid(n, 1, (i, j) => { const a = (i / n) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), q = (Math.abs(s) ** 2.3 + Math.abs(c) ** 2.3) ** (-1 / 2.3) * j; return [s * q * 0.195, y, 0.095 + c * q * 0.33, 0.5 + s * q * 0.5, 0.5 + c * q * 0.5]; }); return g; };
const kit = () => {
  const ups = (n) => stack([[0.31, 0.125, 0.135, 0, -0.085], [0.29, 0.145, 0.155, 0, -0.08], [0.22, 0.15, 0.175, 0, -0.055], [0.17, 0.165, 0.23], [0.12, 0.178, 0.285, 0, 0.055], [0.06, 0.188, 0.318, 0, 0.088], [0, 0.19, 0.325, 0, 0.095]], n, 2.3), rims = (n) => stack([[0, 0.195, 0.33, 0, 0.095], [-0.045, 0.195, 0.33, 0, 0.095]], n, 2.3);
  const G = { up: ups(12), rim: rims(12), in: plate(0, 26), low: plate(-0.045), up2: ups(20), rim2: rims(26), low2: plate(-0.045, 26), hole: stack([[0.285, 0.12, 0.13, 0, -0.082], [0.284, 0.001, 0.001, 0, -0.082]], 6), loop: grid(8, 1, (i, j) => { const a = (i / 8) * Math.PI * 2, q = 0.03 + j * 0.032; return [Math.cos(a) * q, Math.sin(a) * q, 0, 0.5, 0.5]; }), eye: ball(0.075, 0, 9), tube: stack([[0, 0.1, 0.1], [-1, 0.094, 0.094]], 8), foot: stack([[0.1, 0.09, 0.09, 0, -0.01], [0.04, 0.1, 0.13, 0, 0.03], [-0.02, 0.105, 0.17, 0, 0.07], [-0.045, 0.09, 0.15, 0, 0.07]], 10, 2.3), toe: stack([[0.045, 0.012, 0.012], [0.02, 0.045, 0.04], [-0.02, 0.045, 0.04], [-0.045, 0.012, 0.012]], 7) };
  const sock = (b) => paint(32, 32, (g) => { g.fillStyle = '#fbf6ec'; g.fillRect(0, 0, 32, 32); g.fillStyle = BTN[b]; g.fillRect(0, 5, 32, 6); g.fillRect(0, 15, 32, 6); g.fillStyle = '#e2d8ca'; for (let x = 0; x < 32; x += 3) g.fillRect(x, 0, 0.8, 32); });
  return { G, up: [0, 1].map((b) => skinOf(upperArt(b))), low: [0, 1].map((b) => flat(soleArt(b))), sock: [0, 1].map((b) => skinOf(sock(b))), rim: flat(paint(16, 8, (g) => { g.fillStyle = '#fbf3e4'; g.fillRect(0, 0, 16, 8); g.fillStyle = '#d6c4ae'; g.fillRect(0, 5, 16, 3); })), lace: flat(dot1('#fffaf0')), sole: skinOf(plain('#fbf6ec')), skin: skinOf(plain('#f7b9a6')), dark: flat(dot1('#54283a')),
    gum: flat(paint(32, 48, (g, w, h) => { g.fillStyle = RED0; g.fillRect(0, 0, w, h); g.fillStyle = '#ec8b93'; g.beginPath(); g.ellipse(16, 26, 9, 17, 0, 0, 7); g.fill(); g.strokeStyle = '#d06a78'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(16, 16); g.lineTo(16, 38); g.stroke(); })),
    eye: skinOf(paint(48, 24, (g) => { g.fillStyle = '#fffdf6'; g.fillRect(0, 0, 48, 24); g.fillStyle = INK; g.beginPath(); g.arc(24, 12, 3.6, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(22, 9.6, 1.6, 1.6); })),
    lid: skinOf(paint(48, 24, (g) => { g.fillStyle = '#fffdf6'; g.fillRect(0, 0, 48, 24); g.fillStyle = INK; g.beginPath(); g.arc(24, 13, 4, 0, 7); g.fill(); g.fillStyle = '#c93c46'; g.fillRect(0, 0, 48, 10.6); g.fillStyle = INK; g.fillRect(0, 10, 48, 1.5); })) };
};
/** 신발 한 짝. 날아가는 것은 밑창이 입처럼 벌어지고 눈이 있음 */
const boot = (K, b, live) => {
  const g = new T.Group(), { G } = K, add = (to, geo, m, p) => { const x = new T.Mesh(geo, m); x.castShadow = true; if (p) x.position.set(...p); to.add(x); return x; };
  add(g, live ? G.up2 : G.up, K.up[b]); add(g, G.hole, K.dark); for (const s of [-1, 1]) { const l = add(g, G.loop, K.lace, [s * 0.05, 0.27, 0.115]); l.rotation.set(-0.7, s * 0.5, 0); l.scale.set(1.1, 0.75, 1); }
  const j = new T.Group(); j.position.z = -0.2; g.add(j); const k = new T.Group(); k.position.z = 0.2; j.add(k); add(k, live ? G.rim2 : G.rim, K.rim); add(k, live ? G.low2 : G.low, K.low[b]);
  if (live) { add(k, G.in, K.gum, [0, 0.004, 0]); add(g, G.in, K.dark, [0, -0.002, 0]); g.eyes = [-1, 1].map((s) => add(g, G.eye, K.eye, [s * 0.085, 0.2, 0.2])); }
  g.jaw = j; return g;
};

/** 떨어지는 곳. 거리마다 다르게 망하거나 성공함. [높이, 앞뒤, 카메라 거리, 보는 높이, 한마디] */
const SPOT = { flop: [0.05, 0.25, 5.3, 1.12, '톡..'], head: [0, 0, 6, 1.4, '아야!'], pool: [0.02, -0.55, 5.5, 1.02, '첨벙!'], goal: [0.85, -0.75, 6, 1.2, '골!'], boss: [2.12, -0.55, 6.2, 1.3, '교장 선생님!'], glass: [1.42, -1.2, 6, 1.3, '쨍그랑!'], moon: [3.0, -0.4, 7.4, 1.72, '달까지!'] };
const spot = (m, a) => (m < 6 ? (a > 50 ? 'head' : 'flop') : m < 14 ? 'pool' : m < 30 ? 'goal' : m < 44 ? 'boss' : m < 58 ? 'glass' : 'moon');

class Shoe {
  constructor() {
    const s = this.s = new T.Scene(); s.background = dusk(); s.background.repeat.set(0.8, 0.9);
    s.add(new T.HemisphereLight('#fff6f4', '#cfaec4', 1.75)); const l = this.sun = new T.DirectionalLight('#ffe9cf', 2.15); l.castShadow = true; l.shadow.mapSize.setScalar(1024); Object.assign(l.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.1, far: 40 }); l.shadow.bias = -0.003; l.shadow.normalBias = 0.02; s.add(l);
    this.cam = new T.PerspectiveCamera(34, 4 / 3, 0.1, 120);
    const add = (to, m, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); to.add(m); return m; };
    // 바닥과 흰 줄
    const dt = this.dt = dirt(); dt.repeat.set(140 / 6.4, 80 / 6.4); const fl = add(s, mesh(new T.PlaneGeometry(140, 80), mat(dt)), 5); fl.rotation.x = -Math.PI / 2; fl.castShadow = false;
    const ch = this.ch = pix(64, 4, (g, d) => { d(0, 0, '#fffaf0', 64, 4); for (let i = 0; i < 24; i += 1) d(Math.floor(R() * 64), Math.floor(R() * 4), i % 2 ? '#ecd3b4' : '#f6e6d2', 2, 1); }); ch.repeat.set(140 / 4, 1);
    const ln = new T.PlaneGeometry(140, 0.1); ln.rotateX(-Math.PI / 2); add(s, mesh(many(ln, [[0, 0, -0.78], [0, 0, 0.78], [0, 0, -2.3], [0, 0, 2.3]]), mat(ch)), 5, 0.006).castShadow = false;
    const pg = new T.PlaneGeometry(0.46, 0.72); pg.rotateX(-Math.PI / 2); pg.rotateY(-Math.PI / 2); // 밟을 자리
    const pm = [0, 1].map((b) => mat(paint(46, 72, (g) => { g.fillStyle = '#fffaf0'; g.beginPath(); g.roundRect(1, 1, 44, 70, 20); g.fill(); g.fillStyle = BTN[b]; g.beginPath(); g.roundRect(5, 5, 36, 62, 17); g.fill(); g.globalAlpha = 0.35; g.fillStyle = '#fffaf0'; for (let i = 0; i < 40; i += 1) g.fillRect(6 + ((i * 17) % 33), 8 + ((i * 29) % 56), 3, 1); g.globalAlpha = 1; sign(g, b, 23, 26, 11, '#fffaf0', null); }), { transparent: true, polygonOffset: true }));
    this.pads = Array.from({ length: 16 }, (_, i) => { const m = add(s, new T.Mesh(pg, pm[i % 2])); m.receiveShadow = true; return m; });
    // 학교와 먼 동네
    this.school = school(); this.school.rotation.y = Math.PI / 2; s.add(this.school); const ft = far(); const fz = ft.clone(); ft.repeat.set(2.2, 1); fz.repeat.set(4, 1); fz.needsUpdate = true;
    add(s, new T.Mesh(new T.PlaneGeometry(74, 10), flat(ft, { alphaTest: 0.5 })), -62, 4.6, 6).rotation.y = Math.PI / 2; add(s, new T.Mesh(new T.PlaneGeometry(140, 10), flat(fz, { alphaTest: 0.5 })), 6, 4.6, -30);
    // 길가. P 마다 되풀이. 카메라 쪽 줄은 뛸 때만
    const crown = mat(pix(64, 64, (g, d) => { const C = ['#a98f66', '#bfa673', '#d3bd86', '#e4d3a0', '#f1e6c4']; for (let i = 0; i < 560; i += 1) { const a = R() * 6.28, r = Math.sqrt(R()) * 28, x = 32 + Math.cos(a) * r, y = 32 + Math.sin(a) * r * 0.88; d(Math.round(x), Math.round(y), C[Math.max(0, Math.min(4, Math.floor(2.3 - (y - 32) / 13 - (x - 32) / 30 + (R() - 0.5) * 1.7)))], 4, 3); } }), { alphaTest: 0.5 });
    const bark = mat(pix(8, 16, (g, d) => { d(0, 0, '#8d6a5c', 8, 16); d(5, 0, '#73524f', 3, 16); d(2, 3, '#a98672', 1, 8); })), net = pix(16, 16, (g, d) => { g.strokeStyle = '#93ab9f'; g.lineWidth = 1.5; for (const k of [-16, 0, 16]) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 16, 16); g.stroke(); g.beginPath(); g.moveTo(k + 16, 0); g.lineTo(k, 16); g.stroke(); } d(0, 0, '#84a093', 16, 2); }); net.repeat.set(131, 4);
    const tyre = new T.TorusGeometry(0.34, 0.13, 4, 7, Math.PI), tm = ['#b98a85', '#e6dfd6', '#8ea6b8'].map((c) => mat(pix(16, 8, (g, d) => { d(0, 0, c, 16, 8); for (let x = 0; x < 16; x += 3) d(x, 0, mix(c, '#3a2850', 0.35), 1, 8); d(0, 3, mix(c, '#ffffff', 0.35), 16, 1); })));
    const X0 = Array.from({ length: 9 }, (_, i) => (i - 3) * P), X1 = X0.slice(0, 5); let xs = X0; const each = (list) => xs.flatMap((x) => list.map(([a, ...q]) => [x + a, ...q]));
    const side = (z, k) => { // k: 안쪽 방향
      xs = k > 0 ? X0 : X1; const g = new T.Group(); s.add(g); const tr = [[1.2, 0, z - k * 0.6, 0, 1], [6.1, 0, z - k * 1.1, 0, 1.18]];
      add(g, mesh(many(loft([[2, 0.11, 0.11], [0, 0.19, 0.19]], 7), each(tr)), bark)); add(g, mesh(many(new T.PlaneGeometry(1, 1), each(tr.flatMap(([x, , zz, , q]) => [[0, 3, 0, 2.7], [-0.75, 2.4, 0.35, 1.8], [0.75, 2.6, 0.3, 1.9], [0.1, 3.8, -0.2, 1.8]].flatMap(([dx, dy, dz, w]) => [0, 1.57].map((r) => [x + dx * q, dy * q, zz + dz * q, r, w * q]))))), crown)).receiveShadow = false;
      add(g, new T.Mesh(new T.PlaneGeometry(P * 9, 1.7), flat(net, { alphaTest: 0.4 })), P * 1.5, 0.85, z - k * 1.9); // 철망
      if (k < 0) return g;
      tm.forEach((m, i) => add(g, mesh(many(tyre, each([[2.6 + i * 0.92, 0, z + k * 0.9]])), m)));
      const bar = mat(dot1('#7f9fb4')); add(g, mesh(many(new T.BoxGeometry(0.09, 1, 0.09), each([[7.4, 0.8, z + k * 0.7, 0, 1, 1.6], [8.5, 0.8, z + k * 0.7, 0, 1, 1.6], [9.6, 0.62, z + k * 0.7, 0, 1, 1.24]])), bar)); add(g, mesh(many(new T.BoxGeometry(1.1, 0.07, 0.07), each([[7.95, 1.58, z + k * 0.7], [9.05, 1.22, z + k * 0.7]])), mat(dot1('#d9d3d6'))));
      return g;
    };
    this.back = side(-6, 1); this.near = side(6, -1);
    // 만국기와 고깔
    const FL = [['#c98b86', '#f7f1e8', '#8fa5be'], ['#dcc68d', '#9ab5a4', '#dcc68d'], ['#f7f1e8', '#c98b86', '#f7f1e8'], ['#8fa5be', '#dcc68d', '#8fa5be'], ['#9ab5a4', '#f7f1e8', '#d3a68c'], ['#a89ebd', '#f7f1e8', '#a89ebd']], fm = FL.map((c) => flat(pix(18, 12, (g, d) => c.forEach((q, i) => { d(i * 6, 0, q, 6, 12); d(0, 0, 'rgba(90,60,90,.25)', 18, 1); }))));
    const line = (g, n, at) => { const q = Array.from({ length: n + 1 }, (_, i) => at(i / n)); fm.forEach((m, k) => add(g, new T.Mesh(many(new T.PlaneGeometry(0.42, 0.3), xs.flatMap((x) => q.filter((_, i) => i % 6 === k && i < n).map(([a, y, z, r]) => [a + x, y - 0.17, z, r]))), m))); g.add(new T.Mesh(many(new T.PlaneGeometry(0.56, 0.025), xs.flatMap((x) => q.map(([a, y, z, r]) => [a + x, y, z, r]))), fm[2])); };
    this.over1 = new T.Group(); s.add(this.over1); xs = X1; line(this.over1, 18, (k) => [Math.sin(k * 6) * 0.1, 3.5 - Math.sin(k * Math.PI) * 0.75, 4.6 - k * 9.2, Math.PI / 2]);
    this.over2 = new T.Group(); s.add(this.over2); xs = X0; line(this.over2, 18, (k) => [k * P, 3.3 - Math.sin(k * Math.PI) * 0.7, -4.2, 0]);
    const cone = loft([[0.51, 0.045, 0.045], [0.04, 0.17, 0.17], [0, 0.24, 0.24]], 7), cm = mat(pix(16, 32, (g, d) => { d(0, 0, '#dd9372', 16, 32); d(0, 9, '#fff6e8', 16, 6); d(0, 20, '#fff6e8', 16, 4); d(3, 4, '#ebb394', 2, 24); d(9, 22, '#b98a68', 5, 2); }));
    [this.back, this.near].forEach((g, i) => { xs = i ? X1 : X0; add(g, mesh(many(cone, each([0, 1, 2].map((k) => [k * 3.2, 0, i ? 1.95 : -1.95]))), cm)); });
    // 거리 팻말
    this.range = new T.Group(); s.add(this.range); const wood = mat(pix(8, 32, (g, d) => { d(0, 0, '#c09a72', 8, 32); d(5, 0, '#a57f5c', 3, 32); d(2, 4, '#d8b68e', 1, 20); }));
    const sg = new T.BoxGeometry(0.1, 0.8, 0.06); this.signs = []; for (let k = 1; k < 8; k += 1) { const x = O[0] + k * 10 * U; const q = add(this.range, new T.Group(), x, 0, -1.5); this.signs.push(q); add(q, mesh(sg, wood), 0, 0.35, 0); add(q, mesh(new T.PlaneGeometry(1.0, 0.56), mat(pix(50, 28, (g, d) => { d(0, 0, '#a57f5c', 50, 28); d(1, 1, '#fffaf0', 48, 26); d(1, 24, '#eadbc6', 48, 3); d(3, 3, '#b08a66', 2, 2); d(45, 3, '#b08a66', 2, 2); word(g, `${k * 10}m`, 25, 15, 19, k > 4 ? '#d9583f' : '#4a4058'); }))), 0, 0.92, 0.06); const w = add(this.range, mesh(new T.PlaneGeometry(0.09, 5), mat(ch)), x, 0.008, 0); w.rotation.x = -Math.PI / 2; w.castShadow = false; }
    this.props(add); this.tools(add);
    this.puffs = Array.from({ length: 16 }, () => { const m = new T.Sprite(new T.SpriteMaterial({ map: this.dust ??= pix(16, 16, (g, d) => { for (let y = 0; y < 16; y += 1) for (let x = 0; x < 16; x += 1) { const r = (x - 7.5) ** 2 + (y - 7.5) ** 2; if (r < 50) d(x, y, y < 6 ? '#fff3df' : y < 11 ? '#f0d9ba' : '#d9b792'); } }), transparent: true, depthWrite: false })); s.add(m); return m; });
    const wet = flat(dot1('#8fd0ee')); this.drops = Array.from({ length: 12 }, () => add(s, new T.Mesh(stack([[0.06, 0.001, 0.001], [0, 0.05, 0.05], [-0.05, 0.001, 0.001]], 6), wet))); const tri = new T.CircleGeometry(0.13, 3), ice = flat(dot1('#e6f6ff')); this.bits = Array.from({ length: 10 }, () => add(s, new T.Mesh(tri, ice)));
    // 사람. 다리와 신발은 이 게임 것으로 바꿔 신김
    const K = this.K = kit();
    this.folk = new Folk(s, { scale: 1.06, init: (p) => { p.foot = p.legs.map((q, i) => { for (const c of q.a.children) c.visible = false; const tube = new T.Mesh(K.G.tube, K.sock[i]); tube.castShadow = true; q.a.add(tube); const f = new T.Group(); q.a.add(f); let sock = null; if (!i) { sock = new T.Mesh(K.G.foot, K.sole); const toe = new T.Mesh(K.G.toe, K.skin); toe.position.set(0.02, 0.012, 0.235); sock.add(toe); f.add(sock); } const sh = boot(K, i); f.add(sh); return { tube, f, sock, sh }; }); } });
    this.fly = new T.Group(); this.shoe = boot(K, 0, true); this.fly.add(this.shoe); s.add(this.fly);
  }

  /** 신발이 떨어지는 곳들 */
  props(add) {
    const s = this.s, pipe = mat(pix(8, 32, (g, d) => { d(0, 0, '#fbf7f2', 8, 32); d(5, 0, '#d3c6cb', 3, 32); for (let i = 0; i < 7; i += 1) d((i * 3) % 7, (i * 11) % 30, '#c98a63', 2, 2); }));
    { // 축구 골대. 입이 비스듬히 앞을 봄
      const g = this.goal = new T.Group(); s.add(g); g.rotation.y = -0.45; const B = new T.BoxGeometry(1, 1, 1), b = (x, y, z, w, h, d) => { const m = add(g, mesh(B, pipe), x, y, z); m.scale.set(w, h, d); };
      b(-1.5, 0.85, 0.5, 0.1, 1.7, 0.1); b(1.5, 0.85, 0.5, 0.1, 1.7, 0.1); b(0, 1.7, 0.5, 3.1, 0.1, 0.1); b(-1.5, 0.04, -0.1, 0.06, 0.06, 1.2); b(1.5, 0.04, -0.1, 0.06, 0.06, 1.2); b(0, 0.04, -0.7, 3, 0.06, 0.06);
      const t = pix(32, 32, (q, d) => { for (let k = 0; k < 32; k += 8) { d(k, 0, '#fffdf6', 2, 32); d(0, k, '#fffdf6', 32, 2); } }); t.repeat.set(4, 2.4); const m = flat(t, { alphaTest: 0.4 });
      this.net = add(g, new T.Group(), 0, 0, 0.5); const bk = add(this.net, new T.Mesh(grid(8, 5, (i, j) => { const u = i / 8, v = j / 5; return [(u - 0.5) * 3, 1.7 * (1 - v), -0.35 - v * 0.85, u, 1 - v]; }), m)); bk.castShadow = true; for (const x of [-1.5, 1.5]) add(this.net, new T.Mesh(grid(1, 3, (i, j) => { const v = j / 3; return [x, 1.7 * (1 - v), -i * (0.35 + v * 0.85), i * 0.4, 1 - v]; }), m)); add(this.net, new T.Mesh(grid(4, 1, (i, j) => [(i / 4 - 0.5) * 3, 1.7, -j * 0.35, i / 4, j * 0.2]), m));
    }
    { // 교장 선생님 동상. 대머리에 세 가닥
      const g = this.boss = new T.Group(); s.add(g); const st = pix(48, 32, (q, d) => { d(0, 0, '#c4b6b4', 48, 32); for (let i = 0; i < 90; i += 1) d(Math.floor(R() * 48), Math.floor(R() * 32), i % 2 ? '#b2a2a4' : '#d8cbc6', 2, 1); d(0, 0, '#e2d7d1', 48, 2); d(9, 8, '#5d5548', 30, 17); d(10, 9, '#c9a45a', 28, 15); word(q, '교장', 24, 17, 12, '#4a3a30'); }); const m = mat(st);
      add(g, mesh(new T.BoxGeometry(1.35, 0.62, 1), m), 0, 0.31, 0); add(g, mesh(new T.BoxGeometry(1.6, 0.14, 1.25), mat(dot1('#b3a5a6'))), 0, 0.05, 0);
      const c = '#e9dfb8', o = { id: 'boss', skin: '#efe6c0', eye: 'sly', iris: '#3a3a30', mouth: 'line', arm: c, shoe: '#a89c78', leg: c, long: 0.04, coat: paint(64, 32, (q) => { q.fillStyle = c; q.fillRect(0, 0, 64, 32); q.fillStyle = '#fffbe6'; q.beginPath(); q.moveTo(26, 0); q.lineTo(38, 0); q.lineTo(32, 15); q.fill(); q.fillStyle = '#8f8560'; q.fillRect(31, 2, 2.4, 12); q.strokeStyle = '#a89c78'; q.beginPath(); q.moveTo(26, 0); q.lineTo(32, 16); q.lineTo(38, 0); q.moveTo(32, 16); q.lineTo(32, 32); q.stroke(); for (const y of [19, 25]) q.fillRect(33.4, y, 1.6, 1.6); }),
        build({ head, part, knot }) { const h = skinOf(plain('#b8ac84')), dk = flat(dot1('#7d714f')); for (const k of [-1, 1]) { part(head, ball(0.17, 0, 7), h, [k * 0.62, 0.0, -0.08]); part(head, ball(0.09, 0, 5), skinOf(plain('#efe6c0')), [k * 0.68, -0.12, 0.05]); part(head, stack([[0.13, 0.004, 0.004], [0.06, 0.045, 0.035], [0, 0.05, 0.04]], 7), h, [k * 0.02, -0.235, 0.56], [0, 0, -k * 1.9]); const j = knot(head, [k * 0.292, -0.115, 0.585]); j.rotation.y = k * 0.12; part(j, new T.TorusGeometry(0.17, 0.016, 3, 12), dk); }
          part(head, stack([[0.016, 0.075, 0.014], [-0.016, 0.075, 0.014]], 6), h, [0, -0.09, 0.6]); for (const z of [-0.14, 0.04, 0.22]) part(head, grid(10, 1, (i, j) => { const a = -0.95 + (i / 10) * 1.9; return [Math.sin(a) * 0.65, 0.556 - Math.abs(Math.sin(a)) ** 3 * 0.24, z + j * 0.055, 0.5, 0.6]; }), dk); } };
      const p = this.bp = person(o); p.g.scale.setScalar(0.95); p.g.position.y = 0.6; p.g.traverse((x) => { if (x.material) { x.material = x.material.clone(); x.material.color.set('#c4b692'); } }); const own = p.skull.material; p.say = (e, k, w) => { p.face(e, k, w); p.skull.material = own; }; g.add(p.g);
    }
    { // 웅덩이
      const g = this.pool = new T.Group(); s.add(g); const m = add(g, new T.Mesh(new T.PlaneGeometry(2.3, 1.5), mat(pix(92, 60, (q, d) => { for (let y = 0; y < 60; y += 1) for (let x = 0; x < 92; x += 1) { const a = Math.atan2(y - 30, x - 46), e = Math.hypot((x - 46) / 46, (y - 30) / 30) - (0.82 + Math.sin(a * 3 + 1) * 0.08 + Math.sin(a * 7) * 0.05); if (e < 0) d(x, y, e > -0.07 ? '#b08a6a' : y < 22 ? '#a9a3cf' : y < 38 ? '#cfaecb' : '#f4c4b0'); } for (const [x, y, w] of [[24, 20, 16], [50, 34, 20], [34, 44, 10]]) d(x, y, '#fff0e0', w, 1); }), { alphaTest: 0.5 })), 0, 0.014, 0); m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
      this.rings = [0, 1].map(() => { const r = add(g, new T.Mesh(new T.TorusGeometry(0.5, 0.018, 4, 24), flat(dot1('#fff6ee'))), 0, 0.03, 0); r.rotation.x = Math.PI / 2; return r; });
    }
    { // 학교 밖 단층집. 창문은 멀쩡, 깨짐, 할머니
      const g = this.home = new T.Group(); s.add(g); const bk = pix(64, 48, (q, d) => { d(0, 0, '#b98f86', 64, 48); for (let y = 0; y < 48; y += 6) { d(0, y, '#9f7c79', 64, 1); for (let x = (y / 6) % 2 ? 6 : 0; x < 64; x += 12) d(x, y, '#9f7c79', 1, 6); } for (let i = 0; i < 26; i += 1) d(Math.floor(R() * 5) * 12 + 1, Math.floor(R() * 8) * 6 + 1, i % 2 ? '#c8a196' : '#ab827b', 11, 5); }); bk.repeat.set(2.6, 1.3);
      add(g, mesh(new T.BoxGeometry(5.4, 2.7, 2.4), mat(bk)), 0, 1.35, -1.25); const rf = pix(32, 16, (q, d) => { d(0, 0, '#6f7f9f', 32, 16); for (let x = 0; x < 32; x += 8) { d(x, 0, '#8fa0bd', 3, 16); d(x + 6, 0, '#56647f', 2, 16); } }); rf.repeat.set(6, 1); const r = add(g, mesh(new T.PlaneGeometry(6, 1.7), mat(rf)), 0, 3.05, -0.6); r.rotation.x = -0.95;
      const W = (n) => pix(84, 64, (q, d) => { d(0, 0, '#fff8ec', 84, 64); d(3, 3, n === 2 ? '#ffdf8f' : '#6d7ba8', 78, 58); if (n < 2) { d(3, 3, '#93a0c8', 78, 16); for (let i = 0; i < 40; i += 1) d(12 + i, 58 - i, '#c3cbe4', 7, 1); }
        if (n === 2) { q.fillStyle = '#4a3350'; q.beginPath(); q.ellipse(42, 40, 17, 15, 0, 0, 7); q.fill(); q.beginPath(); q.ellipse(42, 20, 8, 7, 0, 0, 7); q.fill(); q.fillRect(20, 52, 44, 9); q.beginPath(); q.ellipse(68, 34, 7, 7, 0, 0, 7); q.fill(); q.fillRect(64, 38, 8, 24); for (const k of [-1, 1]) for (let i = 0; i < 9; i += 1) d(42 + k * (3 + i) - (k < 0 ? 2 : 0), 39 - Math.floor(i / 2), '#fff', 2, 4); d(36, 48, '#fff', 12, 2); }
        if (n) { q.fillStyle = n === 2 ? 'rgba(255,247,220,.0)' : '#2f2748'; if (n === 1) { q.beginPath(); for (let i = 0; i < 18; i += 1) { const a = (i / 18) * 6.283, k = i % 2 ? 10 : 22 + ((i * 5) % 8); q.lineTo(42 + Math.cos(a) * k * 1.15, 32 + Math.sin(a) * k); } q.fill(); } q.strokeStyle = '#ffffff'; q.lineWidth = 1; for (let i = 0; i < 9; i += 1) { const a = (i / 9) * 6.283 + 0.2; q.beginPath(); q.moveTo(42 + Math.cos(a) * 25, 32 + Math.sin(a) * 22); q.lineTo(42 + Math.cos(a) * 44, 32 + Math.sin(a) * 36); q.stroke(); } }
        if (!n) d(41, 3, '#fff8ec', 3, 58); d(0, 60, '#d9c4b6', 84, 4); });
      this.wins = [0, 1, 2].map((n) => add(g, new T.Mesh(new T.PlaneGeometry(1.7, 1.3), flat(W(n))), 0, 1.42, -0.03 + n * 0.004)); add(g, mesh(new T.BoxGeometry(1.95, 0.1, 0.22), mat(dot1('#efe3d6'))), 0, 0.72, 0.04);
      add(g, mesh(new T.BoxGeometry(0.72, 0.52, 0.3), mat(pix(32, 24, (q, d) => { d(0, 0, '#eee7e2', 32, 24); d(4, 3, '#9c93a5', 18, 18); for (let i = 0; i < 9; i += 1) d(4, 3 + i * 2, '#cfc6cd', 18, 1); d(25, 4, '#cfc6cd', 4, 12); }))), 1.95, 0.3, 0.12); const gas = add(g, mesh(new T.BoxGeometry(0.07, 2.5, 0.07), mat(dot1('#e6c35a'))), -1.7, 1.25, 0.04); gas.castShadow = false; add(g, mesh(new T.BoxGeometry(0.3, 0.36, 0.16), mat(pix(12, 14, (q, d) => { d(0, 0, '#d9d2d6', 12, 14); d(2, 3, '#4a4058', 8, 4); d(3, 4, '#fff', 5, 2); d(3, 10, '#c9695a', 6, 2); }))), -1.7, 1.15, 0.08);
    }
    this.moon = add(s, new T.Mesh(new T.PlaneGeometry(1.9, 1.9), flat(paint(76, 76, (g) => { g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(38, 38, 34, 0, 7); g.fill(); g.fillStyle = '#f3cd74'; for (const [x, y, r] of [[14, 48, 4], [24, 62, 5], [9, 34, 2.6]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(53, 29, 29, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over'; g.strokeStyle = '#8a5f3a'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath(); g.arc(17, 44, 3.2, 0.2, 2.9); g.stroke(); g.beginPath(); g.arc(27, 53, 3.2, 0, 2.7); g.stroke(); }), { alphaTest: 0.5 })));
  }

  /** 각도기와 화살, 맞은 자리의 별 */
  tools(add) {
    const s = this.s, r = 2.05, q = new T.CircleGeometry(r, 24, 0, Math.PI / 2), uv = q.attributes.uv; for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * 2 - 1, uv.getY(i) * 2 - 1);
    const art = paint(192, 192, (g) => {
      const at = (a, d) => [Math.cos((a * Math.PI) / 180) * d, 192 - Math.sin((a * Math.PI) / 180) * d], fan = (a, b, r0, r1, c) => { g.fillStyle = c; g.beginPath(); g.arc(0, 192, r1, (-a * Math.PI) / 180, (-b * Math.PI) / 180, true); g.arc(0, 192, r0, (-b * Math.PI) / 180, (-a * Math.PI) / 180); g.fill(); };
      fan(0, 90, 52, 191, 'rgba(236,250,246,.66)'); fan(27, 63, 52, 186, 'rgba(255,226,120,.72)'); fan(36, 54, 52, 186, '#ffd23e'); fan(36, 54, 52, 62, '#fff3b8'); g.strokeStyle = '#c98a1e'; g.lineWidth = 1.6; for (const a of [36, 54]) { g.beginPath(); g.moveTo(...at(a, 53)); g.lineTo(...at(a, 186)); g.stroke(); }
      g.strokeStyle = '#4b5f78'; for (let a = 0; a <= 90; a += 3) { const k = a % 15 ? 7 : 15; g.lineWidth = a % 15 ? 1.2 : 2.4; g.beginPath(); g.moveTo(...at(a, 190)); g.lineTo(...at(a, 190 - k)); g.stroke(); } g.lineWidth = 2.6; g.beginPath(); g.arc(0, 192, 189.6, -Math.PI / 2, 0); g.stroke(); g.lineWidth = 2; g.beginPath(); g.arc(0, 192, 53, -Math.PI / 2, 0); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [n, a, p, c] of [['15', 15, 15, '#4b5f78'], ['75', 75, 15, '#4b5f78'], ['45', 45, 30, '#8a4f12']]) { g.font = `900 ${p}px 'Gothic A1', sans-serif`; g.fillStyle = c; const [x, y] = at(a, n === '45' ? 152 : 164); g.save(); g.translate(x, y); g.rotate(n === '45' ? 0 : ((90 - a) * Math.PI) / 180 * 0.4); g.fillText(n, 0, 0); g.restore(); }
      g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(0, 192, 120, -1.42, -1.12); g.arc(0, 192, 108, -1.12, -1.42, true); g.fill(); // 플라스틱 윤기
    });
    this.rule = add(s, new T.Mesh(q, flat(art, { transparent: true, depthWrite: false })), O[0], O[1] - 0.32, 0.1);
    const ag = new T.PlaneGeometry(2.08, 0.78); ag.translate(1.08, 0, 0); this.arrow = add(s, new T.Mesh(ag, flat(paint(138, 52, (g) => { const sh = (w, c) => { g.beginPath(); g.moveTo(6, 19); g.lineTo(88, 19); g.lineTo(88, 5); g.lineTo(132, 26); g.lineTo(88, 47); g.lineTo(88, 33); g.lineTo(6, 33); g.closePath(); g.lineJoin = 'round'; if (w) { g.lineWidth = w; g.strokeStyle = c; g.stroke(); } else { g.fillStyle = c; g.fill(); } }; sh(9, INK); sh(4, '#fffaf0'); sh(0, BTN[2]); g.save(); g.clip(); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 19, 88, 4); g.fillStyle = 'rgba(20,60,50,.3)'; g.fillRect(0, 29, 88, 6); g.restore(); g.save(); g.translate(104, 26); g.rotate(Math.PI / 2); sign(g, 2, 0, 0, 9, '#fff', INK, 4); g.restore(); }), { alphaTest: 0.45 })), O[0], O[1] - 0.32, 0.16);
    this.stars = [0, 1, 2, 3].map(() => add(s, new T.Mesh(new T.PlaneGeometry(0.3, 0.3), flat(paint(20, 20, (g) => { g.beginPath(); for (let i = 0; i < 10; i += 1) { const a = i * 0.6283 - 1.57, r = i % 2 ? 3.8 : 8.6; g.lineTo(10 + Math.cos(a) * r, 10 + Math.sin(a) * r); } g.closePath(); g.lineJoin = 'round'; g.lineWidth = 2.4; g.strokeStyle = '#b06a1e'; g.stroke(); g.fillStyle = '#ffd84a'; g.fill(); }), { alphaTest: 0.5 }))));
  }

  puff(x, y, z, k, a) { const m = this.puffs[this.n]; if (!m || a <= 0) return; this.n += 1; m.visible = true; m.position.set(x, y, z); m.scale.setScalar(k); m.material.opacity = Math.min(1, a); }

  leg(p, i, a, len, { tilt = 0, wide = 0.2, squash = 0, big = 1 } = {}) { const f = p.foot[i]; p.legs[i].a.rotation.set(a, 0, (i ? 1 : -1) * wide); f.tube.scale.set(1, len - 0.03, 1); f.f.position.y = 0.045 - len; f.f.rotation.x = tilt; f.f.scale.setScalar(big); f.sh.scale.set(1 + squash * 0.3, 1 - squash * 0.45, 1 + squash * 0.2); }

  /** v: 상태. run 이 끝나는 때 end, 걸음 n, 마지막 발 foot 과 누른 때 at, 굳은 끝 stun, 각도 now, 찬 때 kick, ang, dist */
  pose(t, v, who) {
    const { sun, cam } = this; this.n = 0; for (const x of [...this.puffs, ...this.drops, ...this.bits, ...this.stars, this.rule, this.arrow, this.goal, this.boss, this.pool, this.home, this.moon, this.fly]) x.visible = false;
    this.folk.hide(); const p = this.folk.get(who), H = p.base + LIFT, ST = H + 0.02; p.head.scale.set(1, 1, 1); p.hips.scale.set(1, 1, 1); p.hips.position.y = H; p.sway(t * (1 + v.v)); p.foot[0].sock.visible = false; for (const f of p.foot) f.sh.visible = true;
    const lean = (a) => { p.hips.rotation.x = a; p.head.rotation.x = -a * 0.85; }, arms = (x0, z0, x1 = x0, z1 = z0) => { p.arms[0].a.rotation.set(x0, 0, -z0); p.arms[1].a.rotation.set(x1, 0, z1); };
    const q = v.kick ? 1 : ez((t - v.end) / 0.32), ago = t - v.at, e = v.foot < 0 ? 1 : out(ago / 0.12), D = (v.n - 1 + e) * STEP + (t > v.end ? out((t - v.end) / 0.4) * 0.6 : 0);
    // 뒤로 흐르는 것들
    this.dt.offset.x = D / 6.4 % 1; this.ch.offset.x = (D / 4) % 1; const m = ((D % P) + P) % P; for (const g of [this.back, this.near, this.over1, this.over2]) g.position.x = -m; this.near.visible = this.over1.visible = q === 0; this.over2.visible = this.range.visible = q > 0; this.school.position.x = -Math.min(34, 10.5 + D * 0.6);
    const next = v.foot === 0 ? 1 : 0; this.pads.forEach((g, i) => { const k = Math.floor(i / 2) - 2, f = i % 2, kk = k * 2 + (f === next ? 0 : 1); g.visible = q < 0.6; g.position.set((kk + 1 + (1 - e)) * STEP + 0.12 - (t > v.end ? (D - v.n * STEP) : 0), 0.012, f ? -0.27 : 0.27); });
    let C = L(0.2, 0.6, q), ly = L(0.9, 0.93, q), dist = L(4.75, 5.05, q), al = L(0.2, 1.36, q), hy = L(1.5, 1.45, q), px = L(0, -0.68, q), shake = 0;
    p.g.rotation.y = L(1.45, 0.95, q);
    if (q < 1 && t < v.end) this.dash(t, v, p, ST, lean, arms, ago, next);
    else if (!v.kick) { // 발을 뒤로 빼고 겨눔
      const k = v.now / 87, gold = Math.abs(v.now - 45) < 9, w = Math.sin(t * 38) * 0.05, sl = 1 - out((t - v.end) / 0.3); lean(L(0.3, -0.12, k) - sl * 0.5); p.hips.position.y = H - 0.03 + w * 0.2;
      this.leg(p, 1, -p.hips.rotation.x * 1 - sl * 0.7, ST); this.leg(p, 0, 1.25 - p.hips.rotation.x + w - sl * 2, 0.62, { tilt: 0.1 }); arms(-0.2 + k * 0.5, 1.25 + w, -0.2 + k * 0.5, 1.1 - w); p.head.rotation.y = -0.42; p.head.rotation.z = w * 0.4;
      gold ? p.face('wide', 'o') : p.face('open', 'line'); if (sl > 0) for (let i = 0; i < 5; i += 1) this.puff(0.2 + i * 0.22 - sl * 0.3, 0.12 + (1 - sl) * 0.2, 0.3 - (i % 2) * 0.5, 0.35 + (1 - sl) * 0.4, sl);
      this.rule.visible = this.arrow.visible = true; const z = out((t - v.end - 0.08) / 0.16); this.rule.scale.setScalar(Math.max(0.01, z)); this.arrow.scale.set(Math.max(0.01, z) * (gold ? 1.1 : 1), gold ? 1.16 : 1, 1); this.arrow.rotation.z = (v.now * Math.PI) / 180;
    } else { // 날아감
      const g = t - v.kick, S = v.dist, A = v.ang, kind = spot(S, A), [y1, z1, fd, fy] = SPOT[kind], far1 = O[0] + S * U, x1 = kind === 'head' ? px : far1, TF = kind === 'head' ? 0.86 : 0.55 + 0.33 * cl(S / 40), u = cl(g / TF), h = g - TF, hit = h >= 0;
      const top = p.top * 1.06, yy = kind === 'head' ? top - 0.1 : y1, up = kind === 'head' ? 4.6 : Math.min(A > 70 ? 3.6 : 2.75 - (O[1] + yy) / 2, Math.max(0.12, S * U * Math.tan((Math.min(86, A) * Math.PI) / 180) * 0.2));
      const C1 = kind === 'head' ? 0 : Math.max(0.6, x1 - (kind === 'flop' ? 0.8 : 0.72)), run = cl((C1 - 0.6) / 4);
      C = L(0.6, C1, u); const mid = Math.sin(Math.min(1, u * 1.15) * Math.PI) ** 0.5; dist = L(L(5.05, fd, u), 7.3, mid * (kind === 'flop' ? 0 : 0.85)); ly = L(L(0.93, fy, u), 1.62, mid * (kind === 'flop' ? 0 : 1)); px = C - L(1.28, kind === 'moon' ? 1.0 : kind === 'head' ? 0.74 : 1.3, u); if (kind === 'head') px = -0.68;
      const X = kind === 'head' ? L(O[0], px, u) : L(O[0], x1, u); let [x, y, z] = [X, L(O[1], yy, u) + up * 4 * u * (1 - u), L(0.15, kind === 'head' ? 0 : z1, u * u)], sq = 0, sc = L(1, 1.6, cl(g / 0.1)), yaw = 1, gape = 0.5 + Math.sin(t * 34) * 0.12, roll = 0;
      const turns = kind === 'flop' ? 1 : 1 + Math.round(TF * 2.4), a0 = -Math.PI / 2 - (A * Math.PI) / 180; const spin = L(a0, -Math.PI * 2 * turns, u);
      // 떨어진 뒤
      const bump = hit ? Math.exp(-h * 9) : 0; sq = bump * Math.abs(Math.cos(h * 24)) * 0.5; if (hit && h < 0.25) shake = Math.sin(h * 90) * 0.05 * (1 - h * 4);
      if (kind === 'flop' && hit) { x += out(h / 0.4) * 0.35; y += Math.abs(Math.sin(h * 11)) * 0.3 * Math.exp(-h * 6); roll = out(h / 0.35) * 1.5; y += roll * 0.17; gape = 0.12; yaw = 0.8; }
      if (kind === 'head') { if (hit) { yaw = 0.9; y -= sq * 0.1; x = px + 0.02; gape = 0.16; roll = Math.sin(h * 20) * 0.12 * Math.exp(-h * 3); } }
      if (kind === 'pool') { this.pool.visible = true; this.pool.position.set(x1, 0, -0.6); if (hit) { y += Math.sin(h * 7) * 0.05 * Math.exp(-h) - 0.06 + out(h / 0.3) * 0.06; roll = Math.sin(h * 6) * 0.16; gape = 0.1; yaw = 0.7 + h * 0.4; this.rings.forEach((r, i) => { const k = (h * 0.9 + i * 0.5) % 1; r.visible = true; r.scale.set(0.5 + k * 1.3, (0.5 + k * 1.3) * 0.6, 1); }); if (h < 0.5) this.drops.forEach((d, i) => { const a = i * 0.524, w = 0.4 + (i % 3) * 0.28; d.visible = true; d.scale.setScalar(1.5 + (i % 3) * 0.5); d.position.set(x1 + Math.cos(a) * w * h * 3.6, 0.1 + (1.9 + (i % 4) * 0.55) * h * 2 - 9 * h * h, -0.5 + Math.sin(a) * w * h * 2); if (d.position.y < 0) d.visible = false; }); } else this.rings.forEach((r) => { r.visible = false; }); }
      this.goal.visible = this.boss.visible = this.home.visible = true; this.goal.position.set(kind === 'goal' ? x1 : O[0] + 21 * U, 0, -0.75); this.boss.position.set(kind === 'boss' ? x1 : O[0] + 37 * U, 0, -0.55); this.home.position.set(kind === 'glass' ? x1 : O[0] + (kind === 'boss' ? 53 : 51) * U, 0, -1.2); this.net.scale.set(1, 1, 1); this.wins.forEach((w, i) => { w.visible = !i; }); for (const q of this.signs) q.visible = [this.goal, this.boss, this.home].every((o, i) => Math.abs(o.position.x - q.position.x) > [2, 1.4, 3.2][i]); this.bp.say('open', 'line'); this.bp.g.rotation.z = 0; this.bp.head.scale.set(1, 1, 1);
      if (kind === 'goal' && hit) { this.net.scale.z = 1 + Math.exp(-h * 5) * Math.cos(h * 16) * 0.7; const f = cl(h / 0.28); y = L(0.85, 0.06, f * f) + (f === 1 ? Math.abs(Math.sin((h - 0.28) * 12)) * 0.12 * Math.exp(-(h - 0.28) * 7) : 0); z -= Math.exp(-h * 8) * 0.25; roll = f * 0.25; gape = 0.12; }
      if (kind === 'boss' && hit) { this.bp.say('wide', 'o', 'sweat'); this.bp.head.scale.set(1 + sq * 0.2, 1 - sq * 0.35, 1 + sq * 0.2); y -= sq * 0.3; this.bp.g.rotation.z = Math.sin(h * 30) * 0.06 * Math.exp(-h * 4); roll = Math.sin(h * 9) * 0.1; yaw = 0.75; gape = 0.12; }
      if (kind === 'glass' && hit) { const mad = h > 0.42; this.wins.forEach((w, i) => { w.visible = i === (mad ? 2 : 1); }); this.home.position.x += shake; this.bits.forEach((b, i) => { const a = i * 0.63, w = 1.4 + (i % 3) * 0.7; b.visible = h < 0.7; b.scale.setScalar(1 + (i % 3) * 0.5); b.position.set(x1 + Math.cos(a) * w * h * 1.2, 1.45 + Math.sin(a) * w * h + h * 0.8 - 5 * h * h, -1.1 + h * (2 + (i % 4))); b.rotation.set(h * 9 + i, h * 7, i); }); if (mad) { y = 1.42; } }
      if (kind === 'moon') { this.moon.visible = true; this.moon.position.set(x1 + 0.3, 2.95 + Math.sin(t * 1.4) * 0.05, -0.8); this.moon.rotation.z = hit ? Math.sin(h * 10) * 0.3 * Math.exp(-h * 2.4) - 0.1 : 0; if (hit) { x = x1 + 0.42; y = 3.3 - 0.2 + Math.sin(t * 1.4) * 0.05; roll = 0.5 + Math.sin(h * 10) * 0.5 * Math.exp(-h * 2); gape = 0.14; } }
      this.fly.visible = !(kind === 'glass' && hit); this.fly.position.set(x, y + 0.05 * sc, z); this.fly.rotation.set(0, yaw, roll); this.shoe.rotation.x = hit ? 0 : spin; this.fly.scale.set(sc * (1 + sq * 0.4), sc * (1 - sq), sc * (1 + sq * 0.4)); this.shoe.jaw.rotation.x = gape; this.shoe.eyes.forEach((q0, i) => { q0.scale.setScalar(hit ? 0.9 : 1.15 + Math.sin(t * 40 + i) * 0.08); q0.rotation.set(hit ? 0.1 : 0, 0, 0); q0.material = hit && kind !== 'head' ? this.K.lid : this.K.eye; });
      if (!hit) for (let i = 1; i < 9; i += 1) { const w = g - i * 0.045, k = w / TF; if (w > 0.02) this.puff(L(O[0], x1, k), L(O[1], yy, k) + up * 4 * k * (1 - k), L(0.1, z1, k * k) - 0.1, 0.5 - i * 0.03, 1 - i * 0.11); } else if (kind === 'flop' || kind === 'goal') for (let i = 0; i < 5; i += 1) this.puff(x + (i - 2) * 0.22 * (1 + h * 2), 0.1 + h * 0.4, z + 0.2, 0.3 + h * 0.5, 0.8 - h * 2);
      this.chase(t, v, p, { H, ST, g, h, hit, kind, run, A, lean, arms, top, px }); 
    }
    p.g.position.x += px; p.g.position.z = v.kick ? 0.35 * cl((t - v.kick) * 5) : 0;
    cam.position.set(C + Math.cos(al) * dist, hy + shake, Math.sin(al) * dist); cam.lookAt(C, ly + shake, 0); sun.position.set(C + 6, 8, 7); sun.target.position.set(C, 0, 0); sun.target.updateMatrixWorld(); this.s.background.offset.set(0.02 + q * 0.16, 0.08);
  }

  /** 카메라 쪽으로 뛰기. 다음에 누를 발의 밑창이 이쪽을 봄 */
  dash(t, v, p, ST, lean, arms, ago, next) {
    const k = v.v, f = v.foot, pop = f < 0 ? 0 : Math.exp(-Math.max(0, t - v.tap) * 13), wait = f < 0 ? 1 : cl((ago - 0.35) * 4), H = p.hips.position.y;
    if (t < v.stun) { // 초록을 눌러 버림. 철퍼덕
      const g = t - v.tap, d = g < 0.4 ? out(g / 0.09) : 1 - ez((g - 0.4) / 0.1), w = Math.sin(t * 34); p.hips.rotation.x = 1.42 * d; p.head.rotation.x = -1.42 * d; p.head.rotation.z = w * 0.06; p.hips.position.y = L(H, 0.36, d) + Math.abs(Math.sin(g * 16)) * 0.16 * Math.exp(-g * 7); p.g.position.x = -0.35 * d; arms(-2.7 * d, 0.5 + w * 0.1, -2.7 * d, 0.5 - w * 0.1);
      this.leg(p, 0, 1.15 * d + w * 0.25, 0.46 + d * 0.7, { wide: 0.2 + d * 0.62 }); this.leg(p, 1, 1.15 * d - w * 0.25, 0.46 + d * 0.7, { wide: 0.2 + d * 0.62 }); p.face('ouch', 'wail', 'tear'); for (let i = 0; i < 9; i += 1) this.puff(0.75, 0.1 + g * 0.3, (i - 4) * (0.24 + g * 0.6), 0.26 + g * 0.5, 0.95 - g * 1.7);
      this.stars.forEach((s, i) => { const a = t * 7 + i * 1.57; s.visible = g > 0.06; s.position.set(0.62 + Math.cos(a) * 0.25, 1.5 + Math.sin(a * 2) * 0.05, Math.sin(a) * 0.75); s.rotation.y = 1.4; }); return;
    }
    const odd = t - v.bad < 0.28 ? 1 - (t - v.bad) / 0.28 : 0, l = 0.05 + k * 0.22 - pop * 0.08; lean(l); p.hips.position.y = H + pop * 0.17 + wait * Math.abs(Math.sin(t * 7)) * 0.03; p.head.rotation.z = (f ? -1 : 1) * pop * 0.16 + Math.sin(t * 40) * odd * 0.14; p.head.rotation.y = 0.05;
    const st = 1 - next, up = 1 - st, r = f < 0 ? 1 : out(ago / 0.1); // 디딘 발과 든 발
    this.leg(p, st, -l, ST + pop * 0.17, { squash: pop }); this.leg(p, up, L(1.0, -1.28, r) - l + Math.sin(t * 9) * 0.07 * wait, L(0.34, 0.52, r), { tilt: -0.42 * r, wide: 0.36, big: 1 + r * 0.32 });
    const w = Math.sin(t * 46) * 0.12, sw = (f ? -1 : 1) * (0.5 + pop * 0.8); k > 0.62 ? arms(1.45 + w, 0.75, 1.45 - w, 0.75) : arms(sw, 0.55 + pop * 0.3, -sw, 0.55 + pop * 0.3);
    odd ? p.face('flat', 'wavy') : k > 0.8 ? p.face('ouch', 'grin', 'sweat') : k > 0.5 ? p.face('open', 'grin', 'sweat') : p.face(wait > 0.9 && t % 2 < 0.1 ? 'shut' : 'open', 'smile');
    if (f >= 0) for (let i = 0; i < 6; i += 1) { const a = i * 1.05, g = ago * 1.6; this.puff(0.15 + Math.cos(a) * (0.25 + g), 0.07 + g * 0.35, (f ? -0.27 : 0.27) + Math.sin(a) * (0.3 + g), 0.22 + g * 0.6, 0.95 - ago * 3.4); }
    if (k > 0.25) for (let i = 0; i < 8; i += 1) { const a = (t * 2.6 + i / 8) % 1; this.puff(-0.5 - a * 1.6, 0.15 + a * 0.55, (i % 2 ? 1 : -1) * (0.35 + a * 0.7 + (i % 3) * 0.1), (0.3 + a * 0.6) * (0.6 + k * 0.6), (1 - a) * k); }
    if (k > 0.5) this.drops.slice(0, 5).forEach((d, i) => { const a = (t * 2.2 + i / 5) % 1; d.visible = true; d.scale.setScalar(0.8); d.position.set(-0.1 - a * 1.2, 1.75 + Math.sin(a * 3) * 0.25 - (i % 2) * 0.3, (i % 2 ? 1 : -1) * (0.75 + a * 0.3)); });
  }

  /** 찬 다음. 다리가 쭉 뻗고, 양말 바람으로 깽깽이, 떨어지면 반응 */
  chase(t, v, p, { H, ST, g, h, hit, kind, run, A, lean, arms, top, px }) {
    const f = p.foot[0]; f.sh.visible = false; f.sock.visible = true; const kick = 1 - ez((g - 0.13) / 0.14), hop = Math.abs(Math.sin(t * 15)) * (hit ? 0 : 1) * (1 - kick) * L(0.06, 0.26, run), k = hit ? 0 : 1 - kick; p.g.position.y = hop + kick * 0.16; p.g.rotation.y = L(0.92, 1.4, kick); p.head.rotation.y = L(-0.4, -0.75, kick);
    lean(L(0.08 + run * 0.22 * k, -0.5, kick)); this.leg(p, 1, -p.hips.rotation.x, ST + hop * 0.3); this.leg(p, 0, L(-0.75 - p.hips.rotation.x + Math.sin(t * 15) * 0.25 * k, -Math.PI / 2 - ((A * Math.PI) / 180) * 0.8 - p.hips.rotation.x, kick), L(0.34, 1.0, kick), { tilt: L(0.5, 0, kick) });
    const w = Math.sin(t * 24); arms(L(-1.7 + w * 0.3, 1.2, kick), 0.5, L(-1.7 - w * 0.3, 0.6, kick), 0.6);
    if (!hit) { kick > 0.3 ? p.face('ouch', 'grin') : p.face('wide', 'o'); p.head.rotation.x -= 0.16 * k; if (run) for (let i = 0; i < 5; i += 1) { const a = (t * 4 + i / 5) % 1; this.puff(px - 0.35 - a * 0.9, 0.1 + a * 0.3, 0.45 - (i % 2) * 0.4, 0.25 + a * 0.4, (1 - a) * k * run); } return; }
    const j = Math.abs(Math.sin(h * 11)), cold = Math.sin(h * 8) * 0.06; // 든 발은 계속 시림
    if (kind === 'head') { const s = Math.exp(-h * 7); p.head.scale.set(1 + s * 0.16, 1 - s * 0.26, 1 + s * 0.16); arms(-0.3, 1.9 + w * 0.25, -0.3, 1.9 - w * 0.25); lean(0.1); p.face('ouch', 'wail', 'tear'); this.stars.forEach((q, i) => { const a = t * 6 + i * 1.57; q.visible = true; q.position.set(px + Math.cos(a) * 0.95, top + 0.05 + Math.sin(a * 2) * 0.06, 0.35 + Math.sin(a) * 0.5); q.rotation.y = 0.2; }); }
    else if (kind === 'flop') { lean(0.2); p.head.rotation.set(-0.02, -0.4, 0.12); arms(0, 0.35); h > 0.35 ? p.face('flat', 'line') : p.face('wide', 'line'); }
    else if (kind === 'pool') { arms(-0.2, 1.0 + cold); p.head.rotation.z = -0.1; p.face('flat', 'wavy', 'sweat'); }
    else if (kind === 'glass') { arms(-2.3, -0.25, -2.3, -0.25); p.hips.position.y = H; lean(0.05); p.head.rotation.z = w * 0.03; h > 0.42 ? p.face('wide', 'wavy', 'sweat') : p.face('wide', 'o'); }
    else if (kind === 'boss') { h < 0.3 ? (arms(-0.4, 1.4), p.face('wide', 'o')) : (arms(0, 2.2 + w * 0.15), p.face('glad', 'grin'), (p.g.position.y = j * 0.16)); }
    else { arms(0, 2.2 - j * 0.35); p.g.position.y = j * 0.26; p.face('glad', 'grin'); p.head.rotation.z = Math.sin(h * 7) * 0.1; }
    this.leg(p, 1, -p.hips.rotation.x, ST);
  }
}

/** 요령 시범은 3초뿐이라 달리기를 짧게 줄여서 보여 줌 */
const SHOW = 1.2;
const look = (t, s, d, mem = {}) => {
  if (d.show) { const k = s.key === 2 ? s.keyAt : 0, n = s.pow; return { end: SHOW, n, pow: n * 4, v: cl(n / 7), foot: s.foot, at: t < SHOW ? s.keyAt : 0, tap: s.keyAt, stun: 0, bad: -9, now: 45 - 42 * Math.cos((t - SHOW) * d.w), kick: k, ang: 45, dist: 37 }; }
  if (mem.t > t) mem.keys = undefined; if (mem.keys !== s.keys) { if (mem.keys !== undefined && s.key === s.foot && s.pow === mem.pow) mem.bad = s.keyAt; if (mem.pow !== s.pow) mem.good = s.keyAt; mem.keys = s.keys; mem.pow = s.pow; } mem.t = t;
  const E = GAMES.shoe.run, idle = Math.max(0, t - s.keyAt - 0.3), rate = cl(s.pow / Math.max(1.2, Math.min(t, E)) / 8);
  return { end: E, n: s.pow, pow: s.pow, v: rate * Math.exp(-idle * 2.4), foot: s.foot, at: s.pow && s.keyAt < E ? mem.good ?? s.keyAt : -9, tap: s.keyAt, stun: t < E ? s.stun : 0, bad: t < (mem.bad ?? -9) ? -9 : mem.bad ?? -9, now: GAMES.shoe.angle(t, d), kick: s.kick, ang: s.ang, dist: s.dist };
};
/** 화면의 버튼과 똑같이 생긴 것. down 이면 눌린 모습 */
const button = (x, y, r, b, down) => {
  const c = ctx(), q = down ? r * 0.14 : 0, w = r * 1.16, box = (a, e, i, h, col) => { c.fillStyle = col; c.fillRect(Math.round(x - a), Math.round(y - r + e), Math.round(a * 2), Math.round(h)); };
  box(w + 3, -3, 0, r * 2 + 9, INK); box(w, q, 0, r * 2 - q + 3, mix(BTN[b], '#20183a', 0.35)); box(w, q, 0, r * 1.8, BTN[b]); box(w, q, 0, r * 0.14, mix(BTN[b], '#ffffff', 0.4)); sign(c, b, x, y - r * 0.06 + q, r * 0.52);
};
const run = []; for (let i = 0; i < 8; i += 1) run.push([i % 2, 0.12 + i * 0.13]);
export const demo = { loop: 3.2, hits: [...run, [2, SHOW + 0.714]], d: { w: 2.2, show: true } };
export const make = () => {
  const o = new Shoe(), still = { end: 5, n: 0, pow: 0, v: 0, foot: -1, at: -9, tap: -9, stun: 0, bad: -9, now: 45, kick: 0, ang: 45, dist: 30 };
  return {
    s: o.s,
    cam: o.cam,
    set(t, s, d, who, mem) { o.pose(t, look(t, s, d, mem), who); },
    shot(beat, t, who, tall) {
      const { fly, shoe, K } = o, show = (x, y, z, r, k, lid) => { fly.visible = true; fly.position.set(x, y, z); fly.rotation.set(...r); fly.scale.setScalar(k); shoe.rotation.x = 0; shoe.eyes.forEach((e) => { e.material = lid ? K.lid : K.eye; e.scale.setScalar(1.1); e.rotation.set(0, 0, 0); }); };
      if (beat === 0) { // 주인과 똑같이 시큰둥한 신발 한 짝
        o.pose(t, { ...still, n: 1, foot: 1, at: -9 }, who); const p = o.folk.get(who); p.foot[0].sh.visible = false; p.foot[0].sock.visible = true; p.g.rotation.y = 1.42; p.g.position.set(0, 0, tall ? 0 : 0.42); p.hips.position.y = p.base + LIFT; p.arms[0].a.rotation.set(tall ? -1.5 : 0, 0, tall ? 0.2 : -0.5); p.arms[1].a.rotation.set(-1.7, 0, tall ? -0.2 : 0.75); o.leg(p, 1, 0, p.base + LIFT + 0.02); o.leg(p, 0, -0.8, 0.3); p.face('flat', 'line'); for (const g of o.pads) g.visible = false;
        const y = Math.sin(t * 5) * 0.015; tall ? show(0.75, 0.52 + y, 0, [0.35, 1.45, 0], 1.2, true) : show(0.5, 1.0 + y, -0.62, [0.15, 1.35, 0], 1.7, true); shoe.jaw.rotation.x = 0.08 + Math.max(0, Math.sin(t * 9)) * 0.16; return tall ? [3.7, 1.2, 0.3, 0, 0.72, 0, 42, 0] : [3.6, 1.35, 0.1, 0, 1.12, -0.08, 34, 0.42];
      }
      if (beat === 1) { const k = Math.floor(t / 0.13); o.pose(t, { ...still, n: 14 + k, foot: k % 2, at: k * 0.13, tap: k * 0.13, v: 1 }, who); return [2.9, 0.35, 1.2, 0, 0.98, 0, tall ? 50 : 42, 0.42]; }
      o.pose(t, { ...still, n: 16, foot: 1, at: -9, v: 1, kick: t - 0.09 }, who); const p = o.folk.get(who); o.over1.visible = true; o.over2.visible = false; // 이쪽으로 뻥
      p.foot[0].sh.visible = false; p.foot[0].sock.visible = true; p.g.rotation.y = 1.45; p.g.position.set(-0.2, 0.25, 0.1); p.hips.position.y = p.base + LIFT; p.hips.rotation.x = -0.45; p.head.rotation.x = 0.4; p.arms.forEach((a, i) => a.a.rotation.set(0.5, 0, i ? 1.5 : -1.5)); o.leg(p, 1, 0.45, p.base + LIFT + 0.02); o.leg(p, 0, -1.6, 0.85, { wide: 0.1 }); p.face('ouch', 'grin');
      for (const m of o.puffs) m.visible = false; const w = t * 0.12; tall ? show(1.5 + w, 1.62 + w, -0.28, [0.4, 1.3, -0.35], 1.15) : show(1.5 + w, 0.88 + w, -0.62, [0.3, 1.15, -0.4], 1.4); shoe.jaw.rotation.x = 0.6 + Math.sin(t * 34) * 0.1; return tall ? [4.4, 0.8, 0.5, 0, 1.12, -0.1, 44, 0] : [4.2, 0.7, 0.5, 0, 1.0, -0.25, 34, 0.5];
    },
    over(t, s, d, { card, text, pop, oops, RED, GOLD }) {
      const v = look(t, s, d), c = ctx();
      if (t < v.end) {
        const k = cl(v.pow / 45), z = v.foot < 0 ? 0 : Math.max(0, 0.1 - (t - v.at)) * 20, x = 108, w = 184; // 힘 막대
        c.fillStyle = INK; c.fillRect(x - 3, 9 - z, w + 6, 18 + z * 2); c.fillStyle = '#5a4a66'; c.fillRect(x, 12 - z, w, 12 + z * 2); c.fillStyle = k > 0.8 ? '#ff5a3c' : k > 0.45 ? '#ff9f3a' : '#ffd84a'; c.fillRect(x, 12 - z, Math.round(w * k), 12 + z * 2); c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(x, 12 - z, Math.round(w * k), 3); c.fillStyle = INK; for (let i = 1; i < 6; i += 1) c.fillRect(x + Math.round((w * i) / 6), 12 - z, 1, 12 + z * 2); text('힘', x - 16, 18, 20);
        if (t < v.stun) oops('아직!', 0, t - v.tap);
        else { const nx = v.foot === 0 ? 1 : 0, dn = t - v.at < 0.1 ? 1 - nx : t % 0.5 < 0.2 ? nx : -1; if (t < v.end * 0.34 || t - v.at > 0.55) { button(50, 240, 25, 0, dn === 0); button(350, 240, 25, 1, dn === 1); } }
      } else if (!v.kick) { const on = Math.abs(v.now - 45) < 9; button(236, 268, 23, 2, on); on && t > v.end + 0.3 ? card('지금!', 310, 268, 34, { col: GOLD }) : t < v.end + 0.7 && card('조준!', 200, 34, 34, { z: pop(t - v.end) }); }
      else {
        const kind = spot(v.dist, v.ang), TF = kind === 'head' ? 0.86 : 0.55 + 0.33 * cl(v.dist / 40), g = t - v.kick, h = g - TF; if (h < 0) card(`${Math.floor(v.dist * cl(g / TF))}m`, 200, 268, 40, { col: '#fff' });
        else { card(`${v.dist}m`, kind === 'moon' ? 276 : 200, 266, 50, { z: pop(h), col: v.dist >= 44 ? GOLD : v.dist < 14 ? RED : '#fff' }); card(SPOT[kind][4], kind === 'moon' ? 104 : 200, kind === 'moon' ? 44 : 26, 28, { z: pop(h), rot: -0.03, col: v.dist < 14 ? RED : GOLD }); }
      }
    },
  };
};
