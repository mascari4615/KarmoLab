/**
 * 게임 열 개의 규칙. 전부 버튼 셋 (0 빨강, 1 파랑, 2 초록) 으로만 함
 * 화면도 서버도 모름. 같은 씨앗과 같은 누름이면 어디서 돌려도 같은 결과라, 누름만 주고받아도 모두의 화면이 맞음
 *
 * 게임 하나: title 세 박자 제목, how 설명, keys 버튼 이름, unit 점수 단위, dur 초
 *   hold 가 있으면 0.3초 넘게 누르고 있다가 뗀 것도 한 번 누름으로 침 (app.mjs)
 *   make(r, k) 이번 판의 문제. r 은 난수, k 는 뒤 판일수록 커지는 빠르기
 *   init(d) 한 사람의 상태, tick(s, t, d) t 초까지 흘림, press(s, b, t, d) 누름
 *   bot(s, t, d, q) 봇이 지금 누를 버튼 (없으면 -1). q 는 { skill 0~1, r, next }
 */
export const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};
const int = (r, n) => Math.floor(r() * n);
const add = (s, n, t) => {
  const was = s.score;
  s.score = Math.max(0, was + n);
  s.lost = was - s.score; // 깎였으면 얼마나. 그림에 적음
  s.at = t;
};
/** 봇이 생각하는 틈. 솜씨가 좋을수록 짧음 */
const wait = (q, t, fast, slow) => {
  if (t < q.next) return false;
  q.next = t + (slow + (fast - slow) * q.skill) * (0.7 + q.r() * 0.6);
  return true;
};

const mom = {
  title: ['엄마 몰래', '이불 속에서', '게임하기!'],
  how: '아무거나 마구 눌러라! 쿵쿵 하면 멈춰라.',
  keys: ['딸깍', '딸깍', '딸깍'],
  unit: '번',
  dur: 10,
  make(r, k) {
    const list = [];
    for (let t = 1.3 + r(); t < 8.8;) {
      const warn = Math.max(0.42, 0.75 / k);
      const real = list.length === 0 || r() < 0.72;
      const open = t + warn;
      const close = open + (real ? 0.8 + r() * 0.8 : 0.25);
      list.push({ warn: t, open, close, real });
      t = close + 0.7 + (r() * 1.7) / k;
    }
    return { list };
  },
  look: (d, t) => d.list.find((m) => t >= m.warn && t < m.close),
  init: () => ({ caught: -9 }),
  tick() {},
  press(s, b, t, d) {
    const m = mom.look(d, t);
    if (m?.real && t >= m.open) {
      if (t < m.open + 0.2) return; // 멈추던 손가락은 봐줌
      add(s, -Math.ceil(s.score * 0.6), t);
      s.caught = t;
      s.stun = t + 1.3;
    } else add(s, 1, t);
  },
  bot(s, t, d, q) {
    const m = mom.look(d, t);
    if (m && q.seen !== m.warn) {
      q.seen = m.warn;
      q.miss = q.r() < 0.4 - q.skill * 0.4; // 정신이 팔려 못 봄. 한 번 볼 때마다 한 번만 정함
    }
    if (m && !q.miss && t > m.warn + 0.55 - q.skill * 0.3) return -1;
    return wait(q, t, 0.11, 0.2) ? int(q.r, 3) : -1;
  },
};

const parcel = {
  title: ['택배 왔다', '색깔 보고', '던져 넣어!'],
  how: '맨 앞 상자와 같은 색 버튼! 틀리면 상자가 터진다',
  keys: ['빨강 트럭', '파랑 트럭', '초록 트럭'],
  unit: '개',
  dur: 9,
  make: (r) => {
    const seq = [];
    while (seq.length < 160) {
      const kind = int(r, 4);
      const a = int(r, 3);
      if (kind === 0) seq.push(a, a, a);
      else if (kind === 1) seq.push(a, (a + 1) % 3, a, (a + 1) % 3);
      else if (kind === 2) seq.push(a, (a + 1) % 3, (a + 2) % 3);
      else seq.push(int(r, 3), int(r, 3));
    }
    return { seq };
  },
  init: () => ({ i: 0 }),
  tick() {},
  press(s, b, t, d) {
    s.to = b;
    if (d.seq[s.i] === b) {
      s.i = (s.i + 1) % d.seq.length;
      add(s, 1, t);
    } else s.stun = t + 0.6;
  },
  bot: (s, t, d, q) => (wait(q, t, 0.24, 0.5) ? (q.r() < 0.05 ? int(q.r, 3) : d.seq[s.i]) : -1),
};

const ramen = {
  title: ['컵라면 물은', '딱 선까지', '부어라!'],
  how: '누르면 붓고, 또 누르면 멈춘다. 빨간 선에 딱!',
  keys: ['왼쪽 컵', '가운데 컵', '오른쪽 컵'],
  hold: true,
  unit: '점',
  dur: 8,
  make: (r, k) => ({ line: [0, 1, 2].map(() => 0.5 + r() * 0.38), rate: [0, 1, 2].map(() => (0.24 + r() * 0.26) * k) }),
  init: () => ({ on: [-1, -1, -1], lv: [0, 0, 0], end: [0, 0, 0], pts: [0, 0, 0], stop: [] }),
  level: (s, i, t, d) => (s.end[i] || s.on[i] < 0 ? s.lv[i] : (t - s.on[i]) * d.rate[i]),
  tick(s, t, d) {
    for (let i = 0; i < 3; i += 1) {
      if (s.on[i] < 0 || s.end[i] || ramen.level(s, i, t, d) < 1.06) continue;
      s.lv[i] = 1.06;
      s.end[i] = 2; // 넘침
      s.stop[i] = s.on[i] + 1.06 / d.rate[i];
    }
  },
  press(s, b, t, d) {
    if (s.end[b]) return;
    if (s.on[b] < 0) {
      s.on[b] = t;
      return;
    }
    s.lv[b] = ramen.level(s, b, t, d);
    s.end[b] = 1;
    s.stop[b] = t;
    s.pts[b] = Math.max(0, Math.round(100 - Math.abs(s.lv[b] - d.line[b]) * 420));
    add(s, s.pts[b], t);
  },
  done: (s) => s.end.every(Boolean),
  bot(s, t, d, q) {
    q.aim ??= [0, 1, 2].map(() => (q.r() - 0.5) * (0.3 - q.skill * 0.24));
    for (let i = 0; i < 3; i += 1) if (s.on[i] >= 0 && !s.end[i] && ramen.level(s, i, t, d) >= d.line[i] + q.aim[i] - 0.01) return i;
    const i = s.on.indexOf(-1);
    return i >= 0 && t > 0.4 && wait(q, t, 0.4, 1.1) ? i : -1;
  },
};

const snack = {
  title: ['분식집에', '이모님이', '바쁘시다!'],
  how: '주문서 개수만큼 딱 맞게 담아라. 넘치면 처음부터',
  keys: ['떡볶이', '어묵', '튀김'],
  unit: '접시',
  dur: 11,
  make: (r) => ({
    list: Array.from({ length: 30 }, (_, i) => {
      const o = [0, 0, 0];
      for (let n = 3 + Math.min(4, Math.floor(i / 2)); n > 0;) {
        const j = int(r, 3);
        if (o[j] < 4) {
          o[j] += 1;
          n -= 1;
        }
      }
      return o;
    }),
  }),
  init: () => ({ i: 0, n: [0, 0, 0], over: -9 }),
  tick() {},
  press(s, b, t, d) {
    const o = d.list[s.i];
    s.n[b] += 1;
    if (s.n[b] > o[b]) {
      s.n = [0, 0, 0];
      s.over = t;
      s.stun = t + 0.6;
    } else if (o.every((n, j) => n === s.n[j])) {
      s.n = [0, 0, 0];
      s.i = (s.i + 1) % d.list.length;
      add(s, 1, t);
    }
  },
  bot(s, t, d, q) {
    if (!wait(q, t, 0.17, 0.36)) return -1;
    return q.r() < 0.03 ? int(q.r, 3) : d.list[s.i].findIndex((n, j) => s.n[j] < n);
  },
};

const HAN = ['', '천', '이천', '삼천', '사천', '오천', '육천', '칠천', '팔천', '구천'];
export const won = (v, han) => (han ? `${v >= 10000 ? '만' : ''}${HAN[Math.floor((v % 10000) / 1000)]}${v % 1000 ? '오백' : ''}원` : `${v.toLocaleString('en-US')}원`);
const price = {
  title: ['오늘은', '내가 쏜다', '근데 제일 싼 거!'],
  how: '머리 위에 적힌 대로 골라라. 싼 거? 비싼 거?',
  keys: ['왼쪽', '가운데', '오른쪽'],
  unit: '번',
  dur: 10,
  make: (r) => ({
    list: Array.from({ length: 60 }, (_, i) => {
      const base = 2 + int(r, 14);
      const v = [];
      while (v.length < 3) {
        const x = (base + int(r, 5)) * 1000 + (r() < 0.5 ? 500 : 0);
        if (!v.includes(x)) v.push(x);
      }
      const cheap = i < 2 || r() < 0.6;
      return { v, han: v.map(() => i > 1 && r() < 0.45), cheap, ans: v.indexOf(cheap ? Math.min(...v) : Math.max(...v)) };
    }),
  }),
  init: () => ({ i: 0 }),
  tick() {},
  press(s, b, t, d) {
    s.pick = b;
    if (d.list[s.i].ans === b) add(s, 1, t);
    else s.stun = t + 0.8;
    s.i = (s.i + 1) % d.list.length;
  },
  bot: (s, t, d, q) => (wait(q, t, 1.1, 2) ? (q.r() < 0.12 ? int(q.r, 3) : d.list[s.i].ans) : -1),
};

const meat = {
  title: ['삼겹살은', '노릇할 때', '뒤집어라!'],
  how: '노릇노릇할 때 그 자리 버튼! 빠르면 생고기, 늦으면 숯',
  keys: ['왼쪽 고기', '가운데 고기', '오른쪽 고기'],
  unit: '점',
  dur: 11,
  make: (r, k) => ({ cook: [0, 1, 2].map((i) => Array.from({ length: 32 }, (_, j) => (1.5 + r() * 1.5 + (j ? 0 : i * 0.5)) / k)) }),
  init: () => ({ n: [0, 0, 0], from: [0, 0, 0], say: ['', '', ''], sayAt: [-9, -9, -9] }),
  prog: (s, i, t, d) => (t - s.from[i]) / d.cook[i][s.n[i]],
  next(s, i, t, word) {
    s.n[i] += 1;
    s.from[i] = t + 0.25;
    s.say[i] = word;
    s.sayAt[i] = t;
  },
  tick(s, t, d) {
    for (let i = 0; i < 3; i += 1) {
      for (let burnt; t >= (burnt = s.from[i] + d.cook[i][s.n[i]] * 1.5);) meat.next(s, i, burnt, '숯');
    }
  },
  press(s, b, t, d) {
    const p = meat.prog(s, b, t, d);
    if (p < 0.3) return;
    if (p > 0.88 && p < 1.12) {
      add(s, 3, t);
      meat.next(s, b, t, '완벽');
    } else if (p > 0.72 && p < 1.3) {
      add(s, 1, t);
      meat.next(s, b, t, '애매');
    } else {
      meat.next(s, b, t, p < 1 ? '생고기' : '숯');
      s.stun = t + 0.3;
    }
  },
  bot(s, t, d, q) {
    for (let i = 0; i < 3; i += 1) {
      q.aim ??= {};
      const key = `${i}.${s.n[i]}`;
      q.aim[key] ??= 0.98 + (q.r() - 0.5) * (0.62 - q.skill * 0.42);
      if (meat.prog(s, i, t, d) >= q.aim[key]) return i;
    }
    return -1;
  },
};

const granny = {
  title: ['할머니가', '하신 말씀', '그대로 해!'],
  how: '할머니가 부른 순서를 외웠다가 똑같이 눌러라',
  keys: ['고추', '바닷물', '상추'],
  unit: '점',
  dur: 13,
  make: (r, k) => ({ list: Array.from({ length: 9 }, (_, i) => Array.from({ length: 3 + i }, () => int(r, 3))), beat: Math.max(0.26, 0.42 / k) }),
  init: () => ({ i: 0, n: 0, from: 0.3 }),
  tick() {},
  /** 지금 켜진 불. 다 보여 줬으면 -1, 불 사이면 -2 */
  lamp(s, t, d) {
    const x = (t - s.from) / d.beat;
    if (x >= d.list[s.i].length) return -1;
    return x < 0 || x % 1 > 0.74 ? -2 : d.list[s.i][Math.floor(x)];
  },
  press(s, b, t, d) {
    if (granny.lamp(s, t, d) !== -1) return;
    s.b = b;
    s.bAt = t;
    if (d.list[s.i][s.n] !== b) {
      s.n = 0;
      s.stun = t + 0.7;
      s.from = t + 0.8;
      return;
    }
    s.n += 1;
    add(s, 1, t);
    if (s.n < d.list[s.i].length) return;
    s.n = 0;
    s.i = Math.min(8, s.i + 1);
    s.from = t + 0.45;
  },
  bot(s, t, d, q) {
    if (granny.lamp(s, t, d) !== -1) {
      q.next = t + 0.25;
      return -1;
    }
    if (!wait(q, t, 0.2, 0.42)) return -1;
    return q.r() < 0.015 * (s.i + 1) * (2 - q.skill) ? int(q.r, 3) : d.list[s.i][s.n];
  },
};

const pigeon = {
  title: ['비둘기 밑에서', '빵 줍다가', '맞지 마라!'],
  how: '버튼이 곧 자리. 빵은 받고 새똥은 피해라',
  keys: ['왼쪽으로', '가운데로', '오른쪽으로'],
  unit: '개',
  dur: 11,
  fall: 0.95,
  make(r, k) {
    const drops = [];
    let gap = 0.62 / k;
    for (let t = 1.1; t < 10.7; t += gap) {
      const bread = int(r, 3);
      if (r() < 0.8) drops.push({ x: bread, t, good: true });
      for (let i = 0; i < 3; i += 1) if (i !== bread && r() < 0.55) drops.push({ x: i, t, good: false });
      gap = Math.max(0.36, gap * 0.985);
    }
    return { drops };
  },
  init: () => ({ x: 1, i: 0, mess: 0, hit: -9, got: -9 }),
  tick(s, t, d) {
    for (; s.i < d.drops.length && d.drops[s.i].t <= t; s.i += 1) {
      const o = d.drops[s.i];
      if (o.x !== s.x) continue;
      if (o.good) {
        add(s, 1, o.t);
        s.got = o.t;
      } else {
        add(s, -2, o.t);
        s.hit = o.t;
        s.mess = Math.min(5, s.mess + 1);
      }
    }
  },
  press(s, b) {
    s.x = b;
  },
  bot(s, t, d, q) {
    if (!wait(q, t, 0.13, 0.34)) return -1;
    const at = d.drops[s.i]?.t;
    const now = d.drops.filter((o) => o.t === at);
    if (!now.length || at - t > 0.6) return -1;
    const good = now.find((o) => o.good);
    const x = good ? good.x : [0, 1, 2].find((i) => !now.some((o) => o.x === i));
    if (q.r() < (1 - q.skill) * 0.3) return int(q.r, 3);
    return x === s.x ? -1 : x;
  },
};

const RUN = 5;
const shoe = {
  title: ['신발 한 짝', '있는 힘껏', '날려라!'],
  how: '빨강 파랑 번갈아 달리다가, 멈추면 초록으로 뻥!',
  keys: ['왼발', '오른발', '뻥!'],
  unit: 'm',
  dur: 9,
  run: RUN,
  make: (r, k) => ({ w: 2.6 + k * 0.9 + r() * 0.6 }),
  init: () => ({ pow: 0, foot: -1, ang: 0, kick: 0, dist: 0 }),
  angle: (t, d) => 45 - 42 * Math.cos((t - RUN) * d.w),
  shoot(s, t, d) {
    s.kick = t;
    s.ang = shoe.angle(t, d);
    s.dist = Math.round((3 + s.pow * 1.15) * Math.sin((s.ang * Math.PI) / 90) * 10) / 10;
    add(s, s.dist, t);
  },
  tick(s, t, d) {
    if (!s.kick && t >= 7.6) shoe.shoot(s, 7.6, d);
  },
  press(s, b, t, d) {
    if (t < RUN) {
      if (b === 2) s.stun = t + 0.5;
      else if (b !== s.foot) {
        s.foot = b;
        s.pow += 1;
      }
    } else if (b === 2 && !s.kick) shoe.shoot(s, t, d);
  },
  done: (s, t) => s.kick && t > s.kick + 1.6,
  bot(s, t, d, q) {
    if (t < RUN) return wait(q, t, 0.1, 0.19) ? (s.foot === 0 ? 1 : 0) : -1;
    if (s.kick) return -1;
    q.off ??= 6 + (1 - q.skill) * 26 * q.r();
    return t > RUN + 0.3 && Math.abs(shoe.angle(t, d) - 45) < q.off && q.r() < 0.4 ? 2 : -1;
  },
};

const mosquito = {
  title: ['모기가', '앉았다', '때려라!'],
  how: '모기가 앉은 자리를 찰싹! 흰 나방은 놔둬라.',
  keys: ['등', '어깨', '볼'],
  unit: '마리',
  dur: 11,
  make(r, k) {
    const list = [];
    let last = -1;
    for (let t = 0.8; t < 10.4;) {
      let x = int(r, 3);
      if (x === last) x = (x + 1) % 3;
      last = x;
      const stay = Math.max(0.5, (0.95 - t * 0.03) / k);
      list.push({ x, t, end: t + stay, bug: r() > 0.22 });
      t += stay * (0.55 + r() * 0.55);
    }
    return { list };
  },
  init: () => ({ gone: {}, slap: -9, sx: 0, ok: false }),
  tick() {},
  press(s, b, t, d) {
    const i = d.list.findIndex((m, j) => m.x === b && t >= m.t && t < m.end && !s.gone[j]);
    s.slap = t;
    s.sx = b;
    s.ok = i >= 0 && d.list[i].bug;
    if (i >= 0) s.gone[i] = t;
    if (s.ok) add(s, 1, t);
    else {
      add(s, -1, t);
      s.stun = t + 0.9;
    }
  },
  bot(s, t, d, q) {
    const i = d.list.findIndex((m, j) => m.bug && t >= m.t + 0.46 - q.skill * 0.22 && t < m.end && !s.gone[j]);
    if (i < 0) return -1;
    return wait(q, t, 0.16, 0.4) ? (q.r() < (1 - q.skill) * 0.2 ? int(q.r, 3) : d.list[i].x) : -1;
  },
};

export const GAMES = { mom, parcel, ramen, snack, price, meat, granny, pigeon, shoe, mosquito };

/** 한 사람의 판 */
export const fresh = (g, d) => ({ score: 0, at: 0, stun: 0, t: 0, key: -1, keyAt: -9, keys: 0, ...g.init(d) });
export function flow(g, s, t, d) {
  if (t <= s.t) return;
  s.t = Math.min(t, g.dur);
  g.tick(s, s.t, d);
}
/** 눌렀을 때 먹혔으면 true. 굳어 있으면 (stun) 안 먹힘 */
export function push(g, s, b, t, d) {
  flow(g, s, t, d);
  if (t >= g.dur || s.t < s.stun) return false;
  Object.assign(s, { key: b, keyAt: s.t, keys: s.keys + 1 }); // 마지막 누름. 그림이 씀
  g.press(s, b, s.t, d);
  return true;
}
