/** 사람 만들기. 머리는 넓적한 둥근 상자, 눈은 얼굴 아래쪽에 크게, 입은 작게, 몸은 작은 종.
 *  그림은 네 배로 그려 줄이고 점으로 보임. 빛은 받지 않고 그늘을 꼭짓점 색으로 구움 */
import { T, mix, MIP } from './kit.mjs';

export const HEAD = [0.66, 0.52, 0.56]; // 머리통 반지름 (가로, 세로, 앞뒤)
const P = 2.9; // 2 면 공, 클수록 상자
const [FW, FH] = [88, 70]; // 얼굴 그림. 머리통 정면을 그대로 덮음
const INK = '#2c2233';
const rad = (d) => (d * Math.PI) / 180;

// ------------------------------------------------------------ 그림
/** 네 배로 그려 줄인 그림. 경계가 부드럽게 섞인 낮은 해상도가 됨 */
export const paint = (w, h, fn, K = 4) => {
  const big = document.createElement('canvas');
  big.width = w * K; big.height = h * K;
  const g = big.getContext('2d');
  g.scale(K, K); g.lineCap = g.lineJoin = 'round';
  fn(g, w, h);
  let cv = big;
  for (let k = K; k > 1; k /= 2) {
    const n = document.createElement('canvas');
    n.width = cv.width / 2; n.height = cv.height / 2;
    n.getContext('2d').drawImage(cv, 0, 0, n.width, n.height);
    cv = n;
  }
  const t = new T.CanvasTexture(cv);
  t.magFilter = T.NearestFilter; t.minFilter = MIP; t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
};
export const fade = (g, h, stops) => { const q = g.createLinearGradient(0, 0, 0, h); stops.forEach(([k, c]) => q.addColorStop(k, c)); return q; };
export const plain = (col, low = 0.16) => paint(8, 32, (g, w, h) => { g.fillStyle = fade(g, h, [[0, mix(col, '#ffffff', 0.1)], [0.45, col], [1, mix(col, '#5a3f78', low)]]); g.fillRect(0, 0, w, h); });
/** 머리카락. 위는 밝고 끝은 어둡게, 큰 덩어리 결 몇 개와 손으로 그은 윤기 */
export const hairArt = (col, dark = mix(col, '#4a2f66', 0.42), spots = []) => paint(96, 48, (g, w, h) => {
  g.fillStyle = fade(g, h, [[0, mix(col, '#ffffff', 0.16)], [0.38, col], [0.72, mix(col, dark, 0.45)], [1, mix(col, dark, 0.95)]]); g.fillRect(0, 0, w, h);
  for (const [x, y, rx, ry, c] of spots) { g.fillStyle = fade(g, h, [[0, mix(c, '#ffffff', 0.1)], [0.5, c], [1, mix(c, '#3a2850', 0.25)]]); g.beginPath(); g.ellipse(x, y, rx, ry, 0.1, 0, 7); g.fill(); }
  for (let i = 0; i < 12; i += 1) { const x = i * 8 + (i % 3) * 1.6, y = 20 + ((i * 7) % 5) * 2.4; g.fillStyle = mix(col, dark, 0.6); g.globalAlpha = 0.34; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2.6, h); g.lineTo(x - 1.4, h); g.fill(); }
  g.globalAlpha = 0.75; g.strokeStyle = mix(col, '#ffffff', 0.62); g.lineWidth = 1.9;
  for (const x of [38, 86]) { g.beginPath(); g.moveTo(x - 9, 15.4); g.quadraticCurveTo(x - 5, 11.4, x, 13.2); g.quadraticCurveTo(x + 4, 14.8, x + 8, 12); g.stroke(); g.beginPath(); g.arc(x + 13, 12.6, 0.4, 0, 7); g.stroke(); }
  g.globalAlpha = 1;
});

// ------------------------------------------------------------ 얼굴
const oval = (g, x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
const line = (g, w, pts, col = INK) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(pts[0], pts[1]); if (pts.length === 6) g.quadraticCurveTo(...pts.slice(2)); else for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke(); };
const iris = (g, y0, y1, c) => { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, mix(c, INK, 0.88)); q.addColorStop(0.45, mix(c, INK, 0.62)); q.addColorStop(1, mix(c, '#ffffff', 0.12)); return q; };
/** 평소 눈. 사람마다 모양이 다름. s 는 -1 왼쪽, 1 오른쪽 (보는 쪽에서), 0,0 이 눈 가운데 */
const OPEN = {
  whirl(g) { g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); for (let a = 0; a < 15; a += 0.3) g.lineTo(Math.cos(a) * a * 0.62, Math.sin(a) * a * 0.62); g.stroke(); },
  // 세로로 크고 둥근 눈에 평평한 눈꺼풀
  big(g, s, c) { g.fillStyle = iris(g, -11, 12, c); g.beginPath(); g.roundRect(-9.2, -11, 18.4, 23.6, 8.4); g.fill(); g.fillStyle = INK; oval(g, 0, 1, 3.7, 5); g.fillStyle = mix(c, '#ffffff', 0.55); oval(g, s * 2.6, 7.6, 2.4, 1.8); g.fillStyle = '#fff'; oval(g, -2.9, -4.6, 2.7, 3.2); line(g, 3.4, [-s * 7.6, -11, s * 2.4, -13, s * 10.4, -7.4]); line(g, 2.4, [s * 10.2, -7.6, s * 12.6, -4]); },
  // 넓은 눈 위로 눈꺼풀이 반쯤 내려온 눈
  lazy(g, s, c) { g.save(); g.beginPath(); g.moveTo(-s * 20, -7.4); g.lineTo(s * 20, -1); g.lineTo(s * 20, 30); g.lineTo(-s * 20, 30); g.clip(); g.fillStyle = iris(g, -4, 11, c); oval(g, 0, 0.6, 10.6, 10.6); g.fillStyle = INK; g.globalAlpha = 0.55; oval(g, 0, 0.5, 4.6, 5.4); g.restore(); line(g, 3.3, [-s * 9.8, -5.9, s * 1.5, -5.4, s * 12.4, -1.8]); line(g, 2, [s * 12.2, -2, s * 14, 0.4]); },
  // 까만 콩
  bean(g, s, c) { g.fillStyle = iris(g, -13, 24, c); oval(g, 0, 0.4, 8.6, 11); g.fillStyle = '#fff'; oval(g, -2.6, -4.4, 2.7, 3.2); g.fillStyle = mix(c, '#ffffff', 0.4); oval(g, 1.8, 6, 2.6, 1.6); },
  // 세로 막대
  bar(g, s, c) { g.fillStyle = iris(g, -13, 13, c); g.beginPath(); g.roundRect(-3.7, -11, 7.4, 23, 2.6); g.fill(); g.fillStyle = mix(c, '#ffffff', 0.35); g.fillRect(-2.2, 7.6, 4.4, 2.2); },
  // 아래로 좁아지는 까만 눈에 두꺼운 눈꺼풀
  block(g, s, c) { g.fillStyle = iris(g, -14, 22, c); g.beginPath(); g.moveTo(-8.4, -8); g.lineTo(8.4, -8); g.lineTo(6.6, 10); g.quadraticCurveTo(0, 13.4, -6.6, 10); g.fill(); line(g, 3.4, [-s * 8.6, -9.4, s * 2, -10, s * 11.4, -5]); g.fillStyle = mix(c, '#ffffff', 0.5); oval(g, -3, 6.4, 2.3, 1.8); },
  // 졸린 줄
  nap(g, s) { line(g, 3.4, [-9.4, 2, 0, 3.4, 9.4, 2]); line(g, 2, [s * 9, 2.2, s * 12.6, 4]); line(g, 2, [s * 7.4, 3, s * 10, 6.2]); },
  // 웃는 줄
  sly(g, s) { line(g, 3.6, [-s * 9.4, 3.4, s * 0.5, -5.6, s * 10, 4.6]); line(g, 2.2, [s * 9.6, 4.4, s * 12.6, 3.2]); },
};
const lidded = (g, s, c, rx, ry, y, drop = 2.4) => { // 바깥으로 처진 눈꺼풀 아래 반만 보이는 눈
  g.save(); g.beginPath(); g.moveTo(-s * 20, y); g.lineTo(s * 20, y + drop); g.lineTo(s * 20, 30); g.lineTo(-s * 20, 30); g.clip(); g.fillStyle = iris(g, y - 2, y + ry * 1.5, c); oval(g, 0, y + 1, rx, ry); g.restore();
  line(g, 3.2, [-s * rx, y, s * (rx + 2), y + drop * 1.1]);
};
const big = (g, c, rx, ry) => { g.fillStyle = iris(g, -ry, ry, c); oval(g, 0, 0, rx, ry); g.fillStyle = '#fff'; oval(g, -rx * 0.28, -ry * 0.36, rx * 0.38, ry * 0.35); oval(g, rx * 0.34, ry * 0.42, rx * 0.18, ry * 0.16); };
const arch = (g, w, h, t = 3.8) => line(g, t, [-w, h * 0.45, 0, -h, w, h * 0.45]);
const squint = (g, s, w = 8, h = 7.4) => { line(g, 3.8, [s * w, -h, -s * w * 0.85, 0.2, s * w, h]); line(g, 3.8, [s * w, -h, -s * w * 0.85, 0.2]); line(g, 3.8, [-s * w * 0.85, 0.2, s * w, h]); };
const block = (g, y0, y1, c, w = 8.4) => { g.fillStyle = iris(g, y0 - 4, y1 + 10, c); g.beginPath(); g.moveTo(-w, y0); g.lineTo(w, y0); g.lineTo(w * 0.8, y1 - 3); g.quadraticCurveTo(0, y1 + 1, -w * 0.8, y1 - 3); g.fill(); };
const pill = (g, x, y, w, h, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, Math.min(w, h) * 0.36); g.fill(); };
/** 평소와 다른 눈 다섯: 놀람, 감음, 기쁨, 아야, 시큰둥, 진땀. 없는 것은 any 에서 */
const EYE = {
  any: {
    wide: (g, s, c) => big(g, c, 9.8, 12), shut: (g) => line(g, 3.2, [-8.6, 1.6, 0, 6.4, 8.6, 1.6]), glad: (g) => arch(g, 9, 8.4), ouch: (g, s) => squint(g, s), flat: (g, s, c) => lidded(g, s, c, 8, 8, 1),
    sweat: (g, s) => { g.fillStyle = INK; oval(g, s * 1, 1, 3.5, 4.2); line(g, 2, [-s * 6, -9.4, s * 6, -6.8]); },
  },
  lazy: { flat: (g, s, c) => lidded(g, s, c, 10.6, 8, 3, 1.4), shut: (g, s) => { line(g, 3.4, [-10, 2.6, 0, 5, 10, 2.6]); line(g, 2, [s * 10, 2.6, s * 13, 4.6]); }, glad: (g, s) => { arch(g, 10.4, 6, 3.6); line(g, 2, [s * 10.4, 2.8, s * 13.4, 1.6]); } },
  bean: { wide: (g, s, c) => { big(g, c, 8.6, 11.6); }, glad: (g) => arch(g, 7, 9.6, 4.2), shut: (g) => line(g, 3.6, [-6.4, 2, 0, 6, 6.4, 2]), sweat: (g, s, c) => { g.fillStyle = iris(g, -8, 14, c); oval(g, 0, 2, 4, 5); g.fillStyle = '#fff'; oval(g, -1.2, 0, 1.3, 1.5); line(g, 1.8, [-s * 4, -8.6, s * 6, -6]); } },
  bar: { wide: (g, s, c) => { pill(g, 0, 0, 8.6, 28, mix(c, INK, 0.72)); pill(g, -0.8, -7.6, 3.6, 7, '#ffffff'); pill(g, 1, 8, 3, 3.4, mix(c, '#ffffff', 0.4)); }, shut: (g) => pill(g, 0, 3, 13, 3.6, INK), glad: (g) => { line(g, 6, [-5.4, 6, 0, -6.4]); line(g, 6, [5.4, 6, 0, -6.4]); }, ouch: (g) => { pill(g, 0, -7, 18, 3.8, INK); pill(g, 0, 1, 5, 14, INK); }, flat: (g, s, c) => pill(g, 0, 4, 7.4, 9.6, mix(c, INK, 0.72)), sweat: (g, s, c) => pill(g, s * 1.6, 2, 4.6, 6.4, mix(c, INK, 0.8)) },
  block: { wide: (g, s, c) => { block(g, -12, 13, c, 9.2); g.fillStyle = '#fff'; g.fillRect(-6.4, -8.6, 5.6, 7); g.fillRect(2, 3.6, 3, 3.4); }, glad: (g) => { line(g, 4.2, [-8, 5, -6.8, -4, 0, -4.6]); line(g, 4.2, [8, 5, 6.8, -4, 0, -4.6]); }, ouch: (g, s) => { line(g, 4, [-s * 8, -5.4, s * 9.4, 0.4]); line(g, 3.2, [-s * 7, 4.6, s * 9, 2.2]); }, flat: (g, s, c) => { block(g, 2, 11, c, 8); line(g, 3.6, [-s * 9, 1.4, s * 10.6, 3.4]); }, shut: (g) => line(g, 3.6, [-8.6, 4, 8.6, 4]) },
  nap: { wide: (g, s, c) => { big(g, c, 11, 11); line(g, 2, [s * 9, -8, s * 12.4, -10]); }, glad: (g) => line(g, 3.6, [-9, -2.4, 0, 7, 9, -2.4]), shut: (g) => line(g, 3.2, [-9, 3, 0, 5, 9, 3]), flat: (g, s) => { line(g, 3.4, [-s * 9, 2, s * 9.6, 4.6]); line(g, 1.8, [-s * 6, -6, s * 6, -4]); } },
  sly: { wide: (g, s, c) => { g.fillStyle = iris(g, -11, 14, c); oval(g, 0, 0, 8.8, 11.4); g.fillStyle = INK; oval(g, 0, 0, 2.4, 7.4); g.fillStyle = '#fff'; oval(g, -3, -4.6, 2.6, 3); }, flat: (g, s) => { line(g, 3.4, [-s * 9, 1, s * 9, 3.4]); line(g, 2.2, [s * 9, 3.4, s * 12, 2.4]); }, glad: (g, s) => { arch(g, 10, 9.8, 4); line(g, 2.2, [s * 9.6, 4.4, s * 12.6, 3.2]); }, shut: (g, s) => line(g, 3.2, [-s * 9, 3, s, 6, s * 9.6, 2]) },
  whirl: { wide: (g) => { g.strokeStyle = INK; g.lineWidth = 2.6; for (const r of [2.2, 7, 11.6]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); } }, ouch: (g) => { line(g, 3.8, [-7, -7, 7, 7]); line(g, 3.8, [7, -7, -7, 7]); }, flat: (g) => { line(g, 3.6, [-8.6, 0, 8.6, 0]); }, sweat: (g) => { g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); for (let x = -9; x <= 9; x += 0.5) g.lineTo(x, Math.sin(x * 1.05) * 3); g.stroke(); } },
  big: { flat: (g, s, c) => lidded(g, s, c, 9.2, 10, -1.4, 3), glad: (g, s) => { arch(g, 9.4, 9.4); line(g, 2.2, [s * 9.4, 4.2, s * 12.4, 5]); }, shut: (g, s) => { line(g, 3.4, [-9, 1, 0, 6.6, 9, 1]); line(g, 2, [s * 8.6, 1.4, s * 12, 2.6]); } },
};
const RED = '#96364a';
const MOUTH = {
  w(g) { g.strokeStyle = RED; g.lineWidth = 2; g.beginPath(); g.arc(-3, 0, 3, 0.1, Math.PI - 0.2); g.stroke(); g.beginPath(); g.arc(3, 0, 3, 0.2, Math.PI - 0.1); g.stroke(); },
  v(g) { line(g, 2.1, [-4.4, -0.6, 0.6, 3, 5, -1.4], RED); },
  nya(g) { g.fillStyle = RED; g.beginPath(); g.moveTo(-4, 1); g.lineTo(4, 1); g.quadraticCurveTo(3, 7.4, 0, 7.4); g.quadraticCurveTo(-3, 7.4, -4, 1); g.fill(); g.fillStyle = '#ee8a90'; oval(g, 0, 5.6, 1.8, 1.2); MOUTH.w(g); },
  dot(g) { g.fillStyle = RED; oval(g, 0, 1.2, 1.9, 1.5); },
  line(g) { line(g, 2, [-3, 1.2, 3, 1.2], RED); },
  o(g) { g.fillStyle = RED; oval(g, 0, 2.2, 3.1, 3.7); g.fillStyle = '#e57a84'; oval(g, 0, 3.6, 1.9, 1.7); },
  grin(g) { g.fillStyle = RED; g.beginPath(); g.moveTo(-7, -1.6); g.quadraticCurveTo(0, 0.4, 7, -1.6); g.quadraticCurveTo(6, 8.2, 0, 8.2); g.quadraticCurveTo(-6, 8.2, -7, -1.6); g.fill(); g.fillStyle = '#ee8a90'; oval(g, 0, 6, 3.4, 1.9); },
  wail(g) { g.fillStyle = RED; g.beginPath(); g.moveTo(-8, 7.4); g.quadraticCurveTo(-7.4, -4, 0, -4); g.quadraticCurveTo(7.4, -4, 8, 7.4); g.quadraticCurveTo(0, 4.6, -8, 7.4); g.fill(); g.fillStyle = '#ee8a90'; oval(g, 0, 4, 4, 1.6); },
  wavy(g) { g.strokeStyle = RED; g.lineWidth = 2.4; g.beginPath(); for (let x = -12; x <= 12; x += 0.5) g.lineTo(x, 1 + Math.sin(x * 0.95) * 2.4); g.stroke(); },
  peep(g) { g.fillStyle = '#d9743e'; g.beginPath(); g.moveTo(-4.4, -1.4); g.quadraticCurveTo(0, -3.4, 4.4, -1.4); g.quadraticCurveTo(2, 3.6, 0, 3.8); g.quadraticCurveTo(-2, 3.6, -4.4, -1.4); g.fill(); line(g, 1.3, [-4, -0.9, 0, 0.3, 4, -0.9], '#9c4a2a'); },
  fang(g) { MOUTH.grin(g); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-5, -1); g.lineTo(-1.6, -0.6); g.lineTo(-3.2, 3.2); g.fill(); },
  pout(g) { line(g, 2.2, [-2.6, 0.8, 1.4, 0.9, 4.6, -1.4], RED); }, // 한쪽만 올라간 입
};
/** 예전 이름과 이어 줌. smile 은 그 사람의 평소 입 */
const SAY = { cat: 'w', flat: 'line' };
const faces = new Map();
export const face = (o, eye = 'open', mouth = 'smile', extra = '') => {
  const id = [o.id, eye, mouth, extra].join();
  if (!faces.has(id)) faces.set(id, paint(FW, FH, (g) => {
    const sh = mix(o.skin, '#c9657f', 0.3);
    g.fillStyle = o.skin; g.fillRect(0, 0, FW, FH);
    g.fillStyle = fade(g, FH, [[0, sh], [0.36, sh], [0.5, o.skin], [0.86, o.skin], [1, mix(o.skin, '#c9657f', 0.22)]]); g.fillRect(0, 0, FW, FH);
    const [ex, ey] = o.at || [19.5, 45];
    for (const s of [-1, 1]) {
      const x = 44 + s * (ex + 8.5), y = ey + 12.5, hot = o.blush === 'hatch' || eye === 'glad' || eye === 'ouch'; // 볼
      const q = g.createRadialGradient(x, y * 1.0, 1, x, y, 9.5); q.addColorStop(0, `rgba(246,128,142,${hot ? 0.6 : o.blush === 'soft' ? 0.5 : 0.2})`); q.addColorStop(1, 'rgba(250,120,140,0)');
      g.save(); g.translate(0, y); g.scale(1, 0.62); g.translate(0, -y); g.fillStyle = q; g.fillRect(x - 12, y - 12, 24, 24); g.restore();
      if (hot) for (let i = -1; i < 2; i += 1) line(g, 1.2, [x + i * 3.4 + 0.9, y - 2, x + i * 3.4 - 0.9, y + 2], 'rgba(226,84,112,.8)');
      g.save(); g.translate(44 + s * ex, ey);
      (eye === 'open' ? OPEN[o.eye] : EYE[o.eye]?.[extra.includes('sweat') ? 'sweat' : eye] || EYE.any[extra.includes('sweat') ? 'sweat' : eye])(g, s, o.iris);
      g.restore();
    }
    g.save(); g.translate(44, o.lip || 58.5); if (/grin|wail|^o$|wavy/.test(mouth)) g.scale(1.18, 1.18); MOUTH[mouth === 'smile' ? o.mouth : mouth === 'grin' && o.grin ? o.grin : SAY[mouth] || mouth](g); g.restore();
    if (extra.includes('sweat')) { for (const [x, y, k] of [[76, 20, 1.25]]) { g.fillStyle = '#7cc6ea'; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 7 * k, y + 8 * k, x + 4 * k, y + 12 * k, x, y + 12 * k); g.bezierCurveTo(x - 4 * k, y + 12 * k, x - 7 * k, y + 8 * k, x, y); g.fill(); g.fillStyle = '#fff'; oval(g, x - 1.4 * k, y + 8 * k, 1.1 * k, 1.7 * k); } }
    if (extra.includes('tear')) for (const s of [-1, 1]) { const x = 44 + s * ex; g.fillStyle = '#a9e2fb'; g.beginPath(); g.moveTo(x - 4, ey + 8); g.lineTo(x + 4, ey + 8); g.lineTo(x + 5.4, FH); g.lineTo(x - 5.4, FH); g.fill(); g.fillStyle = '#ffffff'; g.fillRect(x - 1.6, ey + 9, 1.6, 20); }
  }));
  return faces.get(id);
};

// ------------------------------------------------------------ 형태
/** 구운 그늘. 위와 앞은 밝고 아래는 보랏빛 */
const bake = (g, k = 1) => {
  const N = g.attributes.normal, C = [];
  for (let i = 0; i < N.count; i += 1) {
    const v = Math.max(0, Math.min(1, 0.62 + N.getY(i) * 0.42 + N.getZ(i) * 0.16 - N.getX(i) * 0.14));
    const s = v * v * (3 - 2 * v), d = (a) => 1 - (1 - a) * (1 - s) * k;
    C.push(d(0.6), d(0.52), d(0.72));
  }
  g.setAttribute('color', new T.Float32BufferAttribute(C, 3));
  return g;
};
export const skinOf = (map) => new T.MeshBasicMaterial({ map, vertexColors: true, side: T.DoubleSide });
/** 격자를 면으로. at(i, j) 는 [x, y, z, u, v] */
export const grid = (n, m, at, k) => {
  const A = [], U = [], I = [];
  for (let j = 0; j <= m; j += 1) for (let i = 0; i <= n; i += 1) { const [x, y, z, u, v] = at(i, j); A.push(x, y, z); U.push(u, Math.min(0.985, Math.max(0.015, v))); }
  for (let j = 0; j < m; j += 1) for (let i = 0; i < n; i += 1) { const a = j * (n + 1) + i, b = a + n + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(A, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal;
  for (let j = 0; j <= m; j += 1) { // 한 바퀴 돈 자리의 이음매
    const a = j * (n + 1), b = a + n;
    if (Math.hypot(A[a * 3] - A[b * 3], A[a * 3 + 1] - A[b * 3 + 1], A[a * 3 + 2] - A[b * 3 + 2]) > 1e-4) continue;
    const v = new T.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
    N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
  }
  return bake(g, k);
};
/** 고리 쌓기. rings: [높이, 가로, 앞뒤, 옆으로, 앞으로] 위에서 아래로. 앞이 u 0.5 */
export const stack = (rings, n = 12, p = 2, k) => grid(n, rings.length - 1, (i, j) => {
  const [y, rx, rz, cx = 0, cz = 0] = rings[j], a = rad((i / n) * 360 - 180), s = Math.sin(a), c = Math.cos(a), q = (Math.abs(s) ** p + Math.abs(c) ** p) ** (-1 / p);
  return [cx + s * q * rx, y, cz + c * q * rz, i / n, 1 - j / (rings.length - 1)];
}, k);
/** 넓적한 둥근 상자 위의 한 점. 방향 deg 와 높이 y 로 */
export const around = (deg, y, size, p = P, pv = p) => {
  const a = rad(deg), s = Math.sin(a), c = Math.cos(a), q = (Math.abs(s) ** p + Math.abs(c) ** p) ** (-1 / p), r = Math.max(0, 1 - Math.min(1, Math.abs(y / size[1])) ** pv) ** (1 / pv);
  return [s * q * r * size[0], y, c * q * r * size[2]];
};
export const ball = (r, tex, n = 12) => stack(Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI; return [Math.cos(a) * r, Math.sin(a) * r + 1e-4, Math.sin(a) * r + 1e-4]; }), n);
/** 머리카락 덮개. hem(각도) 까지 내려오고, 옆 아래는 그대로 늘어짐 */
export const shell = (size, hem, { n = 28, m = 7, flare = 0, dz = -0.03 } = {}) => grid(n, m + 1, (i, j) => {
  const deg = (i / n) * 360 - 180, top = size[1] * 0.9995, low = hem(deg), y = j > m ? low : top - (top - low) * (1 - Math.cos(((j / m) * Math.PI) / 2)) ** 0.9;
  const [x, , z] = around(deg, Math.max(0, y), size, P, 2.35), f = 1 + (y < 0 ? -y * flare : 0), t = j > m ? 0.84 : 1;
  return [x * f * t, y, z * f * t + dz, i / n, 1 - Math.min(1, j / m)];
});
/** 앞머리 한 덩어리. 넓은 뿌리에서 끝으로 모임 */
export const bang = (size, d0, d1, tip, y1, { y0 = 0.5, out = 1.05, fat = 0.05, pv = 2.35 } = {}) => grid(4, 7, (i, j) => {
  const k = j / 7, e = k ** 2.2, deg = (d0 + (d1 - d0) * (i / 4)) * (1 - e) + tip * e, y = y0 + (y1 - y0) * k;
  const o = 0.985 + (out - 0.985 + Math.sin((i / 4) * Math.PI) * fat) * Math.min(1, k * 1.7), [x, , z] = around(deg, Math.max(0, Math.min(y, size[1] * 0.98)), size, P, pv);
  return [x * o, y, z * o - 0.03, 0.5 + deg / 360, 0.86 - k * 0.76];
});
/** 얼굴 구멍이 난 모자. 구멍 둘레에서 뒤통수로 감쌈 */
export const hood = (size, hole, { n = 32, m = 9, p = P, shape } = {}) => grid(n, m + 1, (i, j) => {
  const a = (i / n) * Math.PI * 2, e = 2.6, q = (Math.abs(Math.cos(a)) ** e + Math.abs(Math.sin(a)) ** e) ** (-1 / e);
  const d = new T.Vector3((Math.cos(a) * q * hole[0]) / size[0], (Math.sin(a) * q * hole[1] + hole[2]) / size[1], 0);
  d.z = Math.sqrt(Math.max(0.04, 1 - d.x * d.x - d.y * d.y));
  const k = Math.max(0, j - 1) / m, w = Math.acos(Math.max(-1, Math.min(1, -d.z))), back = new T.Vector3(0, 0, -1), sn = Math.sin(w) || 1;
  const v = d.multiplyScalar(Math.sin((1 - k) * w) / sn).add(back.multiplyScalar(Math.sin(k * w) / sn));
  const r = (Math.abs(v.x) ** p + Math.abs(v.y) ** p + Math.abs(v.z) ** p) ** (-1 / p), t = j ? 1 : 0.88;
  let xyz = [v.x * r * size[0] * t, v.y * r * size[1] * (j ? 1 : 0.92), v.z * r * size[2] * (j ? 1 : 0.94)];
  if (shape) xyz = shape(...xyz);
  return [...xyz, i / n, 1 - k];
});

/** 한 명. o: skin, eye, iris, mouth, hair, coat, build(k) */
export const person = (o) => {
  const g = new T.Group(), all = new T.Group(); g.add(all);
  const part = (to, geo, m, pos, rot) => { const x = new T.Mesh(geo, m); x.castShadow = true; if (pos) x.position.set(...pos); if (rot) x.rotation.set(...rot); to.add(x); return x; };
  const knot = (to, pos) => { const j = new T.Group(); j.position.set(...pos); to.add(j); return j; };
  const L = o.long || 0, BASE = 0.24 + L, hips = knot(all, [0, BASE, 0]);
  const sk = skinOf(plain(o.skin, 0.1)), coat = skinOf(o.coat), slv = skinOf(o.sleeve || plain(o.arm)), shoe = skinOf(plain(o.shoe)), leg = skinOf(plain(o.leg || o.skin, 0.12));
  part(hips, stack(o.body || [[0.47, 0.1, 0.1], [0.43, 0.2, 0.17], [0.3, 0.26, 0.22], [0.12, 0.33, 0.28], [-0.01, 0.37, 0.31], [-0.03, 0.3, 0.25]], 14, 2.3), coat);
  const legs = [-1, 1].map((s) => {
    const a = knot(hips, [s * 0.135, 0.02, 0]);
    part(a, stack([[0.02, 0.09, 0.09], [-0.18 - L, 0.085, 0.085]], 8), leg);
    part(a, stack([[-0.11, 0.09, 0.09], [-0.14, 0.115, 0.13, 0, 0.02], [-0.22, 0.125, 0.165, 0, 0.045], [-0.245, 0.11, 0.15, 0, 0.045]].map(([y, ...q]) => [y - L, ...q]), 10, 2.4), shoe);
    return { a };
  });
  const arms = [-1, 1].map((s) => {
    const a = knot(hips, [s * 0.235, 0.36, 0.03]);
    part(a, stack([[0.05, 0.05, 0.05], [0.01, 0.085, 0.085], [-0.16, o.cuff || 0.1, o.cuff || 0.1], [-0.235, o.cuff || 0.1, o.cuff || 0.1], [-0.24, 0.06, 0.06]], 9), slv);
    const b = knot(a, [0, -0.22, 0]);
    part(b, stack([[0.03, 0.05, 0.05], [-0.02, 0.078, 0.078], [-0.08, 0.074, 0.074], [-0.12, 0.04, 0.04], [-0.128, 0.004, 0.004]], 9), o.paw ? skinOf(plain(o.paw)) : sk);
    return { a, b };
  });
  const neck = knot(hips, [0, 0.42, 0]), head = knot(neck, [0, 0.47, 0]);
  const skull = part(head, stack(Array.from({ length: 13 }, (_, i) => { const y = Math.cos((i / 12) * Math.PI) * HEAD[1], r = Math.max(0.001, (1 - (Math.abs(y) / HEAD[1]) ** P) ** (1 / P)), c = y < 0 ? 1 + y * 0.16 : 1; return [y, HEAD[0] * r * c, HEAD[2] * r * c]; }), 24, P, 0.35), skinOf(face(o)));
  { const A = skull.geometry.attributes; for (let i = 0; i < A.uv.count; i += 1) A.uv.setXY(i, A.position.getX(i) / HEAD[0] / 2 + 0.5, A.position.getY(i) / HEAD[1] / 2 + 0.5); }
  const sways = [];
  let top = 0;
  o.build({ head, hips, part, knot, arms, sway: (j, k = 0.1, w = 2.2, ax = 'z') => sways.push([j, j.rotation[ax], k, w, ax]) });
  g.updateMatrixWorld(true);
  g.traverse((x) => { const a = x.geometry?.attributes.position; if (a) for (let i = 0; i < a.count; i += 1) top = Math.max(top, new T.Vector3().fromBufferAttribute(a, i).applyMatrix4(x.matrixWorld).y); });
  return {
    g, top, rest: o.rest || [0.55, 0.55, 0, 0, 0], hips, head: neck, legs, arms, skull, base: BASE,
    face: (e, m, x) => { skull.material.map = face(o, e, m, x); },
    sway: (t) => sways.forEach(([j, r, k, w, ax], i) => { j.rotation[ax] = r + Math.sin(t * w + i * 0.9) * k; }),
  };
};
