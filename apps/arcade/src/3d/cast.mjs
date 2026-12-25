/** 여덟 명. 까맣게 칠해도 누군지 보이게 머리 모양을, 멀리서도 다르게 자세를 다 다르게. 색은 두 가지에 하나를 더한 만큼만 */
import { T, mix } from './kit.mjs';
import { HEAD, person, paint, fade, plain, hairArt, skinOf, stack, ball, shell, bang, hood, grid, around } from './who.mjs';

const big = (k, y = k) => [HEAD[0] * k, HEAD[1] * y, HEAD[2] * k];
const HAIR = [0.735, 0.635, 0.64]; // 머리카락 덮개 크기
/** 앞이 비고 옆이 얼굴을 감싸는 단발. low: 옆 길이, back: 뒤 길이, zig: 끝이 갈라진 만큼 */
const bob = (low, back, front = 0.24, side = 52, zig = 0.05) => (deg) => { const f = Math.abs(deg), k = Math.max(0, Math.min(1, (f - side) / 16)), i = Math.round((deg + 180) / (360 / 28)), z = i % 2 ? zig * (1 + ((i * 7) % 5) * 0.16) : 0; return front + ((f < 110 ? low : back) - z - front) * k; };
const bangs = (part, head, m, size, list, opt) => list.forEach(([a, b, tip, y, o]) => part(head, bang(size, a, b, tip, y, { ...opt, ...o }), m));
const wedge = (len, w, d, n = 6) => stack([[len, 0.004, 0.004], [len * 0.55, w * 0.62, d * 0.62], [0, w, d]], n);
const disc = (g, col, x, y, r, q = r) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, r, q, 0, 0, 7); g.fill(); };
const pen = (g, col, w, pts) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.stroke(); };
/** 옷. 자리는 64x32 로 적고 두 배로 촘촘히 그림. 가운데 앞이 x 32, 아랫단이 y 32 */
const cloth = (col, fn, low = 0.2) => paint(128, 64, (g) => { g.scale(2, 2); g.fillStyle = fade(g, 32, [[0, mix(col, '#ffffff', 0.1)], [0.4, col], [1, mix(col, '#5a3f78', low)]]); g.fillRect(0, 0, 64, 32); fn?.(g); });
const scallop = (g, col, y, r, step, flip = 1) => { for (let x = 0; x <= 64; x += step) disc(g, col, x, y, step * 0.56, r * flip); };
/** 두건 천. 둘레의 단과 바느질, 정수리와 뺨의 이음선. 위가 앞 둘레, 아래가 뒤통수 가운데 */
const fabric = (col, fn) => paint(160, 64, (g, w, h) => {
  const d = mix(col, '#4a3560', 0.3), l = mix(col, '#ffffff', 0.35);
  g.fillStyle = col; g.fillRect(0, 0, w, h);
  fn?.(g, w, h);
  g.globalAlpha = 0.5; pen(g, d, 1, [[40, 8], [40, h]]);
  g.globalAlpha = 0.8; for (let y = 11; y < h; y += 5) { pen(g, l, 0.8, [[37.8, y], [37.8, y + 2]]); pen(g, l, 0.8, [[42.2, y], [42.2, y + 2]]); }
  g.globalAlpha = 1; g.fillStyle = mix(col, '#ffffff', 0.2); g.fillRect(0, 0, w, 6.4); g.globalAlpha = 0.55; g.fillStyle = d; g.fillRect(0, 6.4, w, 1.2);
  for (let x = 1; x < w; x += 5) g.fillRect(x, 3.4, 2.6, 0.9);
  g.globalAlpha = 1;
});

export const CAST = [
  { // 딸기. 딸기 모양 양갈래와 꼭지. 뒷짐
    skin: '#ffe6d8', eye: 'lazy', iris: '#a84a60', mouth: 'v', arm: '#f7ece2', shoe: '#7d4048', leg: '#f7ece2', cuff: 0.105, blush: 'hatch', long: 0.03, rest: [0.5, 0.5, 0.75, 0.75, 0.05],
    coat: cloth('#c95a68', (g) => { for (let y = 0; y < 4; y += 1) for (let x = 0; x < 10; x += 1) disc(g, '#f2d9a0', x * 6.4 + (y % 2) * 3.2 + 0.4, 9.5 + y * 5, 0.55, 0.95); scallop(g, '#f7ece2', 31.4, 2.6, 4); scallop(g, '#86a871', 0, 6.4, 6.4); scallop(g, '#6f9460', 0, 3, 6.4); }),
    build({ head, part, knot, sway }) {
      const m = skinOf(hairArt('#dda2a8')), leaf = skinOf(plain('#8fae78')), berry = skinOf(paint(96, 48, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#dd8088'], [0.3, '#cd5a66'], [1, '#a03f55']]); g.fillRect(0, 0, w, h); for (let y = 0; y < 5; y += 1) for (let i = 0; i < 9; i += 1) { const x = i * 10.67 + (y % 2) * 5.3 + 2; disc(g, '#8f3348', x, 9.6 + y * 8, 1.5, 1.9); disc(g, '#f4dca0', x, 9 + y * 8, 1.1, 1.5); } }));
      part(head, shell(HAIR, bob(-0.4, -0.5, 0.26, 46, 0.09)), m);
      bangs(part, head, m, HAIR, [[-64, -28, -58, -0.12], [-38, 34, -34, 0.06, { fat: 0.09 }], [14, 50, 44, 0.1], [40, 66, 58, -0.26]]);
      for (const s of [-1, 1]) {
        const j = knot(head, [s * 0.8, 0.2, -0.04]); j.rotation.z = s * 0.24; // 딸기 모양으로 묶은 머리
        part(j, stack([[0.06, 0.1, 0.1], [0, 0.22, 0.21], [-0.12, 0.31, 0.29], [-0.28, 0.3, 0.28], [-0.46, 0.21, 0.2], [-0.6, 0.1, 0.1], [-0.65, 0.004, 0.004]], 14), berry);
        for (let i = 0; i < 6; i += 1) { const k = knot(j, [0, 0.05, 0]); k.rotation.y = (i / 6) * Math.PI * 2; part(k, stack([[0.32, 0.004, 0.004, 0, -0.17], [0.2, 0.07, 0.025, 0, -0.05], [0, 0.05, 0.03]], 6), leaf, [0, 0.03, 0], [Math.PI / 2 + 0.05, 0, 0]); }
        sway(j, 0.07, 2);
      }
      const top = knot(head, [0, 0.61, -0.03]);
      for (let i = 0; i < 6; i += 1) { const j = knot(top, [0, 0.01, 0]); j.rotation.y = (i / 6) * Math.PI * 2; part(j, stack([[0.5, 0.005, 0.005, 0, -0.18], [0.36, 0.1, 0.03, 0, -0.07], [0.18, 0.13, 0.035, 0, 0.01], [0, 0.05, 0.03]], 8), leaf, [0, 0.03, 0.02], [Math.PI / 2 + 0.06, 0, 0]); }
      part(top, stack([[0.2, 0.035, 0.035, 0.05], [0.1, 0.035, 0.035, 0.01], [0, 0.05, 0.05]], 7), leaf);
    } },
  { // 병아리. 달걀 모양 두건에 튀어나온 부리. 날개처럼 벌린 팔
    skin: '#ffe3cf', eye: 'bean', iris: '#7a4a2e', mouth: 'peep', arm: '#ecd07e', shoe: '#d98e52', leg: '#d98e52', cuff: 0.135, paw: '#ecd07e', at: [18, 44], lip: 56, blush: 'soft', rest: [1.25, 1.25, 0, 0, -0.05],
    coat: cloth('#ecd07e', (g) => { disc(g, '#fbf3da', 32, 20, 10, 13); for (const [x, y] of [[28, 13], [35, 14], [31, 19], [37, 21], [27, 23], [33, 26]]) pen(g, '#e3cf9a', 0.8, [[x - 1.4, y], [x, y + 1.2], [x + 1.4, y]]); }),
    body: [[0.47, 0.1, 0.1], [0.43, 0.2, 0.17], [0.3, 0.29, 0.25], [0.12, 0.37, 0.32], [0.0, 0.34, 0.29], [-0.04, 0.24, 0.2]],
    build({ head, hips, part, knot, sway }) {
      const m = skinOf(hairArt('#9c7764')), y = skinOf(fabric('#efd68a')), y2 = skinOf(plain('#efd68a')), b = skinOf(plain('#dd9152'));
      bangs(part, head, m, big(1.02), [[-58, -14, -42, 0.02], [-26, 26, 4, 0.1], [14, 58, 44, 0.02]], { pv: 2.9 });
      const S = [0.8, 0.74, 0.7], egg = (x, yy, z) => { const k = 1.03 - Math.max(0, yy) * 0.3; return [x * k, yy, z * k]; };
      part(head, hood(S, [0.57, 0.44, -0.1], { p: 2.45, shape: egg }), y, [0, 0.02, -0.03]);
      const k = knot(head, [0, 0.44, 0.55]); // 이마 위로 나온 부리
      part(k, stack([[0.3, 0.02, 0.012], [0.2, 0.1, 0.05], [0.06, 0.17, 0.08], [-0.05, 0.19, 0.09]], 12), b, [0, 0.0, 0], [1.42, 0, 0]);
      for (const s of [-1, 1]) part(head, ball(0.05), skinOf(plain('#4a3a38')), [s * 0.33, 0.5, 0.42]);
      const t = knot(head, [0, 0.72, -0.05]); t.rotation.z = -0.2;
      [[0.5, 0.3, 0.1], [0, 0.42, 0.13], [-0.55, 0.34, 0.11]].forEach(([r, l, w]) => part(t, stack([[l, 0.004, 0.004, l * 0.42], [l * 0.6, w * 0.7, w * 0.6, l * 0.16], [0, w * 0.6, w * 0.6]], 7), y2, [0, -0.02, 0], [0, 0, r])); sway(t, 0.14, 3);
      const tail = knot(hips, [0, 0.14, -0.24]); for (const r of [-0.5, 0, 0.5]) part(tail, wedge(0.3, 0.12, 0.07), y2, [0, 0, 0], [-1.0, r, 0]);
    } },
  { // 개구리. 넓고 낮은 비옷 두건. 두 손을 모음
    skin: '#ffe6d6', eye: 'nap', iris: '#5f8a5a', mouth: 'w', arm: '#97b582', shoe: '#d3b064', leg: '#f4ede2', cuff: 0.125, at: [19.5, 45], lip: 56, rest: [-0.42, -0.42, -0.8, -0.8, 0],
    coat: cloth('#97b582', (g) => { g.fillStyle = '#86a572'; g.fillRect(32, 0, 5, 32); pen(g, '#6f9060', 0.7, [[37, 0], [37, 32]]); for (const y of [14, 23]) { disc(g, '#6f9060', 34.6, y + 0.4, 1.9); disc(g, '#f3e6b8', 34.6, y, 1.5); } g.fillStyle = '#86a572'; g.fillRect(20, 20, 7, 6.6); g.fillStyle = '#6f9060'; g.fillRect(19.4, 19.4, 8.2, 1.6); g.fillStyle = '#c9d9b4'; g.fillRect(0, 29.6, 64, 1); }),
    body: [[0.47, 0.1, 0.1], [0.43, 0.2, 0.17], [0.28, 0.3, 0.25], [0.08, 0.41, 0.34], [-0.06, 0.45, 0.38], [-0.08, 0.36, 0.3]],
    build({ head, part }) {
      const m = skinOf(hairArt('#5f6b86')), gr = skinOf(fabric('#9dbb86', (g) => { for (const [x, y, r] of [[28, 34, 4.4], [52, 38, 5], [40, 47, 3.6], [22, 46, 3.4], [62, 30, 3.4], [14, 30, 3.6], [66, 46, 3]]) disc(g, '#7f9f6b', x, y, r, r * 0.7); }));
      const e = skinOf(paint(64, 64, (g) => { g.fillStyle = '#9dbb86'; g.fillRect(0, 0, 64, 64); disc(g, '#fbf6e6', 32, 28, 11, 18); disc(g, '#3f3640', 32, 29, 6.6, 11.4); disc(g, '#fff', 30, 23, 2.2, 3.4); }));
      bangs(part, head, m, big(1.02), [[-60, -20, -50, 0.0], [-34, 6, -20, 0.05], [-6, 34, 14, 0.03], [20, 60, 48, 0.0]], { pv: 2.9 });
      const S = [0.86, 0.62, 0.72];
      part(head, hood(S, [0.58, 0.42, -0.1]), gr, [0, 0.0, -0.03]);
      for (const s of [-1, 1]) part(head, ball(0.235, 0, 14), e, [s * 0.45, 0.56, 0.12], [-0.05, s * 0.2, 0]);
      part(head, grid(10, 1, (i, j) => { const x = (i / 10 - 0.5) * 0.56, y = 0.43 - Math.sin((i / 10) * Math.PI) * 0.05 - j * 0.022; return [x, y, around(0, y, S)[2] - x * x * 0.12 - 0.02, 0.5, 0.5]; }), skinOf(plain('#5f7d53')));
    } },
  { // 주먹밥. 세모 두건, 몸을 감은 김. 차렷
    skin: '#ffe9dd', eye: 'bar', iris: '#557b6c', mouth: 'line', arm: '#f4efe6', shoe: '#3a3742', leg: '#3a3742', cuff: 0.11, at: [16.5, 44], lip: 57, rest: [0.72, 0.72, 0, 0, 0],
    coat: cloth('#f4efe6', (g) => { g.fillStyle = '#383b42'; g.beginPath(); g.moveTo(0, 32); for (let x = 0; x <= 64; x += 4) g.lineTo(x, 15 + (x % 8 ? 0.7 : 0)); g.lineTo(64, 32); g.fill(); for (let x = 2; x < 64; x += 6) pen(g, '#4a5056', 0.8, [[x, 18], [x + 0.6, 30]]); g.fillStyle = '#fbf7ef'; g.fillRect(0, 0, 64, 3); }, 0.12),
    body: [[0.47, 0.09, 0.09], [0.43, 0.17, 0.15], [0.26, 0.29, 0.24], [0.04, 0.45, 0.35], [-0.06, 0.45, 0.35], [-0.09, 0.36, 0.28]],
    build({ head, part }) {
      const m = skinOf(hairArt('#4b4658', '#2a2636'));
      const rice = skinOf(paint(192, 96, (g, w, h) => { g.fillStyle = '#f7f2e9'; g.fillRect(0, 0, w, h); for (let y = 0; y < 5; y += 1) for (let x = 0; x < 13; x += 1) { const a = x * 14.8 + (y % 2) * 7.4 + ((x * 5 + y * 3) % 4), b = 9 + y * 13 + ((x * 3) % 5), r = ((x * 7 + y * 5) % 9) * 0.35 - 1.4; for (const [c, o] of [['#dcd2c6', 0.7], ['#fffdf8', 0]]) { g.fillStyle = c; g.beginPath(); g.ellipse(a, b + o, 2.9, 1.45, r, 0, 7); g.fill(); } } }));
      bangs(part, head, m, big(1.02), [[-56, -14, -46, -0.04, { fat: 0.02 }], [-36, 10, -18, 0.13, { fat: 0.03 }], [-10, 36, 14, 0.13, { fat: 0.03 }], [14, 56, 46, -0.04, { fat: 0.02 }], [-30, 30, 0, 0.24, { fat: 0.05 }]], { y0: 0.4, out: 1.03, pv: 2.9 });
      part(head, hood([0.96, 0.98, 0.7], [0.63, 0.46, -0.2], { p: 2.7, shape: (x, y, z) => { const k = 1.04 - Math.max(0, y + 0.42) * 0.52; return [x * k, y < 0 ? y * 0.72 : y, z * (0.7 + k * 0.3)]; } }), rice, [0, 0.05, 0.0]);
      part(head, ball(0.105), skinOf(paint(32, 16, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#dd7a80'], [1, '#a8434f']]); g.fillRect(0, 0, w, h); for (let x = 2; x < w; x += 5) pen(g, '#a8434f', 0.9, [[x, 3], [x + 1.4, 8], [x, 13]]); })), [0.08, 0.66, 0.45]).scale.set(1, 0.86, 0.7);
    } },
  { // 여우. 웃는 눈, 큰 귀, 옆으로 나온 복슬 꼬리, 세일러 옷. 앞발을 든 자세
    skin: '#ffe0c8', eye: 'sly', iris: '#b06a34', mouth: 'nya', grin: 'fang', arm: '#f4ede2', shoe: '#4a3a40', leg: '#f4ede2', blush: 'hatch', long: 0.05, rest: [-0.22, -0.22, -1.5, -1.5, 0.05],
    coat: cloth('#f4ede2', (g) => { g.fillStyle = '#4f5a76'; g.fillRect(0, 15.4, 64, 17); for (let x = 1; x < 64; x += 5) pen(g, '#3d4661', 0.9, [[x, 16], [x, 32]]); g.fillStyle = '#e7dfd2'; g.fillRect(0, 28.6, 64, 0.9); g.fillStyle = '#4f5a76'; g.beginPath(); g.moveTo(20, 0); g.lineTo(44, 0); g.lineTo(43, 7); g.lineTo(32, 12.5); g.lineTo(21, 7); g.fill(); pen(g, '#f4ede2', 0.7, [[22.4, 1], [23, 6], [32, 10.8], [41, 6], [41.6, 1]]); g.fillStyle = '#4f5a76'; g.fillRect(0, 0, 14, 9); g.fillRect(50, 0, 14, 9); }),
    build({ head, hips, part, knot, sway }) {
      const m = skinOf(hairArt('#d8a070')), inn = skinOf(plain('#f7ecdc')), dk = skinOf(plain('#6e4c46')), red = skinOf(plain('#b9505a'));
      part(head, shell(HAIR, bob(-0.38, -0.46, 0.26, 46, 0.12), { flare: 0.42 }), m);
      bangs(part, head, m, HAIR, [[-64, -22, -60, -0.16, { fat: 0.08 }], [-38, 1, -40, 0.02, { fat: 0.09 }], [-1, 38, 40, 0.02, { fat: 0.09 }], [22, 64, 60, -0.16, { fat: 0.08 }], [-14, 4, -13, 0.1, { fat: 0.07 }], [0, 15, 11, 0.16, { fat: 0.07 }]]);
      for (const s of [-1, 1]) { const j = knot(head, [s * 0.4, 0.42, -0.02]); j.rotation.set(-0.05, 0, -s * 0.26); part(j, wedge(0.6, 0.27, 0.15, 8), m); part(j, wedge(0.43, 0.17, 0.05, 8), inn, [0, 0.03, 0.12], [-0.1, 0, 0]); part(j, wedge(0.215, 0.105, 0.06, 8), dk, [0, 0.389, 0.001]); sway(j, 0.05, 5); }
      for (const s of [-1, 1]) part(hips, stack([[0.17, 0.02, 0.03], [0.14, 0.075, 0.045], [0, 0.03, 0.035]], 8), red, [0, 0.27, 0.265], [0, 0, -s * 1.75]);
      part(hips, ball(0.038), red, [0, 0.27, 0.285]); for (const s of [-1, 1]) part(hips, wedge(0.15, 0.04, 0.018), red, [0, 0.26, 0.275], [0, 0, Math.PI - s * 0.4]);
      const t = knot(hips, [0.05, 0.1, -0.24]); t.rotation.set(-0.35, 0, -0.95); part(t, stack([[1.02, 0.004, 0.004, 0.2], [0.94, 0.1, 0.1, 0.14], [0.8, 0.2, 0.19, 0.06]], 12), inn); part(t, stack([[0.8, 0.2, 0.19, 0.06], [0.55, 0.29, 0.27, -0.02], [0.3, 0.24, 0.22, -0.03], [0.1, 0.12, 0.11], [0, 0.07, 0.07]], 12), m); sway(t, 0.14, 2.4);
    } },
  { // 귀상어. 옆으로 뻗은 머리와 기운 지느러미. 구부정
    skin: '#ffe9e0', eye: 'block', iris: '#5b7f8c', mouth: 'pout', arm: '#8aa0a6', shoe: '#e9e6e0', leg: '#4f5668', cuff: 0.125, at: [18.5, 45], lip: 58, rest: [0.24, 0.24, -0.45, -0.45, 0],
    coat: cloth('#8aa0a6', (g) => { g.fillStyle = '#f0ede6'; g.beginPath(); g.moveTo(25, 0); g.lineTo(39, 0); g.quadraticCurveTo(45, 18, 43, 32); g.lineTo(21, 32); g.quadraticCurveTo(19, 18, 25, 0); g.fill(); for (const s of [-1, 1]) for (let i = 0; i < 3; i += 1) pen(g, '#637a82', 0.9, [[32 + s * (15 + i * 2.6), 9], [32 + s * (15.6 + i * 2.6), 15]]); }),
    build({ head, hips, part, knot, sway }) {
      const m = skinOf(hairArt('#565a72', '#33344a')), sh = skinOf(fabric('#8fa6ac', (g, w, h) => { g.fillStyle = '#738b93'; g.beginPath(); g.moveTo(35, h); g.lineTo(38.4, 14); g.lineTo(41.6, 14); g.lineTo(45, h); g.fill(); })), sh2 = skinOf(plain('#8fa6ac'));
      bangs(part, head, m, big(1.02), [[-60, -26, -56, 0.0], [-40, 0, -14, 0.1], [-6, 40, 30, 0.02], [30, 60, 54, 0.04]], { pv: 2.9 });
      part(head, hood([0.79, 0.66, 0.71], [0.57, 0.44, -0.1]), sh, [0, 0.02, -0.03]);
      for (const s of [-1, 1]) {
        part(head, stack([[0.5, 0.004, 0.004], [0.49, 0.1, 0.13], [0.42, 0.155, 0.19], [0.24, 0.165, 0.22], [0, 0.2, 0.3]], 14, 2.3), sh2, [s * 0.58, 0.36, 0.08], [0, s * 0.1, -s * 1.42]);
        const e = knot(head, [s * 0.98, 0.42, 0.25]); part(e, ball(0.085), skinOf(plain('#f4f1ea'))); part(e, ball(0.058), skinOf(plain('#33323f')), [0, 0, 0.045]); part(e, ball(0.018), skinOf(plain('#ffffff', 0)), [-0.02, 0.022, 0.1]);
      }
      const f = knot(head, [0.02, 0.6, -0.12]); part(f, stack([[0.5, 0.006, 0.01, 0.22, -0.2], [0.34, 0.075, 0.1, 0.1, -0.12], [0.12, 0.15, 0.2, 0.01, -0.03], [-0.04, 0.2, 0.27]], 12), sh2); sway(f, 0.06, 3);
      const t = knot(hips, [0, 0.12, -0.24]); t.rotation.y = 0.5; part(t, stack([[0.12, 0.004, 0.02, 0, -0.42], [0.1, 0.08, 0.05, 0, -0.32], [0.08, 0.11, 0.1, 0, -0.14], [-0.08, 0.1, 0.12, 0, -0.04]], 10), sh2); for (const s of [-1, 1]) part(t, wedge(0.34, 0.1, 0.045), sh2, [0, 0.11, -0.38], [-0.5, 0, -s * 0.85]); sway(t, 0.2, 3, 'y');
    } },
  { // 문어빵. 기울여 얹은 문어빵과 뱅글 안경. 꼬치를 듦
    skin: '#ffdfc6', eye: 'whirl', iris: '#7a4a2e', mouth: 'w', arm: '#f2e8da', shoe: '#8a4f42', leg: '#f2e8da', at: [19.5, 43], lip: 58, rest: [0.5, 1.15, 0, -0.35, -0.04],
    coat: cloth('#b3614f', (g) => { g.fillStyle = '#f2e8da'; g.fillRect(0, 27.4, 64, 2.6); g.beginPath(); g.roundRect(25.4, 8, 13.2, 14, 2); g.fill(); disc(g, '#b3614f', 32, 13.6, 3.4, 3.2); for (const x of [-3, -1, 1, 3]) pen(g, '#b3614f', 1.3, [[32 + x * 0.8, 15.4], [32 + x * 1.15, 19 - Math.abs(x) * 0.3]]); disc(g, '#f2e8da', 30.8, 13.6, 0.6); disc(g, '#f2e8da', 33.2, 13.6, 0.6); pen(g, '#f2e8da', 1.4, [[27, 8], [24, 0]]); pen(g, '#f2e8da', 1.4, [[37, 8], [40, 0]]); }),
    build({ head, arms, part, knot, sway }) {
      const m = skinOf(hairArt('#e9d8c4', '#a98a86'));
      part(head, shell(HAIR, bob(-0.42, -0.48, 0.26, 46, 0.06), { flare: 0.12 }), m);
      bangs(part, head, m, HAIR, [[-64, -34, -52, 0.02], [-44, -8, -26, 0.17, { fat: 0.08 }], [-16, 18, 2, 0.15, { fat: 0.08 }], [10, 44, 28, 0.18, { fat: 0.08 }], [34, 64, 52, 0.02]]);
      for (const s of [-1, 1]) { const j = knot(head, [s * 0.86, -0.02, -0.08]); part(j, ball(0.3, 0, 14), m).scale.set(1, 0.95, 1); part(j, ball(0.075), skinOf(plain('#b3614f')), [-s * 0.2, 0.14, 0.16]); sway(j, 0.06, 2.6); }
      const dough = skinOf(paint(128, 64, (g, w, h) => {
        g.fillStyle = fade(g, h, [[0, '#d8aa6c'], [0.6, '#dcae70'], [1, '#b98249']]); g.fillRect(0, 0, w, h);
        for (let i = 0; i < 16; i += 1) { g.globalAlpha = 0.4; disc(g, '#b98249', (i * 29) % w, 36 + ((i * 11) % 20), 5, 2.6); } g.globalAlpha = 1;
        g.fillStyle = '#74412e'; g.beginPath(); g.moveTo(0, 0); for (let x = 0; x <= w; x += 1) { const u = (x / w) * Math.PI * 2; g.lineTo(x, 26 + Math.sin(u * 3) * 5 + Math.sin(u * 5 + 1) * 5 + Math.max(0, Math.sin(u * 4 + 2)) * 8); } g.lineTo(w, 0); g.fill();
        g.strokeStyle = '#fbf1dc'; g.lineWidth = 2.2; for (const o of [9, 18]) { g.beginPath(); for (let x = -4; x <= w + 8; x += 8) g.lineTo(x, o + ((x / 8) % 2 ? 3.4 : -3.4)); g.stroke(); }
        for (let i = 0; i < 40; i += 1) { g.fillStyle = i % 3 ? '#7d9a5c' : '#9bb277'; g.fillRect((i * 17.3) % w, 3 + ((i * 5.9) % 22), 1.7, 1.2); }
      }));
      const hat = knot(head, [0.1, 0.8, -0.04]); hat.rotation.z = -0.24; part(hat, ball(0.4, 0, 22), dough);
      const fl = skinOf(paint(32, 8, (g, w, h) => { g.fillStyle = '#edcdb0'; g.fillRect(0, 0, w, h); g.fillStyle = '#d3a084'; g.fillRect(0, 2.4, w, 1); g.fillRect(0, 5.2, w, 0.8); }));
      [[-0.14, 0.34, 0.14, 0.5], [0.14, 0.36, 0.1, -0.6], [0.0, 0.4, -0.1, 1.5]].forEach(([x, y, z, r], i) => { const j = knot(hat, [x, y, z]); j.rotation.set(0.2, r, 0.25 - i * 0.2); part(j, grid(12, 1, (a, b) => { const q = a / 12, c = q * 3.6 - 0.6; return [Math.sin(c) * 0.13 + q * 0.06, b * 0.12 + q * 0.13 - 0.03, Math.cos(c) * 0.09, q, b]; }), fl); sway(j, 0.3, 7); });
      const rim = skinOf(plain('#574650')); // 뱅글 안경은 따로 만든 부품
      for (const s of [-1, 1]) { const j = knot(head, [s * 0.292, -0.115, 0.585]); j.rotation.y = s * 0.12; part(j, grid(24, 1, (i, k) => { const a = (i / 24) * Math.PI * 2, r = 0.205 + k * 0.03; return [Math.cos(a) * r, Math.sin(a) * r, 0, 0.5, 0.6]; }), rim); }
      part(head, stack([[0.016, 0.075, 0.014], [-0.016, 0.075, 0.014]], 6), rim, [0, -0.09, 0.6]);
      const st = knot(arms[1].b, [0, -0.06, 0.03]); st.rotation.set(0.5, 0, -1.95); part(st, stack([[0.55, 0.012, 0.012], [-0.12, 0.012, 0.012]], 6), skinOf(plain('#d9bd8a'))); for (const y of [0.24, 0.42]) part(st, ball(0.105, 0, 12), dough, [0, y, 0]); // 꼬치
    } },
  { // 삼색 고양이. 큰 초록 눈, w 입, 볼록한 단발, 생선 목걸이. 한 손을 듦
    skin: '#ffeae0', eye: 'big', iris: '#5f9a7c', mouth: 'w', arm: '#f6f1e8', shoe: '#5b5468', leg: '#f6f1e8', cuff: 0.105, blush: 'soft', long: 0.05, rest: [0.5, 1.5, 0.1, -0.5, 0.07],
    coat: cloth('#77709a', (g) => { for (let x = 1; x < 64; x += 5.25) { pen(g, '#5d5680', 1, [[x, 13], [x - 0.6, 32]]); pen(g, '#8f88b0', 0.7, [[x + 1.3, 13], [x + 1, 32]]); } g.fillStyle = '#5d5680'; g.fillRect(0, 12, 64, 1.5); g.fillStyle = '#f6f1e8'; g.fillRect(0, 28.8, 64, 1.1); scallop(g, '#f6f1e8', 0, 5, 9); }),
    build({ head, hips, part, knot, sway }) {
      const c = '#efe3d3', ink = '#5f5560', tan = '#d3a274';
      const m = skinOf(hairArt(c, '#a88f96', [[37, 10, 7.4, 26, ink], [80, 14, 11, 12, tan], [8, 26, 9, 11, ink], [62, 34, 5, 10, tan]])), ear = [skinOf(plain(ink)), skinOf(plain(tan))], pink = skinOf(plain('#e6b0b2')), fish = skinOf(plain('#8fb3c4')), dk = skinOf(plain(ink));
      part(head, shell([0.76, 0.64, 0.66], bob(-0.36, -0.42, 0.26, 52, 0.05), { flare: 0.24 }), m);
      bangs(part, head, m, HAIR, [[-66, -38, -58, -0.2, { fat: 0.08 }], [-50, -16, -34, 0.13], [-26, 6, -10, 0.12], [-8, 14, 4, 0.0, { fat: 0.02 }], [2, 32, 18, 0.12], [24, 52, 38, 0.13], [38, 66, 58, -0.2, { fat: 0.08 }]]);
      [-1, 1].forEach((s, i) => { const j = knot(head, [s * 0.37, 0.45, 0.0]); j.rotation.set(0, 0, -s * 0.26); part(j, wedge(0.54, 0.31, 0.16, 8), ear[i]); part(j, wedge(0.37, 0.195, 0.05, 8), pink, [0, 0.04, 0.125], [-0.13, 0, 0]); sway(j, 0.05, 4); });
      { const k = knot(hips, [0.01, 0.29, 0.275]); k.rotation.z = -0.12; part(k, stack([[0.13, 0.004, 0.004], [0.1, 0.045, 0.03], [0, 0.075, 0.045], [-0.09, 0.03, 0.025], [-0.1, 0.004, 0.004]], 12), fish, [0, 0, 0], [0, 0, 1.57]); part(k, stack([[0.07, 0.07, 0.014], [0, 0.012, 0.014]], 6), fish, [0.09, 0, 0], [0, 0, -1.57]); part(k, ball(0.014), dk, [-0.075, 0.015, 0.036]); }
      const t = knot(hips, [-0.08, 0.06, -0.24]); t.rotation.set(-0.3, 0, 0.85); // 앞에서도 보이는 긴 꼬리
      part(t, stack([[0.79, 0.004, 0.004, 0.44], [0.775, 0.05, 0.05, 0.42], [0.72, 0.085, 0.08, 0.36], [0.62, 0.09, 0.09, 0.2]], 10), dk); part(t, stack([[0.62, 0.085, 0.085, 0.2], [0.45, 0.085, 0.085, 0.05], [0.22, 0.075, 0.075, -0.02], [0, 0.065, 0.065]], 10), skinOf(plain(c))); sway(t, 0.22, 2);
    } },
].map((o, id) => ({ ...o, id }));
export { person };
