/** 싼 거 비싼 거. 시장 골목 좌판에 소쿠리 셋, 그 앞에 박스를 찢어 매직으로 쓴 값표. 틀리면 바가지를 씀 */
import { T, pix, mat, mesh, loft, mix } from '../kit.mjs';
import { ball, stack, grid, paint, fade, skinOf } from '../who.mjs';
import { lights, word } from '../town.mjs';
import { Folk } from '../skin.mjs';
import { won } from '../../games.mjs';
import { BTN } from '../../ui.mjs';
const PEN = '#2a2032';
const X = [-1.37, 0, 1.37]; // 세 자리
const OLD = 0.45; // 틀렸을 때 앞 문제를 더 보여 주는 동안
const bez = (a, b, k, h) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + Math.sin(k * Math.PI) * h, a[2] + (b[2] - a[2]) * k];
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const kick = (x, d) => (x < 0 ? 0 : Math.max(0, 1 - x / d) ** 2); // 누른 순간 1, d 초에 0

// ------------------------------------------------------------ 매직 글씨. 자모를 획으로 적어 두고 손으로 쓰듯 그음
/** 획 하나: [굽음, x, y, x, y ...]. 칸은 0~1 */
const JA = {
  ㄱ: [[0, 0, 0.06, 0.94, 0.02, 0.66, 1]], ㄴ: [[0, 0.06, 0, 0.04, 0.96, 1, 0.88]], ㄹ: [[0, 0.02, 0.02, 0.94, 0, 0.92, 0.46, 0.05, 0.5, 0.05, 1, 1, 0.95]], ㅁ: [[0, 0.05, 0.02, 0.06, 0.98, 0.94, 0.96, 0.95, 0, 0.05, 0.04]],
  ㅂ: [[0, 0.05, 0, 0.07, 0.98, 0.93, 0.97, 0.95, 0], [0, 0.06, 0.48, 0.94, 0.46]], ㅅ: [[1, 0.5, 0, 0.36, 0.56, 0, 1], [1, 0.44, 0.36, 0.66, 0.74, 1, 0.98]], ㅆ: [[1, 0.28, 0.04, 0.2, 0.56, 0, 1], [1, 0.24, 0.4, 0.36, 0.72, 0.5, 0.94], [1, 0.74, 0, 0.66, 0.56, 0.48, 1], [1, 0.7, 0.4, 0.82, 0.74, 1, 0.98]],
  ㅇ: [[1, 0.5, 0.02, 0.06, 0.32, 0.14, 0.82, 0.56, 0.98, 0.96, 0.62, 0.84, 0.14, 0.44, 0.03]], ㅈ: [[0, 0.04, 0.06, 0.94, 0.03], [1, 0.52, 0.06, 0.38, 0.6, 0, 1], [1, 0.45, 0.42, 0.68, 0.76, 1, 0.98]], ㅊ: [[0, 0.32, 0, 0.66, 0], [0, 0.02, 0.27, 0.96, 0.25], [1, 0.5, 0.28, 0.36, 0.7, 0, 1], [1, 0.45, 0.54, 0.68, 0.82, 1, 0.98]], ㅍ: [[0, 0.02, 0.06, 0.98, 0.03], [0, 0.3, 0.06, 0.34, 0.92], [0, 0.7, 0.05, 0.66, 0.92], [0, 0, 1, 1, 0.94]],
};
const MO = {
  ㅏ: [[0, 0.42, 0, 0.4, 1], [0, 0.42, 0.44, 1, 0.42]], ㅐ: [[0, 0.24, 0.06, 0.22, 0.94], [0, 0.84, 0, 0.84, 1], [0, 0.24, 0.5, 0.84, 0.47]], ㅓ: [[0, 0.82, 0, 0.8, 1], [0, 0.18, 0.42, 0.8, 0.4]], ㅣ: [[0, 0.62, 0, 0.6, 1]],
  ㅡ: [[0, 0, 0.4, 1, 0.3]], ㅗ: [[0, 0.5, 0, 0.5, 0.6], [0, 0, 0.66, 1, 0.6]], ㅜ: [[0, 0, 0.08, 1, 0], [0, 0.52, 0.06, 0.48, 1]], ㅠ: [[0, 0, 0.08, 1, 0], [0, 0.32, 0.06, 0.26, 1], [0, 0.7, 0.04, 0.72, 1]],
};
const NUM = {
  0: [[1, 0.52, 0, 0.08, 0.26, 0.08, 0.76, 0.5, 1, 0.92, 0.72, 0.9, 0.24, 0.46, 0.01]], 1: [[0, 0.2, 0.2, 0.58, 0, 0.56, 1]], 2: [[1, 0.06, 0.24, 0.3, 0.02, 0.76, 0.03, 0.88, 0.3, 0.56, 0.62, 0.04, 0.98], [0, 0.04, 0.98, 1, 0.94]], 3: [[1, 0.08, 0.1, 0.46, 0, 0.84, 0.14, 0.74, 0.38, 0.38, 0.47], [1, 0.38, 0.47, 0.86, 0.56, 0.9, 0.84, 0.5, 1, 0.04, 0.9]], 4: [[0, 0.6, 0, 0.02, 0.7, 1, 0.67], [0, 0.74, 0.34, 0.72, 1]],
  5: [[0, 0.92, 0.02, 0.2, 0.04, 0.14, 0.44], [1, 0.14, 0.44, 0.56, 0.36, 0.92, 0.62, 0.72, 0.94, 0.36, 1, 0.04, 0.88]], 6: [[1, 0.76, 0, 0.32, 0.22, 0.08, 0.62, 0.24, 0.94, 0.62, 0.99, 0.92, 0.74, 0.7, 0.5, 0.36, 0.52, 0.1, 0.7]], 7: [[0, 0.04, 0.05, 0.96, 0.02, 0.42, 1]], 8: [[1, 0.5, 0.45, 0.16, 0.24, 0.5, 0.01, 0.84, 0.22, 0.5, 0.45, 0.06, 0.74, 0.5, 1, 0.94, 0.74, 0.5, 0.45]], 9: [[1, 0.86, 0.26, 0.52, 0.01, 0.12, 0.16, 0.14, 0.44, 0.46, 0.52, 0.84, 0.28], [0, 0.87, 0.24, 0.82, 0.66, 0.62, 1]], ',': [[0, 0.5, 0.88, 0.2, 1.16]],
};
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', JONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
const glyph = (ch) => {
  const n = ch.charCodeAt(0) - 0xac00; if (n < 0) return NUM[ch] || [];
  const c = CHO[Math.floor(n / 588)], v = JUNG[Math.floor((n % 588) / 28)], b = JONG[n % 28], low = b !== ' ', out = [];
  const put = (list, x, y, w, h) => list.forEach(([k, ...p]) => out.push([k, ...p.map((q, i) => (i % 2 ? y + q * h : x + q * w))]));
  if (v === 'ㅝ') { put(JA[c], 0.12, 0, 0.4, 0.34); put(MO.ㅜ, 0.02, 0.46, 0.6, 0.2); put([[0, 0.88, 0, 0.87, 0.72], [0, 0.66, 0.56, 0.87, 0.55]], 0, 0, 1, 1); put(JA[b], 0.2, 0.74, 0.7, 0.26); } else if ('ㅏㅐㅓㅣ'.includes(v)) {
    const m = b === 'ㄹ'; put(JA[c], 0.02, low && !m ? 0.02 : m ? 0 : 0.14, v === 'ㅓ' ? 0.46 : 0.5, m ? 0.38 : low ? 0.48 : 0.7); put(MO[v], 0.56, 0, 0.42, m ? 0.46 : low ? 0.6 : 1); if (low) put(JA[b], 0.18, m ? 0.57 : 0.69, m ? 0.74 : 0.68, m ? 0.44 : 0.3); // ㄹ 받침은 자리를 더 줌
  } else if (low) { put(JA[c], 0.27, 0, 0.46, 0.32); put(MO[v], 0.02, 0.44, 0.96, 0.2); put(JA[b], 0.2, 0.74, 0.62, 0.26); } else { put(JA[c], 0.2, 0.02, 0.6, 0.48); put(MO[v], 0, v === 'ㅗ' ? 0.52 : 0.64, 1, v === 'ㅗ' ? 0.5 : 0.36); }
  return out;
};
const wide = (ch) => (/[0-9]/.test(ch) ? 0.7 : ch === ',' ? 0.34 : ch === ' ' ? 0.36 : 1.1);
const run = (s, sx) => [...s].reduce((a, ch) => a + wide(ch) * sx, 0);
/** 가운데 (cx, cy) 에 한 줄. sx, sy 는 글자 하나의 크기, lw 는 굵기. seed 마다 삐뚤빼뚤이 다름 */
const pen = (g, s, cx, cy, sx, sy, lw, col, seed = 1) => {
  let q = seed * 7919 + 13; const R = () => { q = (q * 16807) % 2147483647; return q / 2147483647 - 0.5; };
  let x = cx - run(s, sx) / 2; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = col;
  for (const ch of s) {
    const w = wide(ch) * sx, gw = /[0-9,]/.test(ch) ? w * 0.62 : sx * 0.94, thin = /[칠팔]/.test(ch) ? 0.74 : /[천백삼육름]/.test(ch) ? 0.9 : 1, dy = R() * sy * 0.06, tilt = R() * 0.07;
    for (const [k, ...p] of glyph(ch)) {
      const pt = []; for (let i = 0; i < p.length; i += 2) { const px = (p[i] - 0.5) * gw + R() * sx * 0.03, py = (p[i + 1] - 0.5) * sy + R() * sy * 0.03; pt.push([x + w / 2 + px - py * tilt, cy + dy + py + px * tilt]); }
      g.lineWidth = lw * thin * (1 + R() * 0.16); g.beginPath(); g.moveTo(...pt[0]);
      for (let i = 0; i < pt.length - 1; i += 1) if (k) { const [a, b, c, d] = [pt[i - 1] || pt[i], pt[i], pt[i + 1], pt[i + 2] || pt[i + 1]]; g.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, ...c); } else g.lineTo(...pt[i + 1]);
      g.stroke();
    }
    x += w;
  }
};
/** 값 일흔두 가지를 한 장에. 만이천오백원은 두 줄로 크게 */
const VAL = Array.from({ length: 72 }, (_, i) => [(4 + (i >> 1)) * 500, i % 2 === 1]);
const valArt = () => paint(1024, 648, (g) => VAL.forEach(([v, han], i) => {
  const x = (i % 8) * 128 + 64, y = Math.floor(i / 8) * 72 + 36, s = won(v, han);
  if (!han) { const n = s.slice(0, -1), w = Math.min(32, 95 / run(n, 1)); pen(g, n, x - 13, y, w, 48, w < 27 ? 5.8 : 7, PEN, i); pen(g, '원', x + 51, y + 10, 21, 26, 4.6, PEN, i + 3); } else if (s.length < 5) pen(g, s, x, y, Math.min(38, 116 / run(s, 1)), 50, s.length > 3 ? 5.8 : 6.8, PEN, i); else { pen(g, s.slice(0, -3), x, y - 17, 36, 30, 5.4, PEN, i); pen(g, s.slice(-3), x, y + 18, 37, 31, 5.2, PEN, i + 5); }
}), 2);

// ------------------------------------------------------------ 물건 여덟. 하나가 도형 하나와 그림 한 장이라 자리마다 갈아끼움
const oval = (g, col, x, y, rx, ry = rx, r = 0) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, r, 0, 7); g.fill(); };
const ln = (g, col, w, ...p) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const wash = (g, x, y, w, h, a, b, c) => { const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, a); q.addColorStop(0.5, b); q.addColorStop(1, c); g.fillStyle = q; g.fillRect(x, y, w, h); };
/** 도형 여럿을 하나로. [도형, 그림 안 자리 [x, y, w, h], 놓을 곳, 돌림, 크기]. 그늘은 여기서 구움 */
const join = (list, W, H, k = 1) => {
  const P = [], U = [], C = [], N = [], I = [], o = new T.Group(), v = new T.Vector3();
  for (const [g, [x, y, w, h], at = [0, 0, 0], rot = [0, 0, 0], s = [1, 1, 1]] of list) {
    const A = g.attributes, b = P.length / 3; o.position.set(...at); o.rotation.set(...rot); o.scale.set(...s); o.updateMatrixWorld(true);
    for (let i = 0; i < A.position.count; i += 1) {
      v.fromBufferAttribute(A.position, i).applyMatrix4(o.matrixWorld); P.push(v.x * k, v.y * k, v.z * k); U.push((x + A.uv.getX(i) * w) / W, 1 - (y + (1 - A.uv.getY(i)) * h) / H);
      v.fromBufferAttribute(A.normal, i).transformDirection(o.matrixWorld); N.push(v.x, v.y, v.z);
      const q = clamp(0.62 + v.y * 0.42 + v.z * 0.16 - v.x * 0.14), d = 1 - q * q * (3 - 2 * q); C.push(1 - 0.4 * d, 1 - 0.48 * d, 1 - 0.28 * d);
    }
    for (const i of g.index.array) I.push(i + b);
  }
  const r = new T.BufferGeometry(); for (const [n, a, c] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3]]) r.setAttribute(n, new T.Float32BufferAttribute(a, c)); r.setIndex(I); return r;
};
const HP = Math.PI / 2;
/** 그림을 고리 순서가 아니라 높이대로 입힘. 딱지와 얼굴이 안 늘어나게 */
const even = (g) => { const p = g.attributes.position, u = g.attributes.uv; let a = 9, b = -9; for (let i = 0; i < p.count; i += 1) { a = Math.min(a, p.getY(i)); b = Math.max(b, p.getY(i)); } for (let i = 0; i < p.count; i += 1) u.setY(i, clamp((p.getY(i) - a) / (b - a), 0.012, 0.988)); return g; };
const GOODS = [
  () => { // 곰인형. 한쪽 눈은 떨어져서 실로 꿰맴
    const f = '#b98a5e', d = '#8d6444', c = '#ecd3a6', H = [0, 0, 64, 40], B = [0, 40, 64, 24], F = [66, 2, 28, 28], S = [64, 32, 32, 32], Z = [96, 32, 32, 32];
    return [join([[stack([[0.34, 0.1, 0.1], [0.28, 0.18, 0.15], [0.14, 0.23, 0.2], [0.03, 0.2, 0.17], [0, 0.1, 0.1]], 14), B], [ball(0.22, 0, 16), H, [0, 0.46, 0.01], [0, 0, 0.06], [1.12, 0.96, 0.95]], [ball(0.08, 0, 10), S, [0, 0.41, 0.19], [0.3, 0, 0.06], [1.15, 0.8, 0.7]],
      ...[-1, 1].flatMap((s) => [[ball(0.082, 0, 10), F, [s * 0.185, 0.63 - s * 0.01, 0], [0, 0, 0], [1, 1, 0.6]], [ball(0.08, 0, 10), F, [s * 0.23, 0.22, 0.09], [-0.5, 0, s * 0.5], [0.95, 1.6, 0.95]], [ball(0.105, 0, 12), Z, [s * 0.17, 0.09, 0.2], [-0.1, s * 0.25, 0], [1, 1.05, 0.9]]])], 128, 64, 0.94),
    paint(128, 64, (g) => {
      wash(g, 0, 0, 128, 64, mix(f, '#ffffff', 0.12), f, mix(f, d, 0.4)); for (let i = 0; i < 150; i += 1) ln(g, i % 2 ? d : '#d1a578', 0.7, (i * 37) % 96, (i * 23) % 64, ((i * 37) % 96) + 1.2, ((i * 23) % 64) + 1.6);
      ln(g, d, 0.9, 32, 0, 32, 14); oval(g, '#2c2233', 24.6, 18.6, 2.5, 3); oval(g, '#ffffff', 23.8, 17.4, 0.8); ln(g, '#5a3a34', 1.3, 37.4, 16, 41.6, 21); ln(g, '#5a3a34', 1.3, 41.6, 16, 37.4, 21); // 단추 눈과 꿰맨 눈
      oval(g, c, 32, 54, 9.4, 8.6); g.fillStyle = '#7fa0b8'; g.fillRect(34, 50, 7, 7); g.setLineDash([1, 1]); g.strokeStyle = '#f6ecd6'; g.lineWidth = 0.7; g.strokeRect(34.6, 50.6, 5.8, 5.8); g.setLineDash([]); // 배와 덧댄 천
      wash(g, 64, 32, 32, 32, '#f3dfb8', c, '#d3b282'); oval(g, '#4a3340', 80, 43.4, 3.6, 2.2); ln(g, '#4a3340', 1, 80, 45, 80, 49, 77.4, 50.6); ln(g, '#4a3340', 1, 80, 49, 82.6, 50.6);
      oval(g, c, 112, 49, 5.6, 7); oval(g, '#d9a08c', 112, 51, 2.8, 2.6); for (const k of [-1, 0, 1]) oval(g, '#d9a08c', 112 + k * 2.6, 45.6 - (k ? 0 : 1), 1, 1.2);
    })];
  },
  () => { // 수박. 세모로 따 본 자리
    const L = [0, 0, 128, 56], S = [0, 58, 20, 6];
    return [join([[ball(0.33, 0, 22), L, [0, 0.32, 0], [0.1, 0, 0.05], [1.06, 0.96, 1]], [stack([[0.1, 0.012, 0.012, 0.07], [0.06, 0.018, 0.018, 0.015], [0, 0.03, 0.03]], 7), S, [0, 0.62, -0.03]]], 128, 64),
      paint(128, 64, (g) => {
        wash(g, 0, 0, 128, 56, '#86b765', '#6ea455', '#4d8148'); g.lineCap = 'round';
        for (let i = 0; i < 10; i += 1) { g.strokeStyle = '#2f5a3e'; g.beginPath(); for (let y = -1; y <= 57; y += 3.4) { g.lineWidth = 3.4; g.lineTo(i * 12.8 + 3 + ((Math.round(y / 3.4) + i) % 2 ? 1.9 : -1.9) * Math.sin((y / 56) * 3.1), y); } g.stroke(); }
        g.fillStyle = '#e9edc4'; g.beginPath(); g.moveTo(50, 18); g.lineTo(72, 20); g.lineTo(60, 38.6); g.fill(); g.fillStyle = '#d9525a'; g.beginPath(); g.moveTo(52.6, 19.6); g.lineTo(69, 21.2); g.lineTo(60, 35.6); g.fill(); for (const [x, y] of [[57, 23], [62, 23.6], [60, 28], [65.4, 23.4]]) oval(g, '#3a2430', x, y, 0.8, 1.2); // 따 본 자리
        oval(g, '#f7df6a', 78, 32, 5.4, 4); ln(g, '#b8503f', 1, 75, 32.6, 78, 30.4, 81, 32.6); g.fillStyle = '#8a7a4a'; g.fillRect(0, 57, 20, 7);
      })];
  },
  () => { // 고무신 한 켤레. 코에 꽃
    const A = [0, 0, 64, 64], one = stack([[0.31, 0.03, 0.05, 0, 0.02], [0.29, 0.085, 0.1, 0, 0.02], [0.14, 0.108, 0.1], [-0.06, 0.125, 0.085], [-0.2, 0.105, 0.07, 0, 0.015], [-0.29, 0.05, 0.045, 0, 0.06], [-0.325, 0.004, 0.004, 0, 0.1]], 16, 2.3);
    return [join([[one, A, [0.05, 0.27, -0.12], [-HP + 0.5, 0, 1.12], [1.35, 1.3, 1.5]], [one, A, [-0.03, 0.17, 0.14], [-HP + 0.34, 0, 0.92], [1.35, 1.3, 1.5]]], 64, 64),
      paint(64, 64, (g) => {
        wash(g, 0, 0, 64, 64, '#efe6e2', '#f7f0ec', '#fbf6f0'); g.fillStyle = '#d9cfd2'; g.fillRect(0, 0, 10, 64); g.fillRect(54, 0, 10, 64);
        oval(g, '#c96f86', 32, 18, 11, 21); oval(g, '#7d4a62', 32, 17, 8.6, 18); oval(g, '#e7c9b4', 32, 19, 6, 13); ln(g, '#c9b0a4', 0.8, 32, 9, 32, 28); // 벌어진 입과 깔창
        for (const [x, y] of [[32, 47], [24.6, 43], [39.4, 43]]) { for (let k = 0; k < 5; k += 1) oval(g, x === 32 ? '#d8637c' : '#e79aa8', x + Math.cos(k * 1.257) * 2.3, y + Math.sin(k * 1.257) * 2.1, 1.7, 1.5); oval(g, '#f2cf5a', x, y, 1.2); } oval(g, '#7f9d63', 27.6, 49.6, 2, 0.9, 0.6); oval(g, '#7f9d63', 36.4, 49.6, 2, 0.9, -0.6);
      })];
  },
  () => { // 찌그러진 양은 주전자
    const A = [0, 0, 96, 40], K = [0, 42, 20, 20], M = [22, 42, 30, 20];
    return [join([[stack([[0.36, 0.05, 0.05], [0.345, 0.17, 0.17], [0.27, 0.27, 0.27], [0.12, 0.31, 0.31], [0.03, 0.27, 0.27], [0, 0.1, 0.1]], 18), A], [stack([[0.425, 0.02, 0.02], [0.405, 0.12, 0.12], [0.35, 0.175, 0.175]], 14), M], [ball(0.036, 0, 8), K, [0, 0.455, 0]], [stack([[0.27, 0.035, 0.035, 0.13], [0.16, 0.045, 0.045, 0.06], [0, 0.09, 0.09]], 10), M, [0.24, 0.12, 0], [0, 0, -0.45]],
      [grid(14, 5, (i, j) => { const a = (i / 14) * Math.PI, b = (j / 5) * Math.PI * 2, r = 0.235 + Math.cos(b) * (i > 4 && i < 10 ? 0.03 : 0.013); return [Math.cos(a) * r, 0.33 + Math.sin(a) * r * 1.12, Math.sin(b) * (i > 4 && i < 10 ? 0.03 : 0.013), i > 4 && i < 10 ? 0.5 : 0.03, 0.5]; }), K]], 96, 64, 1.02),
    paint(96, 64, (g) => {
      wash(g, 0, 0, 96, 40, '#f7dd8a', '#e2b84e', '#a8773a'); for (let i = 0; i < 26; i += 1) ln(g, i % 3 ? '#c99a3e' : '#fbeeb8', 0.7, (i * 31) % 96, 6 + ((i * 13) % 28), ((i * 31) % 96) + 4 + (i % 4) * 2, 6.6 + ((i * 13) % 28));
      oval(g, '#b98a3a', 38, 20, 5, 3.4, 0.3); oval(g, '#f9e7a4', 39, 21.6, 3.6, 1.6, 0.3); oval(g, '#c4943c', 58, 26, 3.4, 2.2, -0.4); wash(g, 0, 33, 96, 7, 'rgba(70,48,50,0)', 'rgba(70,48,50,.55)', '#4c3a40'); ln(g, '#fff6d2', 1.6, 30, 8, 30, 15); // 찌그러진 자국과 그을음
      wash(g, 0, 42, 20, 20, '#6b4a48', '#54383c', '#3c2830'); g.fillStyle = '#b98f3e'; g.fillRect(0, 42, 3, 20); wash(g, 22, 42, 30, 20, '#fae7a0', '#dcb04a', '#b98438');
    })];
  },
  () => { // 붕어빵 봉지. 셋이 머리를 내밂
    const F = [0, 0, 48, 48], B = [50, 0, 62, 48], D = [114, 0, 14, 14], fish = even(stack([[0.3, 0.05, 0.02], [0.285, 0.09, 0.045], [0.21, 0.135, 0.065], [0.08, 0.17, 0.08], [-0.06, 0.13, 0.065], [-0.18, 0.05, 0.035], [-0.2, 0.05, 0.03]], 14, 2.2)), tail = even(stack([[0.31, 0.15, 0.012], [0.29, 0.17, 0.035], [0.2, 0.13, 0.04], [0.13, 0.065, 0.04], [0.04, 0.11, 0.06], [-0.1, 0.15, 0.07]], 14, 2.4));
    return [join([[fish, F, [-0.2, 0.39, -0.02], [0.05, 0.1, 0.34]], [fish, F, [0.21, 0.37, -0.01], [0.05, -0.15, -0.4]], [tail, [0, 48, 48, 16], [0.02, 0.42, 0.06], [0.08, 0, -0.04]], [even(stack([[0.3, 0.29, 0.17], [0.17, 0.27, 0.165], [0.02, 0.24, 0.155], [0, 0.2, 0.12]], 16, 5)), B], [stack([[0.29, 0.28, 0.16], [0.24, 0.01, 0.01]], 12, 5), D]], 128, 64, 0.92),
      paint(128, 64, (g) => {
        wash(g, 0, 48, 48, 16, '#e0a35a', '#d2924a', '#b87436'); for (let i = -3; i < 4; i += 1) ln(g, '#8a4f28', 1.1, 24 + i * 3.4, 48, 24 + i * 1.5, 55); ln(g, '#f3cf92', 1, 16, 48.8, 32, 48.8); for (let i = 0; i < 5; i += 1) { g.strokeStyle = '#9c5e2c'; g.beginPath(); g.arc(14 + i * 5, 59, 2.2, 0.2, 2.9); g.stroke(); }
        wash(g, 0, 0, 48, 48, '#c98a45', '#d99a52', '#b87436'); oval(g, '#eec07c', 24, 15, 7, 12); g.lineCap = 'round'; ln(g, '#8a4f28', 1.6, 15, 15, 19, 19, 25, 20, 31, 18, 33.6, 14);
        for (let j = 0; j < 5; j += 1) for (let i = 0; i < 4; i += 1) { g.strokeStyle = '#9c5e2c'; g.lineWidth = 1.2; g.beginPath(); g.arc(14.6 + i * 6 + (j % 2) * 3, 22 + j * 4.6, 2.8, 0.2, 2.9); g.stroke(); } // 아가미와 비늘
        oval(g, '#6b3a22', 26.6, 10.6, 3.2, 2.8); oval(g, '#fbe3b4', 26, 10, 1.3, 1.1); ln(g, '#6b3a22', 1.8, 13, 6, 21, 6.6); oval(g, '#4a2a2a', 18, 3.4, 3.4, 1.8); // 눈, 입, 삐져나온 팥
        wash(g, 50, 0, 62, 48, '#f3ead6', '#ece0c6', '#d6c4a4'); for (const [x, y, r] of [[66, 36, 5], [97, 14, 4], [92, 40, 6]]) { g.globalAlpha = 0.4; oval(g, '#c9a870', x, y, r, r * 0.7); } g.globalAlpha = 1; // 기름 밴 종이
        for (const x of [55, 107]) ln(g, '#cdb998', 1, x, 0, x + 1, 48); ln(g, '#b8503f', 1.6, 50, 7, 112, 7); ln(g, '#b8503f', 1.6, 50, 43, 112, 43); oval(g, '#b8503f', 81, 25, 11.6, 13); oval(g, '#f3ead6', 79.6, 25, 7, 5); g.fillStyle = '#f3ead6'; g.beginPath(); g.moveTo(84, 25); g.lineTo(90.6, 19.4); g.lineTo(90.6, 30.6); g.fill(); oval(g, '#b8503f', 76, 23.8, 1.1); g.fillStyle = '#5a3a30'; g.fillRect(114, 0, 14, 14);
      })];
  },
  () => { // 뚫어뻥. 새로 들어온 물건
    const R = [0, 0, 64, 40], W = [0, 42, 40, 22], L = [42, 42, 22, 22];
    return [join([[stack([[0.27, 0.04, 0.04], [0.255, 0.09, 0.09], [0.21, 0.11, 0.11], [0.16, 0.2, 0.2], [0.05, 0.25, 0.25], [0.02, 0.265, 0.265], [0, 0.25, 0.25]], 18), R], [stack([[0.66, 0.012, 0.012], [0.645, 0.032, 0.032], [0.26, 0.036, 0.036]], 10), W, [0, 0, 0], [0, 0, 0.06]], [grid(3, 1, (i, j) => [i * 0.06 - 0.01, 0.6 - j * 0.12 - i * 0.008, 0.04, i / 3, 1 - j]), L]], 64, 64),
      paint(64, 64, (g) => {
        wash(g, 0, 0, 64, 40, '#dd8a5e', '#c26a45', '#8d4238'); ln(g, '#f0b48c', 2, 24, 14, 22, 24, 23, 31); ln(g, '#8d4238', 1.2, 0, 13, 64, 13); ln(g, '#a5523c', 1, 0, 33, 64, 33); for (let i = 0; i < 12; i += 1) oval(g, '#a5523c', (i * 23) % 64, 18 + ((i * 7) % 14), 1, 0.7);
        wash(g, 0, 42, 40, 22, '#e9cf9c', '#d8b67c', '#c09a62'); for (let i = 0; i < 8; i += 1) ln(g, '#b88f58', 0.6, i * 5 + 2, 42, i * 5 + 1, 64); g.fillStyle = '#fbf3da'; g.fillRect(42, 42, 22, 22); g.strokeStyle = '#c2504a'; g.lineWidth = 1.6; g.strokeRect(43.4, 43.4, 19.2, 19.2); pen(g, '신', 53, 53, 11, 12, 2, '#c2504a', 3);
      })];
  },
  () => { // 소주병에 담은 기름 두 병
    const A = [0, 0, 128, 96], C = [0, 100, 20, 10], one = even(stack([[0.5, 0.04, 0.04], [0.42, 0.042, 0.042], [0.36, 0.1, 0.1], [0.32, 0.125, 0.125], [0.02, 0.125, 0.125], [0, 0.1, 0.1]], 16)), cap = stack([[0.575, 0.03, 0.03], [0.565, 0.05, 0.05], [0.49, 0.054, 0.054]], 10);
    return [join([[one, A, [-0.14, 0, 0.02], [0, 0.1, 0.03]], [cap, C, [-0.14, 0, 0.02], [0, 0, 0.03]], [one, A, [0.14, 0, 0.05], [0, -0.12, -0.04]], [cap, C, [0.14, 0, 0.05], [0, 0, -0.04]]], 128, 112, 1.12),
      paint(128, 112, (g) => {
        wash(g, 0, 0, 128, 30, '#dce8d4', '#c9d8b8', '#b9a868'); wash(g, 0, 26, 128, 72, '#c4823a', '#a5602c', '#7a4022'); ln(g, '#f6d79a', 2.4, 36, 38, 36, 90); g.fillStyle = '#d9c7a4'; g.fillRect(41, 42, 46, 47); g.fillStyle = '#f8f0dc'; g.fillRect(41, 41, 46, 46); pen(g, '기', 64, 52.6, 24, 17, 4, PEN, 2); pen(g, '름', 64, 75, 27, 20, 3.2, PEN, 4);
        wash(g, 0, 98, 20, 14, '#e9d9a0', '#cda85a', '#a57c3c');
      })];
  },
  () => { // 돌하르방. 무표정
    const B = [0, 0, 64, 34], H = [0, 34, 64, 30], S = [66, 0, 30, 30], st = '#b3adae', dk = '#625c6a';
    return [join([[even(stack([[0.36, 0.12, 0.11], [0.31, 0.22, 0.17], [0.12, 0.25, 0.19], [0, 0.225, 0.175]], 14, 2.5)), B], [even(stack([[0.6, 0.12, 0.11], [0.54, 0.178, 0.15], [0.38, 0.18, 0.15], [0.32, 0.13, 0.11]], 14, 2.4)), H], [stack([[0.75, 0.02, 0.02], [0.735, 0.1, 0.1], [0.61, 0.145, 0.13], [0.59, 0.24, 0.2], [0.565, 0.23, 0.19]], 14), S], [ball(0.05, 0, 8), S, [0, 0.45, 0.16], [0, 0, 0], [0.8, 1.35, 0.8]],
      ...[-1, 1].flatMap((s) => [[ball(0.045, 0, 8), S, [s * 0.082, 0.5, 0.125], [0, 0, 0], [1.1, 1, 0.7]], [ball(0.06, 0, 8), S, [s * 0.17, 0.46, 0], [0, 0, 0], [0.5, 1.4, 0.8]], [ball(0.07, 0, 8), S, [s * 0.09, 0.2 - s * 0.045, 0.17], [0, 0, s * 0.3], [1.45, 0.75, 0.7]]])], 96, 64, 0.9),
    paint(96, 64, (g) => {
      wash(g, 0, 0, 96, 34, '#c9c3c0', st, '#948d94'); wash(g, 0, 34, 66, 30, '#bdb7b6', st, '#9b949a'); for (let i = 0; i < 130; i += 1) oval(g, ['#7a7480', '#8c8690', '#d6d0cc'][i % 3], (i * 29.3) % 96, (i * 17.7) % 64, 0.6 + (i % 4) * 0.22, 0.5 + (i % 3) * 0.2); // 구멍 난 돌
      for (const [x, y, r] of [[8, 28, 5], [50, 30, 6], [76, 24, 5]]) { g.globalAlpha = 0.55; oval(g, '#8fa06e', x, y, r, 2.4); } g.globalAlpha = 1; for (const s of [-1, 1]) { ln(g, dk, 1.4, 32 + s * 11, 9, 32 + s * 12.4, 22); oval(g, dk, 32 + s * 5.3, 45.4, 4.2, 4.6); ln(g, dk, 1.4, 32 + s * 3.4, 50.4, 32 + s * 5.6, 55); } ln(g, dk, 2, 27.4, 57.4, 36.6, 57.4); // 눈두덩과 다문 입
    })];
  },
];
const kind = (i, j) => (i * 3 + j) % 8;

// ------------------------------------------------------------ 시장 골목
/** 골목 위로 조금 보이는 하늘. 줄로 칠하고 구름은 동그라미를 겹침 */
const air = () => pix(256, 128, (g, d) => {
  const C = ['#69b4ee', '#7fc2f3', '#98d0f6', '#b2ddf9', '#cbe8fb', '#def1fd']; for (let y = 0; y < 128; y += 1) { const k = Math.min(4.99, y / 22), i = Math.floor(k), f = k - i; d(0, y, C[f > 0.75 && y % 2 ? i + 1 : i], 256, 1); }
  for (const [x, y, w] of [[60, 78, 30], [178, 90, 38], [236, 60, 20]]) for (const [o, col] of [[2, '#cfe3f6'], [0, '#ffffff']]) for (const [a, b, r] of [[-0.8, 0, 0.36], [-0.3, -0.24, 0.5], [0.3, -0.16, 0.44], [0.8, 0, 0.34]]) { const q = r * w; for (let j = Math.ceil(-q); j < q; j += 1) { const yy = Math.round(y + b * w + j) + o; if (yy > y + 4) break; const h = Math.round(Math.sqrt(q * q - j * j)); d(Math.round(x + a * w) - h, yy, col, h * 2, 1); } }
});
const awning = (a, b) => mat(pix(64, 16, (g, d) => { for (let x = 0; x < 64; x += 16) { d(x, 0, a, 8, 16); d(x + 8, 0, b, 8, 16); } d(0, 0, 'rgba(255,255,255,.25)', 64, 2); for (let i = 0; i < 9; i += 1) d((i * 23) % 64, 3 + ((i * 5) % 10), 'rgba(120,90,110,.16)', 5, 1); }));
const alley = () => {
  const g = new T.Group(); let q = 11; const R = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
  const flat = (w, h, m, p) => { const o = mesh(new T.PlaneGeometry(w, h), m, p); g.add(o); return o; }, box = (w, h, d, m, p) => { const o = mesh(new T.BoxGeometry(w, h, d), m, p); g.add(o); return o; };
  const floor = flat(26, 22, mat(((t) => { t.repeat.set(9, 8); return t; })(pix(64, 64, (c, d) => { d(0, 0, '#c9c2c6', 64, 64); for (let y = 0; y < 64; y += 16) for (let x = 0; x < 64; x += 32) { const o = (y / 16) % 2 ? 16 : 0; d((x + o) % 64, y, mix('#c9c2c6', '#8f8496', R() * 0.22), 31, 15); d((x + o) % 64, y, '#d8d2d4', 31, 1); } for (let i = 0; i < 40; i += 1) d(Math.floor(R() * 64), Math.floor(R() * 64), '#b3aab2', 2, 1); }))), [0, 0, -4]); floor.rotation.x = -HP;
  /** 가게 하나. 유리 안 물건은 art 가 그림 */
  const shop = (x, w, name, sg, ink, st, art, turn) => {
    const into = g.children.length;
    flat(w, 2.3, mat(pix(168, 92, (c, d) => { d(0, 0, '#e9dfd2', 168, 92); art(c, d); d(0, 0, 'rgba(70,50,90,.20)', 168, 14); for (const k of [0, 55, 111, 165]) d(k, 0, '#b9a99c', 3, 92); d(0, 88, '#a99a92', 168, 4); })), [x, 1.15, -3.2]);
    const s = mat(pix(168, 32, (c, d) => { d(0, 0, sg, 168, 32); d(0, 0, mix(sg, '#ffffff', 0.4), 168, 2); d(0, 29, mix(sg, '#3a2850', 0.3), 168, 3); word(c, name, 84 - Math.sign(x) * 34, 17, 26, ink); for (let i = 0; i < 12; i += 1) d(Math.floor(R() * 168), 2 + Math.floor(R() * 26), mix(sg, '#6a5a50', 0.25), 2, 3); }));
    box(w, 0.72, 0.2, s, [x, 2.95, -3.1]); const a = flat(w + 0.1, 0.9, st, [x, 2.42, -2.72]); a.rotation.x = -1.02; flat(w + 0.1, 0.2, st, [x, 2.1, -2.34]);
    box(w, 3.4, 1, mat(pix(96, 72, (c, d) => { d(0, 0, '#dccabc', 96, 72); for (let y = 0; y < 72; y += 6) { d(0, y, '#c9b4a8', 96, 1); for (let k = (y / 6) % 2 ? 6 : 0; k < 96; k += 12) d(k, y, '#c9b4a8', 1, 6); } for (const k of [10, 56]) { d(k, 38, '#f3ece4', 28, 24); d(k + 2, 40, '#8fb2c4', 24, 20); d(k + 2, 40, '#b7d2dc', 10, 20); d(k + 13, 38, '#f3ece4', 2, 24); } })), [x, 5, -3.7]);
    if (turn) { const j = new T.Group(); j.add(...g.children.slice(into)); j.position.set(...turn.slice(0, 3)); j.rotation.y = turn[3]; g.add(j); }
  };
  shop(-3.35, 4.6, '신발', '#f1e2b8', '#7a4a52', awning('#e9a37c', '#fbf0e0'), (c, d) => { // 신발장
    for (let y = 16; y < 74; y += 14) { for (let x = 6; x < 162; x += 12) { const k = ['#c9808a', '#8f9cc0', '#d8b070', '#9a8478', '#e6e0da', '#a8b48c'][Math.floor(R() * 6)]; for (const o of [0, 5]) { d(x + o, y + 6, k, 4, 6); d(x + o, y + 3, mix(k, '#3a2850', 0.25), 4, 3); d(x + o + 1, y + 7, mix(k, '#ffffff', 0.4), 1, 3); } } d(3, y + 12, '#c4ac94', 162, 2); }
    for (let x = 4; x < 160; x += 20) { d(x, 76, '#d9c4a4', 18, 12); d(x, 76, '#c2a884', 18, 2); d(x + 5, 79, '#f7f0e2', 8, 5); }
  });
  shop(3.35, 4.6, '떡집', '#d9a8a0', '#fff4e4', awning('#a9b58a', '#fbf4e4'), (c, d) => { // 시루와 떡판
    for (let y = 18; y < 62; y += 15) { for (let x = 6; x < 160; x += 18) { const k = ['#f3e3ea', '#dfe6c4', '#f5e6b4', '#e6c4b4', '#f7f3ec', '#cdb4a4'][Math.floor(R() * 6)]; d(x, y + 2, '#fbf7f0', 16, 10); for (let i = 0; i < 6; i += 1) { d(x + 1 + (i % 3) * 5, y + 3 + (i > 2 ? 4 : 0), k, 4, 3); d(x + 1 + (i % 3) * 5, y + 5 + (i > 2 ? 4 : 0), mix(k, '#7a5a6a', 0.3), 4, 1); } } d(3, y + 12, '#b99c84', 162, 2); }
    for (let x = 8; x < 156; x += 38) { d(x, 64, '#a9775a', 30, 24); d(x, 64, '#c49472', 30, 3); d(x, 75, '#8a5c46', 30, 2); d(x + 3, 60, '#f7f0e6', 24, 4); }
  });
  const dish = (list, h) => (c, d) => { for (let y = 18; y < 78; y += h) { for (let x = 6; x < 158; x += 13) { const k = list[Math.floor(R() * list.length)]; for (let i = 0; i < 4; i += 1) { d(x + i * 0.5, y + h - 5 - i * 2, k, 10 - i, 2); d(x + i * 0.5, y + h - 4 - i * 2, mix(k, '#5a4a60', 0.35), 10 - i, 1); } } d(3, y + h - 3, '#b99c84', 162, 2); } };
  shop(0, 4.4, '그릇', '#b7c4b8', '#4a5a5a', awning('#d8b87a', '#fbf4e4'), dish(['#e8e2dc', '#c9b27a', '#b8c4cc', '#d8a89a'], 15), [7.2, 0, 1.1, -0.75]); shop(0, 4.4, '이불', '#c4b4cc', '#5a3f64', awning('#b8a4c4', '#fbf4e4'), dish(['#d9a0a4', '#a8b4d0', '#e0cc94', '#a9bc9a', '#c9a8c8'], 12), [-7.2, 0, 1.1, 0.75]);
  // 골목 안쪽. 멀리 보이는 집과 건너질러 맨 전구
  const far = (x, z, w, h, col, roof) => { box(w, h, 2, mat(pix(48, 64, (c, d) => { d(0, 0, col, 48, 64); for (const [a, b] of [[7, 8], [28, 8], [7, 32], [28, 32]]) { d(a, b, '#fbf6f0', 13, 14); d(a + 1, b + 1, '#9dbccc', 11, 12); d(a + 1, b + 1, '#c4dbe2', 4, 12); } })), [x, h / 2, z]); box(w * 1.1, 0.24, 2.2, mat(pix(8, 4, (c, d) => { d(0, 0, roof, 8, 4); d(0, 3, mix(roof, '#3a2850', 0.25), 8, 1); })), [x, h, z]); };
  far(-1.5, -9, 2.6, 3.1, '#efdcc6', '#c98f78'); far(1.5, -11, 2.8, 3.6, '#e6d6e0', '#9a90b4'); far(0, -15, 4, 2.6, '#dfe6d4', '#b48a78');
  const wire = new T.LineBasicMaterial({ color: '#6a5a70' }), glow = new T.MeshBasicMaterial({ color: '#fff0b8' }), sock = new T.MeshBasicMaterial({ color: '#5a4a58' }), bg = ball(0.075, 0, 8), sg = ball(0.05, 0, 6);
  for (const [z, y, n] of [[-1.7, 3.6, 7]]) { const p = []; for (let i = 0; i <= n * 2; i += 1) { const k = i / (n * 2), x = (k - 0.5) * 8, yy = y - Math.sin(((k * n) % 3) / 3 * Math.PI) * 0.3; p.push(new T.Vector3(x, yy, z)); if (i % 2) { const b = new T.Mesh(bg, glow); b.position.set(x, yy - 0.13, z); g.add(b); const s = new T.Mesh(sg, sock); s.position.set(x, yy - 0.05, z); g.add(s); } } g.add(new T.Line(new T.BufferGeometry().setFromPoints(p), wire)); }
  // 고무 대야, 의자, 박스
  const tub = mat(pix(32, 16, (c, d) => { d(0, 0, '#a8564c', 32, 16); d(0, 0, '#c47a6a', 32, 2); d(0, 8, '#8f453f', 32, 1); d(0, 13, '#7d3a38', 32, 3); })), leaf = mat(pix(16, 16, (c, d) => { d(0, 0, '#7f9d63', 16, 16); for (let i = 0; i < 40; i += 1) d(Math.floor(R() * 16), Math.floor(R() * 16), ['#a5bd7c', '#5f7f50', '#93ae70'][i % 3], 2, 2); }));
  for (const [x, z, k] of [[-3.1, -1.7, 1], [3.5, -1.9, 1.1], [-4.4, -1.9, 0.9]]) { g.add(mesh(loft([[0.36 * k, 0.5 * k, 0.5 * k], [0.32 * k, 0.46 * k, 0.46 * k], [0, 0.34 * k, 0.34 * k]], 14), tub, [x, 0, z])); g.add(mesh(ball(0.42 * k, 0, 9), leaf, [x, 0.3 * k, z])).scale.y = 1; }
  const carton = mat(pix(32, 24, (c, d) => { d(0, 0, '#cfa87c', 32, 24); d(0, 11, '#e2c79c', 32, 3); d(0, 0, '#b98f64', 32, 1); d(4, 16, '#a87c54', 8, 1); d(4, 18, '#a87c54', 5, 1); d(24, 3, '#a87c54', 4, 5); })); box(0.9, 0.6, 0.6, carton, [3.3, 0.3, -2.1]).rotation.y = -0.15;
  g.traverse((o) => { if (o.material?.gradientMap) o.material.color.set('#d2c5d2'); }); // 골목은 그늘. 좌판이 밝음
  return g;
};

// ------------------------------------------------------------ 값표, 팻말, 바가지, 지갑
/** 찢은 박스. 가장자리로 골이 드러나고 색판에 테이프로 붙임 */
const tagArt = (i) => paint(148, 94, (g, W, H) => {
  const c = BTN[i]; let q = i * 97 + 31; const R = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
  g.fillStyle = mix(c, '#2a2040', 0.45); g.beginPath(); g.roundRect(1, 2, W - 2, H - 3, 8); g.fill(); g.fillStyle = c; g.beginPath(); g.roundRect(1, 1, W - 2, H - 5, 8); g.fill(); ln(g, mix(c, '#ffffff', 0.45), 1.6, 9, 3, W - 9, 3);
  const edge = (o) => { g.beginPath(); for (let x = 8; x <= W - 8; x += 5) g.lineTo(x, 9 + o + R() * 1.6); for (let y = 12; y <= H - 13; y += 5) g.lineTo(W - 8 - o - R() * 2.4, y); for (let x = W - 8; x >= 8; x -= 5) g.lineTo(x, H - 11 - o - R() * 2.6); for (let y = H - 13; y >= 12; y -= 5) g.lineTo(8 + o + R() * 1.6, y); g.closePath(); };
  edge(0); g.fillStyle = '#b98d5e'; g.fill(); g.save(); g.clip(); for (let x = 6; x < W; x += 3) ln(g, '#8f6640', 1, x, H - 15, x, H - 8); g.restore(); // 찢긴 골
  edge(2.6); g.fillStyle = '#f1ddb4'; g.fill(); g.save(); g.clip(); g.globalAlpha = 0.5; for (let y = 14; y < H; y += 5) ln(g, '#e3c897', 0.9, 6, y, W - 6, y + R()); g.globalAlpha = 0.16; for (let k = 0; k < 2; k += 1) { ln(g, '#8a5a3a', 2, W - 26 + k * 8, 28, W - 26 + k * 8, 17); ln(g, '#8a5a3a', 2, W - 29 + k * 8, 20, W - 26 + k * 8, 16, W - 23 + k * 8, 20); } g.restore(); g.globalAlpha = 1; // 박스에 찍혀 있던 화살표
  for (const [x, r] of [[22, -0.16], [W - 22, 0.12]]) { g.save(); g.translate(x, 8); g.rotate(r); g.fillStyle = 'rgba(255,250,225,.86)'; g.fillRect(-12, -5, 24, 10); ln(g, 'rgba(190,170,130,.6)', 0.7, -12, 3.4, 12, 3.4); g.restore(); } // 테이프
});
const BURST = (g, cx, cy, rx, ry, n, d) => { g.beginPath(); for (let i = 0; i < n * 2; i += 1) { const a = (i / (n * 2)) * Math.PI * 2, k = i % 2 ? d : 1 - (i % 4 ? 0.05 : 0); g.lineTo(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k); } g.closePath(); };
const signArt = (cheap) => paint(192, 80, (g, W, H) => {
  if (cheap) { // 노란 별 모양 특가 종이
    g.fillStyle = PEN; BURST(g, 96, 41, 95, 39, 17, 0.8); g.fill(); g.fillStyle = '#ffd23c'; BURST(g, 96, 40, 91, 36.4, 17, 0.8); g.fill(); g.fillStyle = '#fff3a8'; BURST(g, 96, 40, 74, 28, 17, 0.88); g.fill();
    pen(g, '싼 거', 96, 40, 37, 41, 8.4, '#e0492e', 5);
  } else { // 자줏빛 판에 금테
    const plate = (o) => { g.beginPath(); const [a, b, c, d, r] = [6 + o, 4 + o, W - 6 - o, H - 5 - o, 11]; g.moveTo(a + r, b); g.lineTo(c - r, b); g.arc(c, b, r, Math.PI, HP, true); g.lineTo(c, d - r); g.arc(c, d, r, -HP, Math.PI, true); g.lineTo(a + r, d); g.arc(a, d, r, 0, -HP, true); g.lineTo(a, b + r); g.arc(a, b, r, HP, 0, true); g.closePath(); };
    plate(-3); g.fillStyle = PEN; g.fill(); plate(0); g.fillStyle = fade(g, H, [[0, '#fff0b0'], [0.4, '#eebf4a'], [1, '#b67a2a']]); g.fill(); plate(4); g.fillStyle = fade(g, H, [[0, '#6f4aa0'], [1, '#43286c']]); g.fill(); plate(7); g.strokeStyle = '#e8c05a'; g.lineWidth = 1; g.stroke();
    pen(g, '비싼 거', 96, 42, 36, 40, 9.4, '#2c1648', 8); pen(g, '비싼 거', 96, 40, 36, 40, 6.4, '#ffe07a', 8);
  }
});
/** 지갑. 똑딱이 동전 지갑. 여닫는 뚜껑은 lid */
const wallet = (() => {
  let m; return () => {
    m ??= { a: skinOf(paint(48, 32, (g) => { wash(g, 0, 0, 48, 32, '#d98a92', '#c86a78', '#9c4860'); for (let y = 0; y < 5; y += 1) for (let x = 0; x < 8; x += 1) { const [a, b] = [x * 6 + (y % 2) * 3, 5 + y * 6]; ln(g, '#a84f66', 0.7, a - 3, b, a, b - 3, a + 3, b, a, b + 3, a - 3, b); oval(g, '#f3c9c4', a, b, 0.9); } })), z: skinOf(paint(16, 16, (g) => wash(g, 0, 0, 16, 16, '#fff0b4', '#e6bb52', '#a8782e'))),
      g1: stack([[0.02, 0.17, 0.05], [-0.06, 0.225, 0.085], [-0.19, 0.22, 0.09], [-0.27, 0.13, 0.05]], 14, 2.4), g2: stack([[0.03, 0.165, 0.055], [0.0, 0.18, 0.06], [-0.02, 0.17, 0.055]], 14, 3), g3: ball(0.04, 0, 8), g4: stack([[0.08, 0.13, 0.02], [0.0, 0.17, 0.045]], 12) };
    const w = new T.Group(), lid = new T.Group(), put = (to, g, k, ...p) => { const o = new T.Mesh(g, k); o.castShadow = true; o.position.set(...p); to.add(o); };
    put(w, m.g1, m.a, 0, 0, 0); put(w, m.g2, m.z, 0, 0.02, 0); lid.position.set(0, 0.03, -0.04); put(lid, m.g4, m.a, 0, 0, 0.03); put(lid, m.g3, m.z, -0.03, 0.1, 0.05); put(lid, m.g3, m.z, 0.04, 0.1, 0.03); w.add(lid); return { w, lid };
  };
})();

class Price {
  constructor() {
    const s = this.s = new T.Scene(); s.background = air(); s.background.repeat.set(0.62, 0.8); s.background.offset.set(0.3, 0.2); s.add(alley()); lights(s, 8);
    this.folk = new Folk(s, { scale: 1.22, init: (p) => { p.g.updateMatrixWorld(true); p.nk = p.head.matrixWorld.elements[13]; const o = wallet(); o.w.position.set(0, -0.12, 0.04); o.w.rotation.order = 'ZYX'; p.arms[0].b.add(o.w); p.purse = o; } });
    // 좌판. 꽃무늬 비닐을 덮은 나무 상
    const vinyl = pix(64, 64, (g, d) => { d(0, 0, '#f3ead8', 64, 64); for (let i = 0; i < 64; i += 16) { d(i, 0, '#e9dcc4', 8, 64); } for (const [x, y] of [[10, 12], [42, 8], [26, 34], [56, 40], [8, 52], [40, 56]]) { for (const [a, b] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) d(x + a - 1, y + b - 1, '#d9a0a4', 3, 3); d(x - 1, y - 1, '#e8c878', 2, 2); d(x + 5, y + 4, '#a9b890', 3, 2); } });
    const v1 = vinyl.clone(); v1.needsUpdate = true; v1.repeat.set(5, 1.4); s.add(mesh(new T.BoxGeometry(4.7, 0.07, 1.36), mat(v1), [0, 0.88, 0.22]));
    const slat = (n, c, txt) => mat(pix(128, 64, (g, d) => { d(0, 0, '#4a3634', 128, 64); const h = 64 / n; for (let i = 0; i < n; i += 1) { const y = Math.round(i * h), k = mix(c, i % 2 ? '#6a4a40' : '#c9a07a', 0.12); d(0, y, k, 128, h - 2); d(0, y, mix(k, '#ffffff', 0.18), 128, 1); d(0, y + h - 3, mix(k, '#3a2430', 0.3), 128, 1); for (let j = 0; j < 7; j += 1) d((j * 37 + i * 19) % 118, y + 2 + ((j * 5) % (h - 5)), mix(k, '#3a2430', 0.18), 9, 1); for (const x of [5, 122]) d(x, y + h / 2 - 1, '#3a2c34', 2, 2); } if (txt) { d(48, 20, mix(c, '#f6e6c8', 0.55), 32, 22); word(g, txt, 64, 32, 15, '#a8504a'); } }));
    s.add(mesh(new T.BoxGeometry(4.5, 0.86, 1.2), slat(4, '#8f6a56'), [0, 0.43, 0.2])); const cr = slat(3, '#a57e60', '배'); for (const k of [-1, 1]) for (const y of [0, 1]) { const b = mesh(new T.BoxGeometry(1.62, 0.7, 0.8), cr, [k * (1.98 + y * 0.03), 0.36 + y * 0.72, -1.4]); b.rotation.y = k * (y ? -0.06 : 0.05); s.add(b); } // 나무 상과 배 궤짝
    const at = new T.MeshBasicMaterial({ map: valArt(), transparent: true, depthWrite: false });
    this.vals = VAL.map((_, i) => { const g = new T.PlaneGeometry(1.14, 0.64), u = (i % 8) / 8, v = 1 - Math.floor(i / 8) / 9; g.setAttribute('uv', new T.Float32BufferAttribute([u, v, u + 1 / 8, v, u, v - 1 / 9, u + 1 / 8, v - 1 / 9], 2)); return g; });
    const goods = this.goods = GOODS.map((f) => { const [g, m] = f(); return [g, skinOf(m)]; });
    const thing = () => { const o = new T.Mesh(goods[0][0], goods[0][1]); o.castShadow = true; s.add(o); return o; };
    const back = mat(pix(2, 2, (g, d) => d(0, 0, '#8a6a50', 2, 2)));
    const mark = [paint(96, 64, (g) => { g.lineCap = 'round'; g.strokeStyle = '#e02c34'; g.lineWidth = 5; g.beginPath(); for (let a = -2; a < 5; a += 0.2) g.lineTo(48 + Math.cos(a) * (41 - a * 0.7), 32 + Math.sin(a) * (26 - a * 0.5)); g.stroke(); }), paint(96, 64, (g) => { g.lineCap = 'round'; ln(g, '#e02c34', 8, 18, 9, 78, 56); ln(g, '#e02c34', 8, 79, 8, 17, 55); })].map((m) => new T.MeshBasicMaterial({ map: m, transparent: true, depthWrite: false }));
    const tag = (i) => { const g = new T.Group(), face = mesh(new T.PlaneGeometry(1.34, 0.85), mat(tagArt(i), { alphaTest: 0.5 })), txt = new T.Mesh(this.vals[0], at), mk = new T.Mesh(new T.PlaneGeometry(1.3, 0.82), mark[0]), b = mesh(new T.PlaneGeometry(1.3, 0.8), back, [0, 0, -0.012]); txt.position.set(0, 0.0, 0.012); mk.position.z = 0.03; mk.renderOrder = 2; g.add(face, txt, mk, b); s.add(g); return { g, txt, mk, face }; };
    this.mark = mark;
    this.col = [0, 1, 2].map((i) => {
      const o = tag(i), c = BTN[i], bk = new T.Group();
      const weave = mat(pix(160, 24, (g, d) => { d(0, 0, c, 160, 24); d(0, 0, mix(c, '#ffffff', 0.4), 160, 3); d(0, 3, mix(c, '#2a2040', 0.3), 160, 1); for (let x = 0; x < 160; x += 5) for (const y of [7, 13]) { d(x, y, mix(c, '#2a2040', 0.55), 3, 4); d(x, y + 4, mix(c, '#ffffff', 0.25), 3, 1); } d(0, 20, mix(c, '#2a2040', 0.25), 160, 4); }));
      const inn = mat(pix(4, 4, (g, d) => d(0, 0, mix(c, '#2a2040', 0.4), 4, 4))); bk.add(mesh(loft([[0.25, 0.585, 0.44], [0.22, 0.58, 0.435], [0.02, 0.45, 0.33], [0, 0.3, 0.2]], 22, (x, y, z, u) => [u, clamp(y / 0.25, 0.02, 0.98)]), weave)); bk.add(mesh(loft([[0.245, 0.565, 0.42], [0.05, 0.43, 0.31], [0.05, 0.01, 0.01]], 18), inn)); bk.position.set(X[i], 0.915, 0.36); s.add(bk);
      return { ...o, bk, it: thing() };
    });
    this.hug = thing(); this.price = tag(0); this.price.b = [0, 1, 2].map((i) => this.col[i].face.material); // 끌어안은 물건과 거기 달린 값표
    this.pile = Array.from({ length: 12 }, thing);
    // 팻말
    const sg = this.sign = new T.Group(); sg.position.set(0, 3.2, 0.34); s.add(sg); this.say = [true, false].map((c) => mat(signArt(c), { alphaTest: 0.5 })); this.plate = mesh(new T.PlaneGeometry(1.78, 0.74), this.say[0], [0, -0.4, 0]); sg.add(this.plate);
    const rope = mat(pix(2, 8, (g, d) => { d(0, 0, '#c9b088', 2, 8); d(0, 0, '#a58a62', 2, 3); })); for (const x of [-0.6, 0.6]) sg.add(mesh(loft([[0.6, 0.016, 0.016], [-0.16, 0.016, 0.016]], 5), rope, [x, 0, -0.02]));
    const roof = awning('#e8a06a', '#fbf2e2'); { const a = mesh(new T.PlaneGeometry(6.4, 1.3), roof, [0, 3.5, -0.12]); a.rotation.x = -1.2; a.castShadow = false; s.add(a); const f = mesh(grid(64, 1, (i, j) => [(i / 64 - 0.5) * 6.4, 3.29 - j * (0.12 + Math.abs(Math.sin((i / 64) * Math.PI * 16)) * 0.06), 0.46, i / 64, 1 - j]), roof); f.castShadow = false; s.add(f); }
    // 바가지
    this.bowl = new T.Group(); this.bowl.rotation.order = 'ZXY'; { const m = skinOf(paint(128, 48, (g) => { wash(g, 0, 0, 128, 48, '#e6b468', '#d1954a', '#a8682f'); for (let i = 0; i < 40; i += 1) ln(g, i % 2 ? '#b97c3a' : '#e9c07c', 0.8, (i * 41) % 128, (i * 17) % 46, ((i * 41) % 128) + 2, ((i * 17) % 46) + 5); ln(g, '#8a5228', 1, 90, 48, 88, 40, 91, 34); g.fillStyle = '#7d4a28'; g.fillRect(0, 45.6, 128, 2.4); pen(g, '바가지', 64, 27, 13, 15, 2.6, '#5a2f22', 3); }));
      const o = new T.Mesh(stack([[0.46, 0.04, 0.04], [0.44, 0.2, 0.2], [0.36, 0.42, 0.42], [0.2, 0.6, 0.6], [0, 0.68, 0.68]], 22), m); o.castShadow = true; const n = new T.Mesh(stack([[0.13, 0.02, 0.02, 0.05], [0.06, 0.035, 0.035, 0.01], [0, 0.06, 0.06]], 8), m); n.position.y = 0.44; this.bowl.add(o, n); } s.add(this.bowl);
    // 나방
    this.moth = new T.Group(); { const m = new T.MeshBasicMaterial({ map: paint(32, 32, (g) => { g.fillStyle = '#8f7a6a'; g.beginPath(); g.moveTo(1, 18); g.quadraticCurveTo(8, 1, 31, 2); g.quadraticCurveTo(30, 18, 19, 20); g.quadraticCurveTo(24, 29, 13, 31); g.quadraticCurveTo(4, 30, 1, 18); g.fill(); g.fillStyle = '#f0e2c8'; g.beginPath(); g.moveTo(2, 18); g.quadraticCurveTo(9, 4, 28, 4); g.quadraticCurveTo(27, 16, 17, 18); g.quadraticCurveTo(21, 27, 13, 29); g.quadraticCurveTo(5, 28, 2, 18); g.fill(); oval(g, '#6e5648', 18, 10.6, 3.6); oval(g, '#f3e6cc', 18, 10.6, 1.8); oval(g, '#8f7a6a', 13, 23, 2); }), alphaTest: 0.5, side: T.DoubleSide });
      this.wing = [-1, 1].map((k) => { const j = new T.Group(), g = new T.PlaneGeometry(0.4, 0.4), o = new T.Mesh(g, m); o.position.set(k * 0.2, 0.03, 0); o.scale.x = k; j.add(o); this.moth.add(j); return j; }); this.moth.add(new T.Mesh(stack([[0.09, 0.015, 0.015], [0.05, 0.035, 0.035], [-0.12, 0.02, 0.02]], 7), new T.MeshBasicMaterial({ color: '#6e5a50' }))); } s.add(this.moth);
    this.cam = new T.PerspectiveCamera(29, 4 / 3, 0.1, 80);
  }

  load(o, k) { [o.geometry, o.material] = this.goods[k]; o.visible = true; }

  /** st: 규칙의 상태 그대로 */
  go(t, st, d, who = 0, mem = {}, pose = -1) {
    const n = d.list.length, x = st.keys ? t - st.keyAt : 9, b = st.pick ?? 1, was = (st.i - 1 + n) % n;
    const bad = st.keys > 0 && st.stun > st.keyAt + 0.01, ok = st.keys > 0 && !bad, late = bad && x < OLD;
    const now = d.list[late ? was : st.i], xq = late ? 9 : bad ? x - OLD : x; // xq 는 지금 문제가 나온 지
    if (!mem.got || st.keys < mem.n) mem.got = []; mem.n = st.keys; if (ok) mem.got[st.score - 1] = kind(was, b);
    // 값표와 소쿠리
    this.col.forEach((o, i) => {
      const v = now.v[i], pick = late && i === b, right = late && i === d.list[was].ans, z = kick(xq - i * 0.02, 0.16), hit = i === b ? kick(x, 0.2) : 0;
      o.txt.geometry = this.vals[(v / 500 - 4) * 2 + (now.han[i] ? 1 : 0)];
      o.g.position.set(X[i], 0.475 + z * 0.05 - hit * 0.05 + (right ? 0.25 + Math.abs(Math.sin(x * 14)) * 0.07 : 0) - (pick ? 0.06 : 0), 0.96 + z * 0.12 + (right ? 0.05 : 0)); o.g.rotation.set(-0.06 - z * 0.35, 0, [0.02, -0.012, -0.022][i] + Math.sin(t * 1.6 + i * 2) * 0.006 + (pick ? (i ? -0.09 : 0.09) + Math.sin(x * 40) * 0.08 * Math.max(0, 1 - x * 2.6) : 0)); o.g.scale.setScalar(1 + z * 0.07 + (right ? 0.05 : 0));
      o.mk.visible = pick || right; o.mk.material = this.mark[pick ? 1 : 0];
      const gone = pick ? clamp(x / 0.3) : 0, y = kick(xq - i * 0.03, 0.2); this.load(o.it, kind(late ? was : st.i, i)); // 새 물건은 소쿠리에서 튀어나옴
      o.bk.rotation.z = Math.sin(x * 45) * 0.12 * hit; o.bk.scale.set(1 + hit * 0.12, 1 - hit * 0.3, 1 + hit * 0.12);
      o.it.position.set(X[i], 1.0 + Math.sin(clamp(xq / 0.24) * Math.PI) * 0.16, 0.34); o.it.rotation.set(0, Math.sin(t * 1.3 + i) * 0.08, pick ? Math.sin(x * 50) * 0.2 * (1 - gone) : 0); const low = late ? clamp(x / 0.08) * (i === 1 ? 0.48 : 0.34) : 0; o.it.scale.set(1 + y * 0.25 + low * 0.3, 1 - y * 0.4 - low, 1 + y * 0.25); // 바가지가 떨어지면 다 같이 찌그러짐
    });
    // 팻말. 새 문제마다 덜컹
    const up = bad ? clamp(x < OLD ? x / 0.07 : 1 - (x - OLD) / 0.12) : 0, sw = kick(xq, 0.22);
    this.plate.material = this.say[now.cheap ? 0 : 1]; this.sign.rotation.set(-up * 1.5 + sw * 0.3 + Math.sin(t * 2.1) * 0.03, 0, Math.sin(t * 1.5) * 0.02 + Math.sin(xq * 26) * 0.07 * Math.max(0, 1 - xq * 2.6)); this.plate.scale.setScalar(1 + sw * 0.16 + (xq > 0.3 ? Math.max(0, Math.sin(t * 5)) * 0.025 : 0));
    // 사람
    this.folk.hide(); const p = this.folk.get(who), k = p.g.scale.x, side = b === 1 ? (was % 2 ? 1 : -1) : b - 1, lunge = (b - 1) * 0.5 * Math.exp(-x * 7), up0 = 1.5 - p.nk * k;
    p.sway(t); let px = lunge, py = up0, sq = 1, hx = 0.06, hy = 0, hz = 0, pull = 0, open = 0; // 비싼 거면 지갑을 열고 으스댐
    const arms = (l, r, f = -0.5, h = f) => { p.arms[0].a.rotation.set(f, 0, -l); p.arms[1].a.rotation.set(h, 0, r); };
    const scan = Math.sin(t * 2.6) * 0.8 + Math.sin(t * 1.1) * 0.3; // 세 값을 훑어봄
    hy = scan * 0.2; hz = -scan * 0.03; arms(1.15 + Math.sin(t * 3) * 0.05, 0.75 + Math.sin(t * 2.3) * 0.08); if (!now.cheap) { hx = -0.03; open = 0.45 + Math.sin(t * 6) * 0.12; arms(1.4 + Math.sin(t * 6) * 0.1, 1.25); } p.face(t % 2.7 < 0.1 ? 'shut' : 'open', 'smile');
    const hug = ok && x < 0.66;
    if (hug) {
      const e = clamp(x / 0.14), j = Math.abs(Math.sin(x * 9.5)) * (1 - x / 0.7); hy = side * 0.1; hz = -side * 0.2 * e; hx = 0; px += side * 0.05; sq = 1 - j * 0.07 - kick(x, 0.12) * 0.08; p.face('glad', 'grin'); arms(side < 0 ? 1.9 : 1.3, side < 0 ? 1.3 : 1.9, -0.9);
    } else if (bad && x < 0.8) {
      const hit = clamp(x / 0.08), q = kick(x - 0.08, 0.3); sq = 1 - (x > 0.08 ? 0.1 + q * 0.2 : 0); px += Math.sin(x * 55) * 0.05 * Math.max(0, 1 - x * 1.6); hz = Math.sin(x * 34) * 0.09; hx = 0.1 * hit; arms(1.5 + Math.sin(t * 34) * 0.35, 1.5 - Math.sin(t * 34) * 0.35, -0.3); p.face('ouch', 'wail', 'tear'); open = 1;
    } else if (bad && x < 1.5) { p.face('flat', 'wavy', 'sweat'); open = Math.max(0, 1 - (x - 0.8) * 3); hx = 0.1; } else if (x < 9 ? x > 2.6 : t > 2.6) { p.face('flat', 'line', 'sweat'); }
    if (pose >= 0) { hy = 0; hz = 0; if (pose === 0) { p.face('open', 'smile'); arms(1.25, 0.6, -0.8, -0.5); hz = 0.05; hx = 0; } if (pose === 1) { const j = Math.abs(Math.sin(t * 7)); p.face('glad', 'grin'); arms(2.4 - j * 0.3, 2.4 - j * 0.3, -0.3); py += j * 0.1; hz = Math.sin(t * 7) * 0.07; open = 0.5; } if (pose === 2) { p.face('flat', 'line'); hx = 0.05; } }
    pull = p.nk * k * (1 - sq); // 눌려도 턱은 제자리
    const tall = Math.max(0, p.top - p.nk - 1.45), big = 1 + tall * 0.85, rim = p.top - 0.14 - tall * 1.05; // 높은 모자는 바가지가 커져서 통째로 덮음
    const duck = bad && x < 0.9 ? clamp(py + pull + rim * k * sq + 0.46 * big - 3.16, 0, 0.3) * clamp(x / 0.08) * clamp((0.9 - x) / 0.1) : 0;
    p.g.position.set(px, py + pull - duck, -0.72); p.g.scale.set(k * (1 + (1 - sq) * 0.5), k * sq, k); p.head.rotation.set(hx, hy, hz); p.g.rotation.y = px * 0.2; p.purse.lid.rotation.x = -open * 1.9; { const q = p.arms[0].a.rotation; p.purse.w.rotation.set(-q.x + 0.15, 0, -q.z + Math.sin(t * 5) * 0.08 + open * 0.35); }
    // 바가지. 떨어져서 덜그럭거리다가 굳은 것이 풀리면 날아감
    const off = bad ? clamp((x - 0.8) / 0.35) : 1; this.bowl.visible = bad && off < 1;
    if (this.bowl.visible) { const top = p.g.position.y + rim * k * sq, f = 1 - clamp(x / 0.08); this.bowl.position.set(px + off * 1.6, top + f * 0.7 + Math.sin(off * Math.PI) * 0.5 + Math.abs(Math.sin(x * 20)) * 0.06 * Math.max(0, 1 - x * 2), -0.68); this.bowl.scale.setScalar(big); this.bowl.rotation.set(0.12, 0, Math.sin(x * 22) * 0.16 * Math.max(0, 1.1 - x) - off * 3); }
    // 지갑에서 나방
    const m = x - 0.06; this.moth.visible = bad && m > 0 && m < 1.7; if (this.moth.visible) { const e = m / 1.7; this.moth.position.set(-0.95 + px - Math.sin(m * 5) * 0.28 - e * 0.9, 1.5 + e * 1.4 + Math.sin(m * 11) * 0.07, 0.15 - e * 0.4); this.moth.rotation.set(0.35, 0, Math.sin(m * 7) * 0.4); this.wing.forEach((w, i) => { w.rotation.y = (i ? -1 : 1) * (0.2 + Math.abs(Math.sin(m * 26)) * 1.1); }); }
    // 끌어안은 물건과 매달린 값표
    this.hug.visible = this.price.g.visible = hug; const to = [px + side * 0.88, 1.9 + Math.sin(x * 9.5) * 0.03, 0.05];
    if (hug) {
      const e = clamp(0.25 + x / 0.16), out = clamp((x - 0.5) / 0.16), y = kick(x - 0.13, 0.2), at = out ? bez(to, [side * 1.75, 1.6, -1.3], out, 0.4) : bez([X[b], 1.15, 0.4], to, e, b === 1 ? 0.1 : 0.45), g = 1.25 - out * 0.5; this.load(this.hug, kind(was, b)); if (b === 1 && !out) at[0] += side * Math.sin(e * Math.PI) * 0.45; this.hug.position.set(...at); this.hug.position.y -= 0.32 * g; // 가운데 것은 얼굴을 비켜서 옆으로 돌아 올라옴 this.hug.rotation.set(0, 0, side * -0.18 * e + (1 - e) * side * 1.2); this.hug.scale.set(g * (1 - y * 0.3), g * (1 + y * 0.18), g);
      const o = d.list[was]; this.price.txt.geometry = this.vals[(o.v[b] / 500 - 4) * 2 + (o.han[b] ? 1 : 0)]; this.price.face.material = this.price.b[b]; this.price.mk.visible = true; this.price.mk.material = this.mark[0]; this.price.g.position.set(at[0] + side * 0.3 * e, at[1] + 0.3 * e, at[2] + 0.42); this.price.g.scale.setScalar(Math.max(0.3 - out * 0.15, 0.6 - x * 5)); this.price.g.rotation.set(0, 0, side * -0.2 + Math.sin(x * 16) * 0.1);
    }
    // 산 것들이 뒤에 쌓임
    this.pile.forEach((o, i) => { // 궤짝 위
      o.visible = i < st.score - (hug ? 1 : 0); if (!o.visible) return; this.load(o, mem.got[i] ?? (i * 3 + 1) % 8);
      const s = i % 2 ? 1 : -1, r = i >> 1, [a, h] = [[0, 0], [1, 0], [0.5, 1], [2, 0], [1.5, 1], [1, 2]][r], y = i === st.score - 1 ? kick(x - (ok ? 0.66 : 9), 0.2) : 0; o.position.set(s * (1.45 + a * 0.5), 1.44 + h * 0.4, -1.32 - (r % 2) * 0.05); o.rotation.set(0, s * -0.2, Math.sin(t * 2 + i) * 0.02 * (h + 1)); o.scale.set(0.72 + y * 0.2, 0.72 - y * 0.3, 0.72);
    });
    const shake = bad ? Math.max(0, 1 - (x - 0.06) / 0.22) * (x > 0.06 ? 1 : 0) : 0; this.cam.position.set(Math.sin(x * 90) * 0.06 * shake, 2.75 + Math.sin(x * 70) * 0.05 * shake - (ok ? kick(x, 0.12) * 0.03 : 0), 7); this.cam.lookAt(0, 1.42, 0); this.sign.visible = pose !== 0 && pose !== 1;
  }
}
const Q = (v, cheap, han = [false, false, false]) => ({ v, han, cheap, ans: v.indexOf(cheap ? Math.min(...v) : Math.max(...v)) });
export const demo = { loop: 3.2, hits: [[1, 0.9], [0, 2.1]], d: { list: [Q([12000, 3000, 9500], true), Q([15000, 6500, 8000], false), Q([9000, 7500, 4000], true)] } };
const SHOW = { list: [0, 1, 2, 3].map((i) => (i === 1 ? Q([5000, 17500, 9000], false) : Q([12000, 8500, 5000], true))) };
export const make = () => {
  const r = new Price();
  return {
    s: r.s,
    cam: r.cam,
    set(t, st, d, who, mem) { r.go(t, st, d, who, mem); },
    shot(beat, t, who) {
      r.go(t + 1, { keys: 0, keyAt: -9, stun: 0, score: 0, i: beat === 1 ? 1 : 3 }, SHOW, who, {}, beat);
      return [[0.4, 2.15, 2.4, -0.04, 1.95, -0.7, 38, 0.4], [-1.75, 1.75, 3.7, 0.05, 1.25, 0, 38, 0.25], [0, 2.45, 5.3, 0, 1.8, 0, 36, 0.45]][beat];
    },
    over(t, st, d, { oops }) {
      const x = t - st.keyAt; if (!st.keys || st.stun <= st.keyAt + 0.01 || x > OLD) return;
      oops(d.list[(st.i - 1 + d.list.length) % d.list.length].cheap ? '바가지!' : '더 비싼 거!', 0, x);
    },
  };
};
