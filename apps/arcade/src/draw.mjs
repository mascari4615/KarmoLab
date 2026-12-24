/** 게임 열 개의 그림. 한 사람 화면은 400 x 300, 남의 작은 화면도 같은 그림을 줄여서 씀 */
import { GAMES, won } from './games.mjs';

export const INK = '#2b1a2e';
export const BTN = ['#ef3b36', '#2f6fe4', '#1fa35a'];
const SOFT = ['#ff9b8f', '#9cc0ff', '#8fdcae'];
export const FONT = 'Jua, sans-serif';
let c;
export const use = (ctx) => { c = ctx; };

export const dot = (x, y, r, col, line = 0) => { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, 7); paint(col, line); };
const paint = (col, line) => {
  if (col) { c.fillStyle = col; c.fill(); }
  if (line) { c.lineWidth = line; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke(); }
};
export const box = (x, y, w, h, r, col, line = 0) => { c.beginPath(); c.roundRect(x, y, w, h, r); paint(col, line); };
const oval = (x, y, a, b, col, line = 0, rot = 0) => { c.beginPath(); c.ellipse(x, y, a, b, rot, 0, 7); paint(col, line); };
const poly = (pts, col, line = 0) => { c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y)); c.closePath(); paint(col, line); };
const seg = (pts, w, col = INK) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.lineWidth = w; c.strokeStyle = col; c.lineCap = c.lineJoin = 'round'; c.stroke(); };
export function text(s, x, y, px, col = '#fff', line = INK, align = 'center') {
  c.font = `${px}px ${FONT}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  if (line) {
    c.lineJoin = 'round';
    c.lineWidth = px * 0.26;
    c.strokeStyle = line;
    c.strokeText(s, x, y);
  }
  c.fillStyle = col;
  c.fillText(s, x, y);
}
const at = (x, y, z, fn, rot = 0) => { c.save(); c.translate(x, y); c.rotate(rot); c.scale(z, z); fn(); c.restore(); };
/** 버튼 색을 못 가르는 사람도 보게 모양을 같이 씀. 빨강 동그라미, 파랑 네모, 초록 세모 */
export function mark(b, x, y, r, col = '#fff') {
  if (b === 0) dot(x, y, r * 0.8, col);
  else if (b === 1) box(x - r * 0.72, y - r * 0.72, r * 1.44, r * 1.44, r * 0.2, col);
  else poly([[x, y - r * 0.95], [x + r * 0.95, y + r * 0.7], [x - r * 0.95, y + r * 0.7]], col);
}

export const COLORS = ['#fff1d6', '#fffdf6', '#ff9a2e', '#2c4a3a', '#ef4136', '#ffffff', '#8cc152', '#c9924e'];
/** 사람을 대신하는 음식. 반지름 29 */
export function food(f, mood = '', look = 0) {
  c.beginPath();
  if (f === 0) { c.moveTo(-30, 10); c.quadraticCurveTo(-26, -26, 0, -28); c.quadraticCurveTo(26, -26, 30, 10); c.quadraticCurveTo(0, 30, -30, 10); }
  else if (f === 1) c.roundRect(-26, -25, 52, 50, 8);
  else if (f === 5) for (let i = 0; i < 24; i += 1) { const a = (i / 24) * 6.2832; const r = 29 + Math.sin(a * 3 + 1) * 3.5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  else if (f === 6) c.ellipse(0, 1, 31, 24, 0, 0, 7);
  else c.arc(0, 0, 28, 0, 7);
  c.closePath();
  paint(COLORS[f], 4);
  if (f === 0) for (const x of [-14, -5, 5, 14]) seg([[x, -23 + Math.abs(x) * 0.3], [x * 0.75, -13]], 3);
  else if (f === 1) for (const [x, y] of [[-14, -18], [2, -20], [14, -16]]) box(x, y, 7, 4, 1, '#5aa04a');
  else if (f === 2) oval(5, -26, 9, 5, '#4f8f3a', 3, -0.4);
  else if (f === 3) { dot(0, 0, 21, '#fffdf6'); dot(-11, -11, 5, '#ff9a2e'); dot(1, -15, 5, '#8cc152'); dot(12, -10, 5, '#ffd23c'); }
  else if (f === 4) poly(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * 6.28; const r = i % 2 ? 5 : 14; return [Math.cos(a) * r, -21 + Math.sin(a) * r * 0.55]; }), '#4f8f3a');
  else if (f === 5) dot(0, 0, 18, '#ffc21f');
  else if (f === 6) { c.beginPath(); c.arc(0, 26, 36, 4, 5.4); c.lineWidth = 3; c.strokeStyle = '#5c8c30'; c.stroke(); }
  else if (f === 7) for (const [x, y, z] of [[-16, -13, 3], [14, -17, 2.5], [2, -21, 2], [20, 8, 2.5]]) dot(x, y, z, '#8f6230');
  const lx = look * 5;
  for (const s of [-1, 1]) {
    const x = lx + s * 9;
    if (mood === 'hurt') seg([[x - 4 * s, -2], [x + 3 * s, 2], [x - 4 * s, 6]], 3.4);
    else if (mood === 'happy') { c.beginPath(); c.arc(x, 4, 4.5, 3.3, 6.1); c.lineWidth = 3.4; c.strokeStyle = INK; c.stroke(); }
    else dot(x, 3, 4.2, INK);
    if (mood === 'mad') seg([[x + 6 * s, -7], [x - 5 * s, -3]], 3.4);
  }
  if (mood === 'hurt' || mood === 'happy') oval(lx, 14, 5, mood === 'hurt' ? 6 : 5, '#c9443a', 3);
  else if (mood === 'mad') seg([[lx - 5, 14], [lx + 5, 14]], 3.4);
  else { c.beginPath(); c.arc(lx, 8, 5, 0.3, 2.8); c.lineWidth = 3.4; c.strokeStyle = INK; c.stroke(); }
}
export function heart(x, y, r, on = true) {
  c.beginPath();
  c.moveTo(x, y + r);
  c.bezierCurveTo(x - r * 1.7, y - r * 0.2, x - r * 0.8, y - r * 1.4, x, y - r * 0.35);
  c.bezierCurveTo(x + r * 0.8, y - r * 1.4, x + r * 1.7, y - r * 0.2, x, y + r);
  paint(on ? '#ef3b36' : '#0000', r * 0.32);
}
export function burst(x, y, r, n, col, spin = 0) {
  c.fillStyle = col;
  for (let i = 0; i < n; i += 1) {
    const a = spin + (i / n) * 6.2832;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    c.lineTo(x + Math.cos(a + 3.1416 / n) * r, y + Math.sin(a + 3.1416 / n) * r);
    c.fill();
  }
}
const pop = (x) => 1 + Math.max(0, 0.18 - x) * 2.4;
function face(x, y, z, skin, hair, mood) {
  at(x, y, z, () => {
    dot(0, -6, 45, hair, 5);
    oval(0, 4, 36, 38, skin, 5);
    for (const s of [-1, 1]) {
      if (mood === 'mad') { poly([[s * 6, 2], [s * 24, -9], [s * 22, 8]], '#fff', 3); dot(s * 15, 2, 4, INK); seg([[s * 4, -6], [s * 26, -17]], 6); }
      else { c.beginPath(); c.arc(s * 14, 3, 7, 0.2, 2.9); c.lineWidth = 4; c.strokeStyle = INK; c.stroke(); }
    }
    if (mood === 'mad') { box(-13, 19, 26, 14, 6, '#c9443a', 4); box(-9, 19, 18, 5, 1, '#fff'); } else { c.beginPath(); c.arc(0, 18, 8, 0.2, 2.9); c.stroke(); }
  });
}

const S = {
  mom(s, t, d, p) {
    const m = GAMES.mom.look(d, t);
    const seen = m?.real && t >= m.open;
    const gap = seen ? Math.min(1, (t - m.open) * 9) : m ? 0.08 : 0;
    c.fillStyle = seen ? '#6f6796' : '#2c2a4f';
    c.fillRect(0, 0, 400, 300);
    c.fillStyle = '#201e3c';
    c.fillRect(0, 232, 400, 68);
    box(252, 32, 116, 200, 4, '#4a2f2a', 5);
    c.fillStyle = '#ffe48a';
    c.fillRect(368 - 112 * gap, 35, 112 * gap, 195);
    if (seen) face(312, 112, 1.05, '#ffd9b8', '#5a2d20', 'mad');
    if (gap < 1) { box(254, 34, 112 * (1 - gap), 196, 3, '#8a5a3c', 4); dot(270, 138, 6, '#ffd23c', 3); }
    if (m && !seen) for (const [i, w] of ['쿵', '쿵'].entries()) if (t > m.warn + i * 0.18) text(w, 296 + i * 44, 74 + i * 34, 34, '#ffd23c');
    if (seen) poly([[368, 230], [256, 230], [70, 300], [330, 300]], '#ffe48a55');
    // 이불 속
    const tap = Math.max(0, 0.1 - (t - s.at)) * 60;
    const hid = seen && t > s.caught + 1.3;
    oval(126, 240, 112, 66, '#e8564a', 5);
    for (const [x, y] of [[62, 246], [104, 276], [190, 256], [160, 214]]) dot(x, y, 9, '#ff9b8f');
    if (hid) text('쿨쿨', 128, 158, 28, '#cfe0ff');
    else {
      oval(126, 214, 60, 34, '#ffe9a8');
      at(120, 196 - tap, 1.1, () => food(p.food, t < s.caught + 1.3 ? 'hurt' : 'happy', 0.5));
      box(150, 206 - tap, 46, 28, 5, '#9cf0ff', 4);
      text(s.score, 173, 221 - tap, 15, INK, null);
    }
    if (t < s.caught + 1.1) { at(200, 128, pop(t - s.caught), () => text('들켰다!', 0, 0, 58, '#ff5a4d', '#fff')); }
  },
  parcel(s, t, d) {
    c.fillStyle = '#bfe3f2';
    c.fillRect(0, 0, 400, 300);
    for (let b = 0; b < 3; b += 1) {
      const x = 22 + b * 126;
      const y = b === s.to && t - s.at < 0.12 ? 6 : 0;
      box(x, 38 + y, 104, 74, 8, BTN[b], 5);
      c.fillStyle = INK;
      c.fillRect(x + 12, 50 + y, 80, 46);
      mark(b, x + 52, 73 + y, 17, SOFT[b]);
      dot(x + 24, 116 + y, 12, INK);
      dot(x + 80, 116 + y, 12, INK);
    }
    c.fillStyle = '#5d6b7a';
    c.fillRect(0, 244, 400, 56);
    for (let i = 0; i < 9; i += 1) dot(((i * 52 - s.i * 26) % 468 + 468) % 468 - 20, 262, 12, '#93a2b1', 4);
    const slide = Math.max(0, 0.09 - (t - s.at)) * 700;
    for (let i = 6; i >= 0; i -= 1) {
      const b = d.seq[s.i + i];
      const z = i ? 46 : 74;
      const x = (i ? 146 + (i - 1) * 54 : 40) + slide;
      const boom = !i && t < s.stun;
      if (boom) { burst(x + 37, 208, 84, 11, '#ffd23c', t * 3); at(x + 37, 208, 1.3, () => food(5, 'hurt')); continue; }
      box(x, 244 - z, z, z, 6, SOFT[b], 5);
      c.fillStyle = BTN[b];
      c.fillRect(x + z * 0.36, 246.5 - z, z * 0.28, z - 5);
      dot(x + z / 2, 244 - z / 2, z * 0.34, BTN[b], 0);
      mark(b, x + z / 2, 244 - z / 2, z * 0.24);
    }
    if (s.i && t - s.at < 0.22) {
      const k = (t - s.at) / 0.22;
      const b = d.seq[s.i - 1];
      at(77 + (74 + b * 126 - 77) * k, 206 - 130 * k, 1 - k * 0.6, () => { box(-37, -37, 74, 74, 6, SOFT[b], 5); mark(b, 0, 0, 20, BTN[b]); }, k * 5);
    }
    if (t < s.stun) text('펑!', 214, 160, 54, '#ff5a4d', '#fff');
  },
  ramen(s, t, d) {
    c.fillStyle = '#ffdf9e';
    c.fillRect(0, 0, 400, 300);
    c.fillStyle = '#c9824a';
    c.fillRect(0, 262, 400, 38);
    for (let i = 0; i < 3; i += 1) {
      const x = 76 + i * 124;
      const lv = GAMES.ramen.level(s, i, t, d);
      const on = s.on[i] >= 0 && !s.end[i];
      const top = 118;
      const bot = 268;
      const w = (y) => 50 - ((y - top) / (bot - top)) * 14;
      const cup = [[x - 50, top], [x + 50, top], [x + 36, bot], [x - 36, bot]];
      poly(cup, '#fff');
      const y = Math.max(top, bot - lv * (bot - top));
      poly([[x - w(y), y], [x + w(y), y], [x + 36, bot], [x - 36, bot]], '#ff9a4d');
      for (let j = 0; j < 4 && lv > 0.12; j += 1) seg([[x - 26 + j * 15, bot - 14], [x - 20 + j * 15, bot - 24], [x - 26 + j * 15, bot - 34]], 4, '#ffe48a');
      if (on) { seg([[x, 58], [x, y]], 13, '#8fd3ff'); dot(x, y, 10, '#d9f2ff'); }
      poly(cup, null, 5);
      const ly = bot - d.line[i] * (bot - top);
      seg([[x - w(ly) - 9, ly], [x + w(ly) + 9, ly]], 7, '#fff');
      seg([[x - w(ly) - 9, ly], [x + w(ly) + 9, ly]], 4, '#e0211b');
      at(x, 44, 1, () => { oval(4, 0, 32, 23, BTN[i], 5); poly([[-24, -8], [-24, 8], [-40, 14]], BTN[i], 4); mark(i, 6, 0, 11); }, on ? 0.35 : 0);
      if (s.end[i] === 2) { oval(x, 272, 58, 13, '#ff9a4d', 4); text('넘쳤다', x, 160, 29, '#ff5a4d', '#fff'); } else if (s.end[i]) text(s.pts[i], x, 168, 42, s.pts[i] > 90 ? '#ffd23c' : '#fff');
    }
  },
  snack(s, t, d, p) {
    c.fillStyle = '#ffcf4a';
    c.fillRect(0, 0, 400, 300);
    for (let i = 0; i < 9; i += 1) { c.fillStyle = i % 2 ? '#fff' : '#ef3b36'; c.fillRect(i * 45, 0, 45, 26); dot(i * 45 + 22.5, 26, 22.5, c.fillStyle); }
    const o = d.list[s.i];
    const item = (b, x, y, z) => at(x, y, z, () => {
      if (b === 0) { box(-17, -7, 34, 14, 7, '#ff6a3d', 4); box(-10, -4, 14, 4, 2, '#ffb08a'); }
      else if (b === 1) { seg([[-22, 0], [22, 0]], 3, '#a36a35'); c.beginPath(); c.roundRect(-14, -9, 28, 18, 7); paint('#f1c98b', 4); }
      else { poly([[-16, 9], [-4, -13], [16, -5], [12, 11]], '#e9a13a', 4); dot(1, 0, 3, '#ffd98a'); }
    });
    // 주문서
    at(106, 160, pop(t - s.at), () => {
      box(-82, -88, 164, 176, 4, '#fff', 5);
      for (let b = 0; b < 3; b += 1) {
        const y = -56 + b * 56;
        dot(-58, y, 15, BTN[b]);
        mark(b, -58, y, 9);
        item(b, -10, y, 1);
        text(o[b], 50, y, 42, s.n[b] === o[b] ? '#b8b0b0' : INK, null);
      }
    });
    oval(294, 224, 92, 34, '#fff', 5);
    oval(294, 220, 72, 23, '#e6e0d6');
    let k = 0;
    for (let b = 0; b < 3; b += 1) for (let i = 0; i < s.n[b]; i += 1, k += 1) item(b, 250 + (k % 4) * 30, 220 - Math.floor(k / 4) * 20 - (k % 2) * 5, 1.05);
    at(294, 118, 1.15, () => { food(p.food, t < s.over + 0.6 ? 'hurt' : '', -0.6); poly([[-30, -14], [30, -14], [22, -30], [-22, -30]], '#fff', 4); });
    if (t < s.over + 0.6) at(294, 196, pop(t - s.over), () => text('와르르!', 0, 0, 44, '#ff5a4d', '#fff'));
  },
  price(s, t, d, p) {
    const o = d.list[s.i];
    const old = s.i ? d.list[s.i - 1] : null;
    const oops = t < s.stun;
    const q = oops ? old : o;
    c.fillStyle = q.cheap ? '#9be0c0' : '#e6b7ff';
    c.fillRect(0, 0, 400, 300);
    box(70, 14, 260, 60, 30, q.cheap ? '#1f7a4c' : '#7a2fb0', 5);
    text(q.cheap ? '제일 싼 거!' : '제일 비싼 거!', 200, 45, 34, '#fff', null);
    for (let i = 0; i < 3; i += 1) {
      const x = 72 + i * 128;
      const hit = oops && i === s.pick;
      const right = oops && i === q.ans;
      box(x - 58, 100, 116, 112, 14, right ? '#ffd23c' : '#fff', 5);
      at(x, 146, 1.05, () => food([4, 7, 2][i], hit ? 'hurt' : ''));
      const w = won(q.v[i], q.han[i]);
      box(x - 56, 184, 112, 38, 6, BTN[i], 4);
      text(w, x, 204, Math.min(25, 104 / (w.length * 0.78)), '#fff', null);
      if (hit) { seg([[x - 40, 112], [x + 40, 196]], 11, '#e0211b'); seg([[x + 40, 112], [x - 40, 196]], 11, '#e0211b'); }
    }
    at(200, 258, 0.95, () => food(p.food, oops ? 'hurt' : t - s.at < 0.3 && s.i ? 'happy' : ''));
  },
  meat(s, t, d) {
    c.fillStyle = '#7b8b99';
    c.fillRect(0, 0, 400, 300);
    oval(200, 180, 196, 112, '#3a3d47', 6);
    for (let i = 0; i < 9; i += 1) seg([[40 + i * 40, 108 + Math.abs(i - 4) * 9], [40 + i * 40, 252 - Math.abs(i - 4) * 9]], 5, '#565b69');
    for (let i = 0; i < 3; i += 1) {
      const x = 80 + i * 120;
      const q = GAMES.meat.prog(s, i, t, d);
      const flip = t < s.from[i] && s.n[i] ? (s.from[i] - t) / 0.25 : 0;
      const col = q < 0.72 ? '#ff9fa6' : q < 0.88 ? '#eeb07c' : q < 1.12 ? '#d98a2b' : q < 1.3 ? '#8a5228' : '#33282a';
      const good = q > 0.88 && q < 1.12;
      at(x, 178 - Math.sin(flip * 3.14) * 50, 1, () => {
        c.scale(1, Math.max(0.15, Math.abs(Math.cos(flip * 3.14))));
        box(-46, -30, 92, 60, 14, flip ? '#ff9fa6' : col, 5);
        c.fillStyle = q < 0.72 || flip ? '#fff0ee' : '#ffffff55';
        c.fillRect(-42, -12, 84, 9);
        c.fillRect(-42, 9, 84, 7);
      });
      if (good) for (let j = 0; j < 6; j += 1) { const a = j * 1.05 + t * 4; seg([[x + Math.cos(a) * 56, 178 + Math.sin(a) * 40], [x + Math.cos(a) * 66, 178 + Math.sin(a) * 48]], 5, '#ffd23c'); }
      if (q > 0.5) for (let j = 0; j < 2 + (q > 1.12) * 2; j += 1) { const u = (t * 1.3 + j * 0.37) % 1; dot(x - 24 + j * 17, 142 - u * 52, 6 + u * 9, q > 1.12 ? `rgba(30,25,30,${0.6 - u * 0.6})` : `rgba(255,255,255,${0.5 - u * 0.5})`); }
      dot(x, 262, 18, BTN[i], 4);
      mark(i, x, 262, 11);
      const age = t - s.sayAt[i];
      if (age < 0.55) at(x, 100 - age * 34, pop(age), () => text(s.say[i], 0, 0, 36, { 완벽: '#ffd23c', 애매: '#fff', 생고기: '#ff9fa6', 숯: '#aaa' }[s.say[i]]));
    }
    text('치익', 58, 46 + Math.sin(t * 20) * 2, 26, '#ffffffb0', null);
  },
  granny(s, t, d) {
    const lamp = GAMES.granny.lamp(s, t, d);
    c.fillStyle = '#cbe8b5';
    c.fillRect(0, 0, 400, 300);
    c.fillStyle = '#a5734a';
    c.fillRect(0, 236, 400, 64);
    face(200, 104, 1.25, '#ffdcbc', '#e8e8ee', lamp === -1 || t < s.stun ? (t < s.stun ? 'mad' : '') : '');
    dot(200, 40, 21, '#e8e8ee', 5);
    const y = lamp !== -1 ? 0 : 1;
    text(t < s.stun ? '아니여!' : y ? '해 봐!' : '잘 봐라', 332, 52, 32, t < s.stun ? '#ff5a4d' : y ? '#ffd23c' : '#fff');
    for (let b = 0; b < 3; b += 1) {
      const x = 74 + b * 126;
      const on = lamp === b || (lamp === -1 && s.b === b && t - s.bAt < 0.14);
      if (on) burst(x, 214, 72, 12, '#fff6', t * 2);
      at(x, 214, on ? 1.18 : 0.94, () => { dot(0, 0, 40, on ? BTN[b] : SOFT[b], 6); mark(b, 0, 0, 23, on ? '#fff' : BTN[b]); });
    }
    const n = d.list[s.i].length;
    for (let i = 0; i < n; i += 1) dot(200 - (n - 1) * 11 + i * 22, 279, 8, i < s.n ? '#ffd23c' : '#fff', 3);
  },
  pigeon(s, t, d, p) {
    c.fillStyle = '#9fd8f5';
    c.fillRect(0, 0, 400, 300);
    dot(330, 80, 26, '#fff'); dot(356, 88, 20, '#fff'); dot(304, 90, 18, '#fff');
    c.fillStyle = '#8b93a0';
    c.fillRect(0, 262, 400, 38);
    seg([[0, 42], [400, 42]], 5);
    const X = (i) => 74 + i * 126;
    for (let i = 0; i < 3; i += 1) {
      const soon = d.drops.some((o) => o.x === i && o.t - t < 0.98 && o.t - t > 0.84);
      at(X(i), 28, 1, () => {
        c.scale(i === 2 ? -1 : 1, soon ? 0.8 : 1);
        oval(0, 0, 26, 17, '#8f98b8', 4); poly([[-20, -2], [-42, 7], [-20, 9]], '#6f789a', 4);
        dot(20, -11, 11, '#6fae9a', 4); dot(23, -13, 2.6, INK); poly([[30, -12], [40, -8], [30, -6]], '#ff9a2e', 3);
      });
      box(X(i) - 40, 266, 80, 12, 6, BTN[i]);
    }
    for (let i = s.i; i < d.drops.length; i += 1) {
      const o = d.drops[i];
      const k = 1 - (o.t - t) / GAMES.pigeon.fall;
      if (k < 0) break;
      const y = 48 + k * k * 172;
      if (o.good) at(X(o.x), y, 1, () => { oval(0, 0, 22, 14, '#e0a050', 4); for (const x of [-9, 0, 9]) seg([[x - 2, -6], [x + 2, 4]], 3, '#a8692a'); }, k * 3);
      else { poly([[X(o.x) - 11, y], [X(o.x), y - 26], [X(o.x) + 11, y]], '#fff', 4); dot(X(o.x), y + 2, 12, '#fff', 4); poly([[X(o.x) - 8, y - 1], [X(o.x), y - 20], [X(o.x) + 8, y - 1]], '#fff'); dot(X(o.x), y + 3, 4, '#7d8f5a'); }
    }
    at(X(s.x), 236, 1.12, () => {
      food(p.food, t < s.hit + 0.6 ? 'hurt' : t < s.got + 0.3 ? 'happy' : '');
      for (let i = 0; i < s.mess; i += 1) { const x = [-12, 10, -2, 20, -21][i]; oval(x, -20 + Math.abs(x) * 0.4, 9, 6, '#fff', 2.5); }
    });
    if (t < s.hit + 0.5) text('철퍽!', X(s.x), 182, 36, '#fff');
    else if (t < s.got + 0.3) text('냠', X(s.x), 186, 30, '#ffd23c');
  },
  shoe(s, t, d, p) {
    const R = GAMES.shoe.run;
    const run = t < R;
    const fly = s.kick ? Math.min(1, (t - s.kick) / 1.3) : 0;
    const cam = fly * s.dist * 6;
    c.fillStyle = '#ffb877';
    c.fillRect(0, 0, 400, 300);
    dot(318, 86, 40, '#fff0b0');
    const back = run ? s.pow * 9 : s.pow * 9 + cam;
    for (let i = 0; i < 7; i += 1) { const x = (((i * 90 - back * 0.4) % 630) + 630) % 630 - 90; const h = 60 + ((i * 47) % 70); c.fillStyle = '#d9764f'; c.fillRect(x, 226 - h, 66, h); c.fillStyle = '#ffd98a'; for (let j = 0; j < 3; j += 1) c.fillRect(x + 12 + (j % 2) * 28, 238 - h + j * 20, 14, 10); }
    c.fillStyle = '#7a4a63';
    c.fillRect(0, 226, 400, 74);
    for (let i = 0; i < 9; i += 1) { c.fillStyle = '#fff8'; c.fillRect((((i * 60 - back) % 540) + 540) % 540 - 60, 258, 32, 6); }
    const x = 96 - cam;
    const step = s.foot === 0 ? 1 : -1;
    seg([[x - 8, 208], [x - 8 - step * 9, 236]], 8);
    if (!s.kick) { seg([[x + 8, 208], [x + 8 + step * 9, 236]], 8); box(x + step * 9, 230, 28, 13, 5, '#ef3b36', 4); } else seg([[x + 8, 206], [x + 38, 190]], 8);
    at(x, 184 - (run ? (s.pow % 2) * 7 : 0), 1.15, () => food(p.food, run ? 'mad' : s.kick ? 'happy' : 'mad', 0.6));
    if (run) {
      box(24, 24, 352, 28, 14, '#fff', 5);
      box(28, 28, Math.max(20, Math.min(344, s.pow * 7)), 20, 10, s.pow > 34 ? '#ef3b36' : '#ff9a2e');
      for (const b of [0, 1]) { const up = s.foot !== b; at(262 + b * 66, 120, up ? 1.15 : 0.82, () => { dot(0, 0, 27, BTN[b], 5); mark(b, 0, 0, 16); }); }
      if (t < s.stun) text('아직!', 200, 172, 40);
    } else if (!s.kick) {
      const a = (GAMES.shoe.angle(t, d) * Math.PI) / 180;
      c.beginPath(); c.moveTo(130, 220); c.arc(130, 220, 150, -Math.PI / 2, 0); c.closePath(); paint('#fff9', 5);
      c.beginPath(); c.moveTo(130, 220); c.arc(130, 220, 150, -Math.PI / 4 - 0.12, -Math.PI / 4 + 0.12); c.closePath(); paint('#ffd23c');
      seg([[130, 220], [130 + Math.cos(a) * 148, 220 - Math.sin(a) * 148]], 9, '#e0211b');
      at(330, 252, 1.1 + Math.sin(t * 16) * 0.12, () => { dot(0, 0, 32, BTN[2], 5); mark(2, 0, 0, 18); });
    } else {
      const h = Math.sin(fly * 3.1416) * Math.min(170, s.dist * 2.4 * Math.tan((Math.min(75, s.ang) * Math.PI) / 180) + 24);
      at(130 + fly * 110, 230 - h, 1.2, () => { box(-18, -8, 36, 16, 6, '#ef3b36', 4); box(-18, -18, 17, 14, 4, '#ef3b36', 4); seg([[-14, 9], [16, 9]], 4, '#fff'); }, fly * 22);
      if (fly === 1) text(`${s.dist.toFixed(1)}m`, 240, 160, 58, '#ffd23c');
    }
  },
  mosquito(s, t, d) {
    const woke = !s.ok && t < s.slap + 0.9;
    c.fillStyle = woke ? '#ff9b8f' : '#3c4a7d';
    c.fillRect(0, 0, 400, 300);
    oval(200, 292, 210, 74, '#fff', 5);
    oval(200, 176, 118, 112, '#ffd2a8', 6);
    c.beginPath(); c.arc(200, 158, 116, 3.5, 5.92); c.quadraticCurveTo(200, 78, 100, 116); c.closePath(); paint(INK);
    const P = [[128, 196], [200, 112], [272, 196]];
    for (const q of [-1, 1]) {
      if (woke) { dot(200 + q * 38, 158, 17, '#fff', 5); dot(200 + q * 38, 160, 5, INK); seg([[200 + q * 16, 140], [200 + q * 60, 126]], 8); }
      else { c.beginPath(); c.arc(200 + q * 38, 152, 15, 0.3, 2.85); c.lineWidth = 6; c.strokeStyle = INK; c.stroke(); }
    }
    oval(200, 184, 15, 11, '#f5b58a', 5);
    if (woke) oval(200, 232, 28, 21, '#8a1f2a', 5); else { oval(200, 230, 13 + Math.sin(t * 3) * 5, 10 + Math.sin(t * 3) * 5, '#8a1f2a', 4); text('드르렁', 322, 58 + Math.sin(t * 3) * 5, 24, '#cfe0ff'); }
    for (const x of [-16, -6, 6, 16]) dot(200 + x * 2.2, 258 - Math.abs(x) * 0.3, 2, '#7d5a48');
    P.forEach(([x, y], b) => { c.globalAlpha = 0.55; dot(x, y, 30, null, 0); c.setLineDash([7, 8]); c.beginPath(); c.arc(x, y, 32, 0, 7); c.lineWidth = 5; c.strokeStyle = BTN[b]; c.stroke(); c.setLineDash([]); c.globalAlpha = 1; });
    d.list.forEach((m, j) => {
      if (t < m.t || t >= m.end || s.gone[j]) return;
      const [x, y] = P[m.x];
      at(x, y, 1.25 * pop(t - m.t), () => {
        if (m.bug) {
          const f = Math.sin(t * 70) * 4;
          oval(-10, -12 + f, 13, 6, '#fffc', 3, 0.6); oval(10, -12 - f, 13, 6, '#fffc', 3, -0.6);
          oval(0, 0, 7, 13, INK); dot(0, -14, 6, INK); seg([[0, -18], [0, -29]], 3);
          for (const q of [-1, 1]) for (const k of [0, 7]) seg([[0, k - 2], [q * 14, k - 6], [q * 19, k + 8]], 2.6);
        } else { dot(0, 0, 13, '#ef3b36', 4); seg([[0, -13], [0, 13]], 3.5); for (const [q, w] of [[-6, -3], [6, -3], [-6, 6], [6, 6]]) dot(q, w, 2.8, INK); dot(0, -14, 6, INK); }
      });
    });
    const age = t - s.slap;
    if (age < 0.3) {
      const [x, y] = P[s.sx];
      if (s.ok) burst(x, y, 66, 10, '#ffd23c', 0.2);
      at(x, y + 6, 1.3 + age, () => { box(-22, -10, 44, 40, 14, '#fff1d6', 5); for (let i = 0; i < 4; i += 1) box(-22 + i * 11.5, -36 + Math.abs(i - 1.5) * 5, 10, 34, 5, '#fff1d6', 4); box(-22, -8, 44, 20, 6, '#fff1d6'); });
    }
    if (woke) at(200, 52, pop(age), () => text('누구야!', 0, 0, 46, '#fff'));
    else if (age < 0.4) text('찰싹!', P[s.sx][0], P[s.sx][1] - 58, 34, '#ffd23c');
  },
};
export function scene(ctx, game, s, t, d, p) {
  c = ctx;
  c.save();
  c.beginPath();
  c.rect(0, 0, 400, 300);
  c.clip();
  S[game](s, t, d, p);
  c.restore();
}
