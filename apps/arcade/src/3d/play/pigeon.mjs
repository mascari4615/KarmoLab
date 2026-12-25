/** 비둘기 밑에서 빵 줍기. 가을 공원 은행나무 가지에 뻔뻔한 비둘기 셋, 그 밑에 입 벌리고 선 사람 */
import { T, pix, mat, mesh, loft, mix } from '../kit.mjs';
import { ball, stack, grid, paint, fade, skinOf, plain } from '../who.mjs';
import { lights, word } from '../town.mjs';
import { Folk } from '../skin.mjs';
import { GAMES } from '../../games.mjs';
import { BTN } from '../../ui.mjs';
const { fall: FALL, dur: DUR } = GAMES.pigeon;
const S = 1.22, GAP = 1.62, PAD = 0.18, PY = 3.07; // 사람 크기, 자리 사이, 방석 높이, 가지 위
const HOP = 0.3; // 빵을 받으러 뛰는 높이
const INK = '#2c2233', LIME = '#7a5aa0'; // 똥 테두리
let sd = 11; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const oval = (g, c, x, y, rx, ry = rx, r = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, r, 0, 7); g.fill(); };
const pen = (g, c, w, pts) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.stroke(); };
const bead = (k, n = 6) => stack([[k, k * 0.1, k * 0.1], [k * 0.6, k * 0.8, k * 0.8], [-k * 0.1, k, k], [-k * 0.7, k * 0.72, k * 0.72], [-k, k * 0.1, k * 0.1]], n); // 작은 알갱이는 성기게
const rim = (c) => new T.MeshBasicMaterial({ color: c, side: 1 }); // 뒤집은 껍데기로 두르는 테두리
const inked = (geo, m, edge, k = 1.1) => { const g = new T.Group(); g.add(new T.Mesh(geo, m)); const e = new T.Mesh(geo, edge); e.scale.setScalar(k); g.add(e); return g; };

// ------------------------------------------------------------ 공원
/** 은행잎 하나. 부채꼴에 가운데가 갈라짐 */
const ginkgo = (g, x, y, r, a, c) => {
  g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.moveTo(0, r * 0.5); g.quadraticCurveTo(-r * 0.7, 0, -r, -r * 0.45); g.quadraticCurveTo(-r * 0.6, -r * 0.95, -r * 0.1, -r * 0.8); g.lineTo(0, -r * 0.35); g.lineTo(r * 0.1, -r * 0.8); g.quadraticCurveTo(r * 0.6, -r * 0.95, r, -r * 0.45); g.quadraticCurveTo(r * 0.7, 0, 0, r * 0.5); g.fill();
  g.strokeStyle = mix(c, '#7a4a20', 0.45); g.lineWidth = r * 0.12; g.beginPath(); g.moveTo(0, r * 0.4); g.lineTo(r * 0.06, r * 1.15); g.stroke(); g.restore();
};
const GOLDS = ['#d9a233', '#e8bb4a', '#f1cf6b', '#c98a2c', '#dfae3e'];
const park = () => {
  const g = new T.Group(), flat = (w, h, m, p) => { const o = mesh(new T.PlaneGeometry(w, h), m, p); o.rotation.x = -Math.PI / 2; o.castShadow = false; g.add(o); return o; };
  const brick = pix(64, 64, (c, d) => { d(0, 0, '#c9b3a4', 64, 64); for (let y = 0; y < 8; y += 1) for (let x = 0; x < 4; x += 1) { const a = x * 16 + (y % 2) * 8, q = ['#d3bfb0', '#cdb6a8', '#d8c6b6', '#c8ada0'][(x * 3 + y * 5) % 4]; for (const e of [a, a - 64]) { d(e + 1, y * 8 + 1, q, 15, 7); d(e + 1, y * 8 + 1, mix(q, '#ffffff', 0.25), 15, 1); d(e + 4 + ((x * 7 + y) % 7), y * 8 + 4, mix(q, '#8a6a60', 0.25), 2, 1); } } }); brick.repeat.set(9, 5);
  flat(18, 7, mat(brick), [0, 0, 1.6]);
  const lawn = pix(64, 64, (c, d) => { d(0, 0, '#b7bb92', 64, 64); for (let i = 0; i < 260; i += 1) d(Math.floor(R() * 64), Math.floor(R() * 64), ['#abb087', '#c2c5a0', '#cdc493', '#a2a97f'][i % 4], 1, 2 + (i % 2)); }); lawn.repeat.set(12, 5); flat(40, 14, mat(lawn), [0, -0.01, -8.8]);
  // 바닥에 쌓인 은행잎. 자리 옆과 뒤에
  flat(9, 4.4, mat(paint(256, 128, (c, w, h) => { for (let i = 0; i < 230; i += 1) { const x = R() * w, y = R() * h, k = Math.abs(((x / w) * 9 - 4.5) % 1.6); if (y > 34 && y < 100 && (k < 0.62 || k > 0.98) && Math.abs(x / w - 0.5) < 0.29) continue; ginkgo(c, x, y, 3 + R() * 1.6, R() * 6.3, GOLDS[i % 5]); } }, 2), { alphaTest: 0.5 }), [0, 0.012, 0.5]);
  // 회양목 울타리
  const bush = pix(64, 32, (c, d) => { d(0, 6, '#8ea78b', 64, 26); for (let i = 0; i < 330; i += 1) { const y = Math.floor(R() * 30), k = clamp(Math.floor(y / 9 + (R() - 0.5) * 2), 0, 3); d(Math.floor(R() * 64), y, ['#b3c4a2', '#a0b697', '#8ea78b', '#7c9780'][k], 3, 2); } for (let i = 0; i < 12; i += 1) d(Math.floor(R() * 62), 2 + Math.floor(R() * 9), GOLDS[i % 5], 2, 2); }); bush.repeat.set(7, 1);
  g.add(mesh(new T.PlaneGeometry(18, 0.95), mat(bush, { alphaTest: 0.5 }), [0, 0.44, -2.3]));
  // 나무. 멀수록 하늘빛이 섞임
  const crown = (P, far) => mat(pix(80, 72, (c, d) => { for (let i = 0; i < 760; i += 1) { const a = R() * 6.28, r = Math.sqrt(R()), x = 40 + Math.cos(a) * r * 34 * (1 + Math.sin(a * 5) * 0.1), y = 36 + Math.sin(a) * r * 30 * (1 + Math.cos(a * 4) * 0.1); d(Math.round(x), Math.round(y), mix(P[clamp(Math.floor(1.9 - (y - 36) / 15 - (x - 40) / 34 + (R() - 0.5) * 1.5), 0, 3)], '#b9cfd6', far), 4, 3); } }), { alphaTest: 0.5 });
  const Y = ['#a9782e', '#c4933a', '#d8ad52', '#e6c678'], O = ['#8e4a3c', '#a95f48', '#c17b58', '#d59b74'], N = ['#5f7a5e', '#75906c', '#8fa67c', '#a9bb90'];
  const near = [Y, O, N].map((p) => crown(p, 0.5)), away = [Y, O, N].map((p) => crown(p, 0.7)), bark = mat(pix(8, 16, (q, d) => { d(0, 0, '#8d7468', 8, 16); d(5, 0, '#75605a', 3, 16); d(2, 3, '#a48b7c', 1, 8); }));
  for (const [x, z, h, k, far] of [[-6.4, -6, 2.6, 0], [-3.6, -6.6, 2.2, 1], [3.7, -6.2, 2.5, 0], [6.5, -6, 2.4, 1], [0.4, -7.4, 1.9, 2], [-9.4, -9, 2.6, 1, 1], [-5, -10, 2.5, 2, 1], [-2, -10, 2.2, 0, 1], [2.2, -10, 2.5, 1, 1], [5.2, -10, 2.4, 2, 1], [8.8, -9.4, 2.7, 0, 1]]) {
    const t = mesh(loft([[h * 0.7, 0.09, 0.09], [0, 0.15, 0.15]], 6), bark, [x, 0, z]), c = mesh(new T.PlaneGeometry(h * 1.35, h * 1.15), (far ? away : near)[k], [x, h * 0.95, z + 0.1]); t.castShadow = c.castShadow = false; g.add(t, c);
  }
  // 나무 사이에 묶은 현수막
  const flag = paint(200, 38, (c, w, h) => { c.fillStyle = fade(c, h, [[0, '#f1efe6'], [1, '#dcd9d2']]); c.fillRect(0, 0, w, h); c.fillStyle = '#4f7ea8'; c.fillRect(0, 0, w, 4); c.fillRect(0, h - 4, w, 4); for (const x of [30, 74, 118, 160]) { c.globalAlpha = 0.16; pen(c, '#6a6478', 2, [[x, 2], [x + 6, h]]); c.globalAlpha = 1; } for (const [x, y] of [[4, 8], [196, 8], [4, 30], [196, 30]]) oval(c, '#8a8590', x, y, 1.6); }, 2);
  const say = pix(400, 76, (c) => { c.drawImage(flag.image, 0, 0, 400, 76); word(c, '비둘기 밥 주지 마시오', 168, 39, 28, '#c2656c'); word(c, '빵은 내가', 354, 39, 14, '#6d93b4'); });
  const cloth = grid(16, 1, (i, j) => { const k = i / 16; return [(k - 0.5) * 6.1, 0.29 - j * 0.6 - Math.sin(k * Math.PI) * 0.14, Math.sin(k * 11) * 0.05, k, 1 - j]; }, 0.25); const fl = mesh(cloth, mat(say), [0.05, 1.62, -5.6]); fl.castShadow = false; g.add(fl);
  // 벤치
  const wood = mat(pix(32, 8, (c, d) => { d(0, 0, '#a9774f', 32, 8); d(0, 0, '#c2925f', 32, 2); d(0, 7, '#7d5438', 32, 1); for (let i = 0; i < 9; i += 1) d((i * 11) % 30, 2 + (i % 5), '#8f6241', 5, 1); })), iron = mat(plain('#5a6068'));
  for (const x of [-3.35, 3.35]) { for (const [y, z, r] of [[0.46, 0.12, 0], [0.46, -0.1, 0], [0.72, -0.24, 1.35], [0.92, -0.28, 1.35]]) { const b = mesh(new T.BoxGeometry(1.7, 0.05, 0.18), wood, [x, y, -1.45 + z]); b.rotation.x = r; g.add(b); } for (const s of [-0.7, 0.7]) { g.add(mesh(new T.BoxGeometry(0.06, 0.46, 0.4), iron, [x + s, 0.23, -1.45])); } }
  return g;
};
const heaven = () => paint(160, 120, (g, w, h) => { // 높고 옅은 가을 하늘에 비늘구름
  g.fillStyle = fade(g, h, [[0, '#7fb2d2'], [0.42, '#a5cbdc'], [0.75, '#cfe0de'], [1, '#e2e6da']]); g.fillRect(0, 0, w, h);
  for (let j = 0; j < 5; j += 1) for (let i = 0; i < 13; i += 1) { const x = 6 + i * 12.5 + (j % 2) * 6 + R() * 4, y = 7 + j * 6.4 + Math.sin(i * 0.6) * 3; g.globalAlpha = 0.1 + R() * 0.16; oval(g, '#ffffff', x, y, 4 + R() * 2.6, 1.7 + R(), -0.12); } g.globalAlpha = 1;
});

// ------------------------------------------------------------ 비둘기
const COAT = [ // 몸, 날개, 줄무늬, 머리
  ['#a9b1c0', '#c3cad4', '#4d5368', '#7c879d'], ['#efe7dc', '#c89a72', '#8d5f48', '#f3ece2'], ['#6d7388', '#7f879b', '#3b3f54', '#565c72'],
];
const LOOK = ['idle', 'strain', 'bliss', 'oops', 'smug'];
const birdFace = (n, i) => paint(64, 64, (g) => {
  const c = COAT[i][3], d = mix(c, '#3a2f55', 0.4); g.fillStyle = fade(g, 64, [[0, mix(c, '#ffffff', 0.16)], [0.5, c], [1, mix(c, '#4a7f78', 0.35)]]); g.fillRect(0, 0, 64, 64);
  if (i === 1) { oval(g, '#c89a72', 20, 12, 15, 9, -0.3); oval(g, '#c89a72', 47, 8, 8, 6); }
  for (const s of [-1, 1]) {
    g.save(); g.translate(32 + s * 16.5, 29);
    if (n === 'strain') { pen(g, INK, 3.6, [[s * 7, -6], [-s * 6, 0.5], [s * 7, 7]]); } else if (n === 'bliss') { g.strokeStyle = INK; g.lineWidth = 3.4; g.beginPath(); g.arc(0, -1, 7, 0.25, Math.PI - 0.25); g.stroke(); oval(g, 'rgba(240,120,130,.6)', s * 3, 12, 6, 3.4); } else {
      const wide = n === 'oops', r = wide ? 11.5 : 9.6; oval(g, INK, 0, 0, r + 1.6); oval(g, wide ? '#ffffff' : '#f2a03c', 0, 0, r); if (!wide) oval(g, '#e2752c', 0, 0, r * 0.7); oval(g, INK, wide ? 0 : n === 'smug' ? 4 : -s * 1.5, wide ? 0 : 2.4, wide ? 2.6 : 4.2); if (!wide) oval(g, '#ffffff', (n === 'smug' ? 4 : -s * 1.5) - 1.5, 1, 1.3);
      if (!wide) { const y = n === 'smug' ? 1.5 : -2.6; g.fillStyle = mix(c, '#ffffff', 0.1); g.beginPath(); g.rect(-13, -14, 26, 14 + y); g.fill(); pen(g, INK, 3.2, [[-11.4, y + (i === 2 ? -s * 2.6 : 0)], [11.4, y]]); if (i === 2) pen(g, INK, 4.4, [[-s * 10, -4], [s * 11, -10]]); }
    }
    g.restore();
  }
  if (n === 'strain') { g.fillStyle = '#8fd0ec'; g.beginPath(); g.moveTo(57, 6); g.quadraticCurveTo(63, 16, 57, 17); g.quadraticCurveTo(51, 16, 57, 6); g.fill(); pen(g, d, 2, [[24, 10], [30, 13]]); pen(g, d, 2, [[40, 10], [34, 13]]); }
}, 2);
const bird = (i, faces) => {
  const [c, w, bar, hd] = COAT[i], g = new T.Group(), body = new T.Group(), head = new T.Group(); g.add(body, head);
  const put = (to, geo, m, p, r) => { const o = new T.Mesh(geo, m); if (p) o.position.set(...p); if (r) o.rotation.set(...r); to.add(o); return o; };
  const coat = skinOf(paint(128, 64, (q, W, H) => {
    q.fillStyle = fade(q, H, [[0, hd], [0.2, mix(c, '#8a5a96', i === 1 ? 0.12 : 0.5)], [0.36, mix(c, '#4f9a86', i === 1 ? 0.1 : 0.42)], [0.5, c], [1, mix(c, '#ffffff', 0.3)]]); q.fillRect(0, 0, W, H);
    for (let y = 0; y < 5; y += 1) for (let x = 0; x < 22; x += 1) { q.globalAlpha = 0.28; q.strokeStyle = mix(c, '#3f3560', 0.6); q.lineWidth = 1; q.beginPath(); q.arc(x * 6 + (y % 2) * 3, 16 + y * 8, 2.6, 0.3, 2.8); q.stroke(); } q.globalAlpha = 1;
    if (i === 1) for (const [x, y, r] of [[36, 40, 9], [92, 30, 8], [80, 52, 7]]) oval(q, '#c89a72', x, y, r, r * 0.7);
    for (const x of [0, W]) { oval(q, '#fbf7f0', x, 47, 21, 15); for (let k = -2; k <= 2; k += 1) pen(q, '#d9d0cc', 1.2, [[x + k * 7 - 2, 54], [x + k * 7, 57], [x + k * 7 + 2, 54]]); pen(q, '#c0707c', 2.6, [[x - 3.6, 41], [x + 3.6, 48]]); pen(q, '#c0707c', 2.6, [[x + 3.6, 41], [x - 3.6, 48]]); } // 궁둥이
  }));
  put(body, stack([[0.56, 0.15, 0.15], [0.49, 0.26, 0.26, 0, 0.01], [0.38, 0.4, 0.38], [0.25, 0.475, 0.45], [0.12, 0.46, 0.44], [0.03, 0.34, 0.33], [-0.02, 0.1, 0.1]], 16), coat);
  const wing = skinOf(paint(64, 64, (q) => { q.fillStyle = w; q.fillRect(0, 0, 64, 64); for (let y = 0; y < 4; y += 1) for (let x = 0; x < 9; x += 1) { q.strokeStyle = mix(w, bar, 0.4); q.lineWidth = 1.4; q.beginPath(); q.arc(x * 8 + (y % 2) * 4, 8 + y * 7, 3.8, 0.2, 2.9); q.stroke(); if (i === 2 && (x + y) % 2) oval(q, bar, x * 8 + (y % 2) * 4, 9 + y * 7, 2.6, 2); } q.fillStyle = bar; q.fillRect(0, 34, 64, 6); q.fillRect(0, 45, 64, 6); q.fillRect(0, 58, 64, 6); }));
  const wings = [-1, 1].map((s) => { const a = new T.Group(); a.position.set(s * 0.38, 0.43, 0); a.scale.y = 0.84; a.rotation.z = s * 0.12; body.add(a); put(a, stack([[0.06, 0.03, 0.1], [0, 0.08, 0.2], [-0.16, 0.12, 0.27], [-0.32, 0.09, 0.22, 0, -0.06], [-0.46, 0.03, 0.08, 0, -0.16]], 12), wing); return a; });
  const tail = new T.Group(); tail.position.set(0, 0.18, -0.36); body.add(tail); put(tail, stack([[0.36, 0.2, 0.012], [0.34, 0.24, 0.03], [0.2, 0.19, 0.045], [0, 0.11, 0.06]], 12), skinOf(paint(64, 32, (q) => { q.fillStyle = mix(c, w, 0.5); q.fillRect(0, 0, 64, 32); q.fillStyle = bar; q.fillRect(0, 2, 64, 6); for (let x = 0; x < 64; x += 5) pen(q, mix(c, bar, 0.5), 1, [[x, 0], [x, 32]]); })));
   const skull = put(head, ball(0.285, 0, 16), skinOf(faces[i].idle)); skull.scale.set(1.14, 0.98, 1); { const A = skull.geometry.attributes; for (let k = 0; k < A.uv.count; k += 1) A.uv.setXY(k, A.position.getX(k) / 0.57 + 0.5, A.position.getY(k) / 0.57 + 0.5); }
  const beak = skinOf(plain('#d98f7c')), cere = skinOf(plain('#f6efe8')); put(head, stack([[0.2, 0.012, 0.01], [0.12, 0.05, 0.03, 0, 0.012], [0, 0.085, 0.05]], 10), beak, [0, -0.035, 0.24], [1.62, 0, 0]);
  const jaw = new T.Group(); jaw.position.set(0, -0.06, 0.24); head.add(jaw); put(jaw, stack([[0.15, 0.012, 0.01], [0, 0.07, 0.03]], 8), beak, [0, 0, 0], [1.66, 0, 0]); for (const s of [-1, 1]) put(head, bead(0.042, 7), cere, [s * 0.034, 0.012, 0.29]);
  // 목도리. 자리의 색
  const knit = skinOf(paint(64, 16, (q) => { q.fillStyle = BTN[i]; q.fillRect(0, 0, 64, 16); for (let x = 0; x < 64; x += 4) { pen(q, mix(BTN[i], '#ffffff', 0.35), 1.1, [[x, 2], [x + 2, 5], [x + 4, 2]]); pen(q, mix(BTN[i], '#2a1f40', 0.3), 1.1, [[x, 9], [x + 2, 12], [x + 4, 9]]); } }));
  const wrap = new T.Group(); wrap.position.set(0, 0.465, 0.01); g.add(wrap); put(wrap, stack([[0.09, 0.2, 0.2], [0.07, 0.29, 0.28], [0, 0.33, 0.32], [-0.07, 0.31, 0.3], [-0.09, 0.24, 0.24]], 16), knit); const end = put(wrap, stack([[0.02, 0.05, 0.02], [-0.04, 0.075, 0.035], [-0.27, 0.095, 0.03], [-0.28, 0.08, 0.01]], 8, 2.6), knit, [0.13, -0.03, 0.31], [-0.55, 0, 0.12]);
  const feet = skinOf(plain('#d9776a')); for (const s of [-1, 1]) for (const r of [-0.5, 0, 0.5]) put(g, stack([[0.17, 0.012, 0.012], [0, 0.03, 0.03]], 6), feet, [s * 0.15 + r * 0.05, 0.03, 0.05], [2.0, 0, 0]).rotation.y = r * 0.8;
  if (i === 0) put(head, stack([[0.17, 0.003, 0.003, 0.1], [0.1, 0.03, 0.015, 0.02], [0, 0.016, 0.016]], 6), skinOf(plain(hd)), [0.02, 0.25, -0.02], [0, 0, 0.15]); // 삐친 깃
  if (i === 1) { const l = put(head, new T.PlaneGeometry(0.34, 0.34), new T.MeshBasicMaterial({ map: paint(24, 24, (q) => ginkgo(q, 12, 12, 9.4, 0.5, '#e8bb4a')), alphaTest: 0.5, side: T.DoubleSide }), [-0.1, 0.29, 0.06]); l.rotation.set(-1.0, 0.2, 0.3); }
  return { g, body, head, wings, tail, jaw, skull, wrap, end };
};

// ------------------------------------------------------------ 떨어지는 것
const LOAF = [[-0.36, -0.43], [0.36, -0.43], [0.43, -0.36], [0.4, 0.02], [0.5, 0.16], [0.46, 0.36], [0.28, 0.45], [0, 0.48], [-0.28, 0.45], [-0.46, 0.36], [-0.5, 0.16], [-0.4, 0.02], [-0.43, -0.36]];
const sliced = () => grid(13, 5, (i, j) => { const [k, z] = [[0, 0.13], [0.88, 0.13], [1, 0.07], [1, -0.07], [0.88, -0.13], [0, -0.13]][j], [x, y] = LOAF[i % 13]; return [x * k, y * k, z, x * k + 0.5, y * k + 0.5]; }, 0.5);
const loaf = (g, k, W) => { g.beginPath(); LOAF.forEach(([x, y]) => g.lineTo((x * k + 0.5) * W, (0.5 - y * k) * W)); g.closePath(); };
class Pigeon {
  constructor() {
    const s = this.s = new T.Scene(); s.background = heaven(); lights(s, 9); s.add(park());
    // 방석 셋. 놀이터 고무 발판에 버튼 모양
    this.pads = BTN.map((c, i) => {
      const sign = (g, x, y, r, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round'; g.beginPath(); if (i === 0) g.arc(x, y, r, 0, 7); else if (i === 1) g.rect(x - r * 0.88, y - r * 0.88, r * 1.76, r * 1.76); else { g.moveTo(x, y - r * 0.95); g.lineTo(x + r * 1.08, y + r * 0.82); g.lineTo(x - r * 1.08, y + r * 0.82); } g.closePath(); g.stroke(); };
      const top = mat(paint(64, 64, (g) => { g.fillStyle = mix(c, '#ffffff', 0.1); g.fillRect(0, 0, 64, 64); for (let k = 0; k < 150; k += 1) { g.fillStyle = [mix(c, '#ffffff', 0.35), mix(c, '#2a1f40', 0.25), mix(c, '#f4d98a', 0.4)][k % 3]; g.fillRect(R() * 63, R() * 63, 1.1, 1.1); } g.strokeStyle = mix(c, '#2a1f40', 0.3); g.lineWidth = 2.4; g.strokeRect(1.2, 1.2, 61.6, 61.6); sign(g, 32, 32, 21, '#fff6e6', 6); g.globalAlpha = 0.3; oval(g, '#6a5a5a', 26, 38, 6, 4, 0.3); oval(g, '#6a5a5a', 38, 35, 6, 4, -0.2); g.globalAlpha = 1; }));
      const front = mat(paint(96, 16, (g) => { g.fillStyle = fade(g, 16, [[0, mix(c, '#ffffff', 0.12)], [0.3, c], [1, mix(c, '#2a1f40', 0.25)]]); g.fillRect(0, 0, 96, 16); for (const x of [8, 88]) oval(g, mix(c, '#2a1f40', 0.45), x, 8, 1.6); for (let k = 0; k < 26; k += 1) { g.fillStyle = mix(c, '#2a1f40', 0.2); g.fillRect(R() * 94, 3 + R() * 11, 1.4, 1); } })), side = mat(plain(mix(c, '#2a1f40', 0.12)));
      const g = new T.Group(), b = mesh(new T.BoxGeometry(1.38, PAD, 1.5), [side, side, top, side, front, side], [0, PAD / 2, 0]); g.add(b); g.position.set((i - 1) * GAP, 0, 0.16); s.add(g); return g;
    });
    // 가지. 오른쪽 나무에서 뻗어 나옴
    const bark = mat(paint(32, 64, (g) => { g.fillStyle = '#8a6f5e'; g.fillRect(0, 0, 32, 64); for (let k = 0; k < 46; k += 1) pen(g, ['#6d5549', '#a68a74', '#75604f'][k % 3], 1 + R(), [[R() * 32, R() * 64], [R() * 32, R() * 64]].map(([x, y], q, a) => [a[0][0] + q * 1.5, a[0][1] + q * 9])); }));
    this.limb = new T.Group(); this.limb.position.set(3.4, PY, 0); s.add(this.limb);
    const wood = mesh(loft([[6.5, 0.015, 0.015, 0.16], [5.9, 0.045, 0.045, 0.05], [4.6, 0.06, 0.06, -0.08], [3.4, 0.075, 0.075, -0.09], [2, 0.09, 0.09, -0.1], [0.8, 0.11, 0.11, -0.12], [0, 0.15, 0.15, -0.2], [-1.2, 0.22, 0.22, -0.4]], 9), bark); wood.rotation.z = Math.PI / 2; wood.castShadow = false; this.limb.add(wood);
    const tuft = [0, 1].map(() => new T.MeshBasicMaterial({ map: paint(96, 64, (g) => { for (let k = 0; k < 24; k += 1) { const x = 48 + (R() - 0.5) * 74, y = 27 + (R() - 0.5) * 34; ginkgo(g, x, y, 8.6 + R() * 3, (R() - 0.5) * 1.6 + Math.PI, mix(GOLDS[k % 5], '#8a5a3a', Math.max(0, 0.28 - k * 0.014))); } }), alphaTest: 0.5, side: T.DoubleSide }));
    this.tufts = [[-6.35, 0.05, -0.14, 1, 0], [-4.2, -0.06, -0.2, 0.55, 1], [-2.6, -0.02, -0.22, 0.6, 0], [-0.45, 0.1, -0.16, 1.05, 1], [-6.5, 0.7, -0.5, 1.2, 1], [-0.2, 0.72, -0.4, 1.3, 0]].map(([x, y, z, k, q]) => { const m = new T.Mesh(new T.PlaneGeometry(1.2, 0.8), tuft[q]); m.position.set(x, y, z); m.scale.setScalar(k); this.limb.add(m); return m; });
    this.looks = COAT.map((_, i) => Object.fromEntries(LOOK.map((n) => [n, birdFace(n, i)])));
    this.birds = [0, 1, 2].map((i) => { const b = bird(i, this.looks); b.g.position.set((i - 1) * GAP, PY + 0.02, 0); s.add(b.g); return b; });
    // 빵과 똥
    const brown = rim('#6a3a20'), purple = rim(LIME);
    const slice = sliced(), sliceM = skinOf(paint(64, 64, (g, w) => { g.fillStyle = '#a9642a'; g.fillRect(0, 0, w, w); loaf(g, 0.96, w); g.fillStyle = '#cf8a3a'; g.fill(); loaf(g, 0.83, w); g.fillStyle = fade(g, w, [[0, '#ffe9a8'], [0.5, '#fff3cd'], [1, '#ffe093']]); g.fill(); g.strokeStyle = '#f0c063'; g.lineWidth = 2; g.stroke(); for (let k = 0; k < 34; k += 1) oval(g, k % 3 ? '#f3d58b' : '#fffbe6', 14 + R() * 36, 14 + R() * 38, 0.6 + R() * 1.1, 0.6 + R() * 0.6); }));
    const bun = stack([[0.3, 0.01, 0.01], [0.28, 0.2, 0.2], [0.2, 0.36, 0.36], [0.06, 0.46, 0.46], [-0.08, 0.42, 0.42], [-0.14, 0.01, 0.01]], 12, 2, 0.5), bunM = skinOf(paint(96, 48, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#f3c766'], [0.62, '#e3a648'], [0.72, '#c9803a'], [1, '#a9642a']]); g.fillRect(0, 0, w, h); for (let k = 0; k < 150; k += 1) { const x = R() * w, y = R() * 31, r = 1 + R() * 2.2; oval(g, '#b9762f', x + 0.5, y + 0.9, r); oval(g, ['#ffe08a', '#f6cd6c', '#ffeeb0'][k % 3], x, y, r); } })); // 곰보빵
    const bread = () => { const g = new T.Group(), a = inked(slice, sliceM, brown, 1.09), b = inked(bun, bunM, brown, 1.09); b.rotation.x = 0.95; g.add(a, b); g.kind = (k) => { a.visible = !k; b.visible = Boolean(k); }; return g; };
    const drop = stack(Array.from({ length: 10 }, (_, i) => { const k = i / 9, q = 0.002 + 0.19 * Math.sin(Math.PI * k ** 2) ** 0.8; return [0.42 - k * 0.64, q, q]; }), 12, 2, 0.35), lime = skinOf(paint(48, 32, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#ffffff'], [0.6, '#fbf9ff'], [1, '#d6c9ea']]); g.fillRect(0, 0, w, h); for (const [x, y, q] of [[20.6, 20, 1.3], [26.6, 24, 1.7], [4, 21, 1.5], [44, 24, 1.5]]) oval(g, '#8f8a78', x, y, q * 0.7, q); }));
    const pool = (n, f) => Array.from({ length: n }, () => { const o = f(); o.visible = false; s.add(o); return o; });
    this.breads = pool(6, bread); this.drops = pool(8, () => inked(drop, lime, purple, 1.22));
    this.beads = pool(10, () => inked(bead(0.055), lime, purple, 1.35)); this.crumbs = pool(7, () => new T.Mesh(bead(0.045, 5), skinOf(plain('#e8b354'))));
    this.fly = this.beads.map((_, k) => [(k + R() * 0.7) * 0.628, 1 + R() * 2.4, 0.4 + R() * 3, 0.7 + R() * 1.5]); // [쪽, 옆, 위, 크기]
    const blot = new T.MeshBasicMaterial({ map: paint(64, 64, (g) => { for (const [c, k] of [[LIME, 1], ['#ffffff', 0.86], ['#e9e0f6', 0.5]]) { g.fillStyle = c; g.beginPath(); for (let a = 0; a < 6.3; a += 0.1) { const r = (22 + Math.sin(a * 5) * 4.4 + Math.sin(a * 8 + 1) * 3) * k; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } g.fill(); } for (const [x, y] of [[6, 14], [57, 20], [52, 56]]) { oval(g, LIME, x, y, 4); oval(g, '#ffffff', x, y, 2.6); } oval(g, '#6d6a4e', 28, 30, 4, 3); oval(g, '#6d6a4e', 37, 36, 2.6, 2); }), alphaTest: 0.5 });
    this.blots = pool(6, () => { const m = new T.Mesh(new T.PlaneGeometry(0.86, 0.74), blot); m.rotation.x = -Math.PI / 2; return m; });
    const dark = [(g) => { loaf(g, 0.9, 32); g.fill(); }, (g) => { g.beginPath(); g.moveTo(16, 1); g.quadraticCurveTo(26, 18, 24, 23); g.arc(16, 22, 8.4, 0.1, Math.PI - 0.1); g.quadraticCurveTo(6, 18, 16, 1); g.fill(); }].map((f) => paint(32, 32, (g) => { g.fillStyle = '#2a1840'; f(g); }));
    this.marks = [0, 1, 2].map(() => dark.map((map) => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.visible = false; s.add(m); return m; }));
    const leaf = GOLDS.slice(0, 3).map((c) => new T.MeshBasicMaterial({ map: paint(24, 24, (g) => ginkgo(g, 12, 11, 9.4, 0, c)), alphaTest: 0.5, side: T.DoubleSide }));
    this.kicks = pool(7, () => new T.Mesh(new T.PlaneGeometry(0.24, 0.24), leaf[0])); this.kicks.forEach((m, i) => { m.material = leaf[i % 3]; });
    this.drift = [0, 1, 2, 3].map((i) => { const m = new T.Mesh(new T.PlaneGeometry(0.2, 0.2), leaf[i % 3]); s.add(m); return m; });
    // 머리에 쌓이는 것. 가운데는 소프트크림처럼, 옆은 녹아내리게
    const cream = stack([[0.4, 0.004, 0.004, 0.05], [0.33, 0.06, 0.06, 0.02], [0.27, 0.13, 0.13], [0.23, 0.115, 0.115], [0.2, 0.21, 0.21], [0.12, 0.24, 0.24], [0.1, 0.22, 0.22], [0.06, 0.32, 0.32], [-0.03, 0.34, 0.34], [-0.09, 0.26, 0.26]], 15, 2, 0.4);
    const creamM = skinOf(paint(64, 48, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); for (const y of [15, 31]) { g.fillStyle = '#c9b8e2'; g.fillRect(0, y, w, 3.4); } g.fillStyle = fade(g, h, [[0, 'rgba(200,184,226,0)'], [0.8, 'rgba(200,184,226,0)'], [1, 'rgba(180,160,214,.9)']]); g.fillRect(0, 0, w, h); for (const [x, y] of [[30, 10], [38, 24], [24, 27], [33, 40], [10, 38], [52, 36]]) oval(g, '#6d6a4e', x, y, 2, 1.4, 0.4); }));
    const ooze = (q) => grid(28, 4, (i, j) => { const a = (-i / 28) * Math.PI * 2, k = j / 4, f = Math.max(0, Math.sin(a)), r = (0.24 + Math.sin(a * 5 + q) * 0.035 + f * (0.1 + 0.16 * Math.max(0, Math.sin(a * 7 + q * 2)))) * k; const x = Math.cos(a) * r, z = Math.sin(a) * r; return [x, 0.1 * (1 - k ** 3) - (x * x + z * z) * 0.95 - (j === 4 ? 0.05 : 0), z, 0.5 + Math.cos(a) * k * 0.48, 0.5 + Math.sin(a) * k * 0.48]; }, 0.4);
    const oozeM = skinOf(paint(48, 48, (g) => { g.fillStyle = LIME; g.fillRect(0, 0, 48, 48); oval(g, '#d3c5ea', 24, 24, 22); oval(g, '#ffffff', 24, 24, 19.6); for (const [x, y] of [[20, 20], [28, 25], [22, 30]]) oval(g, '#6d6a4e', x, y, 2.4, 1.8, 0.5); })), oz = [ooze(0.4), ooze(2.1), ooze(4)];
    this.mess = [inked(cream, creamM, purple, 1.1), new T.Mesh(oz[0], oozeM), new T.Mesh(oz[1], oozeM), inked(cream, creamM, purple, 1.1), new T.Mesh(oz[2], oozeM)]; this.bite = bread(); // 한 벌을 그때 나온 사람 머리로 옮겨 얹음
    this.folk = new Folk(s, { scale: S, init: (p) => {
      const F = [0, 0.12, 0.24, 0.34, 0.42, 0.52], [l, m, n, ...c] = this.crown(p, [[-0.36, 0.14], [0.36, 0.14], [0.02, 0.36], ...F.map((z) => [0, z])]), i = c.findIndex((y, k) => y < 1.2 || k === 5), y = Math.min(c[i], 1.26), z = F[i]; // 높은 모자면 앞쪽 비탈에
      p.top0 = p.nape + y * p.big; p.spots = [[0, y - 0.02, z, z * 0.5, 0], [-0.36, Math.min(l, 1.24) + 0.02, 0.16, 0.25, 0.42], [0.36, Math.min(m, 1.24) + 0.02, 0.16, 0.25, -0.42], [0.05, y + 0.27, z * 1.3, z * 0.5, -0.16], [0.02, Math.min(n, 1.2) + 0.03, 0.38 + Math.max(0, z - 0.1) * 0.5, 0.5, 0]];
    } });
    this.cam = new T.PerspectiveCamera(28.3, 4 / 3, 0.1, 80);
  }
  /** 머리 위 몇 군데의 높이와 입 자리. 어떤 스킨이든 맞게 얹으려고. 목에서 잰 값 */
  crown(p, at) {
    p.g.updateMatrixWorld(true); const o = new T.Vector3().setFromMatrixPosition(p.head.matrixWorld), big = 1 / p.head.matrixWorld.elements[0], best = at.map(() => 0.95), v = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
    p.head.traverse((m) => {
      const g = m.geometry; if (!g?.index) return;
      for (let i = 0; i < g.index.count; i += 3) {
        const [a, b, c] = v.map((q, k) => q.fromBufferAttribute(g.attributes.position, g.index.getX(i + k)).applyMatrix4(m.matrixWorld).sub(o).multiplyScalar(big));
        const den = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z); if (Math.abs(den) < 1e-9) continue;
        at.forEach(([x, z], k) => { const l = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / den, n = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / den; if (l >= 0 && n >= 0 && l + n <= 1) best[k] = Math.max(best[k], l * a.y + n * b.y + (1 - l - n) * c.y); });
      }
    });
    const y = p.skull.position.y + (p.skull.parent === p.head ? 0 : p.skull.parent.position.y) - 0.31, A = p.skull.geometry.attributes.position; let z = 0.4; for (let i = 0; i < A.count; i += 1) if (Math.abs(A.getY(i) + 0.31) < 0.14) z = Math.max(z, A.getZ(i));
    p.lip = [y, z]; p.nape = o.y; p.big = 1 / big; return best;
  }
  show(t, st, d, who, mem) {
    if (t >= DUR) { mem.end ??= performance.now(); } else mem.end = undefined;
    const f = t + (mem.end ? (performance.now() - mem.end) / 1000 : 0); // 끝난 뒤에도 숨은 쉼
    const jump = !(mem.t <= t && t - mem.t < 0.3), ease = (n, to, k) => (mem[n] = mem[n] === undefined || jump ? to : to + (mem[n] - to) * Math.exp(-(t - mem.t) * k));
    if (jump || !mem.ate) { mem.ate = {}; mem.hitAt = {}; } mem.ate[st.got] = 1; mem.hitAt[st.hit] ??= st.x; // 이미 먹은 빵과 맞은 똥은 다시 안 떨어지게
    const since = t - st.keyAt, e = t - st.got, h = t - st.hit;
    // 사람
    this.folk.hide(); const p = this.folk.get(who), crown = p.top0 * S + PAD + (st.mess ? 0.2 : 0) - 0.3, lip = (p.nape + (p.lip[0] + 0.16) * p.big) * S + PAD + HOP, lz = p.lip[1] * p.big * S + 0.12;
    const to = (st.x - 1) * GAP, px = ease('x', to, 40), run = Math.min(1, Math.abs(to - px) * 3); const fat = ease('fat', 1 + 1.15 * (1 - Math.exp(-st.score / 8)), 14);
    const soon = (good, s) => d.drops.some((o) => o.good === good && o.x === st.x && o.t > t && o.t - t < s), dread = soon(false, 0.45), want = !dread && soon(true, 0.55), next = d.drops.find((o) => o.good && o.t > t && o.t - t < 1), left = next && next.x === st.x ? next.t - t : 9, hop = ease('hop', left < 0.17 ? 1 - (left / 0.17) ** 2 : 0, 16);
    const q = clamp(1 - 0.24 * Math.exp(-since * 13) - 0.46 * Math.exp(-h * 8) * Math.abs(Math.cos(h * 20)) + (e < 0.6 ? 0.13 * Math.sin(e * 20) * Math.exp(-e * 5) : 0), 0.45, 1.3);
    p.g.scale.set(S / Math.sqrt(q), S * q, S / Math.sqrt(q)); p.g.position.set(px, PAD - 0.05 * Math.exp(-since * 14) + Math.max(hop, e < 0.24 ? 1 - (e / 0.24) ** 2 : 0) * HOP + (want && !hop ? Math.abs(Math.sin(f * 15)) * 0.05 : 0), 0.05);
    p.g.rotation.set(0, clamp(to - px, -1, 1) * 0.6, clamp(px - to, -1, 1) * 0.3); p.legs.forEach((l, k) => { l.a.rotation.x = Math.sin(t * 40 + k * Math.PI) * 0.9 * run + Math.max(hop, e < 0.2 ? 1 : 0) * (k ? 0.7 : -0.5); });
    p.hips.scale.set(fat, 1, fat); p.hips.position.y = p.base + Math.sin(f * 3) * 0.008; const chew = e < 0.75 ? Math.abs(Math.sin(e * 15)) * Math.exp(-e * 1.4) : 0; p.head.scale.set((1 + chew * 0.13) / fat, 1 - chew * 0.09, 1 / fat);
    p.head.rotation.set(-0.24 - (want ? 0.2 : 0) + Math.sin(f * 2.2) * 0.03, next ? clamp((next.x - 1) * GAP - px, -1.6, 1.6) * 0.16 : Math.sin(f * 0.9) * 0.1, Math.sin(f * 1.7) * 0.03); p.sway(f + run * 3);
    const both = (a, x = 0) => { p.arms[0].a.rotation.set(x, 0, -a); p.arms[1].a.rotation.set(x, 0, a); };
    if (h < 0.42) { p.face('ouch', 'wail'); both(1.9 + Math.sin(t * 40) * 0.5); p.head.rotation.set(0.12, 0, Math.sin(t * 34) * 0.1); } else if (h < 1.05) { p.face('flat', 'flat', st.mess > 2 ? 'tear' : ''); both(0.15); p.head.rotation.set(0.02, 0, 0); } else if (e < 0.5) { p.face('glad', 'grin'); both(1.5 + Math.sin(t * 24) * 0.35); } else if (dread) { p.face('wide', 'wavy', 'sweat'); both(2.5 + Math.sin(t * 44) * 0.16, -0.3); } else if (want) { p.face('open', 'grin'); both(2.15, -0.5); } else { p.face(f % 3.1 < 0.12 ? 'shut' : st.mess > 2 ? 'flat' : 'open', 'o'); both(0.95 + Math.sin(f * 4) * 0.12, -0.35); }
    if (this.bite.parent !== p.head) p.head.add(...this.mess, this.bite);
    this.mess.forEach((m, k) => { const [mx, my, mz, rx, rz] = p.spots[k]; m.position.set(mx, my, mz); m.rotation.set(rx, 0, rz); m.visible = st.mess > k; const a = k === st.mess - 1 || st.mess === 5 ? h : 9; const z = a < 0.4 ? 1 + 0.5 * Math.exp(-a * 9) * Math.cos(a * 26) : 1, w = clamp(a / 1.6); m.scale.set(z, (a < 0.4 ? 0.55 + a : 1) * (1 + Math.sin(f * 5 + k) * 0.03), z * (0.8 + w * 0.2)); });
    const eaten = d.drops.findIndex((o) => o.t === st.got && o.good); const bite = this.bite; bite.visible = e < 0.46 && h > 0.1; if (bite.visible) { bite.position.set(0, p.lip[0] - 0.03, p.lip[1] + 0.14); bite.kind(eaten % 3 === 1); bite.scale.setScalar(0.5 * [1, 0.82, 0.6, 0.38][Math.min(3, Math.floor(e / 0.115))]); bite.rotation.set(-0.35, 0, Math.sin(e * 50) * 0.12); }
    // 떨어지는 것들
    const idle = (l) => l.forEach((o) => { o.visible = false; }); [this.breads, this.drops, this.blots, this.beads, this.crumbs, this.kicks].forEach(idle); this.marks.forEach(idle);
    let nb = 0, nd = 0, ns = 0; const ev = [{}, {}, {}], seen = [0, 0, 0];
    d.drops.forEach((o, i) => {
      const r = o.t - FALL - t, w = t - o.t, x = (o.x - 1) * GAP, u = 1 - (o.t - t) / FALL; if (r > 0.36 || w > 1.7) return;
      const v = ev[o.x]; if (r > 0 ? v.r === undefined || v.r < 0 || r < v.r : v.r === undefined || (v.r < 0 && r > v.r)) { v.r = r; v.good = o.good; } if (!o.good && r > -0.26) v.turn = Math.max(v.turn || 0, clamp((0.36 - r) / 0.1) * clamp((r + 0.26) / 0.1));
      if (w >= 0 && (o.good ? mem.ate[o.t] : mem.hitAt[o.t] === o.x)) return;
      const k = clamp(0.25 * u + 0.75 * u * u, 0, 1);
      if (w < 0 && u > 0 && !seen[o.x]) { seen[o.x] = 1; const m = this.marks[o.x][o.good ? 0 : 1]; m.visible = true; m.position.set(x, PAD + 0.012, 0.52); m.scale.set(0.4 + k * 0.5, 0.45 + k * 0.6, 1); m.material.opacity = 0.35 + k * 0.4; }
      if (o.good) {
        const b = this.breads[nb]; nb += 1; if (!b || w > 0.75) return; b.visible = true; b.kind(i % 3 === 1); const y0 = PY + 0.36, y1 = lip; let sx = w < 0 ? 0.46 + 0.3 * clamp(u * 4) - 0.28 * clamp(u) ** 5 : 0.74, sy = sx;
        if (r > 0) { sx = sy = 0.46 * clamp((0.32 - r) / 0.09); b.position.set(x, y0, 0.5); b.rotation.set(-0.1, 0, Math.sin(t * 30) * 0.08); } else if (w < 0) { b.position.set(x + Math.sin(u * 7 + i) * 0.1 * (1 - u), y0 + (y1 - y0) * k + Math.sin(clamp(u * 3) * Math.PI) * 0.12, 0.5 + u * (lz - 0.5)); b.rotation.set(Math.sin(u * 5) * 0.25, Math.sin(u * 6 + i) * 0.5 * (1 - u), (1 - u) * (i % 2 ? 6.6 : -6.6)); } else { // 놓친 빵은 바닥에 통
          const fallen = 0.2, a = w - fallen, y = a < 0 ? y1 + (PAD + 0.32 - y1) * (w / fallen) ** 1.3 : PAD + 0.32 + Math.abs(Math.sin(Math.min(a, 0.36) * 8.7)) * 0.34 * Math.exp(-a * 5); b.position.set(x + Math.max(0, a) * 0.3 * (i % 2 ? 1 : -1), y, 0.75); b.rotation.set(-0.3, 0, Math.max(0, a) * 1.4 * (i % 2 ? -1 : 1)); const z = clamp((0.75 - w) / 0.12); sx *= z; sy *= z * (a > 0 && a < 0.07 ? 0.7 : 1);
        }
        b.scale.set(sx, sy, 0.72);
      } else {
        const y0 = PY + 0.1, sp = ((crown - y0) * 1.75) / FALL, land = 0.24;
        if (r > 0.14) return;
        if (w < land) { const b = this.drops[nd]; nd += 1; if (!b) return; b.visible = true; const z = r > 0 ? 1 - r / 0.14 : 1, y = r > 0 ? y0 : w < 0 ? y0 + (crown - y0) * k : Math.max(PAD, crown + sp * w + (PAD - crown - sp * land) * (w / land) ** 2); b.position.set(x, y, r > 0 ? 0.47 : w < 0 ? 0.47 + u * 0.13 : o.x === st.x ? -0.95 : 0.6 - w * 4); b.scale.set(z * 1.08 * (1 - k * 0.12), z * (1.0 + k * 0.4), z); } else { const b = this.blots[ns]; ns += 1; if (!b) return; const a = w - land; b.visible = true; b.position.set(x, PAD + 0.016 + i * 0.0004, 0.36); b.rotation.z = i; b.scale.setScalar((1 + 0.5 * Math.exp(-a * 12) * Math.cos(a * 24)) * clamp((1.7 - w) / 0.2)); }
      }
    });
    if (h < 0.5) this.beads.forEach((b, k) => { const [a, v, w, z] = this.fly[k], y = h + 0.03; b.visible = true; b.position.set(px + Math.cos(a) * (0.12 + v * y), crown - 0.12 + w * y - 6 * y * y, 0.55 + Math.sin(a) * y * 0.8); b.scale.setScalar(z * (1 - h * 1.5)); });
    if (e < 0.45) this.crumbs.forEach((b, k) => { const [a, v, w, z] = this.fly[k + 1]; b.visible = true; b.position.set(px + Math.cos(a) * (0.12 + v * 0.8 * e), lip - 0.1 + w * 0.5 * e - 6 * e * e, lz + 0.12); b.scale.setScalar((0.4 + z * 0.4) * (1 - e * 1.6)); });
    if (since < 0.45) this.kicks.forEach((m, k) => { const s = k % 2 ? 1 : -1; m.visible = true; m.position.set(to + s * (0.45 + since * (1.2 + k * 0.25)), PAD + (1.9 + (k % 3) * 0.6) * since - 4.6 * since * since, 0.6 + (k % 3) * 0.12); m.rotation.set(since * 9 + k, since * 7, k); });
    this.drift.forEach((m, k) => { const a = (f * 0.16 + k * 0.27) % 1; m.position.set(-3 + k * 2.1 + Math.sin(a * 9 + k) * 0.4, 3.9 - a * 4, -2 - k * 0.3); m.rotation.set(Math.sin(a * 14) * 0.8, 0, Math.sin(a * 9 + k) * 0.9); });
    this.pads.forEach((g, i) => { g.scale.y = i === st.x ? 1 - 0.35 * Math.exp(-since * 14) : 1; });
    // 비둘기. 빵은 물고 있다가 놓치고, 똥은 돌아앉아 고개만 이쪽으로
    const laugh = h > 0.05 && h < 1.1;
    this.birds.forEach((b, i) => {
      const { r = 9, good, turn = 0 } = ev[i], poo = r !== 9 && !good, load = r > 0 && r < 0.36 ? 1 - r / 0.36 : 0, kick = r <= 0 ? Math.exp(r * 11) * Math.cos(r * 34) : 0, bob = Math.sin(f * 5 + i * 2);
      const sq = clamp(1 - (poo ? 0.26 : 0.06) * load + (poo ? 0.24 : 0.12) * kick + (laugh ? Math.sin(f * 26 + i) * 0.03 : 0), 0.65, 1.3), shake = poo && load ? Math.sin(t * 90) * 0.022 : 0;
      b.g.position.set((i - 1) * GAP + shake, PY + 0.02 + (poo ? 0.09 : 0.03) * Math.max(0, kick), 0); b.g.scale.set(1.04 / Math.sqrt(sq), 1.04 * sq, 1.04 / Math.sqrt(sq));
      b.body.rotation.y = turn * Math.PI; b.tail.rotation.x = -1.35 + turn * (0.85 + Math.max(0, kick) * 0.4); b.wings.forEach((w, k) => { w.rotation.z = (k ? 1 : -1) * (0.12 + (good && r < 0 ? 0.9 * Math.max(0, 1 + r * 3.5) * Math.abs(Math.sin(t * 26)) : 0) + (poo ? load * 0.25 : 0)); });
      b.head.position.set(laugh ? 0 : bob * 0.012, 0.68 + (laugh ? Math.abs(Math.sin(f * 13 + i)) * 0.04 : 0), Math.max(0, Math.sin(f * 3.1 + i * 2.2)) * 0.05); b.head.rotation.set(good && load ? 0.12 : poo && load ? 0.1 : 0.04, laugh ? clamp(px - (i - 1) * GAP, -1, 1) * 0.35 : Math.sin(f * 1.1 + i * 2) * 0.16, laugh ? 0 : Math.sin(f * 0.8 + i) * 0.06);
      b.end.rotation.z = 0.12 + bob * 0.08 + kick * 0.5; const open = (good && r <= 0 && r > -0.4) || laugh; b.jaw.rotation.x = open ? 0.55 : 0;
      b.skull.material.map = this.looks[i][poo && r > 0 ? 'strain' : poo && r > -0.45 ? 'bliss' : good && r <= 0 && r > -0.45 ? 'oops' : laugh ? 'smug' : (f + i * 1.3) % 3.7 < 0.13 ? 'bliss' : 'idle'];
    });
    this.limb.rotation.z = Math.sin(f * 1.3) * 0.004; this.tufts.forEach((m, k) => { m.rotation.z = Math.sin(f * 1.6 + k * 1.7) * 0.05; });
    const jolt = h < 0.3 ? (0.3 - h) * 0.3 : 0; this.cam.position.set(Math.sin(t * 90) * jolt, 2.5 + Math.cos(t * 75) * jolt * 0.6, 9); this.cam.lookAt(0, 1.9, 0);
    mem.t = t;
  }
}
export const demo = { loop: 3.3, hits: [[0, 0.62], [2, 1.35]], d: { drops: [{ x: 0, t: 1.1, good: true }, { x: 1, t: 1.1, good: false }, { x: 0, t: 1.8, good: false }, { x: 2, t: 1.8, good: true }, { x: 1, t: 2.55, good: true }, { x: 2, t: 2.55, good: false }] } };
const still = (o) => ({ x: 1, mess: 0, hit: -9, got: -9, score: 0, keyAt: -9, lost: 0, ...o });
const SHOT = [ // 뻔뻔한 비둘기, 빵과 벌린 입, 똥 떨어지기 직전. 넓은 화면과 폰
  [[0.35, PY + 0.32, 3.6, 0, PY + 0.3, 0, 30, 0.3], [0.9, 2, 4.2, 0, 1.68, 0.2, 31, 0.32], [0, 0.95, 3.5, 0, 1.36, 0, 57, 0]],
  [[0.3, PY + 0.32, 3.6, 0, PY + 0.2, 0, 30], [0.8, 1.8, 4.3, 0, 1.8, 0.2, 33], [0, 0.9, 4.5, 0, 1.5, 0, 55]],
];
export const make = () => {
  const g = new Pigeon();
  return {
    s: g.s,
    cam: g.cam,
    set: (t, st, d, who, mem) => g.show(t, st, d, who, mem),
    shot(beat, t, who, tall) {
      const u = (k) => t + (1 - k) * FALL;
      g.show(t, still(), { drops: beat === 0 ? [] : beat === 1 ? [{ x: 1, t: u(0.73 + (t % 1) * 0.05), good: true }] : [0, 1, 2].map((x) => ({ x, t: u(0.8 + (t % 1) * 0.08), good: false })) }, who, {});
      return SHOT[tall ? 1 : 0][beat];
    },
    over(t, s, d, { card, oops, pop, GOLD }) {
      const h = t - s.hit, e = t - s.got;
      if (h < 0.95) oops('똥 맞음', s.at === s.hit ? s.lost : 0, h);
      else if (e < 0.45) card('+1', 200 + (s.x - 1) * 110 + 54, 128 - e * 50, 26, { z: pop(e), col: GOLD });
    },
  };
};
