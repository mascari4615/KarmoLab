/** 택배 하차. 뒤에 꽁무니를 댄 트럭 셋, 앞에서 뒤도 안 보고 머리 위로 상자를 던지는 사람 */
import { T, pix, mat, mesh, loft, mix } from '../kit.mjs';
import { ball, stack, paint, skinOf, plain, fade } from '../who.mjs';
import { street, sky, lights } from '../town.mjs';
import { Folk } from '../skin.mjs';
import { BTN } from '../../ui.mjs';
import { rng } from '../../games.mjs';
const S = 1.15; // 사람 키
const [FLY, SIT, HURT] = [0.4, 0.22, 0.6]; // 날아가는 시간, 내려앉아 출렁이는 시간, 굳는 시간
const [PZ, TZ, TX] = [1.15, -0.95, [-2.02, 0, 2.02]]; // 사람과 트럭 꽁무니의 자리
const HOLD = [0.99, 2.14, 1.14]; // 들고 있는 상자의 윗면 높이, 앞뒤, 크기. 턱을 가리지 않게 위를 맞춤
const DECK = 0.13; // 딛고 선 나무 팔레트
const PUT = 0.56; // 짐칸에 앉은 상자의 크기
const Q = 0.6; // 줄에 선 상자의 크기
const KR = ['#cfa270', '#a5794c', '#ead0a4']; // 골판지, 그늘, 닳은 모서리
const FONT = "'Gothic A1', sans-serif";
const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const soft = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
/** a 는 그림이 옆으로 늘어나는 만큼. 미리 좁혀 그려 둠 */
const slim = (g, x, a, fn) => { g.save(); g.translate(x, 0); g.scale(1 / a, 1); fn(); g.restore(); };
const say = (g, s, x, y, px, col, a = 1) => slim(g, x, a, () => { g.font = `900 ${px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, 0, y); });
/** 버튼과 같은 모양 표시. 동그라미, 네모, 세모 */
const mark = (g, c, x, y, r, col, a = 1) => slim(g, x, a, () => { g.fillStyle = col; g.beginPath(); if (c === 0) g.arc(0, y, r, 0, 7); else if (c === 1) g.rect(-r * 0.88, y - r * 0.88, r * 1.76, r * 1.76); else { g.moveTo(0, y - r * 1.05); g.lineTo(r * 1.1, y + r * 0.84); g.lineTo(-r * 1.1, y + r * 0.84); } g.fill(); });

// ------------------------------------------------------------ 상자
/** 상자 세 가지의 크기: 취급주의, 납작한 귤 상자, 키 큰 상자 */
const DIM = [[0.96, 0.68, 0.7], [1.06, 0.54, 0.72], [0.82, 0.76, 0.66]];
const kind = (c, rank) => (rank * 2 + c + Math.floor(rank / 3)) % 3;
/** 상자 그림 한 장. 칸 하나 (128) 에 앞 80x64, 옆 48x64, 위 80x64, 안쪽 48x64 */
const boxArt = () => paint(384, 384, (g) => {
  const r = rng(5);
  const card = (x, y, w, h, low = 0.25) => { // 맨 골판지
    g.fillStyle = KR[0]; g.fillRect(x, y, w, h);
    g.globalAlpha = 0.16; g.fillStyle = KR[1]; for (let i = 0; i < w; i += 3) g.fillRect(x + i, y, 1.1, h);
    g.globalAlpha = 0.5; for (let i = 0; i < 26; i += 1) { g.fillStyle = i % 2 ? KR[1] : KR[2]; g.fillRect(x + r() * (w - 4), y + r() * h, 1 + r() * 3, 0.6); }
    g.globalAlpha = low; g.fillStyle = '#6f4a55'; g.fillRect(x, y + h * 0.86, w, h * 0.14); g.globalAlpha = 1;
  };
  const worn = (x, y, w, h) => { g.strokeStyle = KR[2]; g.lineWidth = 1.7; g.strokeRect(x + 0.7, y + 0.7, w - 1.4, h - 1.4); g.fillStyle = KR[1]; for (let i = 0; i < 7; i += 1) { const u = r(), a = i % 2; g.globalAlpha = 0.6; g.fillRect(a ? x + u * (w - 6) : x + (i % 3 ? 0 : w - 2), a ? y + (i % 3 ? 0 : h - 2) : y + u * (h - 6), a ? 5 : 2, a ? 2 : 5); } g.globalAlpha = 1; };
  const ink = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); for (let i = 0; i < (w * h) / 70; i += 1) { g.globalAlpha = 0.28; g.fillStyle = r() < 0.5 ? KR[2] : mix(col, '#2b2036', 0.35); g.fillRect(x + r() * w, y + r() * h, 0.6 + r() * 1.6, 0.6 + r()); } g.globalAlpha = 1; }; // 군데군데 덜 묻은 인쇄
  const slip = (x, y, w, h, a, col) => { // 송장
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = 'rgba(70,40,50,.28)'; g.fillRect(0.8, 1.2, w, h); g.fillStyle = '#fffdf6'; g.fillRect(0, 0, w, h); g.fillStyle = col; g.fillRect(0, 0, w, h * 0.2);
    g.fillStyle = '#3a3144'; for (let i = 0; i < w - 5; i += 1.7) g.fillRect(2.4 + i, h * 0.3, 0.5 + hash(i + x) * 0.9, h * 0.26);
    g.fillStyle = '#a59db0'; g.fillRect(2.4, h * 0.66, w * 0.62, 1); g.fillRect(2.4, h * 0.8, w * 0.42, 1); g.restore();
  };
  const tape = (x, y, w, h, col, a = 0.92) => { g.globalAlpha = a; g.fillStyle = col; g.fillRect(x, y, w, h); g.globalAlpha = 0.35; g.fillStyle = '#fff'; g.fillRect(x + w * 0.12, y, w * 0.13, h); g.globalAlpha = 0.25; g.fillStyle = '#3a2040'; g.fillRect(x + w * 0.9, y, w * 0.1, h); g.globalAlpha = 1; };
  for (let c = 0; c < 3; c += 1) for (let v = 0; v < 3; v += 1) {
    const x = v * 128, y = c * 128, col = BTN[c], dk = mix(col, '#2b2036', 0.28), lt = mix(col, '#ffffff', 0.5), a = (DIM[v][0] / 80) / (DIM[v][1] / 64);
    card(x, y, 80, 64); card(x + 80, y, 48, 64); card(x, y + 64, 80, 64, 0); card(x + 80, y + 64, 48, 64, 0);
    if (v === 0) { // 색으로 찍은 큰 판, 취급주의
      ink(x + 4, y + 9, 72, 48, col); mark(g, c, x + 24, y + 33.5, 16, '#fff', a); say(g, '취급', x + 58, y + 26, 14, '#fff', a); say(g, '주의', x + 58, y + 41.5, 14, '#fff', a);
      tape(x + 33, y, 14, 7, '#e9d9b6', 0.8);
    } else if (v === 1) { // 귤 상자. 손잡이 구멍
      ink(x + 3, y + 5, 74, 54, col); g.fillStyle = lt; g.fillRect(x + 3, y + 50, 74, 3); mark(g, c, x + 22, y + 27.5, 18, '#fff', a); say(g, ['꿀감귤', '오리', '휴지'][c], x + 56, y + 36, [17, 20, 20][c], '#fff', a);
      g.fillStyle = '#4a3036'; g.beginPath(); g.roundRect(x + 46, y + 12, 22, 9, 4.5); g.fill(); g.strokeStyle = KR[2]; g.lineWidth = 1; g.stroke();
    } else { // 키 큰 상자. 굵은 색 테이프로 칭칭
      ink(x + 3, y + 17, 74, 41, col); g.fillStyle = dk; g.fillRect(x + 3, y + 17, 74, 1.6); g.fillRect(x + 3, y + 56, 74, 1.6); mark(g, c, x + 40, y + 37.5, 15.5, '#fff', a); tape(x + 32, y, 16, 15, col, 0.95);
      for (const s of [0, 1]) { const q = x + (s ? 66 : 14); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(q, y + 46); g.lineTo(q, y + 31); g.moveTo(q - 4.4, y + 35); g.lineTo(q, y + 30); g.lineTo(q + 4.4, y + 35); g.stroke(); }
    }
    ink(x + 83, y + (v === 2 ? 17 : 9), 42, v === 2 ? 41 : 48, col); // 옆면
    if (v === 1) { g.fillStyle = '#4a3036'; g.beginPath(); g.roundRect(x + 94, y + 14, 20, 9, 4.5); g.fill(); } else { slip(x + 91, y + 22, 25, 22, 0.06, dk); }
    g.fillStyle = mix(KR[1], '#5a3a40', 0.4); g.fillRect(x, y + 95.4, 80, 1.3); tape(x, y + 84, 80, 24, col); g.globalAlpha = 0.3; g.fillStyle = '#fff'; for (let i = 4; i < 80; i += 9) g.fillRect(x + i, y + 84, 0.7, 24); g.globalAlpha = 1; // 뚜껑의 이음새와 테이프
    slip(x + 46, y + 70, 27, 21, -0.09, dk);
    for (const [a, b, w, h] of [[0, 0, 80, 64], [80, 0, 48, 64], [0, 64, 80, 64], [80, 64, 48, 64]]) worn(x + a, y + b, w, h);
  }
}, 2);
const N = 384, uvAt = (cx, cy, [x, y, w, h], a, b) => [(cx + x + 0.6 + a * (w - 1.2)) / N, 1 - (cy + y + 0.6 + (1 - b) * (h - 1.2)) / N];
const [FR, SD, TP, IN] = [[0, 0, 80, 64], [80, 0, 48, 64], [0, 64, 80, 64], [80, 64, 48, 64]];
/** 점과 면을 모아 도형으로 */
const shape = (P, U, I) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; };
const SIDE = [[[1, 0, 0], [0, 1, 0], [0, 0, 1], FR], [[-1, 0, 0], [0, 1, 0], [0, 0, -1], FR], [[0, 0, -1], [0, 1, 0], [1, 0, 0], SD], [[0, 0, 1], [0, 1, 0], [-1, 0, 0], SD], [[1, 0, 0], [0, 0, -1], [0, 1, 0], TP], [[1, 0, 0], [0, 0, 1], [0, -1, 0], TP]];
/** 종이 상자. 옆면이 살짝 부풀고 귀퉁이가 눌림. out 에 이어 붙이면 여러 상자가 한 도형이 됨 */
const carton = ([w, h, d], cx, cy, out = [[], [], []], [k, px, py, pz, ry] = [1, 0, 0, 0, 0]) => {
  const [P, U, I] = out, D = [w, h, d], c = Math.cos(ry), s = Math.sin(ry);
  for (const [r, u, n, cell] of SIDE) {
    const at = P.length / 3;
    for (let j = 0; j < 3; j += 1) for (let i = 0; i < 3; i += 1) {
      const a = i / 2 - 0.5, b = j / 2 - 0.5, q = [0, 1, 2].map((m) => (r[m] * a + u[m] * b + n[m] * (0.5 + (i === 1 && j === 1 ? 0.028 : i === 1 || j === 1 ? 0.006 : 0))) * D[m]);
      const dent = i !== 1 && j !== 1 ? 1 - hash(cx + cy * 3 + Math.sign(q[0]) + Math.sign(q[1]) * 2 + Math.sign(q[2]) * 4) * 0.035 : 1;
      const [x, y, z] = q.map((m) => m * dent * k); P.push(x * c + z * s + px, y + py, z * c - x * s + pz); U.push(...uvAt(cx, cy, cell, i / 2, j / 2));
    }
    for (let j = 0; j < 2; j += 1) for (let i = 0; i < 2; i += 1) { const a = at + j * 3 + i; I.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  }
  return out;
};
/** 밑이 터져 열린 상자. 뚜껑 네 장이 벌어짐. 아가리가 아래 (0) */
const husk = ([w, h, d], cx, cy, bare) => {
  const P = [], U = [], I = [];
  const quad = (a, b, c, e, cell) => { const at = P.length / 3; P.push(...a, ...b, ...c, ...e); U.push(...uvAt(cx, cy, cell, 0, 0), ...uvAt(cx, cy, cell, 1, 0), ...uvAt(cx, cy, cell, 0, 1), ...uvAt(cx, cy, cell, 1, 1)); I.push(at, at + 1, at + 2, at + 1, at + 3, at + 2); };
  const [X, Z] = [w / 2, d / 2], f = d * 0.42;
  for (const z of [1, -1]) { quad([-X * z, 0, Z * z], [X * z, 0, Z * z], [-X * z, h, Z * z], [X * z, h, Z * z], bare ? IN : FR); quad([-X * z * 1.1, -f * 0.45, (Z + f * 0.86) * z], [X * z * 1.1, -f * 0.3, (Z + f * 0.86) * z], [-X * z, 0, Z * z], [X * z, 0, Z * z], IN); }
  for (const x of [1, -1]) { quad([X * x, 0, Z * x], [X * x, 0, -Z * x], [X * x, h, Z * x], [X * x, h, -Z * x], bare ? IN : SD); quad([(X + f * 0.9) * x, -f * 0.2, Z * x * 1.1], [(X + f * 0.9) * x, -f * 0.5, -Z * x * 1.1], [X * x, 0, Z * x], [X * x, 0, -Z * x], IN); }
  quad([-X, h, Z], [X, h, Z], [-X, h, -Z], [X, h, -Z], bare ? IN : TP);
  if (!bare) { const [x, y, z] = [X * 0.975, h * 0.98, Z * 0.975]; for (const k of [1, -1]) { quad([-x, 0, z * k], [x, 0, z * k], [-x, y, z * k], [x, y, z * k], IN); quad([x * k, 0, -z], [x * k, 0, z], [x * k, y, -z], [x * k, y, z], IN); } quad([-x, y, z], [x, y, z], [-x, y, -z], [x, y, -z], IN); } // 안쪽은 맨 골판지
  return shape(P, U, I);
};

// ------------------------------------------------------------ 트럭
/** 여러 도형을 그림 한 장을 나눠 쓰는 한 도형으로. [도형, 자리, 돌림, 그림 칸] */
const weld = (list, n = 256) => {
  const P = [], U = [], I = [], v = new T.Vector3(), o = new T.Group();
  for (const [g, p, r, [x, y, w, h]] of list) {
    const at = P.length / 3, A = g.attributes; o.position.set(...p); o.rotation.set(...(r || [0, 0, 0])); o.updateMatrix();
    for (let i = 0; i < A.position.count; i += 1) { v.fromBufferAttribute(A.position, i).applyMatrix4(o.matrix); P.push(v.x, v.y, v.z); U.push((x + 0.5 + A.uv.getX(i) * (w - 1)) / n, 1 - (y + 0.5 + (1 - A.uv.getY(i)) * (h - 1)) / n); }
    for (const i of g.index.array) I.push(at + i);
  }
  return shape(P, U, I);
};
const CELL = { gate: [0, 0, 128, 44], side: [128, 0, 128, 30], deck: [0, 44, 72, 84], wall: [72, 44, 56, 30], cab: [0, 128, 256, 72], roof: [128, 32, 72, 64], sign: [200, 32, 56, 44], hub: [72, 76, 40, 40], tyre: [112, 76, 14, 20], steel: [112, 98, 14, 14], lamp: [200, 78, 26, 12], plate: [128, 98, 60, 24], band: [128, 122, 128, 6], dark: [230, 78, 20, 12], flap: [192, 98, 30, 22] };
const truckArt = (c) => paint(256, 256, (g) => {
  const col = BTN[c], dk = mix(col, '#2b2036', 0.34), lt = mix(col, '#ffffff', 0.34), r = rng(31 + c);
  const at = (k, fn) => { const [x, y, w, h] = CELL[k]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(w, h); g.restore(); };
  const coat = (w, h, dirt = 0.5) => { g.fillStyle = fade(g, h, [[0, lt], [0.18, col], [0.7, col], [1, dk]]); g.fillRect(0, 0, w, h); for (let i = 0; i < 22; i += 1) { g.globalAlpha = 0.3 * dirt; g.fillStyle = i % 3 ? '#8a7468' : '#fff'; g.fillRect(r() * w, h * (0.4 + r() * 0.6), 1 + r() * 5, 0.7); } g.globalAlpha = 1; };
  const nick = (x, y) => { g.fillStyle = '#8c5a48'; g.beginPath(); g.ellipse(x, y, 1.6, 1, r() * 3, 0, 7); g.fill(); g.fillStyle = '#d8c8bc'; g.fillRect(x - 1, y - 0.8, 1.6, 0.6); }; // 칠이 벗겨진 자리
  at('gate', (w, h) => { coat(w, h); g.fillStyle = dk; for (const x of [4, 40, 86, 122]) g.fillRect(x, 5, 2, h - 12); g.fillStyle = lt; for (const x of [6, 42, 88, 124]) g.fillRect(x, 5, 1, h - 12); g.fillStyle = dk; g.fillRect(0, 2.4, w, 1.4); mark(g, c, 64, 21, 15, '#fff'); say(g, ['오늘도', '양보', '천천히'][c], 23, 20, 11, '#fff'); say(g, ['무사히', '감사', '갑니다'][c], 106, 20, 11, '#fff'); for (let i = 0; i < w; i += 16) { g.fillStyle = '#e8434a'; g.fillRect(i, h - 6, 8, 6); g.fillStyle = '#fbf3de'; g.fillRect(i + 8, h - 6, 8, 6); } nick(34, 33); nick(96, 7); nick(118, 31); });
  at('side', (w, h) => { coat(w, h); for (let x = 0; x < w; x += 42.6) { g.fillStyle = dk; g.fillRect(x, 0, 1.6, h); g.fillStyle = lt; g.fillRect(x + 1.6, 0, 1, h); g.fillStyle = '#c9ccd4'; g.fillRect(x + 36, 9, 4, 9); g.fillStyle = '#6f7280'; g.fillRect(x + 37, 14, 2, 5); } g.fillStyle = dk; g.fillRect(0, 6, w, 1); g.fillRect(0, 20, w, 1); nick(20, 24); nick(77, 12); });
  at('wall', (w, h) => { g.fillStyle = mix(col, '#2b2036', 0.16); g.fillRect(0, 0, w, h); g.fillStyle = lt; g.fillRect(0, 0, w, 3); g.fillStyle = dk; for (let x = 6; x < w; x += 12) g.fillRect(x, 3, 1.4, h); for (let i = 0; i < 18; i += 1) { g.globalAlpha = 0.5; g.fillStyle = i % 2 ? '#d5cfd0' : '#7a5a58'; g.fillRect(r() * w, 6 + r() * h, 3 + r() * 8, 0.7); } g.globalAlpha = 1; });
  at('deck', (w, h) => { for (let x = 0; x < w; x += 9) { g.fillStyle = ['#a58a72', '#b39880', '#9b806b'][(x / 9) % 3]; g.fillRect(x, 0, 9, h); g.fillStyle = '#6f5850'; g.fillRect(x, 0, 0.9, h); } for (let i = 0; i < 40; i += 1) { g.globalAlpha = 0.45; g.fillStyle = i % 2 ? '#d9c6ae' : '#7d6558'; g.fillRect(r() * w, r() * h, 0.8, 3 + r() * 9); } g.globalAlpha = 1; });
  at('cab', (w, h) => { coat(w, h, 0.3); // 한 바퀴. 가운데가 뒤 유리창, 양옆이 문
    const glass = (x, y, a, b) => { g.fillStyle = '#2b3448'; g.beginPath(); g.roundRect(x - 2, y - 2, a + 4, b + 4, 4); g.fill(); g.fillStyle = fade(g, h, [[0, '#cfeaf6'], [0.5, '#7fb1cc'], [1, '#4d7694']]); g.beginPath(); g.roundRect(x, y, a, b, 3); g.fill(); g.globalAlpha = 0.5; g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x + a * 0.2, y); g.lineTo(x + a * 0.42, y); g.lineTo(x + a * 0.2, y + b); g.lineTo(x, y + b); g.lineTo(x, y + b * 0.8); g.fill(); g.globalAlpha = 1; };
    glass(105, 13, 46, 22); g.fillStyle = '#4b4358'; for (const x of [111, 133]) { g.beginPath(); g.roundRect(x, 22, 12, 13, 3); g.fill(); } g.fillStyle = dk; g.fillRect(96, 44, 64, 1.4); g.fillRect(96, 58, 64, 1.4);
    for (const x of [38, 170]) { glass(x, 13, 40, 22); g.strokeStyle = dk; g.lineWidth = 1.2; g.strokeRect(x - 5, 7, 52, 58); g.fillStyle = '#2b3448'; g.fillRect(x + 4, 42, 9, 3); } });
  at('roof', (w, h) => { g.fillStyle = mix(col, '#ffffff', 0.12); g.fillRect(0, 0, w, h); g.fillStyle = dk; g.globalAlpha = 0.5; for (const x of [14, 28, 42, 56]) g.fillRect(x, 8, 1.6, h - 16); g.fillStyle = '#fff'; for (const x of [12, 26, 40, 54]) g.fillRect(x, 8, 1.6, h - 16); g.globalAlpha = 0.4; for (let i = 0; i < 18; i += 1) g.fillRect(r() * w, r() * h, 1 + r() * 4, 0.8); g.globalAlpha = 1; nick(50, 40); });
  at('sign', (w, h) => { g.fillStyle = '#fffaf0'; g.fillRect(0, 0, w, h); g.strokeStyle = '#4b4358'; g.lineWidth = 3; g.strokeRect(0.5, 0.5, w - 1, h - 1); mark(g, c, w / 2, h / 2 + 0.6, 16.5, col, 1.62); g.globalAlpha = 0.3; g.fillStyle = '#9a8a80'; g.fillRect(4, h - 6, 14, 1); g.fillRect(40, 5, 9, 1); g.globalAlpha = 1; });
  at('hub', (w, h) => { g.fillStyle = '#35323f'; g.fillRect(0, 0, w, h); for (const [q, k] of [['#4b4756', 18], ['#2a2733', 13], ['#c4c6d0', 12], ['#8f92a2', 9], ['#d8dae2', 4]]) { g.fillStyle = q; g.beginPath(); g.arc(20, 20, k, 0, 7); g.fill(); } g.fillStyle = '#55566a'; for (let i = 0; i < 6; i += 1) { g.beginPath(); g.arc(20 + Math.cos(i * 1.047) * 7, 20 + Math.sin(i * 1.047) * 7, 1.3, 0, 7); g.fill(); } });
  at('tyre', (w, h) => { g.fillStyle = '#3a3643'; g.fillRect(0, 0, w, h); g.fillStyle = '#25222d'; for (let y = 0; y < h; y += 4) { g.fillRect(0, y, 5, 2); g.fillRect(9, y + 2, 5, 2); } });
  at('steel', (w, h) => { g.fillStyle = fade(g, h, [[0, '#8d8f9d'], [1, '#5a5a6a']]); g.fillRect(0, 0, w, h); });
  at('lamp', (w, h) => { g.fillStyle = '#4b4358'; g.fillRect(0, 0, w, h); for (const [x, q] of [[1, '#ff5a50'], [9.4, '#ffb03a'], [17.8, '#fbf7ea']]) { g.fillStyle = q; g.fillRect(x, 1.4, 7.2, h - 2.8); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(x + 1, 2.4, 2, 3); } });
  at('plate', (w, h) => { g.fillStyle = '#f0c43c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2b2036'; g.lineWidth = 1.4; g.strokeRect(1.5, 1.5, w - 3, h - 3); say(g, ['82바 1004', '07배 8282', '24아 3651'][c], w / 2, h / 2 + 1, 12, '#2b2036'); });
  at('band', (w, h) => { for (let i = 0; i < w; i += 16) { g.fillStyle = '#e8434a'; g.fillRect(i, 0, 8, h); g.fillStyle = '#fbf3de'; g.fillRect(i + 8, 0, 8, h); } });
  at('dark', (w, h) => { g.fillStyle = '#3d3948'; g.fillRect(0, 0, w, h); });
  at('flap', (w, h) => { g.fillStyle = '#35323f'; g.fillRect(0, 0, w, h); say(g, '안전', w / 2, h / 2, 10, '#f3ead8'); });
}, 2);
const BED = { y: 0.72, w: 1.76, d: 2.16, h: 0.34 };
const truckGeo = () => {
  const { y, w, d, h } = BED, B = (a, b, c) => new T.BoxGeometry(a, b, c), K = CELL, list = [];
  const put = (g, p, r, k) => list.push([g, p, r, K[k]]);
  put(B(w, 0.06, d), [0, y - 0.03, -d / 2], 0, 'steel'); const deck = new T.PlaneGeometry(w, d); put(deck, [0, y + 0.004, -d / 2], [-Math.PI / 2, 0, 0], 'deck');
  for (const s of [-1, 1]) {
    put(B(0.05, h, d), [s * (w / 2 + 0.02), y + h / 2 - 0.02, -d / 2], 0, 'side'); put(new T.PlaneGeometry(d, h - 0.04), [s * (w / 2 - 0.01), y + h / 2, -d / 2], [0, -s * Math.PI / 2, 0], 'wall'); put(B(0.07, 0.03, d + 0.02), [s * (w / 2 + 0.02), y + h - 0.01, -d / 2], 0, 'steel');
    const wheel = loft([[0.11, 0.3, 0.3], [-0.11, 0.3, 0.3]], 14); for (const z of [-0.62, -2.85]) { put(wheel, [s * 0.72, 0.3, z], [0, 0, Math.PI / 2], 'tyre'); put(new T.CircleGeometry(0.3, 14), [s * 0.835, 0.3, z], [0, s * Math.PI / 2, 0], 'hub'); }
    put(B(0.3, 0.26, 0.02), [s * 0.7, 0.36, -0.24], 0, 'flap'); put(B(0.27, 0.12, 0.05), [s * 0.74, 0.55, 0.0], 0, 'lamp');
    put(B(0.05, 0.86, 0.05), [s * (w / 2 - 0.04), y + 0.43, -d - 0.03], 0, 'steel'); // 짐칸 앞 기둥
    put(B(0.05, 0.24, 0.13), [s * 1.0, 1.42, -3.55], 0, 'dark'); put(B(0.18, 0.03, 0.03), [s * 0.9, 1.5, -3.55], 0, 'steel'); // 옆거울
  }
  for (const q of [0.3, 0.58, 0.84]) put(B(w, 0.045, 0.04), [0, y + q, -d - 0.03], 0, 'steel');
  put(B(1.4, 0.44, 0.045), [0, y - 0.26, 0.05], [0.1, 0, 0], 'gate'); // 뒤로 젖힌 짐칸 문
  put(B(w, 0.07, 0.07), [0, 0.2, -0.04], 0, 'band'); put(B(0.46, 0.18, 0.02), [0, 0.13, 0.01], 0, 'plate'); put(B(0.5, 0.3, 3.4), [0, 0.46, -1.75], 0, 'dark');
  const cab = stack([[1.74, 0.01, 0.01], [1.74, 0.72, 0.5], [1.7, 0.8, 0.58], [1.2, 0.86, 0.66], [0.75, 0.87, 0.68], [0.34, 0.86, 0.68]], 20, 6); { const A = cab.attributes; for (let i = 0; i < A.uv.count; i += 1) A.uv.setY(i, (A.position.getY(i) - 0.34) / 1.4); }
  put(cab, [0, 0, -3.0], 0, 'cab'); const top = new T.PlaneGeometry(1.36, 0.94); put(top, [0, 1.748, -3.0], [-Math.PI / 2, 0, 0], 'roof');
  put(B(0.84, 0.4, 0.09), [0, 1.99, -2.72], [-0.12, 0, 0], 'sign'); for (const s of [-1, 1]) put(B(0.04, 0.16, 0.04), [s * 0.3, 1.78, -2.74], 0, 'steel');
  return weld(list);
};

// ------------------------------------------------------------ 줄
const BELT = 0.28;
/** 앞에서 오른쪽으로 나갔다가 뒤로 도는 길. 자리는 길이로 */
const ROAD = (() => {
  const B = [[0.3, 2.3], [1.75, 2.42], [2.3, 1.9], [2.36, -0.75]], pts = [];
  let len = 0;
  for (let i = 0; i <= 80; i += 1) { const t = i / 80, u = 1 - t, [x, z] = [0, 1].map((k) => u ** 3 * B[0][k] + 3 * u * u * t * B[1][k] + 3 * u * t * t * B[2][k] + t ** 3 * B[3][k]); if (i) len += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]); pts.push([x, z, len]); }
  return pts;
})();
const LONG = ROAD.at(-1)[2];
/** 길을 따라 k 만큼 간 곳. [x, z, 도는 각] */
const along = (k) => {
  let i = 1; while (i < 80 && ROAD[i][2] < k) i += 1;
  const [a, b] = [ROAD[i - 1], ROAD[i]], q = (k - a[2]) / (b[2] - a[2]);
  return [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, -Math.atan2(b[1] - a[1], b[0] - a[0])];
};
const beltGeo = () => { // 늘었다 줄었다 하는 굴림대. 굴림대와 엑스자 다리
  const list = [], roll = loft([[0.32, 0.036, 0.036], [-0.32, 0.036, 0.036]], 7), P = [], U = [], I = [];
  for (let k = 0.02; k < LONG; k += 0.125) { const [x, z, r] = along(k); list.push([roll, [x, BELT - 0.036, z], [Math.PI / 2, 0, r], [0, 0, 32, 32]]); }
  for (const s of [-1, 1]) for (let i = 0; i <= 34; i += 1) { // 다리는 바깥쪽만 그리고 안쪽은 가로대만
    const k = (i / 34) * LONG, [x, z, r] = along(k), n = P.length / 3; for (const y of [1, 0]) { P.push(x + Math.sin(r) * 0.35 * s, y ? BELT + 0.03 : s > 0 ? 0 : BELT - 0.03, z + Math.cos(r) * 0.35 * s); U.push(k * 1.2, y ? 0.99 : s > 0 ? 0 : 0.84); } if (i < 34) I.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
  return [weld(list, 32), shape(P, U, I)];
};

class Parcel {
  constructor() {
    const s = this.s = new T.Scene(); this.bg = s.background = sky();
    const town = street(); town.position.set(8.4, 0.11, -8.6); s.add(town); lights(s, 5.6);
    const tar = pix(64, 64, (g, d) => { const r = rng(3); d(0, 0, '#8b8c9c', 64, 64); for (let i = 0; i < 160; i += 1) d(Math.floor(r() * 64), Math.floor(r() * 64), i % 2 ? '#808192' : '#9798a7', 1 + (i % 2), 1); }); tar.repeat.set(9, 5); const fl = mesh(new T.PlaneGeometry(30, 15), mat(tar), [0, 0.003, 3.2]); fl.rotation.x = -Math.PI / 2; s.add(fl);
    const yard = mesh(new T.PlaneGeometry(80, 24), mat(pix(4, 4, (g, d) => d(0, 0, '#cfd3cf', 4, 4))), [0, 0.09, -22.4]); yard.rotation.x = -Math.PI / 2; s.add(yard); const walk = yard.clone(); walk.position.set(-46.5, 0.1, -20); s.add(walk); // 집 뒤와 옆의 빈 땅
    const sign = (w, h, x, z, rz, fn) => { const m = mesh(new T.PlaneGeometry(w, h), mat(paint(96, 64, fn, 2), { transparent: true, depthWrite: false }), [x, 0.008, z]); m.castShadow = false; m.rotation.set(-Math.PI / 2, 0, rz); s.add(m); }; // 길바닥
    sign(2.0, 1.1, -2.0, 0.04, 0, (g, w, h) => { g.globalAlpha = 0.5; say(g, '하차', w / 2, h / 2, 46, '#f1ecdc'); g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1; for (let i = 0; i < 150; i += 1) g.fillRect(hash(i) * w, hash(i + 200) * h, 1 + hash(i + 9) * 5, 0.7 + hash(i + 5)); }); // 닳은 페인트
    sign(0.72, 0.52, -0.98, 2.62, 0.1, (g) => { for (const [q, k] of [['#5f6072', 31], ['#7d7e90', 28], ['#6a6b7d', 25]]) { g.fillStyle = q; g.beginPath(); g.ellipse(48, 32, k * 1.5, k, 0, 0, 7); g.fill(); } g.fillStyle = '#83849a'; for (let y = 12; y < 54; y += 7) for (let x = 14; x < 84; x += 10) if (((x + (y % 2) * 5 - 48) / 36) ** 2 + ((y - 32) / 24) ** 2 < 0.8) g.fillRect(x + (y % 2) * 5, y, 6, 3); }); // 맨홀
    sign(0.9, 0.5, 1.25, 0.2, 0.3, (g) => { g.fillStyle = '#4a4860'; for (const [x, y, a, b, k] of [[46, 30, 30, 18, 0.2], [40, 34, 18, 11, 0.24], [74, 44, 8, 5, 0.25]]) { g.globalAlpha = k; g.beginPath(); g.ellipse(x, y, a, b, 0.2, 0, 7); g.fill(); } }); // 기름 얼룩
    const plank = [0, 0, 32, 32], bar = [];
    for (let i = 0; i < 6; i += 1) bar.push([new T.BoxGeometry(0.21, 0.028, 0.86), [(i - 2.5) * 0.25, DECK - 0.014, PZ], 0, plank]); for (const z of [-0.36, 0, 0.36]) bar.push([new T.BoxGeometry(1.46, DECK - 0.028, 0.09), [0, DECK / 2 - 0.014, PZ + z], 0, plank]);
    s.add(mesh(weld(bar, 32), mat(paint(32, 32, (g) => { g.fillStyle = '#c9a274'; g.fillRect(0, 0, 32, 32); for (let i = 0; i < 16; i += 1) { g.fillStyle = i % 2 ? '#a9825a' : '#dbb98c'; g.globalAlpha = 0.6; g.fillRect(hash(i) * 32, hash(i + 9) * 20, 0.8, 6 + hash(i + 4) * 12); } g.globalAlpha = 1; g.fillStyle = '#6f5648'; for (const y of [4, 16, 28]) { g.fillRect(9, y, 1.6, 1.6); g.fillRect(22, y, 1.6, 1.6); } }))));
    const cup = mesh(loft([[0.17, 0.075, 0.075], [0, 0.052, 0.052]], 12), mat(paint(32, 16, (g, w, h) => { g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#c98a4a'; g.fillRect(0, 8, w, 3); g.fillStyle = '#e8d9bc'; g.fillRect(0, 0, w, 1.6); })), [-1.02, 0, 1.98]); s.add(cup); // 먹다 둔 커피
    const tea = mesh(new T.CircleGeometry(0.066, 12), mat(pix(2, 2, (g, d) => d(0, 0, '#8a5a3c', 2, 2))), [-1.02, 0.14, 1.98]); tea.rotation.x = -Math.PI / 2; s.add(tea);
    // 상자
    const bm = this.bm = mat(boxArt());
    this.geo = BTN.map((_, c) => DIM.map((q, v) => shape(...carton(q, v * 128, c * 128))));
    const crate = () => { const m = mesh(this.geo[0][0], bm); m.visible = false; s.add(m); return m; };
    this.held = crate(); this.line = Array.from({ length: 8 }, crate); this.fly = Array.from({ length: 6 }, crate);
    // 트럭과 짐칸에 쌓이는 상자
    const tg = truckGeo();
    this.slot = BTN.map((_, c) => { const tall = Array(9).fill(BED.y + 0.01); return Array.from({ length: 36 }, (_, n) => { const k = n % 9, row = Math.floor(k / 3), h = DIM[kind(c, n)][1] * PUT, y = tall[k] + h / 2; tall[k] += h; return [((k % 3) - 1) * 0.565 + (hash(n + c * 40) - 0.5) * 0.05, y, -1.75 + row * 0.68 + (hash(n * 3 + c) - 0.5) * 0.08, (hash(n * 7 + c) - 0.5) * 0.34]; }); });
    this.trucks = BTN.map((_, c) => {
      const g = new T.Group(); g.position.set(TX[c], 0, TZ); s.add(g); g.add(mesh(tg, mat(truckArt(c))));
      const out = [[], [], []]; this.slot[c].forEach(([x, y, z, r], n) => { const v = kind(c, n); carton(DIM[v], v * 128, c * 128, out, [PUT, x, y, z, r]); });
      const pile = mesh(shape(...out), bm); g.add(pile); return { g, pile };
    });
    // 줄
    const [rolls, legs] = beltGeo(); this.roll = paint(32, 32, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#eef0f6'], [0.35, '#c3c7d4'], [0.7, '#8d92a6'], [1, '#d9dce6']]); g.fillRect(0, 0, w, h); g.fillStyle = '#6d7084'; g.fillRect(0, 0, 2, h); g.fillRect(30, 0, 2, h); }, 2);
    s.add(mesh(rolls, mat(this.roll))); s.add(mesh(legs, mat(paint(48, 24, (g, w, h) => { g.strokeStyle = '#5a6a8c'; g.lineWidth = 4; for (const o of [0, 24]) { g.beginPath(); g.moveTo(o, 4); g.lineTo(o + 24, h); g.moveTo(o + 24, 4); g.lineTo(o, h); g.stroke(); } g.fillStyle = '#7d8fb4'; g.fillRect(0, 0, w, 4.4); g.fillStyle = '#e6eaf4'; for (const o of [12, 36]) { g.beginPath(); g.arc(o, 14, 1.7, 0, 7); g.fill(); } }, 2), { alphaTest: 0.5 })));
    // 터졌을 때: 빈 상자, 쏟아지는 것 (귤, 고무 오리, 휴지), 찢어진 조각, 다시 감은 테이프
    this.husk = BTN.map((_, c) => { const m = mesh(husk([1.02, 0.66, 0.84], 0, c * 128), bm); m.visible = false; return m; });
    const nub = (list) => weld(list, 32), dots = (fn) => mat(paint(32, 32, fn));
    const goods = [
      [nub([[ball(0.12, 0, 10), [0, 0, 0], 0, [0, 0, 32, 24]], [stack([[0.03, 0.05, 0.03], [0, 0.02, 0.02]], 6), [0.02, 0.11, 0], [0, 0, -0.4], [0, 26, 8, 6]]]), dots((g) => { g.fillStyle = fade(g, 24, [[0, '#ffb547'], [0.5, '#f58f22'], [1, '#d06a16']]); g.fillRect(0, 0, 32, 25); g.fillStyle = '#d97a1c'; for (let i = 0; i < 26; i += 1) g.fillRect(hash(i) * 32, hash(i + 50) * 23, 0.8, 0.8); g.fillStyle = '#5b9a48'; g.fillRect(0, 25, 9, 7); })],
      [nub([[ball(0.12, 0, 10), [0, -0.02, 0], 0, [0, 0, 16, 20]], [ball(0.085, 0, 10), [0, 0.12, 0.05], 0, [16, 0, 16, 20]], [stack([[0.07, 0.05, 0.012], [0, 0.03, 0.03]], 8), [0, 0.11, 0.12], [1.5, 0, 0], [0, 22, 10, 10]], [stack([[0.1, 0.01, 0.01], [0, 0.05, 0.03]], 6), [0, 0.03, -0.1], [-0.9, 0, 0], [0, 0, 16, 20]]]), dots((g) => { g.fillStyle = fade(g, 20, [[0, '#ffe680'], [0.55, '#f7cc38'], [1, '#d69a24']]); g.fillRect(0, 0, 32, 21); g.fillStyle = '#2c2233'; for (const x of [21.6, 26.4]) { g.beginPath(); g.arc(x, 8.4, 1.1, 0, 7); g.fill(); } g.fillStyle = '#ee7a30'; g.fillRect(0, 21, 12, 11); })],
      [nub([[loft([[0.1, 0.12, 0.12], [-0.1, 0.12, 0.12]], 12), [0, 0, 0], 0, [0, 0, 32, 16]], [new T.CircleGeometry(0.12, 12), [0, 0.1, 0], [-1.57, 0, 0], [16, 16, 16, 16]], [new T.CircleGeometry(0.12, 12), [0, -0.1, 0], [1.57, 0, 0], [16, 16, 16, 16]], [new T.PlaneGeometry(0.2, 0.34), [0.1, -0.12, 0.1], [0.2, 0.6, 1.57], [0, 0, 32, 16]]]), mat(paint(32, 32, (g) => { g.fillStyle = '#fbf8f2'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#ddd5e0'; for (let i = 0; i < 32; i += 5) for (let j = 2; j < 16; j += 5) g.fillRect(i + (j % 2), j, 1.2, 1.2); for (const [q, k] of [['#efe9ee', 8], ['#cfc6d2', 6], ['#fbf8f2', 5.4], ['#a88a70', 3.4], ['#4a3a40', 2.4]]) { g.fillStyle = q; g.beginPath(); g.arc(24, 24, k, 0, 7); g.fill(); } }))],
    ];
    this.goods = goods.map(([g, m]) => Array.from({ length: 9 }, () => { const o = mesh(g, m); o.visible = false; s.add(o); return o; }));
    const scrap = [0, 1, 2].map((c) => { const [P, U] = [[-0.13, -0.08, 0, 0.12, -0.1, 0.02, 0.15, 0.09, 0, -0.1, 0.11, 0.03], []]; for (const [a, b] of [[0, 0.1], [0.4, 0], [0.5, 0.5], [0.1, 0.6]]) U.push(...uvAt(0, c * 128, FR, a, b)); return shape(P, U, [0, 1, 2, 0, 2, 3]); });
    this.scrap = Array.from({ length: 9 }, () => { const o = mesh(scrap[0], bm); o.visible = false; s.add(o); return o; }); this.scraps = scrap;
    this.patch = DIM.map(([w, h, d]) => { const m = new T.Mesh(new T.PlaneGeometry(w * 0.98, h * 0.98), this.pm ??= mat(paint(80, 64, (g) => { for (const [x, y, a, l] of [[40, 32, 0.5, 92], [40, 30, -0.56, 92], [16, 14, -0.2, 30]]) { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = '#d9bf8c'; g.fillRect(-l / 2, -4.6, l, 9.2); g.fillStyle = '#f0deb4'; g.fillRect(-l / 2, -3.2, l, 1.6); g.fillStyle = '#b8975f'; g.fillRect(-l / 2, 3.4, l, 1.2); g.restore(); } }), { alphaTest: 0.5 })); m.position.z = d / 2 + 0.024; m.visible = false; this.held.add(m); return m; });
    const puff = new T.SpriteMaterial({ map: paint(32, 32, (g) => { for (const [c, o, k] of [['#c9b49a', 0, 1], ['#efe3cd', -1, 0.86], ['#fffaf0', -2.6, 0.55]]) { g.fillStyle = c; for (const [x, y, q] of [[10, 19, 7.6], [21, 20, 7], [17, 11, 7.4], [24, 13, 5], [8, 12, 4.6]]) { g.beginPath(); g.arc(x + o * 0.5, y + o, q * k, 0, 7); g.fill(); } } }), transparent: true, opacity: 0.82, depthWrite: false });
    this.puffs = Array.from({ length: 18 }, () => { const p = new T.Sprite(puff); p.visible = false; s.add(p); return p; });
    this.cat();
    this.folk = new Folk(s, { scale: S, init: (p) => { // 목장갑
      this.knit ??= skinOf(paint(32, 32, (g, w, h) => { g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8d1c4'; for (let y = 1; y < 12; y += 2.4) g.fillRect(0, y, w, 0.8); g.fillStyle = '#d9574e'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, 17); for (let x = 0; x <= w; x += 4) g.lineTo(x, 16 + (x % 8 ? 1.8 : 0)); g.lineTo(w, h); g.fill(); g.fillStyle = '#e8e0d0'; g.fillRect(0, 0, w, 2.4); }));
      this.glove ??= stack([[0.05, 0.088, 0.088], [0.0, 0.094, 0.094], [-0.06, 0.1, 0.1], [-0.12, 0.076, 0.076], [-0.15, 0.004, 0.004]], 10); for (const a of p.arms) a.b.add(new T.Mesh(this.glove, this.knit));
      const v = new T.Vector3(), o = p.head; p.g.updateMatrixWorld(true); const inv = o.matrixWorld.clone().invert(); let low = 0.94; // 빈 상자를 씌울 높이. 머리가 상자 옆으로 삐져나오지 않는 데까지
      o.traverse((x) => { const A = x.geometry?.attributes.position; if (A) for (let i = 0; i < A.count; i += 1) { v.fromBufferAttribute(A, i).applyMatrix4(x.matrixWorld).applyMatrix4(inv); if (v.y > low && (v.z > 0.4 || (Math.abs(v.x) > 0.5 && Math.abs(v.z) > 0.16))) low = v.y; } });
      p.brim = Math.min(1.34, Math.max(low, p.top - p.base - 1.02)); } });
    this.rank = new WeakMap();
    this.cam = new T.PerspectiveCamera(27, 4 / 3, 0.1, 80);
  }
  /** 빈 상자에 들어앉은 길고양이. 구경꾼 */
  cat() {
    const g = this.catBox = new T.Group(); g.position.set(-1.72, 0, 1.72); g.rotation.y = 0.42; this.s.add(g);
    const bx = mesh(husk([0.72, 0.4, 0.56], 0, 0, true), this.bm); bx.rotation.x = Math.PI; bx.position.y = 0.42; g.add(bx);
    const h = this.catHead = new T.Group(); g.add(h); const fur = '#b8b0b4', dk = '#7f7682';
    const art = (wide) => skinOf(paint(64, 48, (q, w, H) => { q.fillStyle = fur; q.fillRect(0, 0, w, H); q.fillStyle = dk; for (const x of [-7, 0, 7]) q.fillRect(32 + x - 1.2, 3, 2.4, 11 - Math.abs(x) * 0.5); q.fillStyle = '#f3ece6'; q.beginPath(); q.ellipse(32, 33, 8, 7, 0, 0, 7); q.fill(); q.fillStyle = '#2c2233'; for (const s of [-1, 1]) { q.beginPath(); if (wide) q.arc(32 + s * 9, 24, 4.4, 0, 7); else q.ellipse(32 + s * 9, 25, 3.6, 2.2, 0, 0, 7); q.fill(); } q.fillStyle = '#fff'; if (wide) for (const s of [-1, 1]) q.fillRect(32 + s * 9 - 2.4, 21, 2.2, 2.2); q.fillStyle = '#d98a90'; q.fillRect(30.8, 28.4, 2.4, 1.6); q.strokeStyle = '#6a5a66'; q.lineWidth = 1; q.beginPath(); q.moveTo(29, 32.6); q.lineTo(32, 31); q.lineTo(35, 32.6); q.stroke(); }));
    this.catFace = [art(false), art(true)];
    this.catSkull = new T.Mesh(stack([[0.19, 0.01, 0.01], [0.18, 0.12, 0.1], [0.12, 0.21, 0.17], [0.0, 0.25, 0.2], [-0.12, 0.2, 0.17], [-0.17, 0.08, 0.08]], 18, 2.5), this.catFace[0]); this.catSkull.castShadow = true; h.add(this.catSkull);
    { const A = this.catSkull.geometry.attributes; for (let i = 0; i < A.uv.count; i += 1) A.uv.setXY(i, 0.5 + A.position.getX(i) / 0.62, A.position.getZ(i) > -0.02 ? 0.5 + A.position.getY(i) / 0.42 : 0.92); }
    const ear = skinOf(plain(dk)), body = skinOf(plain(fur)); this.ears = [-1, 1].map((s) => { const e = new T.Mesh(stack([[0.17, 0.004, 0.004], [0, 0.085, 0.04]], 6), ear); e.position.set(s * 0.14, 0.13, 0); e.rotation.z = -s * 0.25; h.add(e); return e; });
    const bd = new T.Mesh(stack([[0.36, 0.1, 0.1], [0.1, 0.24, 0.2], [0, 0.24, 0.2]], 12), body); bd.position.set(0, 0.03, -0.02); g.add(bd);
  }
  ranks(seq) { // 몇 번째 상자가 그 색으로는 몇 번째인지
    let r = this.rank.get(seq);
    if (!r) { const n = [0, 0, 0]; r = seq.map((c) => (n[c] += 1) - 1); this.rank.set(seq, r); }
    return r;
  }
  set(t, st, d, who, mem) {
    const seq = d.seq, L = seq.length, rk = this.ranks(seq), col = (n) => seq[n % L], rank = (n) => rk[n % L];
    const cube = (m, n) => { const c = col(n); m.geometry = this.geo[c][kind(c, rank(n))]; m.visible = true; return c; };
    // 최근에 던진 것들
    if (mem.t === undefined || t < mem.t || t - mem.t > 0.3 || st.i < mem.i) { mem.fl = st.i > 0 ? [[st.i - 1, st.at]] : []; mem.bang = null; } else for (let n = mem.i; n < st.i; n += 1) mem.fl.push([n, st.at - (st.i - 1 - n) * 0.09]);
    mem.t = t; mem.i = st.i; mem.fl = mem.fl.filter(([, at]) => t - at < FLY + SIT).slice(-this.fly.length);
    const cur = col(st.i), bad = st.stun > 0 && st.key !== cur && st.keyAt > st.at, hurt = bad ? t - st.keyAt : 9; // 마지막 누름이 틀렸는지
    if (bad) mem.bang = [st.keyAt, cur, st.to];
    const since = st.i > 0 ? t - st.at : 9, kick = Math.max(0, 1 - since / 0.17), stuck = t < st.stun;
    // 짐칸
    const full = [0, 0, 0]; for (let n = 0; n < st.i; n += 1) full[col(n)] += 1;
    const bump = [0, 0, 0];
    for (const [n, at] of mem.fl) { const c = col(n), x = t - at - FLY; full[c] -= 1; if (x > 0) bump[c] = Math.max(bump[c], Math.exp(-x * 9)); }
    this.trucks.forEach(({ g, pile }, c) => {
      const wrong = bad && st.to === c && hurt < 0.5 ? Math.exp(-hurt * 6) : 0;
      g.position.set(TX[c] + Math.sin(t * 70) * 0.02 * wrong, -0.1 * bump[c] * Math.cos((1 - bump[c]) * 9) + Math.sin(t * 34 + c) * 0.004, TZ); g.rotation.x = 0.02 * bump[c];
      pile.visible = full[c] > 0; pile.geometry.setDrawRange(0, Math.min(36, full[c]) * 144);
    });
    // 날아가는 상자
    this.puffs.forEach((p) => { p.visible = false; });
    this.fly.forEach((m, k) => {
      m.visible = false; const f = mem.fl[k]; if (!f) return;
      const [n, at] = f, c = cube(m, n), [x1, y1, z1, r1] = this.slot[c][Math.min(35, rank(n))], q = t - at, u = Math.min(1, q / FLY), a = q - FLY, dir = c - 1;
      const x0 = dir * 0.34, y0 = 2.3, z0 = PZ + 0.2, sc = 0.94 + (PUT - 0.94) * soft(u * 1.1);
      m.position.set(x0 + (TX[c] + x1 - x0) * (u + Math.sin(u * Math.PI) * 0.12), y0 + (y1 - y0) * u * u + Math.sin(u * Math.PI) * (0.5 - Math.abs(dir) * 0.1) + this.trucks[c].g.position.y * (u === 1), z0 + (TZ + z1 - z0) * u);
      m.rotation.set(-Math.PI * 2 * u * (n % 2 ? 1 : 2) - 0.4 * (1 - u), r1 * u, -dir * 0.5 * Math.sin(u * Math.PI)); const sq = a > 0 ? Math.exp(-a * 16) : 0; m.scale.set(sc * (1 + sq * 0.2), sc * (1 - sq * 0.35), sc * (1 + sq * 0.2)); m.position.y -= sq * 0.05;
      if (a > 0) for (let j = 0; j < 3; j += 1) { const p = this.puffs[k * 3 + j], w = a / SIT; p.visible = w < 1; p.position.set(m.position.x + (j - 1) * (0.26 + w * 0.3), y1 - 0.06 + w * 0.22 + (j === 1) * 0.1, TZ + z1 + 0.3); p.scale.setScalar(0.42 * Math.sin(Math.min(1, 0.25 + w * 0.75) * Math.PI)); }
    });
    // 줄. 한 칸씩 당겨짐
    const roll = 1 - soft(since / 0.13);
    this.line.forEach((m, k) => {
      const at = 0.66 * (k + 1 + (since < 9 ? roll : 0)) + 0.02; m.visible = false; if (at > LONG) return;
      const n = st.i + k + 1, c = cube(m, n), [x, z, r] = along(at), h = DIM[kind(c, rank(n))][1] * Q, hop = roll > 0 ? Math.sin(roll * Math.PI) * 0.05 * (k < 3) : 0;
      m.position.set(x, BELT + h / 2 + hop + (hurt < 0.25 ? Math.abs(Math.sin(hurt * 25 + k)) * 0.12 * (1 - hurt * 4) : 0), z); m.rotation.set(0, r * 0.75 + (hash(n) - 0.5) * 0.2, 0); m.scale.setScalar(Q);
    });
    this.roll.offset.y = (st.i - roll) * 0.7;
    // 사람
    this.folk.hide(); const p = this.folk.get(who), dir = st.to === undefined ? 0 : st.to - 1, wave = Math.sin(t * 5);
    p.g.position.set(0, DECK, PZ); p.sway(t);
    const reach = (x, z, k) => p.arms.forEach((a, i) => { a.a.rotation.set(x, 0, i ? z : -z); a.a.scale.y = k; a.b.scale.y = 1 / k; }); // 팔은 고무줄처럼 늘어남
    const wide = Math.asin(Math.min(0.95, (DIM[kind(cur, rank(st.i))][0] * 0.65 - 0.2) / 0.62)); // 상자 너비만큼 벌림
    const hold = (k) => reach(-1.25 - 1.75 * k, wide + (0.82 - wide) * k, 1.6 + 0.8 * k);
    const throwUp = (k, w) => { hold(k); p.g.position.y += k * 0.16; p.g.scale.set(S * (1 - 0.07 * k), S * (1 + 0.1 * k), S); p.g.rotation.z = -w * 0.2 * k; p.hips.rotation.x = -0.22 * k; p.legs.forEach((l, i) => { l.a.rotation.x = (i ? 0.6 : -0.6) * k; }); };
    p.head.rotation.set(-0.16, 0, wave * 0.025); p.hips.position.y = p.base + wave * 0.01;
    const held = this.held, back = bad ? hurt - HURT + 0.12 : 9; this.patch.forEach((m) => { m.visible = false; });
    this.husk.forEach((m) => { m.visible = false; });
    if (stuck && back < 0) { // 터졌다. 머리 위에서 밑이 빠져 뒤집어씀
      held.visible = false; const k = Math.max(0, 1 - hurt / 0.16), fall = soft(hurt / 0.11), shell = this.husk[cur];
      throwUp(k, dir); if (k < 0.4) { const f = Math.sin(t * 34) * 0.2 * Math.max(0, 1 - hurt * 2); reach(-0.3, 1.25 + f, 1.15); }
      p.g.scale.y = S * (1 - 0.16 * Math.exp(-Math.max(0, hurt - 0.1) * 14) * (hurt > 0.1)); p.head.rotation.set(-0.1, 0, Math.sin(hurt * 30) * 0.12 * Math.exp(-hurt * 6));
      p.head.add(shell); shell.visible = true; shell.position.set(0.02 - dir * 0.1 * (1 - fall), p.brim + (1 - fall) * 0.62, 0.02); shell.rotation.set(0.05 - (1 - fall) * 0.5, 0.25, 0.1 + (1 - fall) * dir * 0.4); shell.scale.setScalar(1 + 0.3 * k);
      if (hurt < 0.24) p.face('ouch', 'wail'); else p.face('flat', 'line', 'sweat');
    } else {
      const c = cube(held, st.i), v = kind(c, rank(st.i)), in0 = bad ? soft(back / 0.12) : st.i > 0 ? soft(since / 0.11) : 1, [x, z] = along(0.68);
      const big = in0 < 1 ? Q + (HOLD[2] + 0.08 - Q) * in0 : HOLD[2] + 0.08 * Math.exp(-(bad ? back - 0.12 : since - 0.11) * 14) + wave * 0.008;
      held.position.set(bad ? 0 : x * (1 - in0), HOLD[0] - (DIM[v][1] * HOLD[2]) / 2 + wave * 0.012 + (bad ? (1 - in0) * -0.3 : Math.sin(in0 * Math.PI) * 0.12), HOLD[1] + (bad ? 0 : (z - HOLD[1]) * (1 - in0))); held.rotation.set(-0.2, (1 - in0) * 0.8 * !bad, wave * 0.02); held.scale.setScalar(big); this.patch[v].visible = bad;
      if (bad && back < 0.3) { const m = this.husk[c]; p.head.add(m); m.visible = true; m.position.set(back * 1.6, p.brim + back * 3.4 - back * back * 5, -back * 4); m.rotation.set(0.05 - back * 9, 0.25, 0.1); m.scale.setScalar(1 - back); } // 쓰고 있던 상자를 털어 냄
      hold(0); if (since < 0.17) throwUp(kick ** 1.3, col(st.i - 1) - 1);
      if (since < 0.34) p.face('glad', 'grin'); else if (bad) p.face('open', 'wavy', 'sweat'); else if (since > 1.1 && since < 9) p.face('flat', 'wavy', 'sweat'); else p.face(t % 3.1 < 0.12 ? 'shut' : 'open', 'smile');
    }
    // 쏟아진 것들. 튀다가 바닥에 남고, 조금 뒤 사라짐
    const [bt, bc] = mem.bang || [-9, 0], q = t - bt, gone = 1 - soft((q - 1.5) / 0.3), on = q >= 0 && gone > 0;
    const toss = (m, n, g, floor, bounce, wide) => { // 던져진 물건의 q 초 뒤
      m.visible = on; if (!on) return;
      const a = (n + hash(n)) * 2.4, v = wide * (0.45 + hash(n * 3) * 0.75); let x = q, y = 2.35, vy = 1.2 + hash(n * 5) * 2.8, roam = 0;
      for (let j = 0; j < 4; j += 1) { const end = (vy + Math.sqrt(vy * vy + 2 * g * (y - floor))) / g; if (x < end || j === 3) { y = j === 3 ? floor : y + vy * x - (g * x * x) / 2; roam += j === 3 ? 0 : x; break; } x -= end; roam += end; vy = (g * end - vy) * bounce; y = floor; }
      m.position.set(Math.cos(a) * v * roam * 1.25, Math.max(floor, y), PZ + 0.35 + Math.sin(a) * v * roam * 0.55 + (Math.sin(a) > 0 ? 0.25 : 0)); m.rotation.set(roam * 9 * (hash(n) - 0.5), a, roam * 7 * (hash(n * 2) - 0.5)); m.scale.setScalar(gone);
    };
    this.goods.forEach((list, c) => list.forEach((m, n) => { if (c === bc) toss(m, n + 1, 15, 0.12, 0.42, 1.9); else m.visible = false; }));
    this.scrap.forEach((m, n) => { m.geometry = this.scraps[bc]; toss(m, n + 20, 8, 0.03, 0.1, 2.5); });
    // 구경하는 고양이. 날아간 쪽을 보다가 터지면 숨음
    const scare = mem.bang && q < 0.9 ? Math.min(1, q / 0.07) * (1 - soft((q - 0.6) / 0.3)) : 0, look = since < 0.7 ? col(Math.max(0, st.i - 1)) * 0.3 - 0.2 : 0.35 + Math.sin(t * 0.7) * 0.2;
    this.catHead.position.set(0, 0.5 - scare * 0.17 + Math.sin(t * 2.2) * 0.008, 0.08); this.catHead.rotation.set(-0.12 - 0.1 * (since < 0.5), look, Math.sin(t * 1.3) * 0.05); this.catSkull.material = this.catFace[scare > 0.1 || since < 0.3 ? 1 : 0]; this.ears.forEach((e, i) => { e.rotation.z = (i ? -1 : 1) * (0.25 + scare * 0.8 + (Math.sin(t * 1.9 + i * 2) > 0.96 ? 0.25 : 0)); });
    const jolt = bad && hurt < 0.3 ? (1 - hurt / 0.3) * 0.09 : 0; this.cam.position.set(Math.sin(t * 95) * jolt, 4.5 + Math.cos(t * 80) * jolt * 0.7, 8.3); this.cam.lookAt(0, 0.98 + kick * 0.02, 0);
  }
}
export const demo = { loop: 3.4, hits: [[0, 0.4], [1, 0.85], [2, 1.3], [1, 1.8], [0, 2.7]], d: { seq: [0, 1, 2, 0, 1, 1, 2, 0, 2, 1, 0, 2] } };
const PLAN = [0, 1, 2, 0, 2, 1, 0, 1, 0, 2, 0, 1, 2, 0, 1, 2, 1, 0, 2, 1];
const SHOT = [[0.3, 1.7, 4.5, 0, 1.12, 1.1, 34, 0.35], [1.5, 1.35, 5.1, 0.5, 0.42, 1.9, 34, 0.1], [-2.7, 1.5, 4.7, -0.05, 1.36, 0.3, 38, 0.3]]; // 얼굴, 상자, 던지는 순간
const TALL = [[0.25, 1.6, 4.4, 0, 0.95, 1.1, 40], [1.6, 2.3, 5.3, 0.74, 0.25, 1.9, 41], [-2.1, 1.7, 4.9, -0.32, 0.95, 0.6, 46]];
export const make = () => {
  const r = new Parcel(), d = { seq: PLAN };
  return {
    s: r.s,
    cam: r.cam,
    set(t, s, q, who, mem) { r.bg.repeat.set(0.62, 0.62); r.bg.offset.set(0.02, 0); r.set(t, s, q, who, mem); },
    shot(beat, t, who, tall) {
      const i = [0, 4, 9][beat], q = 0.1;
      r.set(t, { i, at: beat === 2 ? t - q : i ? -9 : 0, to: PLAN[Math.max(0, i - 1)], key: PLAN[Math.max(0, i - 1)], keyAt: -9, stun: 0 }, d, who, {});
      r.bg.repeat.set(tall ? 0.17 : 0.62, 0.62); r.bg.offset.set(tall ? 0.1 : 0.02, 0);
      return (tall ? TALL : SHOT)[beat];
    },
    over(t, s, d, { oops, card, pop }) {
      if (s.stun > 0 && t < s.stun - 0.08 && t >= s.keyAt) oops('터졌다', s.lost, t - s.keyAt);
      else if (s.score > 0 && s.score % 10 === 0 && t - s.at < 0.8) card(`${s.score}개!`, 66, 205, 28, { z: pop(t - s.at), rot: -0.06 });
    },
  };
};
