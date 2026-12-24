/** 여덟 명. 까맣게 칠해도 누군지 보이게 머리 모양을 다 다르게 */
import { T, mix } from './kit.mjs';
import { HEAD, person, paint, fade, plain, hairArt, skinOf, stack, ball, shell, bang, hood, grid, around } from './who.mjs';

const big = (k, y = k) => [HEAD[0] * k, HEAD[1] * y, HEAD[2] * k];
const HAIR = [0.735, 0.6, 0.64]; // 머리카락 덮개 크기
/** 앞이 비고 옆이 얼굴을 감싸는 단발. low: 옆 길이, back: 뒤 길이 */
const bob = (low, back, front = 0.24, side = 52, zig = 0.05) => (deg) => { const f = Math.abs(deg), k = Math.max(0, Math.min(1, (f - side) / 16)), z = Math.round((deg + 180) / (360 / 28)) % 2 ? zig : 0; return front + ((f < 110 ? low : back) - z - front) * k; };
const bangs = (part, head, m, size, list, opt) => list.forEach((b) => part(head, bang(size, ...b, opt), m));
const wedge = (len, w, d, n = 6) => stack([[len, 0.004, 0.004], [len * 0.55, w * 0.62, d * 0.62], [0, w, d]], n);
const cloth = (col, fn, low = 0.2) => paint(64, 32, (g, w, h) => { g.fillStyle = fade(g, h, [[0, mix(col, '#ffffff', 0.1)], [0.4, col], [1, mix(col, '#5a3f78', low)]]); g.fillRect(0, 0, w, h); fn?.(g, w, h); });
const dots = (g, col, list, r = 1.4) => { g.fillStyle = col; list.forEach(([x, y]) => { g.beginPath(); g.ellipse(x, y, r, r * 1.2, 0, 0, 7); g.fill(); }); };
const collar = (g, col, bow) => { g.fillStyle = col; g.beginPath(); g.moveTo(22, 0); g.lineTo(42, 0); g.lineTo(39, 9); g.lineTo(32, 6); g.lineTo(25, 9); g.fill(); g.fillStyle = bow; g.beginPath(); g.moveTo(32, 7); g.lineTo(26.5, 4.4); g.lineTo(26.5, 11); g.fill(); g.beginPath(); g.moveTo(32, 7); g.lineTo(37.5, 4.4); g.lineTo(37.5, 11); g.fill(); g.beginPath(); g.arc(32, 7.6, 1.7, 0, 7); g.fill(); };
const buttons = (g, col, y = [13, 20, 27]) => dots(g, col, y.map((v) => [32, v]), 1.5);

export const CAST = [
  { // 딸기. 딸기 모양 양갈래와 꼭지
    skin: '#ffe6d8', eye: 'lazy', iris: '#b8405c', mouth: 'v', arm: '#fff4ee', shoe: '#8a3a48', leg: '#fff4ee', cuff: 0.105,
    coat: cloth('#e0566a', (g) => { dots(g, '#ffe0a8', [[8, 14], [16, 22], [24, 15], [40, 15], [48, 22], [56, 14], [4, 25], [28, 24], [36, 24], [60, 25]], 1.1); collar(g, '#fff6f0', '#5f9a56'); }),
    build({ head, part, knot, sway }) {
      const m = skinOf(hairArt('#f2a3ae')), leaf = skinOf(plain('#7fb368')), rib = skinOf(plain('#5f9a56')), berry = skinOf(paint(96, 48, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#f08a94'], [0.3, '#e8566a'], [1, '#b93a5a']]); g.fillRect(0, 0, w, h); for (let y = 0; y < 5; y += 1) dots(g, '#ffe3a6', Array.from({ length: 9 }, (_, i) => [i * 10.67 + (y % 2) * 5.3 + 2, 9 + y * 8]), 1.25); }));
      part(head, shell(HAIR, bob(-0.34, -0.36)), m);
      bangs(part, head, m, HAIR, [[-62, -22, -46, -0.02], [-34, 14, -14, 0.03], [2, 40, 26, 0.0], [26, 64, 54, -0.04]]);
      for (const s of [-1, 1]) {
        const j = knot(head, [s * 0.8, 0.2, -0.04]); j.rotation.z = s * 0.24; // 딸기 모양으로 묶은 머리
        part(j, stack([[0.06, 0.1, 0.1], [0, 0.22, 0.21], [-0.12, 0.31, 0.29], [-0.28, 0.3, 0.28], [-0.46, 0.21, 0.2], [-0.6, 0.1, 0.1], [-0.65, 0.004, 0.004]], 14), berry);
        for (let i = 0; i < 6; i += 1) { const k = knot(j, [0, 0.05, 0]); k.rotation.y = (i / 6) * Math.PI * 2; part(k, stack([[0.32, 0.004, 0.004, 0, -0.17], [0.2, 0.07, 0.025, 0, -0.05], [0, 0.05, 0.03]], 6), leaf, [0, 0.03, 0], [Math.PI / 2 + 0.05, 0, 0]); }
        sway(j, 0.07, 2);
      }
      const top = knot(head, [0, 0.57, -0.03]);
      for (let i = 0; i < 6; i += 1) { const j = knot(top, [0, 0.01, 0]); j.rotation.y = (i / 6) * Math.PI * 2; const l = part(j, stack([[0.5, 0.005, 0.005, 0, -0.16], [0.36, 0.1, 0.03, 0, -0.05], [0.18, 0.13, 0.035, 0, 0.015], [0, 0.05, 0.03]], 8), leaf, [0, 0.03, 0], [Math.PI / 2 + 0.06, 0, 0]); l.position.z = 0.02; }
      part(top, stack([[0.2, 0.035, 0.035, 0.05], [0.1, 0.035, 0.035, 0.01], [0, 0.05, 0.05]], 7), leaf);
    } },
  { // 병아리. 노란 두건에 부리
    skin: '#ffe3cf', eye: 'bean', iris: '#7a4a2e', mouth: 'dot', arm: '#f7cf52', shoe: '#ef9440', leg: '#ef9440', cuff: 0.12, paw: '#f7cf52', at: [17.5, 43], lip: 53,
    coat: cloth('#f7cf52', (g) => { g.fillStyle = '#fff3c4'; g.beginPath(); g.ellipse(32, 20, 9, 11, 0, 0, 7); g.fill(); }),
    build({ head, hips, part, knot, sway }) {
      const m = skinOf(hairArt('#a5714e')), y = skinOf(plain('#f9d65c')), b = skinOf(plain('#f09a3e'));
      bangs(part, head, m, big(1.02), [[-58, -14, -42, 0.02], [-26, 26, 4, 0.08], [14, 58, 44, 0.02]]);
      part(head, hood([0.79, 0.68, 0.7], [0.56, 0.43, -0.1]), y, [0, 0.02, -0.03]);
      const k = knot(head, [0, 0.42, 0.62]); part(k, stack([[0.055, 0.02, 0.01], [0.02, 0.14, 0.12], [-0.02, 0.14, 0.13], [-0.05, 0.03, 0.02]], 10), b, [0, 0, 0.02], [0.35, 0, 0]);
      for (const s of [-1, 1]) part(head, ball(0.045), skinOf(plain('#3a2a2c')), [s * 0.27, 0.5, 0.5]);
      const t = knot(head, [0, 0.66, -0.05]); [[-0.45, 0.2], [0, 0.28], [0.45, 0.2]].forEach(([r, l]) => part(t, wedge(l, 0.06, 0.05), y, [0, 0, 0], [0, 0, r])); sway(t, 0.12, 3);
      part(hips, wedge(0.22, 0.12, 0.08), y, [0, 0.1, -0.26], [-1.1, 0, 0]);
    } },
  { // 개구리. 눈이 튀어나온 비옷
    skin: '#ffe6d6', eye: 'nap', iris: '#4b8a4a', mouth: 'w', arm: '#86bf68', shoe: '#e9b84a', leg: '#fff4ee', cuff: 0.125, at: [19.5, 42], lip: 51,
    coat: cloth('#86bf68', (g) => { g.fillStyle = '#6da553'; g.fillRect(31, 0, 2, 32); buttons(g, '#f3e39a', [9, 17, 25]); }),
    body: [[0.47, 0.1, 0.1], [0.43, 0.2, 0.17], [0.28, 0.3, 0.25], [0.08, 0.41, 0.34], [-0.06, 0.45, 0.38], [-0.08, 0.36, 0.3]],
    build({ head, part }) {
      const m = skinOf(hairArt('#5d6f8f')), gr = skinOf(plain('#8cc66c')), e = skinOf(paint(32, 32, (g) => { g.fillStyle = '#8cc66c'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#fffbe8'; g.beginPath(); g.ellipse(16, 14, 5.4, 9, 0, 0, 7); g.fill(); g.fillStyle = '#3a2f3c'; g.beginPath(); g.ellipse(16, 14.6, 3.2, 5.6, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(15, 11.6, 1.1, 1.7, 0, 0, 7); g.fill(); }));
      bangs(part, head, m, big(1.02), [[-60, -20, -50, 0.0], [-34, 6, -20, 0.04], [-6, 34, 14, 0.04], [20, 60, 48, 0.0]]);
      part(head, hood([0.8, 0.66, 0.7], [0.57, 0.42, -0.1]), gr, [0, 0.01, -0.03]);
      for (const s of [-1, 1]) { part(head, ball(0.215, 0, 14), e, [s * 0.4, 0.62, 0.12], [-0.05, s * 0.2, 0]); }
      part(head, grid(10, 1, (i, j) => { const x = (i / 10 - 0.5) * 0.5, y = 0.44 - Math.sin((i / 10) * Math.PI) * 0.05 - j * 0.022; return [x, y, around(0, y, [0.8, 0.66, 0.7])[2] - x * x * 0.12 - 0.022, 0.5, 0.5]; }), skinOf(plain('#4f8247')));
    } },
  { // 김밥. 세모난 주먹밥 두건과 김
    skin: '#ffe9dd', eye: 'bar', iris: '#4f7a68', mouth: 'line', arm: '#fbf8f2', shoe: '#33303c', leg: '#33303c', cuff: 0.11, at: [16, 41.5], lip: 54,
    coat: cloth('#fbf8f2', (g) => { g.fillStyle = '#34363f'; g.fillRect(21, 11, 22, 21); g.fillStyle = '#4a4f57'; for (const [x, y] of [[24, 14], [30, 20], [36, 15], [39, 24], [26, 26]]) g.fillRect(x, y, 2.4, 0.9); }, 0.12),
    body: [[0.47, 0.09, 0.09], [0.43, 0.17, 0.15], [0.26, 0.29, 0.24], [0.04, 0.45, 0.35], [-0.06, 0.45, 0.35], [-0.09, 0.36, 0.28]],
    build({ head, part }) {
      const m = skinOf(hairArt('#4b4658', '#2a2636')), rice = skinOf(paint(160, 96, (g, w, h) => { g.fillStyle = '#fbf9f5'; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i += 1) { g.fillStyle = i % 2 ? '#ece7e2' : '#ffffff'; g.beginPath(); g.ellipse((i * 23.7) % w, (i * 13.31) % h, 1.5, 1, i, 0, 7); g.fill(); } }));
      bangs(part, head, m, big(1.02), [[-58, -30, -52, 0.02], [-42, -8, -26, 0.09], [-16, 16, 0, 0.095], [8, 42, 26, 0.09], [30, 58, 52, 0.02]], { y0: 0.36, out: 1.03, fat: 0.02 });
      part(head, hood([0.96, 0.98, 0.7], [0.63, 0.46, -0.2], { p: 2.7, shape: (x, y, z) => { const k = 1.04 - Math.max(0, y + 0.42) * 0.52; return [x * k, y < 0 ? y * 0.72 : y, z * (0.7 + k * 0.3)]; } }), rice, [0, 0.05, -0.02]);
      part(head, ball(0.1), skinOf(plain('#e0566a')), [0, 0.68, 0.46]);
    } },
  { // 여우. 웃는 눈과 큰 귀, 복슬 꼬리
    skin: '#ffe0c8', eye: 'sly', iris: '#c9742c', mouth: 'nya', arm: '#4b5a78', shoe: '#3d3440', leg: '#fff4ee', at: [19, 42], lip: 52,
    coat: cloth('#4b5a78', (g) => { collar(g, '#f6efe4', '#e8863a'); g.fillStyle = '#f6efe4'; g.fillRect(0, 26.5, 64, 1.6); }),
    build({ head, hips, part, knot, sway }) {
      const m = skinOf(hairArt('#ee9a4e')), inn = skinOf(plain('#fff3e2')), dk = skinOf(plain('#6b4038'));
      part(head, shell(HAIR, bob(-0.36, -0.42, 0.24, 50, 0.13), { flare: 0.22 }), m);
      bangs(part, head, m, HAIR, [[-64, -30, -58, -0.1], [-42, -4, -30, 0.01], [-16, 24, -2, -0.05], [10, 46, 32, 0.02], [34, 66, 58, -0.1]]);
      for (const s of [-1, 1]) { const j = knot(head, [s * 0.42, 0.42, -0.02]); j.rotation.set(-0.05, 0, -s * 0.24); part(j, wedge(0.56, 0.25, 0.14, 8), m); part(j, wedge(0.4, 0.155, 0.05, 8), inn, [0, 0.03, 0.11], [-0.09, 0, 0]); part(j, wedge(0.2, 0.097, 0.056, 8), dk, [0, 0.363, 0.001]); sway(j, 0.05, 5); }
      const t = knot(hips, [0, 0.12, -0.24]); t.rotation.x = -0.5; part(t, stack([[0.86, 0.004, 0.004, 0, -0.1], [0.7, 0.15, 0.15, 0, -0.12]], 10), inn); part(t, stack([[0.7, 0.15, 0.15, 0, -0.12], [0.45, 0.24, 0.23, 0, -0.16], [0.2, 0.18, 0.17, 0, -0.1], [0, 0.07, 0.07]], 10), m); sway(t, 0.16, 2.4);
    } },
  { // 상어. 이빨 난 두건과 지느러미
    skin: '#ffe9e0', eye: 'block', iris: '#3f5f94', mouth: 'dot', arm: '#6f93b8', shoe: '#f4f6fa', leg: '#46526e', cuff: 0.12, at: [18.5, 43.5], lip: 57,
    coat: cloth('#6f93b8', (g) => { g.fillStyle = '#f7f8fb'; g.beginPath(); g.moveTo(24, 0); g.lineTo(40, 0); g.quadraticCurveTo(45, 18, 43, 32); g.lineTo(21, 32); g.quadraticCurveTo(19, 18, 24, 0); g.fill(); }),
    build({ head, hips, part, knot, sway }) {
      const m = skinOf(hairArt('#4c5a86', '#2c3358')), sh = skinOf(paint(32, 32, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#8fb0d0'], [0.5, '#7699bd'], [1, '#6484ab']]); g.fillRect(0, 0, w, h); })), wh = skinOf(plain('#fffdf8', 0.06));
      bangs(part, head, m, big(1.02), [[-60, -26, -56, 0.02], [-40, -2, -26, 0.12], [-12, 30, 6, 0.1], [18, 60, 52, 0.02]]);
      const S = [0.8, 0.67, 0.72], H = [0.57, 0.44, -0.1];
      part(head, hood(S, H), sh, [0, 0.02, -0.03]);
      for (let i = -3; i <= 3; i += 1) { const x = i * 0.135, y = 0.335 - Math.abs(i) ** 2.4 * 0.012, z = around((Math.asin(Math.min(1, x / 0.8)) * 180) / Math.PI, y, S)[2]; part(head, stack([[0.05, 0.075, 0.02], [0, 0.07, 0.022], [-0.13, 0.004, 0.004]], 6), wh, [x, y, z - 0.035], [0.12, x * 0.7, 0]); }
      for (const s of [-1, 1]) part(head, ball(0.05), skinOf(plain('#2f3447')), [s * 0.52, 0.42, 0.42]);
      const f = knot(head, [0, 0.62, -0.12]); part(f, stack([[0.42, 0.012, 0.03, 0, -0.2], [0.28, 0.035, 0.13, 0, -0.12], [0.1, 0.055, 0.22, 0, -0.03], [-0.04, 0.07, 0.28]], 10), sh); sway(f, 0.05, 3);
      const t = knot(hips, [0, 0.14, -0.26]); part(t, stack([[0.3, 0.02, 0.1, 0, -0.42], [0.06, 0.035, 0.09, 0, -0.3], [-0.16, 0.02, 0.08, 0, -0.4]], 8), sh); part(t, stack([[0.1, 0.1, 0.02, 0, -0.32], [0.08, 0.05, 0.16, 0, -0.16], [-0.06, 0.1, 0.16, 0, -0.06], [-0.1, 0.03, 0.1, 0, -0.06]], 8), sh); sway(t, 0.25, 3, 'y');
    } },
  { // 타코. 타코야끼 모자, 뱅글 안경
    skin: '#ffdfc6', eye: 'whirl', iris: '#7a4a2e', mouth: 'w', arm: '#f3ead8', shoe: '#a5523c', leg: '#5a4a52', at: [19.5, 41], lip: 56,
    coat: cloth('#c9604a', (g) => { g.fillStyle = '#f3ead8'; for (const y of [8, 17, 26]) g.fillRect(0, y, 64, 3.4); }),
    build({ head, part, knot, sway }) {
      const m = skinOf(hairArt('#b07c5c'));
      part(head, shell(HAIR, bob(-0.26, -0.34, 0.22, 52, 0)), m);
      for (const [d, y, r] of [[-66, -0.12, 0.2], [66, -0.12, 0.2], [-74, -0.36, 0.17], [74, -0.36, 0.17], [-104, -0.2, 0.23], [104, -0.2, 0.23], [-140, -0.28, 0.24], [140, -0.28, 0.24], [180, -0.28, 0.25], [-46, 0.18, 0.16], [-22, 0.24, 0.17], [4, 0.22, 0.17], [28, 0.25, 0.16], [50, 0.17, 0.16]]) { const [x, , z] = around(d, Math.max(0, y), HAIR); part(head, ball(r, 0, 10), m, [x * 0.97, y, z * 0.97 - 0.03]); }
      const dough = skinOf(paint(96, 48, (g, w, h) => { g.fillStyle = fade(g, h, [[0, '#8a4526'], [0.5, '#a65a2f'], [0.6, '#dda35a'], [1, '#e9b76c']]); g.fillRect(0, 0, w, h); g.fillStyle = '#8a4526'; for (let x = 0; x < w; x += 12) { g.beginPath(); g.ellipse(x + 6, 26, 5, 4 + ((x * 7) % 5), 0, 0, 7); g.fill(); } g.strokeStyle = '#fff6da'; g.lineWidth = 2.6; for (const o of [0, 9]) { g.beginPath(); for (let x = -4; x < w + 8; x += 8) g.lineTo(x, 7 + o + ((x / 8) % 2 ? 6 : 0)); g.stroke(); } for (let i = 0; i < 34; i += 1) { g.fillStyle = i % 3 ? '#6f9a4a' : '#8fb85e'; g.fillRect((i * 17.3) % w, (i * 5.9) % 24, 1.6, 1.1); } }));
      const hat = knot(head, [0.02, 0.46, -0.06]); hat.rotation.z = -0.09;
      part(hat, stack([[0.62, 0.004, 0.004], [0.59, 0.2, 0.2], [0.5, 0.46, 0.45], [0.32, 0.61, 0.59], [0.12, 0.65, 0.62], [-0.04, 0.58, 0.56], [-0.08, 0.4, 0.38]], 18), dough);
      const fl = skinOf(paint(16, 8, (g, w, h) => { g.fillStyle = '#f0c4a0'; g.fillRect(0, 0, w, h); g.fillStyle = '#d98f6c'; g.fillRect(0, 2, w, 1.2); g.fillRect(0, 5, w, 1); }));
      [[-0.2, 0.55, 0.16, 0.4], [0.16, 0.6, 0.12, -0.5], [0.0, 0.62, -0.14, 1.4], [0.27, 0.5, -0.08, 0.2]].forEach(([x, y, z, r], i) => { const j = knot(hat, [x, y, z]); j.rotation.set(0.3, r, 0.2 - i * 0.12); part(j, grid(5, 1, (a, b) => [(a / 5 - 0.5) * 0.26, b * 0.17 + Math.sin(a * 1.6) * 0.03, Math.cos(a * 1.4) * 0.04, a / 5, b]), fl); sway(j, 0.3, 7); });
      part(hat, stack([[0.98, 0.022, 0.022, 0.24], [0.5, 0.018, 0.018, 0.1]], 6), skinOf(plain('#e9cf95')));
      const rim = skinOf(plain('#4a3a44')), lens = skinOf(paint(8, 8, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 8, 8); }));
      for (const s of [-1, 1]) { const j = knot(head, [s * 0.292, -0.085, 0.585]); j.rotation.y = s * 0.12; part(j, grid(24, 1, (i, k) => { const a = (i / 24) * Math.PI * 2, r = 0.205 + k * 0.032; return [Math.cos(a) * r, Math.sin(a) * r, 0, 0.5, 0.6]; }), rim); void lens; }
      part(head, stack([[0.016, 0.075, 0.014], [-0.016, 0.075, 0.014]], 6), rim, [0, -0.06, 0.6]);
    } },
  { // 고양이. 큰 눈, w 입, 연보라 긴 머리와 방울
    skin: '#ffeae4', eye: 'big', iris: '#7d78c9', mouth: 'w', arm: '#f7f4fb', shoe: '#5a5578', leg: '#5a5578', at: [19.5, 42], lip: 57,
    coat: cloth('#7f7aa8', (g) => { collar(g, '#fbf9ff', '#e9b84a'); g.fillStyle = '#fbf9ff'; g.fillRect(0, 28, 64, 2.2); for (let x = 2; x < 64; x += 8) { g.fillStyle = 'rgba(60,48,96,.28)'; g.fillRect(x, 12, 1.4, 16); } }),
    build({ head, hips, part, knot, sway }) {
      const c = '#d3cdec', m = skinOf(hairArt(c, '#8a80b8')), pink = skinOf(plain('#f3b4c4')), gold = skinOf(plain('#efc04f'));
      part(head, shell(HAIR, bob(-0.4, -0.62, 0.24, 54, 0.08), { flare: 0.1 }), m);
      bangs(part, head, m, HAIR, [[-66, -38, -62, -0.12], [-46, -12, -28, 0.115], [-20, 16, -3, 0.085], [8, 42, 25, 0.12], [36, 66, 62, -0.12]]);
      for (const s of [-1, 1]) {
        part(head, bang(HAIR, s * 50, s * 84, s * 66, -0.66, { y0: 0.2, out: 1.04, fat: 0.09 }), m);
        const j = knot(head, [s * 0.43, 0.42, 0.0]); j.rotation.set(0, 0, -s * 0.3); part(j, wedge(0.42, 0.24, 0.13, 8), m); part(j, wedge(0.29, 0.15, 0.05, 8), pink, [0, 0.03, 0.1], [-0.13, 0, 0]); sway(j, 0.05, 4);
      }
      part(hips, ball(0.07), gold, [0, 0.36, 0.22]);
      const t = knot(hips, [0, 0.1, -0.24]); t.rotation.x = -0.75; part(t, stack([[0.72, 0.03, 0.03, 0.02, 0.2], [0.62, 0.075, 0.075, 0.02, 0.12], [0.4, 0.07, 0.07, 0.02, 0], [0.18, 0.065, 0.065, 0, -0.04], [0, 0.06, 0.06]], 8), m); sway(t, 0.3, 2);
    } },
].map((o, id) => ({ ...o, id }));
export { person };
