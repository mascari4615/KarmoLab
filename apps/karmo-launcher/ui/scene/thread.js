// 대시의 붉은 실. 손끝에서 마우스까지 이어진 줄 하나. 점 여럿을 정해진 간격으로 묶어 늘어뜨림 (scripts/scene.test.mjs)

const N = 30;
const STEP = 1 / 120;

export class Rope {
  constructor() {
    this.x = new Float64Array(N);
    this.y = new Float64Array(N);
    this.ox = new Float64Array(N);
    this.oy = new Float64Array(N);
    this.bent = new Float64Array(N);
    this.len = 0;
    this.slack = 0;
    this.left = 0;
    this.live = false;
  }
  get size() {
    return N;
  }
  /** 점들을 이은 선을 따라 놓고 시작 */
  along(pts) {
    const at = [0];
    for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.len = at[at.length - 1];
    for (let i = 0, k = 1; i < N; i++) {
      const d = (this.len * i) / (N - 1);
      while (k < pts.length - 1 && at[k] < d) k++;
      const t = Math.min(1, (d - at[k - 1]) / (at[k] - at[k - 1] || 1));
      this.x[i] = this.ox[i] = pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t;
      this.y[i] = this.oy[i] = pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t;
    }
    this.bent.set(this.x);
    this.slack = 0;
    this.live = true;
  }
  /** 한가운데를 튕김 */
  pluck(power) {
    for (let i = 1; i < N - 1; i++) this.oy[i] -= power * Math.sin((Math.PI * i) / (N - 1)) * (i % 2 ? 1 : 0.6);
  }
  /**
   * a 는 손끝 (없으면 놓친 것), b 는 잡은 쪽 끝 (없으면 놓여서 늘어짐), size 는 캐릭터 키 (픽셀), air 는 바람 -1~1,
   * free 는 늘어질 때 길이 (키의 몇 배). 줄은 거리보다 조금 길게 풀려 나와 아래로 처짐
   */
  step(dt, a, b, size, air = 0, free = 0.42) {
    const span = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : size * free;
    const want = a && b ? span * 1.035 + size * 0.045 : span;
    this.len += (want - this.len) * (1 - Math.exp(-dt / (want > this.len ? 0.05 : 0.35)));
    this.slack += ((b ? 0 : 1) - this.slack) * (1 - Math.exp(-dt / 0.4));
    this.left = Math.min(this.left + dt, 0.1);
    while (this.left >= STEP) {
      this.left -= STEP;
      /* 놓인 줄은 가벼워서 천천히 떨어지고 바람을 더 탐 */
      const drop = size * (b ? 1.9 : 0.8) * STEP * STEP;
      const sway = air * size * (b ? 0.35 : 0.5) * STEP * STEP;
      for (let i = 0; i < N; i++) {
        const vx = (this.x[i] - this.ox[i]) * 0.988;
        const vy = (this.y[i] - this.oy[i]) * 0.988;
        this.ox[i] = this.x[i];
        this.oy[i] = this.y[i];
        this.x[i] += vx + sway * (0.4 + 0.6 * Math.sin(i * 0.7));
        this.y[i] += vy + drop;
      }
      const gap = this.len / (N - 1);
      for (let k = 0; k < 14; k++) {
        if (a) [this.x[0], this.y[0]] = a;
        if (b) [this.x[N - 1], this.y[N - 1]] = b;
        for (let i = 0; i + 1 < N; i++) {
          const dx = this.x[i + 1] - this.x[i];
          const dy = this.y[i + 1] - this.y[i];
          const d = Math.hypot(dx, dy) || 1e-6;
          /* 줄이라 당기기만 하고 밀지 않음 */
          if (d <= gap) continue;
          const f = ((d - gap) / d) * 0.5;
          this.x[i] += dx * f;
          this.y[i] += dy * f;
          this.x[i + 1] -= dx * f;
          this.y[i + 1] -= dy * f;
        }
      }
      if (a) [this.x[0], this.y[0]] = a;
      if (b) [this.x[N - 1], this.y[N - 1]] = b;
    }
    /* 늘어진 줄은 감겼던 자국대로 굽음. 당기는 힘이 약한 끝으로 갈수록 크게 */
    for (let i = 0; i < N; i++) this.bent[i] = this.x[i] + this.slack * size * 0.02 * (i / N) ** 1.4 * Math.sin(i * 0.62 + 0.4);
  }
}

/** 점들을 매끈한 띠로. 점마다 두 꼭짓점 [x, y, 가로 자리 -1|1], 삼각형 띠 차례 */
export function ribbon(xs, ys, n, width, out = []) {
  const at = (v, i) => v[Math.min(n - 1, Math.max(0, i))];
  const pts = [];
  for (let i = 0; i + 1 < n; i++) {
    for (let k = 0; k < 4; k++) {
      const t = k / 4;
      const f = (v) => {
        const [a, b, c, d] = [at(v, i - 1), at(v, i), at(v, i + 1), at(v, i + 2)];
        return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      };
      pts.push([f(xs), f(ys)]);
    }
  }
  pts.push([xs[n - 1], ys[n - 1]]);
  out.length = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / len) * width;
    const ny = ((b[0] - a[0]) / len) * width;
    out.push(pts[i][0] + nx, pts[i][1] + ny, 1, pts[i][0] - nx, pts[i][1] - ny, -1);
  }
  return out;
}

/**
 * 그림에 그려진 실을 지움. d 는 RGBA, line 은 실의 자리. 선 둘레에서 붉은 화소만 골라 양옆 색으로 메움
 */
export function wipe(d, w, h, line, reach = 8) {
  const hit = new Uint8Array(w * h);
  const nx = new Float32Array(w * h);
  const ny = new Float32Array(w * h);
  const near = new Float32Array(w * h).fill(1e9);
  for (let i = 0; i + 1 < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i], line[i + 1]];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
    const r = reach + 3;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r)); y <= Math.min(h - 1, Math.max(ay, by) + r); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r)); x <= Math.min(w - 1, Math.max(ax, bx) + r); x++) {
        const t = Math.min(len, Math.max(0, (x - ax) * ux + (y - ay) * uy));
        const far = Math.hypot(x - ax - ux * t, y - ay - uy * t);
        const k = y * w + x;
        if (far > r || far >= near[k]) continue;
        near[k] = far;
        nx[k] = -uy;
        ny[k] = ux;
        const [R, G, B, A] = [d[k * 4], d[k * 4 + 1], d[k * 4 + 2], d[k * 4 + 3]];
        hit[k] = far <= reach && A > 12 && R > 56 && R - Math.max(G, B) > 20 ? 1 : 0;
      }
    }
  }
  /* 번진 가장자리까지 두 화소 넓힘 */
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!hit[y * w + x]) continue;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (x + i >= 0 && x + i < w && y + j >= 0 && y + j < h && near[(y + j) * w + x + i] < 1e9) mask[(y + j) * w + x + i] = 1;
    }
  }
  const src = d.slice();
  for (let k = 0; k < w * h; k++) {
    if (!mask[k]) continue;
    const x = k % w;
    const y = (k - x) / w;
    const side = (s) => {
      for (let n = 1; n < 24; n++) {
        const px = Math.min(w - 1, Math.max(0, Math.round(x + nx[k] * n * s)));
        const py = Math.min(h - 1, Math.max(0, Math.round(y + ny[k] * n * s)));
        if (!mask[py * w + px]) return [n, (py * w + px) * 4];
      }
      return [24, k * 4];
    };
    const [[n0, a], [n1, b]] = [side(1), side(-1)];
    const wa = (n1 / (n0 + n1)) * src[a + 3];
    const wb = (n0 / (n0 + n1)) * src[b + 3];
    const sum = wa + wb;
    for (let c = 0; c < 3; c++) d[k * 4 + c] = sum ? (src[a + c] * wa + src[b + c] * wb) / sum : 0;
    d[k * 4 + 3] = sum;
  }
}
