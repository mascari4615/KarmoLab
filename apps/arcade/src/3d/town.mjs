/** 편의점 앞 동네. 첫 화면, 기다리는 곳, 시상대가 전부 여기 */
import { T, pix, mat, mesh, loft, mix } from './kit.mjs';
let sd = 7; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
const box = (w, h, d, m, p) => mesh(new T.BoxGeometry(w, h, d), m, p);
const tile = (tex, x, y) => { tex.repeat.set(x, y); return tex; };
const KO = "'Gothic A1', sans-serif";
/** 작은 글씨를 점으로. 흐린 가장자리는 버림 */
export const word = (g, s, x, y, px, col, align = 'center') => {
  const c2 = document.createElement('canvas'); c2.width = g.canvas.width; c2.height = g.canvas.height; const q = c2.getContext('2d');
  q.font = `900 ${px}px ${KO}`; q.textAlign = align; q.textBaseline = 'middle'; q.fillStyle = col; q.fillText(s, x, y);
  const d = q.getImageData(0, 0, c2.width, c2.height); for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 110 ? 255 : 0; q.putImageData(d, 0, 0); g.drawImage(c2, 0, 0);
};
/** 하늘: 위로 갈수록 짙은 파랑, 아래에 뭉게구름 */
const paintSky = () => pix(512, 256, (g, dot) => {
  const C = ['#2f8fe6', '#419ceb', '#55aaf0', '#6cb9f4', '#86c8f7', '#a3d7fa', '#c0e5fc'];
  for (let y = 0; y < 256; y += 1) for (let x = 0; x < 512; x += 1) { const k = Math.min(5.99, (y / 190) * 6), i = Math.floor(k); dot(x, y, k - i > [0.2, 0.7, 0.45, 0.95][(x % 2) + (y % 2) * 2] ? C[i + 1] : C[i]); }
  const puff = (cx, cy, w, n) => {
    const b = []; for (let i = 0; i < n; i += 1) { const u = (i / (n - 1)) * 2 - 1; b.push([cx + u * w, cy - (1 - u * u) * w * (0.35 + R() * 0.3), w * (0.18 + (1 - Math.abs(u)) * 0.24 * (0.6 + R() * 0.6))]); }
    for (let y = Math.floor(cy - w * 1.2); y < cy + 6; y += 1) for (let x = Math.floor(cx - w * 1.4); x < cx + w * 1.4; x += 1) {
      let best = -1, l = 0; for (const [bx, by, r] of b) { const dx = x - bx, dy = y - by, q = 1 - (dx * dx + dy * dy) / (r * r); if (q > best) { best = q; l = (-dx * 0.5 - dy) / r; } }
      if (best < 0 && !(y > cy - 5 && Math.abs(x - cx) < w * 1.05)) continue; if (y > cy) continue;
      const h = l + ((x + y) % 2 ? 0.08 : -0.08); dot(((x % 512) + 512) % 512, y, h > 0.35 ? '#ffffff' : h > -0.1 ? '#f3f7ff' : h > -0.5 ? '#d9e8fb' : '#bcd6f5');
    }
  };
  puff(70, 176, 58, 7); puff(190, 186, 74, 8); puff(330, 178, 66, 8); puff(455, 188, 60, 7); puff(262, 190, 40, 5); puff(130, 92, 26, 5); puff(395, 74, 34, 6);
});
let skyArt;
/** 하늘은 그리는 데 오래 걸려서 한 번만 그리고 나눠 씀. 자리와 되풀이는 장면마다 따로 */
export const sky = () => { skyArt ??= paintSky(); const t = skyArt.clone(); t.needsUpdate = true; return t; };
const shop = () => pix(256, 128, (g, dot) => { // 유리창 안의 편의점
  dot(0, 0, '#e8f2f4', 256, 128); dot(0, 0, '#fdfefb', 256, 12); for (let x = 6; x < 256; x += 42) dot(x, 3, '#fffbe0', 30, 4);
  const P = ['#e2474f', '#f4a63d', '#f7df58', '#6cc070', '#4aa6dd', '#8a6fd0', '#f08fb0', '#ffffff', '#c9834f'];
  for (let y = 18; y < 112; y += 19) { for (let x = 2; x < 252;) { const w = 3 + Math.floor(R() * 4), c = P[Math.floor(R() * P.length)], n = 2 + Math.floor(R() * 4), h = 9 + Math.floor(R() * 5); for (let i = 0; i < n && x < 252; i += 1) { dot(x, y + 15 - h, c, w, h); dot(x, y + 15 - h, mix(c, '#ffffff', 0.45), 1, h); dot(x + 1, y + 18 - h, i % 2 ? '#ffffff' : mix(c, '#20183a', 0.35), w - 2, 2); x += w + 1; } x += 1; } dot(0, y + 15, '#b9c3cd', 256, 2); dot(0, y + 17, '#8e9bab', 256, 1); }
  dot(0, 112, '#9fb0bd', 256, 16);
  for (let i = 0; i < 128; i += 1) { g.fillStyle = 'rgba(255,255,255,.20)'; g.fillRect(40 + i * 0.6, 127 - i, 26, 1); g.fillRect(150 + i * 0.6, 127 - i, 12, 1); }
});
const poster = (t1, t2, bg, fg) => pix(40, 56, (g, dot) => { dot(0, 0, '#ffffff', 40, 56); dot(1, 1, bg, 38, 54); word(g, t1, 20, 14, 16, fg); word(g, t2, 20, 45, 14, '#ffffff'); for (let i = 0; i < 9; i += 1) dot(20 - 9 + i, 32 - Math.abs(4 - i), fg, 10, 3); });
export const street = () => {
  const g = new T.Group();
  const brick = mat(tile(pix(32, 32, (c, d) => { d(0, 0, '#efe3d0', 32, 32); for (let y = 0; y < 32; y += 8) { d(0, y, '#d3c1ab', 32, 1); for (let x = (y / 8) % 2 ? 8 : 0; x < 32; x += 16) d(x, y, '#d3c1ab', 1, 8); } for (let i = 0; i < 14; i += 1) d(Math.floor(R() * 32), Math.floor(R() * 32), '#e4d4bd', 3, 1); }), 5, 2.4));
  const walk = mat(tile(pix(32, 32, (c, d) => { d(0, 0, '#d6d3d8', 32, 32); d(0, 0, '#bbb6c2', 32, 1); d(0, 0, '#bbb6c2', 1, 32); d(1, 1, '#e4e2e6', 31, 1); d(16, 0, '#c9c5cd', 1, 32); d(0, 16, '#c9c5cd', 32, 1); for (let i = 0; i < 20; i += 1) d(Math.floor(R() * 32), Math.floor(R() * 32), i % 2 ? '#cbc7d0' : '#dfdde2'); }), 20, 6));
  const road = mat(tile(pix(64, 64, (c, d) => { d(0, 0, '#8b8c9c', 64, 64); for (let i = 0; i < 160; i += 1) d(Math.floor(R() * 64), Math.floor(R() * 64), i % 2 ? '#808192' : '#9798a7', 1 + (i % 2), 1); }), 10, 3));
  const w = mesh(new T.PlaneGeometry(30, 5), walk, [0, 0, 0.6]); w.rotation.x = -Math.PI / 2; g.add(w);
  const curb = box(30, 0.12, 0.16, mat(pix(8, 8, (c, d) => { d(0, 0, '#f1eef2', 8, 8); d(0, 6, '#c0bac8', 8, 2); })), [0, -0.05, 3.15]); g.add(curb);
  const r = mesh(new T.PlaneGeometry(30, 9), road, [0, -0.11, 7.6]); r.rotation.x = -Math.PI / 2; g.add(r);
  const ln = mesh(new T.PlaneGeometry(30, 0.16), mat(pix(2, 2, (c, d) => d(0, 0, '#fbf6e8', 2, 2))), [0, -0.1, 3.7]); ln.rotation.x = -Math.PI / 2; g.add(ln);
  // 편의점
  g.add(box(9.4, 3.9, 3, brick, [-0.2, 1.95, -3.4]));
  const win = mesh(new T.PlaneGeometry(5.6, 2.3), mat(shop(), { emissive: '#ffffff', emissiveIntensity: 0.12 }), [-1.2, 1.3, -1.88]); g.add(win);
  const fr = mat(pix(4, 4, (c, d) => { d(0, 0, '#f4f6f8', 4, 4); d(3, 0, '#b4bfca', 1, 4); }));
  for (const x of [-4, -2.6, -1.2, 0.2, 1.6]) g.add(box(0.09, 2.4, 0.1, fr, [x, 1.3, -1.86])); g.add(box(5.7, 0.1, 0.12, fr, [-1.2, 2.48, -1.86])); g.add(box(5.7, 0.16, 0.14, fr, [-1.2, 0.12, -1.86]));
  const sign = pix(256, 40, (c, d) => { d(0, 0, '#ffffff', 256, 40); d(0, 0, '#2f8a5b', 256, 6); d(0, 6, '#f4a63d', 256, 3); d(0, 34, '#2f8a5b', 256, 6); word(c, '달빛편의점', 118, 22, 23, '#2f8a5b'); for (let j = -9; j <= 9; j += 1) for (let i = -9; i <= 9; i += 1) if (i * i + j * j < 84 && (i - 5) ** 2 + (j + 4) ** 2 > 60) d(32 + i, 21 + j, '#f7cf4a'); word(c, '24', 210, 22, 20, '#e2474f'); });
  g.add(box(6.6, 1, 0.3, [mat(pix(2, 2, (c, d) => d(0, 0, '#2f8a5b', 2, 2))), mat(pix(2, 2, (c, d) => d(0, 0, '#2f8a5b', 2, 2))), fr, fr, mat(sign, { emissive: '#ffffff', emissiveIntensity: 0.1 }), fr], [-1.2, 3.12, -1.75]));
  const aw = mat(tile(pix(16, 16, (c, d) => { d(0, 0, '#ffffff', 16, 16); d(0, 0, '#3aa06d', 8, 16); d(0, 14, 'rgba(40,30,70,.18)', 16, 2); }), 13, 1));
  const a1 = mesh(new T.PlaneGeometry(6.4, 0.95), aw, [-1.2, 2.42, -1.36]); a1.rotation.x = -1.05; g.add(a1); const a2 = mesh(new T.PlaneGeometry(6.4, 0.16), aw, [-1.2, 2.12, -0.94]); g.add(a2);
  g.add(mesh(new T.PlaneGeometry(0.62, 0.86), mat(poster('1+1', '어묵', '#f08a3c', '#fff6c8')), [-3.3, 1.35, -1.8])); g.add(mesh(new T.PlaneGeometry(0.62, 0.86), mat(poster('빙수', '시원', '#4aa6dd', '#ffffff')), [0.95, 1.3, -1.8]));
  // 자판기
  const vend = (x, c, tint) => { const f = pix(48, 96, (q, d) => { d(0, 0, c, 48, 96); d(0, 0, mix(c, '#ffffff', 0.35), 48, 3); d(0, 0, mix(c, '#ffffff', 0.25), 2, 96); d(46, 0, mix(c, '#20183a', 0.3), 2, 96); d(5, 7, '#f5fbff', 38, 46); for (let j = 0; j < 3; j += 1) { for (let i = 0; i < 6; i += 1) { const k = ['#e2474f', '#4aa6dd', '#f4a63d', '#6cc070', '#8a6fd0', '#f7df58'][(i * 5 + j * 3 + tint) % 6]; d(7 + i * 6, 10 + j * 15, k, 4, 9); d(7 + i * 6, 10 + j * 15, '#ffffff', 1, 9); d(8 + i * 6, 13 + j * 15, '#ffffff', 2, 2); d(7 + i * 6, 20 + j * 15, i % 3 ? '#79e08c' : '#ff7a6b', 4, 2); } d(5, 22 + j * 15, '#a9bdcb', 38, 1); } d(32, 58, '#2b2036', 9, 7); d(33, 59, '#8fe3a2', 7, 2); d(35, 68, '#c9d2da', 4, 6); d(7, 76, '#2b2036', 34, 12); d(9, 78, '#5a5470', 30, 3); word(q, '시원', 17, 65, 11, '#ffffff'); }); const s = mat(pix(4, 4, (q, d) => { d(0, 0, mix(c, '#20183a', 0.14), 4, 4); })); g.add(box(1.02, 2.05, 0.72, [s, s, s, s, mat(f, { emissive: '#ffffff', emissiveIntensity: 0.08 }), s], [x, 1.03, -1.5])); };
  vend(2.35, '#f08fb0', 0); vend(3.45, '#5cb8e6', 2);
  // 에어컨 바깥 기계, 화분, 쓰레기통
  const ac = mat(pix(32, 24, (q, d) => { d(0, 0, '#eef0f2', 32, 24); d(0, 22, '#b5bcc6', 32, 2); d(4, 3, '#8f99a8', 18, 18); for (let i = 0; i < 9; i += 1) d(4, 3 + i * 2, '#c6ced8', 18, 1); d(11, 10, '#6b7486', 4, 4); d(25, 4, '#c6ced8', 4, 12); })); g.add(box(0.8, 0.6, 0.35, ac, [-3.95, 0.34, -1.62]));
  const leaf = mat(pix(32, 32, (q, d) => { for (let i = 0; i < 90; i += 1) { const a = R() * 6.28, r = Math.sqrt(R()) * 13; d(Math.round(16 + Math.cos(a) * r), Math.round(16 + Math.sin(a) * r), ['#3f9a52', '#56b45c', '#7fce69', '#2f7f4d'][i % 4], 3, 2); } }), { alphaTest: 0.5 });
  const pot = mat(pix(8, 8, (q, d) => { d(0, 0, '#c9704a', 8, 8); d(0, 0, '#e08e62', 8, 2); d(6, 0, '#a85638', 2, 8); }));
  for (const [x, z, k] of [[-4.55, -1.35, 1], [1.62, -1.45, 0.8], [4.35, -1.3, 1.1]]) { g.add(mesh(loft([[0.3 * k, 0.17 * k, 0.17 * k], [0, 0.12 * k, 0.12 * k]], 8), pot, [x, 0, z])); for (const a of [0, 1.05, 2.1]) { const p = mesh(new T.PlaneGeometry(0.72 * k, 0.72 * k), leaf, [x, 0.55 * k, z]); p.rotation.y = a; g.add(p); } }
  // 전봇대와 전깃줄
  const pole = mat(pix(8, 32, (q, d) => { d(0, 0, '#b9b2b6', 8, 32); d(6, 0, '#958d96', 2, 32); d(1, 0, '#cfc9cc', 1, 32); })); g.add(mesh(loft([[7.4, 0.1, 0.1], [0, 0.15, 0.15]], 8), pole, [5.1, 0, -0.4])); g.add(box(1.8, 0.09, 0.09, pole, [5.1, 6.6, -0.4])); g.add(box(1.3, 0.09, 0.09, pole, [5.1, 6.0, -0.4])); g.add(mesh(loft([[0.7, 0.24, 0.24], [0, 0.24, 0.24]], 8), pole, [5.4, 5, -0.4]));
  const st = pix(24, 40, (q, d) => { d(0, 0, '#f7df58', 24, 40); d(0, 0, '#2b2036', 24, 1); d(0, 39, '#2b2036', 24, 1); ['#...#', '##.##', '#####', '#o#o#', '#####', '.###.'].forEach((r0, j) => [...r0].forEach((ch, i) => { if (ch === '#') d(2 + i * 4, 6 + j * 4, '#2b2036', 4, 4); })); d(5, 33, '#e2474f', 14, 3); }); g.add(box(0.32, 0.52, 0.02, mat(st), [5.1, 1.7, -0.24]));
  const wm = new T.LineBasicMaterial({ color: '#4b4766' }); for (const [y, dx] of [[6.65, -0.8], [6.65, 0.8], [6.05, -0.55], [6.05, 0.55]]) for (const to of [-16, 22]) { const p = []; for (let i = 0; i <= 12; i += 1) { const k = i / 12; p.push(new T.Vector3(5.1 + dx + (to - 5.1) * k, y - Math.sin(k * Math.PI) * 0.9, -0.4 - (to < 0 ? 3 * k : 0))); } g.add(new T.Line(new T.BufferGeometry().setFromPoints(p), wm)); }
  // 뒤쪽 집들과 나무
  const house = (x, y, z, w2, h, d2, wall, roof) => { const f = pix(48, 48, (q, d) => { d(0, 0, wall, 48, 48); for (let i = 0; i < 30; i += 1) d(Math.floor(R() * 48), Math.floor(R() * 48), mix(wall, '#6a5a80', 0.1), 3, 1); for (const [a, b] of [[6, 8], [28, 8], [6, 28], [28, 28]]) { d(a, b, '#ffffff', 14, 11); d(a + 1, b + 1, '#6fa8cf', 12, 9); d(a + 1, b + 1, '#a9d4ee', 5, 9); d(a + 7, b, '#ffffff', 1, 11); d(a - 1, b + 11, mix(wall, '#3a2a50', 0.3), 16, 1); } }); g.add(box(w2, h, d2, mat(f), [x, y + h / 2, z])); const rf = mat(tile(pix(16, 16, (q, d) => { d(0, 0, roof, 16, 16); for (let j = 0; j < 16; j += 4) { d(0, j, mix(roof, '#20183a', 0.28), 16, 1); d((j * 2) % 16, j, mix(roof, '#20183a', 0.2), 1, 4); } }), 4, 2)); const c = new T.ConeGeometry(0.75, 1, 4, 1); c.rotateY(Math.PI / 4); const m = mesh(c, rf, [x, y + h + 0.5, z]); m.scale.set(w2 * 1.06, 1.05, d2 * 1.06); g.add(m); };
  house(7.6, 0, -5, 4, 4.2, 4, '#f6e6c8', '#4f8fc0'); house(-7.2, 0, -5.4, 4.2, 4.8, 4, '#f3d2cb', '#c86a58'); house(-3.6, 0, -9, 4.4, 4.7, 4, '#fbf1dc', '#d98c50'); house(12.6, 0, -7, 4.4, 5, 4, '#e6dcef', '#8a6fb0'); house(-12.2, 0, -6.5, 4.4, 4.2, 4, '#e2f0dc', '#4f8fc0');
  const crown = mat(pix(64, 64, (q, d) => { const G = ['#2f7f4d', '#3f9a52', '#5bb85c', '#86d36b', '#b6e67c']; for (let i = 0; i < 620; i += 1) { const a = R() * 6.28, r = Math.sqrt(R()) * 28, x = 32 + Math.cos(a) * r, y = 32 + Math.sin(a) * r * 0.86; d(Math.round(x), Math.round(y), G[Math.max(0, Math.min(4, Math.floor(2.4 - (y - 32) / 13 - (x - 32) / 30 + (R() - 0.5) * 1.6)))], 4, 3); } }), { alphaTest: 0.5 });
  const bark = mat(pix(8, 16, (q, d) => { d(0, 0, '#8a6248', 8, 16); d(5, 0, '#6e4a3a', 3, 16); d(2, 3, '#a57a5a', 1, 8); }));
  for (const [x, z, k] of [[-5.7, -2.7, 1], [9.8, -2.6, 1.15], [-9.6, -2.4, 1.2], [6.4, -3, 0.75]]) { g.add(mesh(loft([[2 * k, 0.1 * k, 0.1 * k], [0, 0.17 * k, 0.17 * k]], 7), bark, [x, 0, z])); for (const [dx, dy, dz, s] of [[0, 2.9, 0, 2.7], [-0.7, 2.4, 0.35, 1.8], [0.75, 2.5, 0.3, 1.9], [0.1, 3.6, -0.2, 1.9]]) for (const a of [0, 1.57]) { const p = mesh(new T.PlaneGeometry(s * k, s * k), crown, [x + dx * k, dy * k, z + dz * k]); p.rotation.y = a; g.add(p); } }
  return g;
};
export const lights = (s, span = 7) => { s.add(new T.HemisphereLight('#eaf4ff', '#dcb9cf', 1.75)); const l = new T.DirectionalLight('#fff0d2', 2.5); l.position.set(-5, 8, 7); l.castShadow = true; l.shadow.mapSize.setScalar(span > 10 ? 2048 : 1024); Object.assign(l.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.1, far: 40 }); l.shadow.bias = -0.003; l.shadow.normalBias = 0.02; s.add(l); return l; };
