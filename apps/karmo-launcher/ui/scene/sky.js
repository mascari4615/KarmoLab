// 창밖 하늘. 낮, 노을, 밤 그림을 시각대로 섞고 구름만 천천히 흔듦. 달, 별, 앱 별자리, 별똥별, 눈, 붉은 실도 여기서 그림
import { program, texture } from './figure.js';
import { ribbon } from './thread.js';

const QUAD = `#version 300 es
out vec2 v;
void main() { v = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(v.x * 2. - 1., 1. - v.y * 2., 0., 1.); }`;

/** 달 자리 (그림 안 0~1). 별자리와 캐릭터 사이, 노을과 밤 그림 둘 다 구름이 없는 곳 */
const MOON = [0.612, 0.3];
/* 하늘 그림은 1920x1280. focus 가 화면 가운데에 오는 그림 자리, span 이 화면 폭에 들어오는 그림 폭 */
const SKY = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D s0, s1, s2, flow;
uniform vec3 part, veil, room, moon;
uniform vec2 size, focus, lean;
uniform float span, time, dim, cover, calm, turn;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
/* 그림에 그려진 초승달을 둘레의 하늘로 메움. c 가운데, r 반 폭 */
vec3 clear(sampler2D s, vec2 q, vec2 c, vec2 r) {
  vec3 n = texture(s, q).rgb;
  vec2 d = (q - c) / r, a = c - r, b = c + r;
  float far = max(abs(d.x), abs(d.y));
  if (far > 1.) return n;
  vec3 x = mix(textureLod(s, vec2(a.x, q.y), 3.).rgb, textureLod(s, vec2(b.x, q.y), 3.).rgb, d.x * .5 + .5);
  vec3 y = mix(textureLod(s, vec2(q.x, a.y), 3.).rgb, textureLod(s, vec2(q.x, b.y), 3.).rgb, d.y * .5 + .5);
  return mix((x + y) * .5, n, smoothstep(.82, 1., far));
}
float blot(vec2 d, vec2 c, float r) { d -= c; return exp(-dot(d, d) / (r * r)); }
/* 오늘 위상의 달. moon 은 위상의 코사인, 빛이 드는 쪽 (차오르면 1, 기울면 -1), 떠 있는 정도 */
vec3 moonlit(vec3 c, vec2 q) {
  float power = (part.y + part.z) * moon.z, full = .5 - .5 * moon.x;
  if (power < .01) return c;
  vec2 d = (q - vec2(${MOON})) * vec2(1.5, 1.) / .0225;
  float r = length(d), soft = fwidth(r);
  c += vec3(.30, .27, .22) * (exp(-r * r * .13) * .42 + exp(-r * .42) * .34) * full * power * (part.z + part.y * .3);
  if (r > 1.1) return c;
  float sea = .5 * blot(d, vec2(-.34, -.42), .32) + .6 * blot(d, vec2(.14, -.36), .22) + .8 * blot(d, vec2(.36, -.06), .26) + .6 * blot(d, vec2(-.6, .0), .3) + .5 * blot(d, vec2(-.2, .42), .28) + .7 * blot(d, vec2(.68, -.32), .12);
  vec2 e = vec2(d.x * moon.y, d.y) * mat2(.84, .54, -.54, .84);
  float edge = moon.x * sqrt(max(0., 1. - e.y * e.y));
  float lit = (1. - smoothstep(1. - soft, 1. + soft, r)) * smoothstep(edge - .16, edge + .06, e.x) * smoothstep(.0, .03, full);
  /* 노을에는 하늘이 비치는 흰 달 */
  return mix(c, mix(vec3(1.), vec3(1., .965, .89), part.z) * (1. - (.05 + .11 * part.z) * sea) * (1. - .1 * r * r * part.z), lit * power * (.8 + .2 * part.z));
}
void main() {
  vec2 uv = focus + (v - .5) * vec2(span, span * size.y / size.x * 1.5);
  vec3 m = texture(flow, uv).rgb;
  /* 큰 결 하나에 잔결 하나. 제자리에서 오가므로 구도가 그대로 남음 */
  vec2 w = vec2(sin(time * .105 + uv.y * 5. + uv.x * 2.) + .5 * sin(time * .061 - uv.y * 11.), .4 * sin(time * .083 + uv.x * 7.)) * .0052;
  vec3 c = vec3(0.);
  if (part.x > .002) c += part.x * texture(s0, uv + m.r * w + lean * (.35 + m.r)).rgb;
  if (part.y > .002) c += part.y * clear(s1, uv + m.g * w + lean * (.35 + m.g), vec2(.7806, .1304), vec2(.04, .06));
  if (part.z > .002) {
    vec2 q = uv + m.b * w + lean * (.35 + m.b);
    vec3 n = clear(s2, q, vec2(.7877, .112), vec2(.036, .054)), far = textureLod(s2, q, 4.).rgb;
    /* 그림에 찍힌 별이 숨 쉬듯 */
    float lone = max(0., dot(n - far, vec3(.4))) * (1. - m.b);
    n += lone * (.35 + .55 * sin(time * 1.3 + hash(floor(q * 96.)) * 40.));
    c += part.z * n;
  }
  c = moonlit(c, uv + lean * .35);
  /* 글자가 앉는 곳 (왼쪽 목록, 왼쪽 아래 본문) 만 가라앉힘. calm 이면 전체 (설정) */
  float list = smoothstep(room.x * .3, room.x * 1.6, v.x);
  float body = 1. - smoothstep(room.z - .3, room.z + .2, v.y) * (1. - smoothstep(room.y * .6, room.y * 1.15, v.x));
  /* 낮과 밤이 바뀌는 몇 분은 창 단추 뒤도. 그 밖에는 빈 하늘 그대로 */
  float bar = 1. - turn * smoothstep(.55, .8, v.x) * (1. - smoothstep(.06, .24, v.y));
  c = mix(c, veil, max(cover * (1. - list * body * bar), calm));
  o = vec4(c * (1. - dim), 1.);
}`;

/* 창 가장자리. 네모를 부드럽게 번지게 한 값을 그대로 곱함 (진짜 가우시안이라 모서리에 사선이 없음) */
const EDGE = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform vec2 size, edge;
float side(float p, float a, float b) { vec2 t = (vec2(p) - vec2(a, b)) / edge.y; return 1. / (1. + exp(-1.7 * t.x)) - 1. / (1. + exp(-1.7 * t.y)); }
void main() { vec2 p = v * size; o = vec4(0., 0., 0., side(p.x, edge.x, size.x - edge.x) * side(p.y, edge.x, size.y - edge.x)); }`;

/* 점 (별, 눈). at 은 화면 픽셀과 크기, 세기 */
const DOT = `#version 300 es
in vec4 at; uniform vec2 size; out float k;
void main() { gl_Position = vec4(at.x / size.x * 2. - 1., 1. - at.y / size.y * 2., 0., 1.); gl_PointSize = at.z; k = at.w; }`;
const DOTF = `#version 300 es
precision highp float;
in float k; out vec4 o; uniform vec3 color; uniform float core;
void main() { float d = length(gl_PointCoord - .5) * 2.; float a = k * mix(1. - smoothstep(.35, 1., d), exp(-d * d * 5.) * .55 + (1. - smoothstep(.0, .34, d)), core); o = vec4(color * a, a * (1. - core)); }`;

/* 선 (별자리, 실). 가로 자리로 가장자리를 다듬음 */
const LINE = `#version 300 es
in vec3 at; in float a; uniform vec2 size; out vec2 k;
void main() { gl_Position = vec4(at.x / size.x * 2. - 1., 1. - at.y / size.y * 2., 0., 1.); k = vec2(at.z, a); }`;
const LINEF = `#version 300 es
precision highp float;
in vec2 k; out vec4 o; uniform vec3 color; uniform float soft, glow;
void main() { float a = k.y * (1. - smoothstep(1. - soft, 1., abs(k.x))); o = vec4(color * a, a * glow); }`;

/** 글자 자리에서는 별과 눈이 스러짐. 1 은 그대로 */
function clear(view, x, y) {
  let d = 1e9;
  for (const [l, t, r, b] of view.texts) d = Math.min(d, Math.hypot(Math.max(l - x, 0, x - r), Math.max(t - y, 0, y - b)));
  return Math.min(1, 0.06 + d / (26 * view.dpr));
}

const rand = (i, k) => {
  const n = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

export class Sky {
  constructor(gl) {
    this.gl = gl;
    this.sky = program(gl, QUAD, SKY);
    this.edge = program(gl, QUAD, EDGE);
    this.dot = program(gl, DOT, DOTF);
    this.line = program(gl, LINE, LINEF);
    this.none = gl.createVertexArray();
    this.buf = gl.createBuffer();
    this.dots = this.layout(this.dot.p, [['at', 4]]);
    this.lines = this.layout(this.line.p, [['at', 3], ['a', 1]]);
    this.tex = {};
    this.open = [];
    this.fall = { at: -1, from: [0, 0], to: [0, 0], next: 25 };
    this.strip = [];
  }
  layout(p, parts) {
    const { gl } = this;
    const vao = gl.createVertexArray();
    const total = parts.reduce((n, [, k]) => n + k, 0) * 4;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    let off = 0;
    for (const [name, k] of parts) {
      const at = gl.getAttribLocation(p, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, k, gl.FLOAT, false, total, off);
      off += k * 4;
    }
    gl.bindVertexArray(null);
    return vao;
  }
  /** name: day, dusk, night, flow */
  put(name, image) {
    this.tex[name] = texture(this.gl, image);
    if (name === 'flow') this.scatter(image);
  }
  has(name) {
    return !!this.tex[name];
  }
  /** 밤 그림의 빈 하늘에만 잔별을 뿌림. 자리는 늘 같음 */
  scatter(image) {
    const c = document.createElement('canvas');
    c.width = image.width;
    c.height = image.height;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(image, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < 900 && this.open.length < 190; i++) {
      const u = rand(i, 1);
      const v = rand(i, 2) ** 1.35 * 0.84;
      const at = (Math.floor(v * c.height) * c.width + Math.floor(u * c.width)) * 4;
      if (d[at + 2] < 26 && Math.hypot((u - MOON[0]) * 1.5, v - MOON[1]) > 0.035) this.open.push([u, v, rand(i, 3), rand(i, 4)]);
    }
  }
  /** 그림 자리 (0~1) 를 화면 픽셀로 */
  spot(view, u, v) {
    const [w, h] = view.size;
    return [((u - view.focus[0] - view.lean[0] * 0.35) / view.span + 0.5) * w, ((v - view.focus[1] - view.lean[1] * 0.35) / (view.span * (h / w) * 1.5) + 0.5) * h];
  }
  quad({ p, u }, set) {
    const { gl } = this;
    gl.useProgram(p);
    gl.bindVertexArray(this.none);
    set(u);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  back(view, t) {
    const { gl, tex } = this;
    const names = ['day', 'dusk', 'night'];
    /* 아직 못 받은 하늘은 있는 하늘로 메움 */
    const part = names.map((n) => (tex[n] ? view.part[n] : 0));
    const sum = part.reduce((a, b) => a + b, 0) || 1;
    this.quad(this.sky, (u) => {
      const any = tex.day || tex.dusk || tex.night;
      [...names.map((n) => tex[n] || any), tex.flow].forEach((x, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, x);
      });
      gl.uniform1i(u.s0, 0);
      gl.uniform1i(u.s1, 1);
      gl.uniform1i(u.s2, 2);
      gl.uniform1i(u.flow, 3);
      gl.uniform3f(u.part, part[0] / sum, part[1] / sum, part[2] / sum);
      gl.uniform2fv(u.size, view.size);
      gl.uniform2fv(u.focus, view.focus);
      gl.uniform2fv(u.lean, view.lean);
      gl.uniform1f(u.span, view.span);
      gl.uniform1f(u.time, t);
      gl.uniform1f(u.dim, view.dim);
      gl.uniform3fv(u.veil, view.veil);
      gl.uniform1f(u.cover, view.cover);
      gl.uniform1f(u.calm, view.calm);
      gl.uniform1f(u.turn, view.turn);
      gl.uniform3fv(u.room, view.room);
      gl.uniform3fv(u.moon, view.moon);
    });
    gl.activeTexture(gl.TEXTURE0);
  }
  points(list, color, core, size) {
    if (!list.length) return;
    const { gl } = this;
    gl.useProgram(this.dot.p);
    gl.bindVertexArray(this.dots);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STREAM_DRAW);
    gl.uniform2fv(this.dot.u.size, size);
    gl.uniform3fv(this.dot.u.color, color);
    gl.uniform1f(this.dot.u.core, core);
    gl.drawArrays(gl.POINTS, 0, list.length / 4);
  }
  /** 선 여럿을 삼각형으로. list 는 [x0, y0, x1, y1, 세기] */
  segments(list, width, color, size) {
    if (!list.length) return;
    const { gl } = this;
    const out = [];
    const w = width / 2 + 0.6;
    for (const [x0, y0, x1, y1, a] of list) {
      const len = Math.hypot(x1 - x0, y1 - y0) || 1;
      const nx = (-(y1 - y0) / len) * w;
      const ny = ((x1 - x0) / len) * w;
      const v = [[x0 + nx, y0 + ny, 1], [x0 - nx, y0 - ny, -1], [x1 + nx, y1 + ny, 1], [x1 - nx, y1 - ny, -1]];
      for (const i of [0, 1, 2, 2, 1, 3]) out.push(...v[i], a);
    }
    gl.useProgram(this.line.p);
    gl.bindVertexArray(this.lines);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STREAM_DRAW);
    gl.uniform2fv(this.line.u.size, size);
    gl.uniform3fv(this.line.u.color, color);
    gl.uniform1f(this.line.u.soft, Math.min(1, 1.2 / w));
    gl.uniform1f(this.line.u.glow, 0);
    gl.drawArrays(gl.TRIANGLES, 0, out.length / 4);
  }
  /** 잔별과 별똥별. 밤에만, 노을에는 조금 */
  stars(view, t, dt) {
    const power = view.part.night + view.part.dusk * 0.22;
    if (power < 0.02) return;
    const { gl } = this;
    const { dpr } = view;
    gl.blendFunc(gl.ONE, gl.ONE);
    const list = [];
    for (const [u, v, a, b] of this.open) {
      const [x, y] = this.spot(view, u, v);
      const tw = 0.62 + 0.38 * Math.sin(t * (0.5 + b * 1.6) + a * 40);
      list.push(x, y, (1.6 + a * a * 2.6) * dpr, power * (0.16 + 0.6 * a * a) * tw * (1 - view.dim) * (1 - view.calm * 1.15) * clear(view, x, y));
    }
    this.points(list, [0.86, 0.91, 1], 0, view.size);
    /* 별똥별. 가끔, 왼쪽 위 빈 하늘에서 */
    const f = this.fall;
    if (f.at < 0) {
      f.next -= dt;
      if (f.next <= 0 && view.part.night > 0.6 && dt > 0) this.shoot(view, [0.3 + Math.random() * 0.35, 0.12 + Math.random() * 0.12], null);
    } else {
      /* 멈춘 그림에는 떨어지다 만 별이 안 남게 */
      f.at += dt ? dt / 0.75 : 1;
      const e = Math.min(1, f.at);
      const s = 1 - (1 - e) * (1 - e);
      const p = [0, 1].map((k) => f.from[k] + (f.to[k] - f.from[k]) * s);
      const back = Math.max(0, s - 0.3 * (1 - e * 0.5));
      const q = [0, 1].map((k) => f.from[k] + (f.to[k] - f.from[k]) * back);
      const a = Math.min(1, e * 6) * (1 - e * e) * (1 - view.dim);
      const cut = 7;
      const seg = [];
      for (let i = 0; i < cut; i++) {
        const m = (k, j) => q[j] + ((p[j] - q[j]) * k) / cut;
        seg.push([m(i, 0), m(i, 1), m(i + 1, 0), m(i + 1, 1), a * ((i + 1) / cut) ** 2]);
      }
      this.segments(seg, 1.4 * dpr, [0.9, 0.95, 1], view.size);
      this.points([p[0], p[1], 9 * dpr, a], [0.9, 0.95, 1], 1, view.size);
      if (f.at >= 1) {
        f.at = -1;
        f.next = 60 + Math.random() * 120;
        if (f.done) f.done();
        f.done = null;
      }
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /** to 가 있으면 그 화면 자리로 떨어짐 (새 별이 켜질 때) */
  shoot(view, from, to, done) {
    const f = this.fall;
    f.from = this.spot(view, ...from);
    const h = view.size[1];
    f.to = to || [f.from[0] + h * (0.28 + Math.random() * 0.2), f.from[1] + h * (0.13 + Math.random() * 0.1)];
    f.at = 0;
    f.done = done || null;
  }
  /** 별자리. shape 는 stars.js emblem, box 는 화면 자리 [x, y, 크기], lit 은 켜진 별 수 (소수면 켜지는 중) */
  emblem(shape, box, lit, view, t, power) {
    if (power < 0.01 || !shape.points.length) return;
    const { gl } = this;
    const { dpr } = view;
    const at = shape.points.map(([x, y]) => [box[0] + (x - 0.5) * box[2], box[1] + (y - 0.5) * box[2]]);
    const on = (i) => Math.min(1, Math.max(0, lit - i));
    gl.blendFunc(gl.ONE, gl.ONE);
    this.segments(shape.lines.map(([i, j]) => [...at[i], ...at[j], power * (0.05 + 0.33 * on(i) * on(j))]), 1 * dpr, view.starInk, view.size);
    const list = [];
    at.forEach(([x, y], i) => {
      const k = on(i);
      const tw = 0.8 + 0.2 * Math.sin(t * (0.7 + rand(i, 5)) + i * 2.4);
      list.push(x, y, (3 + 6.5 * k * (0.8 + 0.5 * rand(i, 6))) * dpr, power * (0.22 + 0.78 * k) * tw);
    });
    this.points(list, view.starInk, 1, view.size);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /** 눈. near 가 참이면 캐릭터 앞에 큰 송이 몇 개 */
  snow(view, t, air, near) {
    const [w, h] = view.size;
    const { dpr } = view;
    const list = [];
    const count = near ? 26 : 150;
    for (let i = 0; i < count; i++) {
      const s = near ? 1.5 + rand(i, 11) : 0.35 + rand(i, 12) * 0.75;
      const y = ((rand(i, 13) + (t * (0.028 + 0.012 * rand(i, 14)) * (0.6 + s * 0.7))) % 1.1) - 0.05;
      const x = (rand(i, 15) + Math.sin(t * (0.25 + 0.3 * rand(i, 16)) + i) * 0.012 * s + (t * 0.006 + air * 0.01) * s) % 1.1;
      const edge = Math.min(1, (1.05 - y) * 6, (y + 0.05) * 8);
      const at = [(x - 0.05) * w, y * h];
      list.push(...at, (near ? 5.4 : 2.8) * s * dpr, (near ? 0.62 : 0.7) * edge * (1 - view.dim * 0.7) * (1 - view.calm * 1.15) * clear(view, ...at));
    }
    this.points(list, [1, 1, 1], near ? 0.45 : 0.2, view.size);
  }
  /** 붉은 실 */
  thread(rope, view, alpha, tint) {
    const { gl } = this;
    const { dpr } = view;
    const w = 0.85 * dpr + 0.6;
    const v = ribbon(rope.bent, rope.y, rope.size, w, this.strip);
    const n = v.length / 3;
    const data = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) data.set([v[i * 3], v[i * 3 + 1], v[i * 3 + 2], alpha], i * 4);
    gl.useProgram(this.line.p);
    gl.bindVertexArray(this.lines);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
    gl.uniform2fv(this.line.u.size, view.size);
    gl.uniform3f(this.line.u.color, 0.78 * tint[0], 0.15 * tint[1], 0.23 * tint[2]);
    gl.uniform1f(this.line.u.soft, Math.min(1, 1.2 / w));
    gl.uniform1f(this.line.u.glow, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, n);
  }
  /** 마지막에 한 번. 지금까지 그린 것 전체에 가장자리 번짐을 곱함 */
  finish(view) {
    const { gl } = this;
    gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
    this.quad(this.edge, (u) => {
      gl.uniform2fv(u.size, view.size);
      gl.uniform2fv(u.edge, view.edge);
    });
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
}
