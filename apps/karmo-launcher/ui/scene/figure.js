// 캐릭터 한 명을 그리는 WebGL. 계산은 rig.js, 여기는 점 자리를 GPU 에 넘기고 눈과 입, 빛을 칠함.
// 눈꺼풀은 색으로 덮지 않음. 눈 위 피부와 속눈썹 줄을 그 자리 화소 그대로 끌어내림 (색으로 덮은 옛 시도는 "많이 어색")
import { COLS, LIDS, PATCHES, ROWS, build, deform, follow, grid, patchOf, settle, swing } from './rig.js';

export const GLOWS = 6;

const VERT = `#version 300 es
in vec2 uv; in vec2 pos;
uniform vec4 view;
out vec2 q;
void main() { q = uv; gl_Position = vec4(pos * view.zw + view.xy, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 q; out vec4 o;
uniform sampler2D img;
uniform vec2 size, light;
uniform float alpha, bias, fade, glitch, time;
uniform vec3 tint, rim, calm;
uniform int patches;
uniform vec4 pc[${PATCHES}], ps[${PATCHES}], pi[${PATCHES}], pt[${PATCHES}];
uniform vec2 lid[${LIDS * PATCHES}];
uniform vec4 ga[${GLOWS}];
uniform vec3 gc[${GLOWS}];

vec2 lids(int e, float u) {
  float t = clamp((u + 1.) * .5, 0., 1.) * ${LIDS - 1}.;
  float i = min(floor(t), ${LIDS - 2}.);
  int k = e * ${LIDS} + int(i);
  return mix(lid[k], lid[k + 1], t - i);
}
/* 여닫는 곳 둘레에서, 이 자리에 그릴 화소를 원본 어디서 가져오나 */
vec2 fold(vec2 p, int e) {
  vec4 C = pc[e], S = ps[e], I = pi[e], T = pt[e];
  vec2 d = p - C.xy;
  float x = d.x * C.z + d.y * C.w, y = -d.x * C.w + d.y * C.z, u = x / S.x;
  if (abs(u) >= 1.) return p;
  vec2 c = lids(e, u);
  float U = c.x, L = c.y, arc = sqrt(max(0., 1. - u * u));
  float A = U - S.z * arc, B = L + S.w * arc;
  if (y <= A || y >= B) return p;
  /* 감기면 M 에서 만남. 눈 모양 그대로면 양 끝이 가팔라 속눈썹이 꺾이므로 완만한 호를 절반 섞음.
     위는 N 까지 내려오고 아래는 K 까지 올라옴 */
  vec2 mid = lids(e, 0.);
  float M = clamp(mix(mix(U, L, T.y), mix(mid.x, mid.y, T.y) * arc * arc, .5 * T.z), U, L);
  float N = mix(U, M, T.x), K = mix(L, M, T.x);
  /* 이음매에 원래 눈의 흰자나 이가 한 줄 비치지 않게 1.5 픽셀 안쪽에서 가져옴 */
  if (y < N) {
    float band = min(S.y * sqrt(arc), S.z * arc * .8), n = N - band, k = U - band, in1 = 1.5 * T.x;
    y = y > n ? min(y - N + U, U - in1) : mix(A, k, (y - A) / max(n - A, 1e-3));
  } else if (y > K) {
    y = max(B - (B - y) * (B - L) / max(B - K, 1e-3), L + 1.5 * T.x);
  } else if (T.z > .5) {
    /* 눈동자는 눈꺼풀 선을 따라 미끄러지고, 눈꺼풀과 눈초리에 닿은 곳은 제자리. 잘라 채우지 않으므로 줄이 안 생김 */
    float f = smoothstep(-1., I.x - I.y, u) * (1. - smoothstep(I.x + I.y, 1., u));
    float tall = max(L - U, 1e-3), t = clamp((y - U) / tall, 0., 1.);
    x -= I.z * f;
    t -= clamp(I.w / tall, -.22, .22) * f * 4. * t * (1. - t);
    vec2 g = lids(e, x / S.x);
    y = mix(g.x, g.y, t);
  }
  return C.xy + vec2(x * C.z - y * C.w, x * C.w + y * C.z);
}
bool near(vec2 p) {
  for (int e = 0; e < ${PATCHES}; e++) {
    if (e >= patches || (pt[e].x < .001 && abs(pi[e].z) + abs(pi[e].w) < .01)) continue;
    vec2 d = p - pc[e].xy;
    if (dot(d, d) < pow(ps[e].x + 4., 2.) + pow(ps[e].z + ps[e].w, 2.)) return true;
  }
  return false;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main() {
  vec2 p = q;
  /* 흐림 정도는 접기 전 자리로 잼. 접은 자리로 재면 이음매를 흐리게 읽어 옴 */
  float sharp = exp2(bias);
  vec2 ax = dFdx(q), ay = dFdy(q), dx = ax * sharp / size, dy = ay * sharp / size;
  float split = 0.;
  if (glitch > 0.) {
    /* 신호가 끊기는 가로 줄. 얼굴 둘레 (calm) 는 비켜 감 */
    float tick = floor(time * 11.), away = smoothstep(calm.z, calm.z * 1.7, distance(q, calm.xy));
    float row = floor(q.y / mix(9., 34., hash(vec2(floor(q.y / 90.), tick))));
    float on = step(1. - glitch * .16, hash(vec2(row, tick))) * away;
    p.x += on * (hash(vec2(row, tick + 7.)) - .5) * 110. * glitch;
    split = on * 7. * glitch;
  }
  vec4 c = vec4(0.);
  if (near(p)) {
    /* 눈과 입 둘레만 네 번 읽어 이음매의 계단을 없앰 */
    for (int i = 0; i < 4; i++) {
      vec2 s = p + ax * (i == 0 ? -.375 : i == 1 ? .125 : i == 2 ? -.125 : .375) + ay * (i == 0 ? -.125 : i == 1 ? -.375 : i == 2 ? .375 : .125);
      for (int e = 0; e < ${PATCHES}; e++) if (e < patches) s = fold(s, e);
      c += .25 * textureGrad(img, s / size, dx * .6, dy * .6);
    }
  } else c = textureGrad(img, p / size, dx, dy);
  if (split > 0.) {
    vec4 a = textureGrad(img, (p + vec2(split, 0.)) / size, dx, dy), b = textureGrad(img, (p - vec2(split, 0.)) / size, dx, dy);
    c = vec4(a.r, c.g, b.b, max(c.a, max(a.a, b.a) * .7));
  }
  /* 하늘 쪽 테두리 빛. 빛 쪽으로 조금 간 자리가 비었으면 가장자리 */
  float edge = c.a - .5 * (texture(img, (q + light * 7.) / size, bias).a + texture(img, (q + light * 16.) / size, bias).a);
  vec3 lit = c.rgb * tint + rim * max(0., edge) * c.a;
  for (int i = 0; i < ${GLOWS}; i++) {
    if (ga[i].w <= 0.) continue;
    vec2 d = (q - ga[i].xy) / ga[i].z;
    lit += gc[i] * ga[i].w * exp(-dot(d, d)) * mix(.55, 1., c.a);
  }
  o = vec4(lit, c.a) * alpha * (1. - smoothstep(1. - fade, 1., q.y / size.y));
}`;

export function program(gl, vert, frag) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

export function texture(gl, image) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

export class Painter {
  constructor(gl) {
    this.gl = gl;
    this.prog = program(gl, VERT, FRAG);
    this.index = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, grid(), gl.STATIC_DRAW);
  }
}

export class Figure {
  constructor(painter, image, rig, maps) {
    const gl = (this.gl = painter.gl);
    this.painter = painter;
    this.rig = rig;
    this.mesh = build(rig, maps);
    this.eyes = (rig.eyes || []).slice(0, 2).map((e) => patchOf(e));
    this.mouth = rig.mouth ? patchOf(rig.mouth, true) : null;
    this.patches = this.mouth ? [...this.eyes, this.mouth] : this.eyes;
    this.glows = (rig.glow || []).slice(0, GLOWS);
    this.tex = texture(gl, image);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const uv = new Float32Array(this.mesh.n * 2);
    for (let i = 0; i < this.mesh.n; i++) {
      uv[i * 2] = this.mesh.px[i];
      uv[i * 2 + 1] = this.mesh.py[i];
    }
    this.still = this.attr('uv', uv, gl.STATIC_DRAW);
    this.moving = this.attr('pos', uv, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, painter.index);
    gl.bindVertexArray(null);
    this.lids = new Float32Array(LIDS * PATCHES * 2);
    this.patches.forEach((e, k) => {
      for (let i = 0; i < LIDS; i++) this.lids.set([e.up[i], e.low[i]], (k * LIDS + i) * 2);
    });
  }
  attr(name, data, use) {
    const { gl } = this;
    const buf = gl.createBuffer();
    const at = gl.getAttribLocation(this.painter.prog.p, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, use);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    return buf;
  }
  /** 한 프레임 계산. pose 는 rig.js POSE 값에 gx, gy (시선 픽셀), shut ([왼눈, 오른눈] 감김 0~1), smile (웃으며 감음), hush (입 다묾 0~1, 그 그림의 한계까지) */
  step(pose, t, dt, power = 1, push = 0) {
    if (dt > 0) swing(this.mesh, pose, t, dt, power, push);
    deform(this.mesh, pose);
  }
  rest() {
    settle(this.mesh);
  }
  /** 그림 좌표가 지금 화면 어디인가 (캔버스 픽셀) */
  place(at, x, y) {
    const [a, b] = follow(this.mesh, x, y);
    return [at.x + a * at.scale, at.y + b * at.scale];
  }
  /** at: 그림 왼쪽 위 화면 자리와 배율 (캔버스 픽셀) */
  draw(pose, at, look = {}, t = 0) {
    const { gl } = this;
    const { p, u } = this.painter.prog;
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.moving);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.mesh.out);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(u.img, 0);
    gl.uniform2f(u.size, this.mesh.w, this.mesh.h);
    gl.uniform4f(u.view, (at.x / W) * 2 - 1, 1 - (at.y / H) * 2, (at.scale / W) * 2, (-at.scale / H) * 2);
    gl.uniform1f(u.alpha, look.alpha ?? 1);
    gl.uniform1f(u.bias, look.bias ?? -0.6);
    gl.uniform1f(u.fade, Math.max(look.fade ?? 0, 1e-4));
    gl.uniform1f(u.glitch, look.glitch ?? 0);
    gl.uniform1f(u.time, t % 512);
    gl.uniform3fv(u.tint, look.tint || [1, 1, 1]);
    gl.uniform3fv(u.rim, look.rim || [0, 0, 0]);
    gl.uniform2fv(u.light, look.light || [0.6, -0.8]);
    const { head } = this.rig;
    gl.uniform3f(u.calm, head.c[0], head.c[1], Math.max(...head.r) * 1.1);
    gl.uniform1i(u.patches, this.patches.length);
    const [c, s, i, m] = [[], [], [], []];
    for (let k = 0; k < PATCHES; k++) {
      const e = this.patches[k];
      if (!e) {
        for (const list of [c, s, i, m]) list.push(0, 0, 0, 0);
        continue;
      }
      const gaze = e.mouth ? 0 : this.rig.gaze ?? 1;
      c.push(...e.c, e.cos, e.sin);
      s.push(e.w, e.lash, e.top, e.bottom);
      i.push(e.iris[0], e.iris[1], (pose.gx || 0) * gaze, (pose.gy || 0) * gaze);
      if (e.mouth) m.push((pose.hush || 0) * e.max, e.meet, 0, 0);
      else m.push((pose.shut && pose.shut[k]) || 0, e.meet + (0.36 - e.meet) * (pose.smile || 0) * (this.rig.smile ?? 1), 1, 0);
    }
    gl.uniform4fv(u.pc, c);
    gl.uniform4fv(u.ps, s);
    gl.uniform4fv(u.pi, i);
    gl.uniform4fv(u.pt, m);
    gl.uniform2fv(u.lid, this.lids);
    const ga = new Float32Array(GLOWS * 4);
    const gc = new Float32Array(GLOWS * 3);
    this.glows.forEach((g, k) => {
      const beat = 0.72 + 0.28 * Math.sin(t * Math.PI * 2 * (g.beat || 0.4) + k * 1.9) * Math.sin(t * 1.7 + k);
      ga.set([...g.at, g.r, (g.power ?? 0.4) * beat * (look.glow ?? 1)], k * 4);
      gc.set(g.color, k * 3);
    });
    gl.uniform4fv(u.ga, ga);
    gl.uniform3fv(u.gc, gc);
    gl.drawElements(gl.TRIANGLES, COLS * ROWS * 6, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }
  drop() {
    const { gl } = this;
    gl.deleteTexture(this.tex);
    gl.deleteBuffer(this.still);
    gl.deleteBuffer(this.moving);
    gl.deleteVertexArray(this.vao);
  }
}
