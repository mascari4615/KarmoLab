// 무대. 캔버스 한 장에 하늘, 별자리, 캐릭터, 실을 차례로 그리고 언제 얼마나 자주 그릴지 정함.
// WebGL 을 못 쓰면 openScene 이 null 을 주고, 화면은 그림 두 장 (배경, 캐릭터) 으로 남음
import { Figure, Painter } from './figure.js';
import { Life, STILL } from './life.js';
import { bytesOf, readRig } from './load.js';
import { POINTS, smooth, wind } from './rig.js';
import { Sky } from './sky.js';
import { emblem, litStars } from './stars.js';
import { Rope, wipe } from './thread.js';

const FIGURES = 4;
/** 캐릭터가 바뀔 때 드는 시간 (초). 표정만 바뀌면 짧게 */
const ENTER = 0.38;
const SWAP = 0.14;
/** 쉬는 동안 그리는 간격 (밀리초). 다른 창을 볼 때 초당 25장, 20초 넘게 가만히 두면 30장 */
const AWAY = 40;
const IDLE = 33;
/** 움직임 자료 없는 그림도 숨은 쉬게 */
const PLAIN = { size: [1024, 1536], head: { c: [512, 300], r: [200, 250], neck: [512, 520] }, body: { hip: [512, 1330], shoulder: 560 } };
const plainMaps = () => Float32Array.from({ length: POINTS * 3 }, (_, i) => [0.5, 1, 0][i % 3]);

const PHASES = ['day', 'dusk', 'night'];
/* 하늘마다 캐릭터에 물드는 빛. tint 곱하는 색, rim 테두리 빛, light 빛이 오는 쪽. veil 과 cover 는 글자 뒤를 덮는 색과 세기 */
const LIGHT = {
  day: { tint: [1, 1, 1], rim: [0.2, 0.22, 0.24], light: [0.55, -0.83], veil: [0.94, 0.965, 1], cover: 0.5, star: [0.5, 0.52, 0.55] },
  dusk: { tint: [1, 0.955, 0.965], rim: [0.4, 0.26, 0.2], light: [-0.8, -0.35], veil: [1, 0.95, 0.955], cover: 0.5, star: [0.62, 0.55, 0.6] },
  night: { tint: [0.84, 0.87, 0.97], rim: [0.24, 0.3, 0.44], light: [0.62, -0.78], veil: [0.03, 0.045, 0.085], cover: 0.5, star: [0.78, 0.87, 1] },
};
const mixed = (part, key) => {
  const v = LIGHT.day[key];
  return Array.isArray(v) ? v.map((_, i) => PHASES.reduce((s, n) => s + part[n] * LIGHT[n][key][i], 0)) : PHASES.reduce((s, n) => s + part[n] * LIGHT[n][key], 0);
};
/** 창을 띄웠을 때 뒤를 가라앉히는 정도. dim 어둡게, calm 글자색에 맞춰 옅게 */
const SHADE = { '': [0, 0], dim: [0.42, 0], calm: [0, 0.74] };

async function bitmap(src) {
  const blob = src.startsWith('data:') ? new Blob([bytesOf(src)]) : await fetch(src).then((r) => {
    if (!r.ok) throw new Error(`${src} ${r.status}`);
    return r.blob();
  });
  return createImageBitmap(blob, { premultiplyAlpha: 'premultiply' });
}

/** 그림에 그려진 실을 지운 캔버스. 그 자리에 움직이는 실을 그림 */
function unthread(image, line) {
  const c = document.createElement('canvas');
  c.width = image.width;
  c.height = image.height;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(image, 0, 0);
  const [xs, ys] = [0, 1].map((k) => line.map((p) => p[k]));
  const left = Math.max(0, Math.floor(Math.min(...xs) - 14));
  const top = Math.max(0, Math.floor(Math.min(...ys) - 14));
  const part = x.getImageData(left, top, Math.min(c.width, Math.max(...xs) + 14) - left, Math.min(c.height, Math.max(...ys) + 14) - top);
  wipe(part.data, part.width, part.height, line.map(([a, b]) => [a - left, b - top]));
  x.putImageData(part, left, top);
  return c;
}

/** 로고 그림의 별자리 */
async function shapeOf(mask) {
  const image = await bitmap(mask);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(image, 0, 0, 128, 128);
  const d = x.getImageData(0, 0, 128, 128).data;
  return emblem(Uint8Array.from({ length: 16384 }, (_, i) => d[i * 4 + 3]), 128, 128);
}

export function openScene(canvas, files) {
  try {
    /* 그래픽 장치 없이 CPU 로 흉내 내는 PC 에서는 안 엶 */
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
    return gl && !gl.isContextLost() ? new Scene(canvas, gl, files) : null;
  } catch {
    return null;
  }
}

class Scene {
  constructor(canvas, gl, files) {
    this.canvas = canvas;
    this.gl = gl;
    this.files = files;
    this.setup();
    this.life = new Life();
    this.rope = new Rope();
    this.view = {
      size: [1, 1], dpr: 1, edge: [0, 1], room: [0.2, 0.6, 0.5], part: { day: 0, dusk: 0, night: 1 }, focus: [0.5, 0.5], lean: [0, 0], span: 0.86,
      texts: [], dim: 0, calm: 0, veil: LIGHT.night.veil, cover: 0, turn: 0, starInk: [1, 1, 1], moon: [1, 1, 0],
    };
    this.want = { part: null, ink: 'light', focus: [0.5, 0.5], shade: SHADE[''], moon: 0 };
    this.pan = [{ x: 0.5, v: 0 }, { x: 0.5, v: 0 }];
    this.figures = new Map();
    this.now = null;
    this.old = null;
    this.key = '';
    this.seat = { right: 0, bottom: 0, height: 1 };
    this.mouse = { x: 0, y: 0, at: -1e9, inside: false, seen: false };
    this.eye = { x: 0, y: 0, until: -1 };
    this.moving = true;
    /** 'on' 움직임, 'hold' 보이지만 멈춤 (자리가 바뀔 때만 한 장), 'off' 안 보임 */
    this.state = 'on';
    this.quiet = false;
    this.t = Math.random() * 600;
    this.input = this.t;
    this.last = 0;
    this.star = { shape: null, next: null, key: '', read: null, hours: 0, lit: 0, want: 0, power: 0, goal: 0, box: null };
    this.snowing = false;
    this.late = 0;
    this.glitch = 0;
    this.spark = 6;
    this.push = 0;
    this.threadA = 0;
    this.grab = 1;
    this.queued = 0;
    this.timer = 0;
    this.cost = 0;
    /** 하늘과 첫 캐릭터가 그려지면 true, 그래픽 장치를 잃으면 false 로 부름 */
    this.tell = () => {};
    this.told = false;
    this.waited = 0;
    this.asked = null;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.told = false;
      this.waited = 0;
      this.tell(false);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      try {
        this.setup();
      } catch {
        return;
      }
      this.lost = false;
      this.figures.clear();
      this.now = this.old = null;
      this.key = '';
      void this.load().catch(() => {});
      void this.cast(this.asked).catch(() => {});
      this.kick(true);
    });
  }
  get live() {
    return this.moving && this.state === 'on';
  }
  setup() {
    const { gl } = this;
    this.painter = new Painter(gl);
    this.sky = new Sky(gl);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /** 필요한 하늘만 받음 */
  load() {
    const part = this.want.part || this.view.part;
    const { sky } = this;
    const need = ['flow', ...PHASES].filter((n) => (n === 'flow' || part[n] > 0) && !sky.has(n));
    return Promise.all(need.map(async (n) => {
      const image = await bitmap(this.files[n]);
      if (this.sky !== sky || sky.has(n)) return;
      sky.put(n, image);
      this.kick();
    }));
  }

  /* ---------- 바깥에서 부르는 것. 길이는 모두 CSS 픽셀 ---------- */

  /** 창 크기. edge 는 [안쪽 여백, 번짐] */
  resize(w, h, edge) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { view, canvas } = this;
    view.dpr = dpr;
    view.edge = [edge[0] * dpr, Math.max(1, edge[1] * dpr)];
    const size = [Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))];
    /* 세로로 긴 창은 그림 위아래가 모자라지 않게 더 가까이 봄 */
    view.span = Math.min(0.86, (0.84 * w) / (h * 1.5));
    if (size[0] !== view.size[0] || size[1] !== view.size[1]) {
      [canvas.width, canvas.height] = view.size = size;
      this.rope.live = false;
    }
    this.kick(true);
  }
  /** 캐릭터가 설 자리 (오른쪽과 아래 여백, 키) */
  place(seat) {
    this.seat = seat;
    this.kick(true);
  }
  /** 글자가 앉는 곳. 목록 오른쪽 끝, 본문 오른쪽 끝, 본문 위 (창 크기에 대한 비율). texts 는 별과 눈이 비켜 갈 글자 자리 [왼쪽, 위, 오른쪽, 아래] */
  room(list, body, top, texts = []) {
    const { view } = this;
    view.room = [list, body, top];
    view.texts = texts.map((r) => r.map((v) => v * view.dpr));
    this.kick(true);
  }
  /** 하늘 (hours.js skyAt). now 면 바로 바꿈 */
  weather(sky, { now = false, snow = false, late = 0 } = {}) {
    this.want.part = { day: sky.day, dusk: sky.dusk, night: sky.night };
    this.want.ink = sky.ink;
    this.want.moon = sky.moon.up;
    this.view.moon[0] = Math.cos(sky.moon.phase * 2 * Math.PI);
    this.view.moon[1] = sky.moon.phase < 0.5 ? 1 : -1;
    this.snowing = snow;
    this.late = late;
    if (now || !this.lit) {
      this.view.part = { ...this.want.part };
      this.view.moon[2] = this.want.moon;
      this.lit = true;
    }
    void this.load().catch(() => {});
    this.kick();
  }
  /** 앱마다 같은 하늘의 다른 쪽을 봄. i 는 목록 차례 */
  turn(i) {
    this.want.focus = [0.5 + 0.055 * Math.sin(i * 1.9 + 0.4), 0.5 + 0.075 * Math.sin(i * 2.7 + 1.1)];
    this.kick();
  }
  /** '' 평소, 'dim' 창을 띄움, 'calm' 설정 */
  shade(kind) {
    this.want.shade = SHADE[kind] || SHADE[''];
    this.kick(true);
  }
  /** 캐릭터를 세움. from {key, image, rig, side, who}. null 이면 아무도 안 섬. side 는 들어오는 쪽 1 오른쪽, -1 왼쪽 */
  async cast(from) {
    this.asked = from;
    const key = from ? from.key : '';
    if (key === this.key) return;
    this.key = key;
    if (!from) return this.show(null, null);
    let fig = this.figures.get(key);
    if (!fig) {
      const { painter } = this;
      const [image, data] = await Promise.all([bitmap(from.image), from.rig ? readRig(from.rig).catch(() => null) : null]).catch((e) => {
        if (key === this.key) this.show(null, null);
        throw e;
      });
      if (painter !== this.painter) return;
      fig = this.figures.get(key);
      if (!fig) {
        const { rig, maps } = data || { rig: PLAIN, maps: plainMaps() };
        fig = new Figure(painter, rig.thread ? unthread(image, rig.thread.line) : image, rig, maps);
        this.figures.set(key, fig);
      }
      if (key !== this.key) return;
    }
    this.show(fig, from);
  }
  show(fig, from) {
    const same = !!(this.now && from && this.now.from.who === from.who);
    if (this.now) this.old = { ...this.now, out: 0, same };
    this.now = fig ? { fig, from, in: 0, same, side: from.side || 1 } : null;
    if (fig) {
      fig.rest();
      if (same) this.life.wink();
      else this.push = -5 * this.now.side;
      if (fig.rig.glitch) {
        this.jolt(same ? 0.5 : 1);
        this.spark = 5;
      }
      /* 오래 안 쓴 그림은 내림 */
      this.figures.delete(from.key);
      this.figures.set(from.key, fig);
      for (const [k, f] of this.figures) {
        if (this.figures.size <= FIGURES) break;
        if (f === fig || (this.old && f === this.old.fig)) continue;
        f.drop();
        this.figures.delete(k);
      }
    }
    if (!this.live) this.old = null;
    this.kick(true);
  }
  /** 앱 별자리. mask 는 로고 그림 주소 (없으면 스러짐), hours 는 쓴 시간. 그림을 못 읽으면 안 뜸 */
  async emblem(mask, hours) {
    const { star } = this;
    star.hours = hours;
    if (star.key !== mask) {
      Object.assign(star, { key: mask, read: mask ? shapeOf(mask) : null, goal: 0, next: null });
      this.kick();
    }
    if (!mask) return;
    const shape = await star.read;
    if (star.key !== mask) return;
    const lit = litStars(star.hours, shape.points.length);
    if (star.next || star.shape !== shape) star.next = { shape, lit };
    else if (lit > star.want && this.live && star.box && this.view.part.night > 0.5 && this.sky.fall.at < 0) {
      /* 방금 별이 하나 늘었으면 별똥별이 그 자리로 */
      const [px, py] = shape.points[star.want];
      const at = [star.box[0] + (px - 0.5) * star.box[2], star.box[1] + (py - 0.5) * star.box[2]];
      this.sky.shoot(this.view, [this.view.focus[0] - 0.3, this.view.focus[1] - 0.36], at, () => star.shape === shape && (star.want = lit));
    } else star.want = lit;
    star.goal = 1;
    this.kick();
  }
  /** 별자리의 별 수 */
  get stars() {
    const shape = this.star.next ? this.star.next.shape : this.star.shape;
    return this.star.goal && shape ? shape.points.length : 0;
  }
  emblemAt(x, y, size) {
    const { dpr } = this.view;
    this.star.box = size ? [x * dpr, y * dpr, size * dpr] : null;
    this.kick();
  }
  /** 마우스. 창 밖이면 null */
  point(x, y) {
    const m = this.mouse;
    if (x === null) m.inside = false;
    else {
      if (!m.inside) this.grab = 0;
      Object.assign(m, { x, y, at: this.t, inside: true, seen: true });
    }
    this.touch();
  }
  touch() {
    this.input = this.t;
    /* 멈춰 있으면 마우스가 바꿀 그림이 없음 */
    if (this.live) this.kick(true);
  }
  /** 화면의 한 곳을 sec 초 동안 봄 */
  glance(x, y, sec) {
    this.eye = { x, y, until: this.t + sec };
    this.kick(true);
  }
  /** 실을 튕김 */
  pluck() {
    if (this.rope.live) this.rope.pluck(6 * this.view.dpr);
  }
  /** nod, shake, smile, start */
  react(name, v) {
    this.life[name](v);
    this.kick(true);
  }
  speak(sec) {
    this.life.speak(sec);
  }
  /** 신호가 튀는 정도 (토리). 스스로 가라앉음 */
  jolt(v) {
    if (this.moving) this.glitch = Math.max(this.glitch, v);
  }
  /** 움직임을 끄면 무언가 바뀔 때만 한 번씩 그림 */
  motion(on) {
    this.moving = on;
    this.rope.live = false;
    this.last = 0;
    this.kick(true);
  }
  /** state 는 'on', 'hold', 'off'. quiet 는 다른 창을 보는 중 (천천히) */
  run(state, quiet = false) {
    this.quiet = quiet;
    if (state === this.state) return;
    this.state = state;
    this.last = 0;
    if (state !== 'on') {
      /* 멈춘 그림은 다 가라앉은 한 장. 반쯤 바뀐 채 남거나 나중에 다시 그릴 때 튀지 않게 */
      window.clearTimeout(this.timer);
      window.cancelAnimationFrame(this.queued);
      this.timer = this.queued = 0;
    }
    if (state !== 'off') this.kick(true);
  }

  /* ---------- 그리기 ---------- */

  /** 다음 그림을 예약. now 면 쉬는 간격을 기다리지 않음 */
  kick(now) {
    if (now && this.timer) {
      window.clearTimeout(this.timer);
      this.timer = 0;
    }
    if (this.queued || this.timer || this.state === 'off' || this.lost) return;
    this.queued = window.requestAnimationFrame((ms) => this.frame(ms));
  }
  frame(ms) {
    this.queued = 0;
    if (this.state === 'off' || this.lost) return;
    const { live } = this;
    const dt = this.last ? Math.min((ms - this.last) / 1000, 0.1) : 1 / 60;
    this.last = ms;
    const from = performance.now();
    const drawn = this.paint(live ? dt : 0);
    this.cost += (performance.now() - from - this.cost) * 0.05;
    if (drawn && !this.told) {
      this.waited += dt;
      if (!this.key || this.now || this.waited > 1.5) {
        this.told = true;
        this.tell(true);
      }
    }
    if (!live) {
      if (!this.told) this.kick();
      return;
    }
    /* 보고 만지는 동안은 화면 속도 그대로. 마우스가 위에 있으면 다른 창을 보는 중이어도 부드럽게 */
    const idle = this.t - this.input;
    const rest = this.quiet && idle > 2 ? AWAY : idle > 20 ? IDLE : 0;
    if (!rest) return this.kick();
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      this.kick();
    }, rest - 12);
  }
  /** 한 장. 아직 하늘을 못 받았으면 false. dt 가 0 이면 모든 값이 바로 제자리로 (움직임 끔) */
  paint(dt) {
    const { gl, view, want, sky, star, mouse } = this;
    const still = dt === 0;
    this.t += dt;
    const { t } = this;
    const glide = (tau) => (still ? 1 : 1 - Math.exp(-dt / tau));

    if (want.part) for (const n of PHASES) view.part[n] += (want.part[n] - view.part[n]) * glide(0.6);
    view.moon[2] += (want.moon - view.moon[2]) * glide(0.6);
    view.dim += (want.shade[0] - view.dim) * glide(0.08);
    view.calm += (want.shade[1] - view.calm) * glide(0.08);
    /* 글자 뒤를 덮는 색은 하늘이 아니라 글자색을 따름. 낮밤이 섞이는 때에도 글자가 읽히게 더 짙게 덮음 */
    const { day, dusk, night } = view.part;
    const bright = { day: day / (day + dusk || 1), dusk: day + dusk ? dusk / (day + dusk) : 1, night: 0 };
    const veil = want.ink === 'light' ? LIGHT.night.veil : mixed(bright, 'veil');
    view.veil = view.veil.map((v, i) => v + (veil[i] - v) * glide(0.25));
    view.turn = 1 - Math.abs(2 * night - 1);
    view.cover = mixed(view.part, 'cover') + 0.3 * view.turn;
    view.starInk = mixed(view.part, 'star');
    const [w, h] = view.size;
    const { dpr } = view;
    const near = [mouse.seen ? (mouse.x * dpr) / w - 0.5 : 0, mouse.seen ? (mouse.y * dpr) / h - 0.5 : 0];
    for (const k of [0, 1]) {
      const p = this.pan[k];
      if (still) Object.assign(p, { x: want.focus[k], v: 0 });
      else {
        const s = Math.max(1, Math.ceil(dt / 0.02));
        for (let i = 0; i < s; i++) {
          p.v += (26 * (want.focus[k] - p.x) - 10.2 * p.v) * (dt / s);
          p.x += p.v * (dt / s);
        }
      }
      view.focus[k] = p.x;
      view.lean[k] += ((still ? 0 : near[k] * 0.009) - view.lean[k]) * glide(0.35);
    }
    const air = still ? 0 : wind(t);

    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!sky.has('flow') || !PHASES.some((n) => sky.has(n))) return false;
    sky.back(view, still ? 0 : t);
    sky.stars(view, still ? 0 : t, dt);

    /* 별자리. 앱이 바뀌면 옛 것이 스러진 뒤 새 것이 뜸 */
    const goal = star.next || !star.goal ? 0 : 1;
    star.power += (goal - star.power) * glide(goal ? 0.5 : 0.09);
    if (star.next && star.power < 0.03) {
      Object.assign(star, { shape: star.next.shape, want: star.next.lit, lit: still ? star.next.lit : 0, next: null });
      if (still) star.power = star.goal;
    }
    star.lit += (star.want - star.lit) * glide(0.55);
    const { part } = view;
    const seen = star.power * (part.night + part.dusk * 0.8 + part.day * 0.6) * (1 - view.dim) * (1 - Math.min(1, view.calm * 1.5));
    if (star.shape && star.box) sky.emblem(star.shape, star.box, star.want - star.lit < 0.02 ? star.want : star.lit, view, still ? 0 : t, seen);
    if (this.snowing) sky.snow(view, t, air, false);
    this.people(dt, air);
    if (this.snowing) sky.snow(view, t, air, true);
    sky.finish(view);
    return true;
  }
  people(dt, air) {
    const { view, life, mouse, seat, eye, t, now } = this;
    const still = dt === 0;
    const { dpr, part } = view;
    const [w, h] = view.size;
    const fig = now && now.fig;
    const tall = seat.height * dpr;
    const spotOf = (f, shift) => {
      const scale = tall / f.mesh.h;
      return { x: w - seat.right * dpr - f.mesh.w * scale + shift, y: h - seat.bottom * dpr - tall, scale };
    };
    this.push *= still ? 0 : Math.exp(-dt / 0.16);
    this.glitch *= still ? 0 : Math.exp(-dt / 0.35);
    if (fig && fig.rig.glitch && !still) {
      /* 토리의 신호는 가끔 스스로 튐 */
      this.spark -= dt;
      if (this.spark < 0) {
        this.jolt(fig.rig.glitch * (0.35 + Math.random() * 0.5));
        this.spark = Math.random() < 0.3 ? 0.4 : (5 + Math.random() * 12) / (0.5 + fig.rig.glitch);
      }
    }

    let pose = STILL;
    if (fig && !still) {
      const at = spotOf(fig, 0);
      const { c } = fig.rig.head;
      const look = t < eye.until ? eye : mouse.inside ? mouse : null;
      const see = look ? { x: (look.x * dpr - at.x - c[0] * at.scale) / tall, y: (look.y * dpr - at.y - c[1] * at.scale) / tall } : null;
      pose = life.step(dt, { see, moved: look === eye ? 0 : t - mouse.at, idle: t - this.input, late: this.late, drowse: fig.rig.drowse });
    }
    const look = {
      tint: mixed(part, 'tint').map((v) => v * (1 - view.dim)),
      rim: mixed(part, 'rim').map((v) => v * (1 - view.dim)),
      light: mixed(part, 'light'),
      fade: 0.18,
      glow: (0.75 + 0.5 * part.night) * (1 - view.dim),
      glitch: this.glitch,
    };
    const clock = still ? 0 : t;
    const old = this.old;
    if (old) {
      old.out += still ? 1 : dt / (old.same ? SWAP : ENTER * 0.6);
      if (old.out >= 1) this.old = null;
      else {
        const e = smooth(0, 1, old.out);
        old.fig.step(pose, t, dt, 1, 0);
        old.fig.draw(pose, spotOf(old.fig, old.same ? 0 : -old.side * 40 * dpr * e), { ...look, alpha: old.same ? 1 : 1 - e }, clock);
      }
    }
    let at = null;
    if (fig) {
      now.in = still ? 1 : Math.min(1, now.in + dt / (now.same ? SWAP : ENTER));
      const e = 1 - (1 - now.in) ** 3;
      at = spotOf(fig, now.same ? 0 : now.side * 54 * dpr * (1 - e));
      if (still) fig.rest();
      fig.step(pose, t, dt, still ? 0 : 0.85 + this.late * 0.1, this.push);
      fig.draw(pose, at, { ...look, alpha: now.same ? smooth(0, 1, now.in) : smooth(0, 0.7, now.in) }, clock);
    }
    this.string(fig, at, tall, dt, air, look.tint);
  }
  /** 대시의 실. 손끝에서 마우스까지. 창 밖으로 나가면 놓치고 다시 들어오면 잡음. 끊긴 그림 (cut) 은 손에서 늘어짐 */
  string(fig, at, tall, dt, air, tint) {
    const { rope, mouse, view, now } = this;
    const thread = (fig && fig.rig.thread) || null;
    const show = thread && now.in > 0.4 ? 1 : 0;
    this.threadA += (show - this.threadA) * (dt ? 1 - Math.exp(-dt / 0.12) : 1);
    if (!show && this.threadA < 0.01) {
      rope.live = false;
      return;
    }
    const drawn = thread ? thread.line.map((p) => fig.place(at, ...p)) : null;
    if (!dt || !rope.live) {
      if (!drawn) return;
      rope.along(drawn);
    }
    let hold = null;
    if (mouse.inside && thread && !thread.cut) {
      this.grab = Math.min(1, this.grab + (dt || 1) / 0.32);
      const k = smooth(0, 1, this.grab);
      const n = rope.size - 1;
      hold = [rope.x[n] + (mouse.x * view.dpr - rope.x[n]) * k, rope.y[n] + (mouse.y * view.dpr - rope.y[n]) * k];
    }
    if (dt) rope.step(dt, drawn && drawn[0], hold, tall, air, thread && thread.cut ? 0.19 : 0.42);
    this.sky.thread(rope, view, this.threadA * 0.94, tint);
  }
}
