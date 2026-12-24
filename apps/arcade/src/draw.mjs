/**
 * 게임 그림. 한 사람 화면은 400 x 300, 남의 작은 화면도 같은 그림을 줄여서 씀
 *
 * 전체 결은 점이 보이는 옛 게임기의 3D (3d/ 폴더). 점으로 찍은 그림을 입힌 작은 애니 캐릭터와 밝은 동네
 * 몇몇 게임은 일부러 딴판. 엄마 몰래와 모기는 실제 명화를 오려 붙임 (src/art, 출처는 README)
 * 글자는 어디서나 굵고 어두운 테두리. 큰 글자는 3D 와 같은 점으로 찍음
 */
import { GAMES } from './games.mjs';
import { art, ready } from './art.mjs';
import { ready3, drawRamen } from './3d/stage.mjs';

let c;
export const use = (ctx) => { c = ctx; };
export const FONT = "'Gothic A1', sans-serif";
export const BTN = ['#e2474f', '#3f86d8', '#35a06a'];
export const INK = '#2b2036';

/** 벽에 붙는 작품 이름, 제목 화면의 색과 세 번 당겨 보는 자리 [그림, 가운데 x, y (0~1), 배율] */
export const WORKS = {
  ramen: { d3: true, shots: [], art: [],
    demo: { loop: 2.5, hits: [[0, 0.35], [0, 1.25]], d: { line: [0.72, 0.6, 0.8], rate: [0.8, 0.4, 0.4] } } },
  mom: { name: '게임하는 고흐의 방', by: '반 고흐, 1889년', color: '#23462b', shots: [['room', 0.6, 0.45, 1], ['t_mom2', 0.5, 0.42, 1.1], ['t_mom3', 0.5, 0.45, 1.25]], art: ['room', 'board', 'board_d', 'gogh', 'gogh_sleep', 'roulin', 'console', 'fist1', 'fist2'],
    demo: { loop: 2.9, hits: [[0, 0.2], [2, 0.36], [0, 0.52], [1, 0.68], [2, 0.84], [0, 1]], d: { list: [{ warn: 1.15, open: 1.75, close: 9, real: true }] } } },
  mosquito: { name: '모기 앉은 삼손', by: '얀 리번스, 1627년경', color: '#4a2413', shots: [['t_mos1', 0.52, 0.5, 1], ['t_mos2', 0.52, 0.42, 1.1], ['t_mos3', 0.6, 0.5, 1]], art: ['sleep', 'armL', 'armR', 'g1', 'moth', 'mark'],
    demo: { loop: 1.9, hits: [[2, 0.95]], d: { list: [{ x: 2, t: 0.2, end: 9, bug: true }, { x: 1, t: 0.2, end: 9, bug: false }] } } },
};
export const COMMON = ['yell', 'halo'];

const hold = (t) => Math.floor(t * 12) / 12;
/** 조각을 놓음. 조각 안의 점 (ax, ay) 이 화면의 (x, y) 에 오고 거기를 축으로 돎. 크기는 가로 w */
function put(n, x, y, w, { ax = 0, ay = 0, rot = 0, sx = 1, sy = 1, a = 1 } = {}) {
  if (!ready(n)) return;
  const i = art(n);
  const k = w / i.naturalWidth;
  c.save();
  c.globalAlpha *= a;
  c.translate(x, y);
  c.rotate(rot);
  c.scale(sx, sy);
  c.drawImage(i, -ax, -ay, w, i.naturalHeight * k);
  c.restore();
}
/** 점으로 찍은 글자. 작게 그린 뒤 흐린 가장자리를 버리고 u 배로 키움 */
const words = new Map();
export const forget = () => words.clear(); // 글꼴이 늦게 왔을 때
function dotted(s, px, u, col, weight, rimCol) {
  const key = `${s}|${px}|${u}|${col}|${weight}|${rimCol}`;
  let w = words.get(key);
  if (w) return w;
  if (words.size > 500) words.clear();
  const f = Math.round(px / u);
  const o = Math.max(1, Math.round(f * (rimCol ? 0.07 : 0.085))); // 테두리 두께
  const layer = (paint) => {
    const cv = document.createElement('canvas');
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.font = `${weight} ${f}px ${FONT}`;
    cv.width = Math.ceil(g.measureText(s).width) + o * 4 + 2;
    cv.height = Math.ceil(f * 1.3) + o * 4;
    g.font = `${weight} ${f}px ${FONT}`;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    paint(g, o * 2 + 1, cv.height / 2);
    const d = g.getImageData(0, 0, cv.width, cv.height);
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 105 ? 255 : 0;
    g.putImageData(d, 0, 0);
    return cv;
  };
  const line = (g, x, y, c0, lw) => { g.lineWidth = lw; g.strokeStyle = c0; g.strokeText(s, x, y); };
  const back = layer((g, x, y) => { line(g, x, y + o * 0.7, INK, o * (rimCol ? 4.4 : 2.2)); line(g, x, y, INK, o * (rimCol ? 4.4 : 2.2)); });
  const g = back.getContext('2d');
  if (rimCol) g.drawImage(layer((q, x, y) => line(q, x, y, rimCol, o * 2.4)), 0, 0);
  g.drawImage(layer((q, x, y) => {
    q.fillStyle = col;
    q.fillText(s, x, y);
    // 아래쪽 반은 한 톤 어둡게. 옛 오락기 글자
    q.globalCompositeOperation = 'source-atop';
    q.fillStyle = 'rgba(70,60,190,.16)';
    q.fillRect(0, Math.round(y + f * 0.06), 999, f);
  }), 0, 0);
  w = { cv: back, w: back.width * u, h: back.height * u, pad: (o * 2 + 1) * u };
  words.set(key, w);
  return w;
}
const big = (px) => (px < 24 ? 1 : px < 44 ? 2 : 3);
/** max 를 주면 그 폭 안에. 조금 줄여 보고 그래도 길면 끝을 자름. 긴 이름이 점수를 덮지 않게 */
export function text(s, x, y, px, col = '#fff', align = 'center', weight = 900, max = 0) {
  c.font = `${weight} ${px}px ${FONT}`;
  const w = max && c.measureText(s).width;
  if (w > max) {
    px = Math.max(Math.min(px, 11), px * 0.75, (px * max) / w);
    c.font = `${weight} ${px}px ${FONT}`;
    const cut = [...s];
    while (cut.length > 1 && c.measureText(s).width > max) s = `${(cut.pop(), cut.join('').trim())}..`;
  }
  const u = big(px);
  if (u > 1) {
    const d = dotted(s, Math.round(px), u, col, weight);
    const left = align === 'left' ? x - d.pad : align === 'right' ? x - d.w + d.pad : x - d.w / 2;
    c.save();
    c.imageSmoothingEnabled = false;
    c.drawImage(d.cv, Math.round(left), Math.round(y - d.h / 2 + px * 0.05), d.w, d.h);
    c.restore();
    return;
  }
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = Math.max(2.6, px * 0.21);
  c.strokeStyle = INK;
  c.strokeText(s, x, y + px * 0.05);
  c.fillStyle = col;
  c.fillText(s, x, y + px * 0.05);
}
/** 튀어나오는 큰 글자. 흰 테두리에 어두운 테두리를 한 번 더 */
export function card(s, x, y, px, { col = '#ffd84a', z = 1, rot = 0 } = {}) {
  const d = dotted(s, Math.round(px), Math.max(1, big(px) - (px < 34 ? 1 : 0)), col, 900, /^#f/.test(col) && col.length === 4 ? '#3f8fe0' : '#fff');
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(z, z);
  c.imageSmoothingEnabled = false;
  c.drawImage(d.cv, -d.w / 2, -d.h / 2, d.w, d.h);
  c.restore();
}
export const RED = '#ff5a5f';
const pop = (x) => 1 + Math.max(0, 0.12 - x) * 5;
/** 망한 것과 깎인 점수. 어느 게임이든 그림 아래 가운데에 빨간 글자로 */
const oops = (s, lost, x) => card(lost > 0 ? `${s} -${lost}` : s, 200, 262, 34, { col: RED, z: pop(x), rot: -0.04 });
function shade(x, y, rx, ry, a, rgb = '0,0,0') {
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.6, `rgba(${rgb},${a * 0.6})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}
const halo = (x, y, d, t) => put('halo', x, y, d, { ax: d / 2, ay: d / 2, rot: hold(t) * 0.5 });
const yell = (x, y, w, t, lean = 0.08) => put('yell', x, y, w, { ax: w * 0.52, ay: w * 0.62, rot: lean + (Math.floor(t * 12) % 2 ? 0.07 : -0.05), sx: 1, sy: 1 });

const S = {
  /** 편의점 앞 탁자. 물을 부으면 뒤에서 구경하고, 넘치면 움 */
  ramen(s, t, d, who) {
    if (!ready3()) return;
    drawRamen(c, t, [0, 1, 2].map((i) => ({ on: s.on[i] >= 0, end: s.end[i], lv: GAMES.ramen.level(s, i, t, d), line: d.line[i], pts: s.pts[i], since: s.end[i] ? t - s.stop[i] : 9, ago: s.on[i] >= 0 ? t - s.on[i] : 9 })), who, (s.mem ??= {}));
    for (let i = 0; i < 3; i += 1) if (s.end[i]) card(s.end[i] === 2 ? '넘쳤다' : `${s.pts[i]}`, 82 + i * 118, 268, s.end[i] === 2 ? 27 : 34, { z: pop(t - s.stop[i]), col: s.end[i] === 2 || s.pts[i] < 30 ? RED : s.pts[i] >= 90 ? '#ffd84a' : '#fff' });
  },

  /** 고흐가 침대에서 몰래 게임하다가 룰랭 부인에게 걸림 */
  mom(s, t, d) {
    const m = GAMES.mom.look(d, t);
    const seen = m?.real && t >= m.open;
    const caught = t - s.caught < 1.3;
    const thud = m && !seen ? Math.max(0, 1 - ((t - m.warn) % 0.2) * 9) : 0;
    put('room', 0, 0, 400);
    c.save();
    c.translate(0, -thud * 4);
    put('room', 0, 0, 400);
    if (seen) {
      c.fillStyle = 'rgba(8,8,30,.55)';
      c.fillRect(0, 0, 400, 304);
    }
    const tap = s.at && t - s.at < 0.09;
    if (caught) yell(306, 66, 104, t);
    else if (seen) put('gogh_sleep', 249, 40, 112);
    else put('gogh', 249, 12 + (tap ? 3 : 0), 112, { rot: Math.floor(t * 3) % 2 ? 0.012 : -0.012 });
    put(seen ? 'board_d' : 'board', 236, 89.3, 142);
    const toy = () => {
      // 걸리면 게임기가 날아가 바닥에 떨어지고 한 번 튐
      const g = caught ? hold(t - s.caught) : 0;
      const fall = Math.min(1, g * 2);
      const hop = g > 0.5 ? Math.max(0, Math.sin(Math.min(1, (g - 0.5) * 3.4) * Math.PI)) * 16 : 0;
      const y = 116 + (tap ? -2 : 0) - Math.sin(fall * 3.1) * 40 + fall * 152 - hop;
      const r = caught ? fall * 6.5 + (hop ? 0.2 : 0) : Math.floor(t * 12) % 2 && tap ? 0.05 : -0.03;
      c.save();
      c.translate(307 + fall * 36, y);
      c.rotate(r);
      put('console', -34, -17.5, 68);
      if (!caught) {
        put('fist2', -46, -13, 31);
        put('fist1', 17, -12, 32);
      }
      c.restore();
    };
    if (!seen) toy();
    if (m) {
      const k = seen ? Math.min(1, (hold(t) - hold(m.open) + 0.084) * 6) : 0;
      const away = m.close - t < 0.1 ? (0.1 - m.close + t) * 9 : 0;
      const x = seen ? -42 - (1 - k) * 90 - away * 120 : -196 - thud * 5;
      put('roulin', x + 58, 336, 273, { ax: 60, ay: 332, rot: seen ? (1 - k) * 0.2 : 0.24 });
    }
    if (caught) toy();
    c.restore();
    if (caught) oops('걸렸다', s.lost, t - s.caught);
    if (m && !seen) for (const i of [0, 1]) if (t > m.warn + i * 0.2) card('쿵', 104 + i * 58, 70 + i * 44, 42, { z: pop(t - m.warn - i * 0.2), rot: i ? 0.06 : -0.08 });
  },

  /** 모두가 손을 든 채 굳은 그 장면 그대로. 왼쪽 남자가 등과 어깨를, 오른쪽 여자가 볼을 때림 */
  mosquito(s, t, d) {
    const spot = [[116, 250], [184, 222], [284, 216]];
    const awake = t < s.stun;
    const hit = t - s.slap;
    const jolt = hit < 0.12 ? (Math.floor(t * 24) % 2 ? 3 : -3) : 0;
    put('sleep', 0, 0, 400);
    c.save();
    c.translate(jolt, 0);
    put('sleep', 0, 0, 400);
    // 손자국은 손이 떨어진 뒤에
    if (hit > 0.17 && hit < 1.4) {
      const [x, y, rot] = [[126, 262, 0.7], [176, 220, 0.9], [296, 222, -0.6]][s.sx];
      c.save();
      c.globalCompositeOperation = 'multiply';
      put('mark', x, y, 52, { ax: 27, ay: 41, rot, a: 0.6 * (1 - hit / 1.4) });
      c.restore();
    }
    d.list.forEach((m, j) => {
      const gone = s.gone[j];
      if (t < m.t || t > (gone || m.end) + (gone ? 0.6 : 0.25)) return;
      const [x, y] = spot[m.x];
      const n = m.bug ? 'g1' : 'moth';
      const w = m.bug ? 98 : 74;
      const [ax, ay] = m.bug ? [w * 0.42, w * 0.34] : [w * 0.5, w * 0.36];
      if (gone) {
        // 맞은 자리에 납작해진 채로 잠깐
        if (m.bug) put(n, x, y, w, { ax, ay, sx: 1.15, sy: 0.5, rot: 0.6 });
        return;
      }
      const inn = Math.max(0, 1 - (t - m.t) * 9);
      const out = Math.max(0, t - m.end) * 5;
      const fly = inn + out;
      const buzz = Math.floor(t * 12) % 2 ? 1 : -1;
      const side = m.x === 2 ? -1 : 1;
      if (fly < 0.1) {
        if (m.bug) shade(x, y, w * 0.55, w * 0.42, 0.5, '255,206,160');
        shade(x + 4, y + 7, w * 0.26, w * 0.13, 0.45);
      }
      put(n, x + fly * side * -150 + buzz * 0.9, y - fly * 130 + buzz * 0.6, w, { ax, ay, sx: side * (m.bug ? 1 : 1 - (buzz > 0 ? 0.12 : 0)), rot: m.bug ? 0.05 * buzz : 0 });
    });
    if (awake) yell(286, 206, 128, t, 1.15);
    // 팔. 때리는 순간 곧장 내려가 있다가 돌아옴
    const back = hold(Math.max(0, hit - 0.17)) * 7;
    const down = hit < 0.42 ? Math.max(0, 1 - back) : 0;
    const wait = Math.floor(t * 4) % 2 ? 0.02 : -0.015;
    const L = down && s.sx < 2 ? [1.86, 1.36][s.sx] * down : wait;
    const R = down && s.sx === 2 ? -0.78 * down : -wait;
    put('armL', 39, 162, 136, { ax: 26.2, ay: 144.4, rot: L, sy: down && s.sx < 2 ? 1 + [0, 0.1][s.sx] * down : 1 });
    put('armR', 387, 273, 66.6, { ax: 52.6, ay: 112.7, rot: R });
    c.restore();
    if (hit < 0.35 && s.ok) card('찰싹', s.sx === 2 ? 338 : 62, 36, 34, { z: pop(hit), rot: -0.08 });
    if (awake) oops('깼다', s.lost, hit);
  },
};

export function scene(ctx, game, s, t, d, who = 0) {
  c = ctx;
  c.save();
  c.beginPath();
  c.rect(0, 0, 400, 300);
  c.clip();
  c.fillStyle = '#1c1712';
  c.fillRect(0, 0, 400, 300);
  S[game](s, t, d, who);
  c.restore();
}
