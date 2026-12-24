/**
 * 게임 그림. 인물과 배경은 전부 실제 명화에서 오려 낸 것 (src/art, 출처는 README)
 * 한 사람 화면은 400 x 300, 남의 작은 화면도 같은 그림을 줄여서 씀
 *
 * 모든 게임이 지키는 것
 *   새로 그린 인물은 없음. 명화에 없는 물건만 그 그림의 결로 만들어 끼움
 *   움직임은 오려 붙인 종이 인형처럼 1초에 열두 번만 바뀜
 *   잘하면 성화에서 떼 온 금박 후광, 망하면 머리가 통째로 하품하는 뒤크뢰로
 */
import { GAMES } from './games.mjs';
import { art, ready } from './art.mjs';

let c;
export const use = (ctx) => { c = ctx; };
export const FONT = "'Gothic A1', sans-serif";
export const BTN = ['#c0271f', '#224f9f', '#187c55'];

/** 벽에 붙는 작품 이름, 제목 화면의 색과 세 번 당겨 보는 자리 [그림, 가운데 x, y (0~1), 배율] */
export const WORKS = {
  ramen: { name: '라면 물 붓는 하녀', by: '페르메이르, 1660년경', color: '#14356d', shots: [['t_ramen1', 0.6, 0.4, 1], ['t_ramen2', 0.5, 0.62, 1.06], ['t_ramen3', 0.42, 0.55, 1.08]], art: ['kitchen', 'table', 'maid', 'c0', 'c0f', 'c1', 'c1f', 'c2', 'c2f', 'stream', 'spill'],
    demo: { loop: 2.5, hits: [[0, 0.35], [0, 1.25]], d: { line: [0.72, 0.6, 0.8], rate: [0.8, 0.4, 0.4] } } },
  mom: { name: '게임하는 고흐의 방', by: '반 고흐, 1889년', color: '#23462b', shots: [['room', 0.6, 0.45, 1], ['t_mom2', 0.5, 0.42, 1.1], ['t_mom3', 0.5, 0.45, 1.25]], art: ['room', 'board', 'board_d', 'gogh', 'gogh_sleep', 'roulin', 'console', 'fist1', 'fist2'],
    demo: { loop: 2.9, hits: [[0, 0.2], [2, 0.36], [0, 0.52], [1, 0.68], [2, 0.84], [0, 1]], d: { list: [{ warn: 1.15, open: 1.75, close: 9, real: true }] } } },
  mosquito: { name: '모기 앉은 삼손', by: '얀 리번스, 1627년경', color: '#4a2413', shots: [['t_mos1', 0.52, 0.5, 1], ['t_mos2', 0.52, 0.42, 1.1], ['t_mos3', 0.6, 0.5, 1]], art: ['sleep', 'armL', 'armR', 'g1', 'moth', 'mark'],
    demo: { loop: 1.9, hits: [[2, 0.95]], d: { list: [{ x: 2, t: 0.2, end: 9, bug: true }, { x: 1, t: 0.2, end: 9, bug: false }] } } },
};
export const COMMON = ['yell', 'halo', 'f0', 'f1', 'f2', 'f3', 'f4'];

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
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = col;
  c.fillText(s, x, y + px * 0.05);
}
/** 그림 위의 글자는 전부 미술관 이름표처럼 네모 종이에 */
export function card(s, x, y, px, { bg = '#f6f4ee', col = '#111', z = 1, rot = 0 } = {}) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(z, z);
  c.font = `900 ${px}px ${FONT}`;
  const w = c.measureText(s).width + px * 0.7;
  c.fillStyle = 'rgba(0,0,0,.35)';
  c.fillRect(-w / 2 + px * 0.05, -px * 0.66 + px * 0.09, w, px * 1.32);
  c.fillStyle = bg;
  c.fillRect(-w / 2, -px * 0.66, w, px * 1.32);
  text(s, 0, 0, px, col);
  c.restore();
}
const pop = (x) => 1 + Math.max(0, 0.12 - x) * 5;
/** 망한 것과 깎인 점수. 어느 게임이든 그림 아래 가운데에 빨간 이름표로 */
const oops = (s, lost, x) => card(lost > 0 ? `${s} -${lost}` : s, 200, 262, 34, { bg: '#d40f1c', col: '#fff', z: pop(x), rot: -0.04 });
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
  /** 하녀 셋이 컵라면 셋에 물을 부음. 부을 때의 몸짓이 원래 그림 그대로 */
  ramen(s, t, d) {
    put('kitchen', 0, 0, 400);
    const at = [21, 138, 255];
    const lv = [0, 1, 2].map((i) => GAMES.ramen.level(s, i, t, d));
    const pour = [0, 1, 2].map((i) => s.on[i] >= 0 && !s.end[i]);
    const since = (i) => t - (s.stop[i] ?? t);
    at.forEach((x, i) => {
      const lean = pour[i] ? (Math.floor(t * 12) % 4 === 0 ? 0.012 : 0) + (t - s.on[i] < 0.09 ? 0.06 : 0) : 0.13;
      const bad = s.end[i] === 2 || (s.end[i] === 1 && s.pts[i] < 30);
      c.save();
      c.translate(x + 93, 167);
      c.rotate(lean);
      c.translate(-93, -173);
      if (s.end[i] === 1 && s.pts[i] >= 90) halo(100, 44, 112, t);
      put('maid', 0, 0, 168);
      if (bad) yell(86, 50, 86, t);
      c.restore();
    });
    put('table', 0, 230, 400);
    at.forEach((x, i) => {
      const k = 1.12;
      const cx = x + 26;
      const X = cx - 34 * k;
      const Y = 172;
      const my = Y + 11 * k;
      shade(cx + 6, Y + 90 * k, 46, 10, 0.75);
      put(`c${i}`, X, Y, 68 * k);
      const L = Math.min(1, lv[i]);
      const rim = (l) => { const T = 1 - l; return [Y + (11 + 74 * T) * k, (30 - 7.5 * T) * k]; };
      if (L > 0) {
        const [y, r] = rim(L);
        c.save();
        c.beginPath();
        c.ellipse(cx, y, r, r * 0.27, 0, 0, Math.PI);
        c.lineTo(X, Y + 98 * k);
        c.lineTo(X + 68 * k, Y + 98 * k);
        c.closePath();
        c.clip();
        put(`c${i}f`, X, Y, 68 * k);
        c.restore();
        c.beginPath();
        c.ellipse(cx, y, r * 0.99, r * 0.27, 0, 0.05, Math.PI - 0.05);
        c.lineWidth = 1.4;
        c.strokeStyle = 'rgba(255,214,160,.95)';
        c.stroke();
      }
      // 덜 찼으면 컵 속이 어두움
      c.beginPath();
      c.ellipse(cx, my, 29 * k, 7.6 * k, 0, 0, 7);
      c.fillStyle = `rgba(20,8,2,${0.72 * (1 - L)})`;
      c.fill();
      // 맞춰야 하는 선
      const [y, r] = rim(d.line[i]);
      c.beginPath();
      c.ellipse(cx, y, r * 1.005, r * 0.27, 0, 0, Math.PI);
      c.lineWidth = 3.4;
      c.strokeStyle = '#d40f1c';
      c.stroke();
      c.fillStyle = '#d40f1c';
      for (const e of [-1, 1]) {
        c.beginPath();
        c.moveTo(cx + e * (r + 1), y);
        c.lineTo(cx + e * (r + 11), y - 5.5);
        c.lineTo(cx + e * (r + 11), y + 5.5);
        c.fill();
      }
      if (pour[i]) {
        const top = 158;
        c.save();
        c.beginPath();
        c.rect(cx - 6, top, 12, my + 3 - top);
        c.clip();
        put('stream', cx - 4.6, top - 60 + ((hold(t) * 60) % 34), 9);
        c.restore();
        // 물이 닿는 자리에 번지는 고리
        for (const o of [0, 0.5]) {
          const w = (hold(t) * 2.4 + o) % 1;
          c.beginPath();
          c.ellipse(cx, my + 2, 3 + w * 13, 1 + w * 4, 0, 0, 7);
          c.lineWidth = 1.1;
          c.strokeStyle = `rgba(255,250,235,${0.75 * (1 - w)})`;
          c.stroke();
        }
      }
      if (s.end[i] === 2) put('spill', X - 16 * k, Y, 100 * k);
      if (s.end[i]) card(s.end[i] === 2 ? '넘침' : `${s.pts[i]}`, x + 92, 120, s.end[i] === 2 ? 21 : 27, { z: pop(since(i)), ...(s.end[i] === 2 ? { bg: '#d40f1c', col: '#fff' } : {}) });
    });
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

export function scene(ctx, game, s, t, d) {
  c = ctx;
  c.save();
  c.beginPath();
  c.rect(0, 0, 400, 300);
  c.clip();
  c.fillStyle = '#1c1712';
  c.fillRect(0, 0, 400, 300);
  S[game](s, t, d);
  c.restore();
}
