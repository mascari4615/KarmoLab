/**
 * 밀지 마의 규칙. 서버 (worker/index.mjs) 와 혼자 하기 (app.mjs) 가 같은 것을 돌림
 * 브라우저와 Cloudflare 를 모름. 시험은 test/sim.test.mjs
 */
export const FOODS = ['만두', '두부', '귤', '김밥', '토마토', '달걀', '송편', '감자'];
export const MAX = 8;
export const ROUNDS = 5;
export const TWISTS = {
  none: ['그냥 밥상', '밀어서 떨어뜨리기'],
  oil: ['참기름 쏟음', '엄청 미끄럽다'],
  giant: ['꼴찌가 커졌다', '덩치로 갚아 주기'],
  flip: ['거꾸로', '조작이 반대로'],
  bounce: ['탱탱해졌다', '부딪치면 멀리 날아감'],
  tilt: ['상이 기운다', '기우는 쪽이 계속 바뀜'],
};
const R0 = 330;
const R_END = 78;
const SIZE = 29;
const CHARGE = 0.75; // 끝까지 모으는 데 걸리는 초
const STICK_CD = 2.4;
const TIMES = { count: 3, end: 3, podium: 9 };

export class Sim {
  constructor(rand = Math.random) {
    this.rand = rand;
    this.p = [];
    this.nextId = 1;
    this.phase = 'lobby';
    this.time = 0;
    this.round = 0;
    this.twist = 'none';
    this.R = R0;
    this.tilt = 0;
    this.events = [];
    this.fill = 4; // 사람이 적으면 봇으로 이만큼 채움
  }

  add(name, bot = false) {
    // 자리가 없으면 봇이 비켜 줌
    if (this.p.length >= MAX) {
      const b = bot ? null : this.p.find((q) => q.bot);
      if (!b) return null;
      this.remove(b.id);
    }
    const food = FOODS.findIndex((_, i) => !this.p.some((q) => q.food === i));
    const q = { id: this.nextId++, name: name || FOODS[food], food, bot, score: 0, falls: 0, kills: 0, gain: 0, in: { x: 0, y: 0, h: false }, think: 0 };
    this.p.push(q);
    this.place(q, this.rand() * 6.28, 180);
    // 판 중간에 들어오면 젓가락부터
    if (this.phase === 'play' || this.phase === 'end' || this.phase === 'count') q.alive = false;
    return q;
  }

  remove(id) {
    this.p = this.p.filter((q) => q.id !== id);
  }

  humans() {
    return this.p.filter((q) => !q.bot).length;
  }

  place(q, a, d) {
    Object.assign(q, { x: Math.cos(a) * d, y: Math.sin(a) * d, vx: 0, vy: 0, a: a + Math.PI, c: 0, held: false, dash: 0, cd: 0, alive: true, r: SIZE, m: 1, by: 0, byT: 0, rim: a, poke: 0, stick: 1, out: 0 });
  }

  input(id, x, y, h) {
    const q = this.p.find((o) => o.id === id);
    if (!q) return;
    const l = Math.hypot(x, y);
    q.in = Number.isFinite(l) ? { x: l > 1 ? x / l : x, y: l > 1 ? y / l : y, h: !!h } : { x: 0, y: 0, h: false };
  }

  start() {
    if (this.phase !== 'lobby') return false;
    while (this.p.length < this.fill) this.add('', true);
    for (const q of this.p) Object.assign(q, { score: 0, falls: 0, kills: 0 });
    this.round = 0;
    this.bag = Object.keys(TWISTS).filter((k) => k !== 'none');
    this.nextRound();
    return true;
  }

  nextRound() {
    this.round += 1;
    this.twist = this.round === 1 ? 'none' : this.bag.splice(Math.floor(this.rand() * this.bag.length), 1)[0];
    this.phase = 'count';
    this.time = TIMES.count;
    this.R = R0;
    this.tilt = this.rand() * 6.28;
    const off = this.rand() * 6.28;
    this.p.forEach((q, i) => {
      this.place(q, off + (i / this.p.length) * 6.2832, 215);
      q.gain = 0;
    });
    if (this.twist === 'giant') {
      const last = [...this.p].sort((a, b) => a.score - b.score || b.falls - a.falls)[0];
      last.r = SIZE * 1.75;
      last.m = 3.2;
    }
    this.events.push({ e: 'round' });
  }

  /** predict: 화면이 다음 서버 소식까지 미리 움직여 보는 것. 떨어뜨리거나 판을 넘기지 않음 */
  step(dt, predict = false) {
    const live = this.phase === 'play' || this.phase === 'lobby';
    if (!predict) this.flow(dt);
    else this.time = this.phase === 'play' || this.phase === 'lobby' ? this.time + dt : this.time - dt;
    if (!live) return;
    if (this.phase === 'play') {
      this.R = this.time < 7 ? R0 : Math.max(R_END, R0 - (this.time - 7) * 9.5);
      this.tilt += dt * 0.55;
    }
    if (!predict) for (const q of this.p) if (q.bot) this.brain(q, dt);
    for (const q of this.p) q.alive ? this.walk(q, dt, predict) : this.chopstick(q, dt, predict);
    this.collide(predict);
    if (!predict) this.falls();
  }

  flow(dt) {
    if (this.phase === 'lobby') {
      this.time += dt;
      this.R = R0;
      return;
    }
    if (this.phase === 'play') {
      this.time += dt;
      return;
    }
    this.time -= dt;
    if (this.time > 0) return;
    if (this.phase === 'count') {
      this.phase = 'play';
      this.time = 0;
      this.events.push({ e: 'go' });
    } else if (this.phase === 'end') {
      if (this.round < ROUNDS) this.nextRound();
      else {
        this.phase = 'podium';
        this.time = TIMES.podium;
        this.events.push({ e: 'podium' });
      }
    } else {
      this.phase = 'lobby';
      this.time = 0;
      this.twist = 'none';
      this.R = R0;
      this.p = this.p.filter((q) => !q.bot);
      this.p.forEach((q, i) => this.place(q, i, 180));
    }
  }

  walk(q, dt, predict) {
    const flip = this.twist === 'flip' && this.phase === 'play' && !q.bot ? -1 : 1;
    const ix = q.in.x * flip;
    const iy = q.in.y * flip;
    const l = Math.hypot(ix, iy);
    if (l > 0.1) q.a = Math.atan2(iy, ix);
    q.cd -= dt;
    q.dash -= dt;
    q.byT -= dt;
    if (q.in.h && q.cd <= 0) {
      q.c = Math.min(1, q.c + dt / CHARGE);
      q.held = true;
    } else if (q.held) {
      const v = 330 + 560 * q.c;
      q.vx = q.vx * 0.3 + Math.cos(q.a) * v;
      q.vy = q.vy * 0.3 + Math.sin(q.a) * v;
      q.dash = 0.22 + 0.2 * q.c;
      q.pow = q.c;
      q.cd = 0.45;
      q.held = false;
      q.c = 0;
      if (!predict) this.events.push({ e: 'dash', id: q.id });
    }
    const oil = this.twist === 'oil' && this.phase === 'play';
    const k = q.held ? 0.35 : 1;
    const acc = oil ? 520 : 1150;
    const drag = oil ? 1.05 : q.dash > 0 ? 1.6 : 4;
    q.vx += ix * acc * k * dt;
    q.vy += iy * acc * k * dt;
    if (this.twist === 'tilt' && this.phase === 'play') {
      q.vx += Math.cos(this.tilt) * 330 * dt;
      q.vy += Math.sin(this.tilt) * 330 * dt;
    }
    const f = Math.exp(-drag * dt);
    q.vx *= f;
    q.vy *= f;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
  }

  /** 떨어진 사람. 상 둘레를 돌며 찌름 */
  chopstick(q, dt, predict) {
    q.out += dt;
    q.stick -= dt;
    if (this.phase !== 'play') return;
    if (Math.hypot(q.in.x, q.in.y) > 0.1) {
      let d = Math.atan2(q.in.y, q.in.x) - q.rim;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      q.rim += Math.max(-2.3 * dt, Math.min(2.3 * dt, d));
    }
    if (q.in.h && q.stick <= 0 && q.out > 1 && !predict) {
      q.stick = STICK_CD;
      q.poke = 0.55;
      q.hit = false;
      this.events.push({ e: 'aim', id: q.id });
    }
    if (q.poke <= 0) return;
    q.poke -= dt;
    // 0.2초 겨눈 뒤에 찌름
    if (predict || q.hit || q.poke > 0.35) return;
    q.hit = true;
    const cx = Math.cos(q.rim);
    const cy = Math.sin(q.rim);
    for (const o of this.p) {
      if (!o.alive) continue;
      const along = o.x * cx + o.y * cy;
      const side = Math.abs(o.x * cy - o.y * cx);
      if (along < this.R - 215 || side > o.r + 13) continue;
      o.vx -= (cx * 620) / o.m;
      o.vy -= (cy * 620) / o.m;
      o.by = q.id;
      o.byT = 3;
      this.events.push({ e: 'hit', x: Math.round(o.x), y: Math.round(o.y), p: 1 });
    }
  }

  collide(predict) {
    const boom = this.twist === 'bounce' && this.phase === 'play' ? 1.75 : 1;
    for (let i = 0; i < this.p.length; i += 1) {
      for (let j = i + 1; j < this.p.length; j += 1) {
        const a = this.p[i];
        const b = this.p[j];
        if (!a.alive || !b.alive) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const gap = a.r + b.r - d;
        if (gap <= 0) continue;
        const nx = dx / d;
        const ny = dy / d;
        const sum = a.m + b.m;
        a.x -= (nx * gap * b.m) / sum;
        a.y -= (ny * gap * b.m) / sum;
        b.x += (nx * gap * a.m) / sum;
        b.y += (ny * gap * a.m) / sum;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel <= 0) continue;
        // 달려든 쪽은 덜 밀리고 맞은 쪽은 더 밀림
        const ad = a.dash > 0;
        const bd = b.dash > 0;
        const push = ((1.85 * rel) / sum) * boom;
        const ka = bd && !ad ? 1.5 : ad && !bd ? 0.45 : 1;
        const kb = ad && !bd ? 1.5 : bd && !ad ? 0.45 : 1;
        a.vx -= nx * push * b.m * ka;
        a.vy -= ny * push * b.m * ka;
        b.vx += nx * push * a.m * kb;
        b.vy += ny * push * a.m * kb;
        a.by = b.id;
        b.by = a.id;
        a.byT = b.byT = 3;
        if (!predict && rel > 90) this.events.push({ e: 'hit', x: Math.round(a.x + nx * a.r), y: Math.round(a.y + ny * a.r), p: Math.min(1, rel / 800) });
      }
    }
  }

  falls() {
    const down = this.p.filter((q) => q.alive && Math.hypot(q.x, q.y) > this.R + 6);
    if (this.phase === 'lobby') {
      for (const q of down) {
        this.events.push({ e: 'fall', id: q.id, by: 0, x: Math.round(q.x), y: Math.round(q.y) });
        this.place(q, this.rand() * 6.28, 60);
      }
      return;
    }
    const times = this.round === ROUNDS ? 3 : 1;
    const give = (q, n) => {
      q.score += n * times;
      q.gain += n * times;
    };
    for (const q of down) {
      q.alive = false;
      q.falls += 1;
      q.out = 0;
      q.stick = 0;
      q.rim = Math.atan2(q.y, q.x);
      const by = q.byT > 0 ? this.p.find((o) => o.id === q.by) : null;
      if (by) {
        by.kills += 1;
        give(by, 2);
      }
      this.events.push({ e: 'fall', id: q.id, by: by?.id || 0, x: Math.round(q.x), y: Math.round(q.y) });
    }
    if (down.length) for (const q of this.p) if (q.alive) give(q, down.length);
    const left = this.p.filter((q) => q.alive);
    if (left.length > 1 || (left.length === 1 && this.p.length === 1)) return;
    if (left[0]) give(left[0], 3);
    this.phase = 'end';
    this.time = TIMES.end;
    this.events.push({ e: 'win', id: left[0]?.id || 0 });
  }

  brain(q, dt) {
    q.think -= dt;
    if (!q.alive) {
      const o = this.p.find((s) => s.alive);
      if (!o) return;
      const a = Math.atan2(o.y, o.x) + Math.sin(this.time * 2 + q.id) * 0.3;
      const near = Math.abs(Math.atan2(Math.sin(a - q.rim), Math.cos(a - q.rim))) < 0.14;
      q.in = { x: Math.cos(a), y: Math.sin(a), h: near && this.rand() < dt * 1.3 };
      return;
    }
    const d = Math.hypot(q.x, q.y);
    const oil = this.twist === 'oil' ? 0.55 : 0.3;
    const next = Math.hypot(q.x + q.vx * oil, q.y + q.vy * oil);
    if (next > this.R - 52) {
      q.in = { x: -q.x / (d || 1), y: -q.y / (d || 1), h: q.in.h && q.c < 0.3 };
      return;
    }
    if (q.think <= 0) {
      q.think = 0.5 + this.rand() * 0.9;
      const foes = this.p.filter((o) => o.alive && o !== q);
      foes.sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y));
      q.foe = foes[this.rand() < 0.7 ? 0 : Math.floor(this.rand() * foes.length)]?.id;
      q.want = 0.25 + this.rand() * 0.75;
      q.miss = (this.rand() - 0.5) * 0.5;
    }
    const o = this.p.find((s) => s.id === q.foe && s.alive);
    if (!o) {
      q.think = 0;
      q.in = { x: 0, y: 0, h: false };
      return;
    }
    const a = Math.atan2(o.y + o.vy * 0.15 - q.y, o.x + o.vx * 0.15 - q.x) + q.miss;
    const near = Math.hypot(o.x - q.x, o.y - q.y) < 215;
    q.in = { x: Math.cos(a), y: Math.sin(a), h: near ? q.c < q.want : q.held && q.c < 0.9 };
  }

  /* 서버가 보내고 화면이 받는 모양 */
  pack() {
    const n = Math.round;
    return {
      h: this.phase, t: n(this.time * 100) / 100, r: this.round, w: this.twist, R: n(this.R), l: n(this.tilt * 100) / 100,
      p: this.p.map((q) => [q.id, q.food, q.bot ? 1 : 0, q.alive ? 1 : 0, n(q.x * 10) / 10, n(q.y * 10) / 10, n(q.vx), n(q.vy), n(q.a * 100) / 100, n(q.c * 100) / 100, n(q.r), n(q.rim * 100) / 100, n(Math.max(0, q.poke) * 100) / 100, n(q.stick * 100) / 100, q.score, q.gain, q.kills, q.falls, n(q.dash * 100) / 100]),
    };
  }

  unpack(s, names, me) {
    this.phase = s.h;
    this.time = s.t;
    this.round = s.r;
    this.twist = s.w;
    this.R = s.R;
    this.tilt = s.l;
    const old = new Map(this.p.map((q) => [q.id, q]));
    this.p = s.p.map(([id, food, bot, alive, x, y, vx, vy, a, c, r, rim, poke, stick, score, gain, kills, falls, dash]) => {
      const q = old.get(id) || { id, in: { x: 0, y: 0, h: false }, x, y, a, c, rim, by: 0, byT: 0, cd: 0, held: false, out: 0 };
      const far = Math.hypot(x - q.x, y - q.y);
      // 막 떨어졌으면 서버가 정한 자리에서 젓가락을 시작
      if (q.alive && !alive) q.rim = rim;
      const k = far > 110 || !alive || !q.alive ? 1 : 0.3;
      Object.assign(q, { food, bot: !!bot, alive: !!alive, x: q.x + (x - q.x) * k, y: q.y + (y - q.y) * k, vx, vy, r, m: r > SIZE + 5 ? 3.2 : 1, poke, stick, score, gain, kills, falls, dash });
      q.name = names[id] || FOODS[food];
      if (id !== me) Object.assign(q, { a, rim, c, held: c > 0, in: { x: 0, y: 0, h: c > 0 } });
      else if (!alive) q.rim += Math.atan2(Math.sin(rim - q.rim), Math.cos(rim - q.rim)) * 0.15;
      return q;
    });
  }
}
