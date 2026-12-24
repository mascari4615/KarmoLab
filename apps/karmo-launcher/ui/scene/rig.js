// 그림 한 장을 움직이는 계산. 화면과 무관 (scripts/scene.test.mjs).
// 그림을 바둑판 점으로 나누고, 자세 값 (고개, 숨, 기울기) 마다 점이 갈 자리를 미리 구해 둔 뒤 매 프레임 더하기만 함.
// 머리카락은 뿌리에서 끝까지 이은 마디 여럿, 마디마다 스프링 하나. 단위는 원본 그림 픽셀, 자료 형식은 scripts/rig/README.md

export const COLS = 80;
export const ROWS = 120;
export const POINTS = (COLS + 1) * (ROWS + 1);
/** 눈꺼풀 선 하나를 나누는 점 수 */
export const LIDS = 17;
/** 눈 둘과 입 하나 */
export const PATCHES = 3;

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 꺾은선에서 (x, y) 와 가장 가까운 자리. 선분 번호 i, 그 안 비율 t, 거리 d, 뿌리부터의 길이 비율 s */
export function nearest(points, x, y) {
  const lens = [];
  for (let i = 0; i + 1 < points.length; i++) lens.push(Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]));
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  let best = { d: Infinity, i: 0, t: 0, s: 0 };
  let run = 0;
  for (let i = 0; i < lens.length; i++) {
    const [ax, ay] = points[i];
    const vx = points[i + 1][0] - ax;
    const vy = points[i + 1][1] - ay;
    const t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1);
    const d = Math.hypot(x - ax - vx * t, y - ay - vy * t);
    if (d < best.d) best = { d, i, t, s: (run + lens[i] * t) / total };
    run += lens[i];
  }
  return best;
}

/** x 오름차순 점을 지나는 부드러운 곡선 (단조 삼차). 점 사이에서 튀어나오지 않음 */
export function curve(points) {
  const n = points.length;
  const h = [];
  const m = [];
  for (let i = 0; i + 1 < n; i++) {
    h[i] = points[i + 1][0] - points[i][0] || 1e-6;
    m[i] = (points[i + 1][1] - points[i][1]) / h[i];
  }
  const k = [m[0]];
  for (let i = 1; i + 1 < n; i++) k[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / m[i - 1] + (h[i] + 2 * h[i - 1]) / m[i]);
  k[n - 1] = m[n - 2];
  return (x) => {
    if (x <= points[0][0]) return points[0][1];
    if (x >= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (x > points[i + 1][0]) i++;
    const t = (x - points[i][0]) / h[i];
    const t2 = t * t;
    const t3 = t2 * t;
    return points[i][1] * (2 * t3 - 3 * t2 + 1) + h[i] * k[i] * (t3 - 2 * t2 + t) + points[i + 1][1] * (3 * t2 - 2 * t3) + h[i] * k[i + 1] * (t3 - t2);
  };
}

/** 여닫는 곳 하나 (눈, 입). 그림 좌표의 위 선과 아래 선을, 양 끝을 잇는 선이 가로가 되는 자리 좌표로 바꿈 */
export function patchOf(e, mouth = false) {
  const a = e.up[0];
  const b = e.up[e.up.length - 1];
  const w = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const local = ([x, y]) => [((x - c[0]) * cos + (y - c[1]) * sin) / w, -(x - c[0]) * sin + (y - c[1]) * cos];
  const line = (pts) => {
    const f = curve(pts.map(local).sort((p, q) => p[0] - q[0]));
    return Array.from({ length: LIDS }, (_, i) => f(-1 + (2 * i) / (LIDS - 1)));
  };
  const up = line(e.up);
  const low = line(e.low);
  /* 양 끝은 위아래가 만나는 점 */
  up[0] = low[0] = up[LIDS - 1] = low[LIDS - 1] = 0;
  for (let i = 0; i < LIDS; i++) if (low[i] < up[i]) low[i] = up[i];
  const iris = e.iris ? local(e.iris) : [0, 0];
  return {
    mouth, c, w, cos, sin, up, low,
    iris: [iris[0], (e.iris ? e.iris[2] : w * 0.4) / w],
    lash: e.lash ?? (mouth ? 3 : 10),
    top: e.top ?? (mouth ? 8 : 34),
    bottom: e.bottom ?? (mouth ? 40 : 18),
    meet: e.meet ?? (mouth ? 0.1 : 0.7),
    max: e.max ?? 0.7,
    open: Math.max(...low.map((v, i) => v - up[i])),
  };
}

/** 자세 값의 순서. yaw, pitch, roll 은 고개, breath 는 어깨가 오르는 픽셀, bend 는 허리에서 기우는 각, px, py 는 앞뒤 어긋남 */
export const POSE = ['yaw', 'pitch', 'roll', 'breath', 'bend', 'px', 'py'];

/** 자세 값 하나하나가 1 일 때 점이 움직이는 거리. at 은 그 점의 [깊이, 몸, 머리] 0~1 */
export function basis(rig, x, y, at) {
  const { head, body } = rig;
  const [z, , wh] = at;
  const [nx, ny] = head.neck;
  const cos = Math.cos(head.tilt || 0);
  const sin = Math.sin(head.tilt || 0);
  const dx = x - head.c[0];
  const dy = y - head.c[1];
  const u = (dx * cos + dy * sin) / head.r[0];
  const v = (-dx * sin + dy * cos) / head.r[1];
  /* 머리는 타원 공. 가운데가 가장 앞이라 고개를 돌리면 얼굴이 테두리보다 많이 움직임.
     진짜 공은 테두리에서 너무 가팔라 거기 걸친 장식이 눌리므로 끝을 완만하게 */
  const round = Math.max(0, 1 - u * u - v * v);
  const front = wh * ((round / Math.sqrt(round + 0.6)) * Math.sqrt(1.6) + (z - 0.5) * 0.35) * head.r[0];
  const tall = body.hip[1] - y;
  const up = smooth(0, body.hip[1] - body.shoulder, tall);
  const side = clamp((x - body.hip[0]) / 260, -1.4, 1.4) * up * (1 - wh);
  return [
    front, 0,
    0, front,
    -wh * (y - ny), wh * (x - nx),
    side * 0.35, -up,
    Math.max(0, tall) * up, 0,
    z - (body.z ?? 0.45), 0,
    0, z - (body.z ?? 0.45),
  ];
}

/** 자세 값으로 점 하나가 가는 거리 */
export function shift(rig, pose, x, y, at) {
  const b = basis(rig, x, y, at);
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < POSE.length; i++) {
    const v = pose[POSE[i]] || 0;
    dx += v * b[i * 2];
    dy += v * b[i * 2 + 1];
  }
  return [dx, dy];
}

/** 지도에서 (x, y) 자리 값. maps 는 점마다 [깊이, 몸, 머리] */
export function sample(rig, maps, x, y) {
  const c = clamp((x / rig.size[0]) * COLS, 0, COLS - 1e-3);
  const r = clamp((y / rig.size[1]) * ROWS, 0, ROWS - 1e-3);
  const i = Math.floor(r) * (COLS + 1) + Math.floor(c);
  const fx = c % 1;
  const fy = r % 1;
  return [0, 1, 2].map((k) => {
    const v = (j) => maps[(i + j) * 3 + k];
    return (v(0) * (1 - fx) + v(1) * fx) * (1 - fy) + (v(COLS + 1) * (1 - fx) + v(COLS + 2) * fx) * fy;
  });
}

/** 점마다 필요한 값을 한 번만 구함 */
export function build(rig, maps) {
  const [w, h] = rig.size;
  const n = POINTS;
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  const base = new Float32Array(n * POSE.length * 2);
  const free = new Float32Array(n);
  const start = new Uint32Array(n + 1);
  const node = [];
  const weight = [];
  let count = 0;
  const locks = (rig.locks || []).map((l) => {
    const seg = l.p.slice(1).map((q, i) => [q[0] - l.p[i][0], q[1] - l.p[i][1]]);
    const lock = {
      at: count, p: l.p, r: l.r, seg, len: seg.map(([a, b]) => Math.hypot(a, b) || 1),
      soft: l.soft ?? 1, stiff: l.stiff ?? 1, damp: l.damp ?? 1, still: sample(rig, maps, ...l.p[0]),
      a: new Float64Array(seg.length), v: new Float64Array(seg.length),
      x: new Float64Array(l.p.length), y: new Float64Array(l.p.length), t: new Float64Array(l.p.length),
      root: null, speed: [0, 0],
    };
    count += l.p.length;
    return lock;
  });
  const floats = (rig.float || []).map((f, i) => ({ ...f, x: 0, y: 0, t: 0, phase: i * 2.1, who: [], much: [] }));
  for (let r = 0, i = 0; r <= ROWS; r++) {
    for (let c = 0; c <= COLS; c++, i++) {
      const x = (px[i] = (c / COLS) * w);
      const y = (py[i] = (r / ROWS) * h);
      const at = [maps[i * 3], maps[i * 3 + 1], maps[i * 3 + 2]];
      base.set(basis(rig, x, y, at), i * POSE.length * 2);
      start[i] = node.length;
      const loose = 1 - at[1];
      const hits = [];
      let sum = 0;
      if (loose > 0.01) {
        for (const lock of locks) {
          const near = nearest(lock.p, x, y);
          const g = loose * smooth(lock.r * 1.7, lock.r * 0.55, near.d) * smooth(0, 0.3, near.s);
          if (g > 0.004) {
            hits.push([lock.at + near.i, near.t, g]);
            sum += g;
          }
        }
      }
      free[i] = Math.min(1, sum);
      for (const [q, t, g] of hits) {
        const share = (g / sum) * free[i];
        node.push(q, q + 1);
        weight.push(share * (1 - t), share * t);
      }
      for (const f of floats) {
        const g = smooth(f.r * 1.25, f.r * 0.8, Math.hypot(x - f.at[0], y - f.at[1]));
        if (g > 0.004) {
          f.who.push(i);
          f.much.push(g);
        }
      }
    }
  }
  start[n] = node.length;
  return { n, px, py, base, free, start, node: Uint16Array.from(node), weight: Float32Array.from(weight), locks, floats, count, rig, w, h, out: new Float32Array(n * 2) };
}

/** 바람. 천천히 오가는 큰 결에 잔결을 얹음. -1~1 안팎. 왼쪽 아래로 갈수록 늦게 닿음 */
export function wind(t, x = 0, y = 0) {
  const gust = 0.55 + 0.45 * Math.sin(t * 0.43 + Math.sin(t * 0.17) * 2);
  const f = t * 1.35 - y * 0.0042 - x * 0.0016;
  return gust * (0.55 * Math.sin(f) + 0.3 * Math.sin(f * 2.1 + 1.3) + 0.15 * Math.sin(f * 3.7 + 4)) + 0.22 * Math.sin(t * 0.31);
}

const HZ = 120;
const BEND = 0.16;
const TWIST = 0.3;
/** 머리카락 한 단계. 뿌리는 몸을 따라가고 마디는 늦게 따라옴. push 는 옆에서 한 번 미는 힘 (앱을 바꿀 때) */
export function swing(mesh, pose, t, dt, power = 1, push = 0) {
  const steps = clamp(Math.round(dt * HZ), 1, 12);
  const h = dt / steps;
  for (const lock of mesh.locks) {
    const root = shift(mesh.rig, pose, lock.p[0][0], lock.p[0][1], lock.still);
    const from = lock.root || root;
    const speed = [(root[0] - from[0]) / dt, (root[1] - from[1]) / dt];
    /* 뿌리가 갑자기 움직인 만큼 반대로 쏠림. 창이 멈췄다 켜질 때 튀지 않게 잘라 둠 */
    const ax = clamp((speed[0] - lock.speed[0]) / dt, -2600, 2600) / 420;
    const ay = clamp((speed[1] - lock.speed[1]) / dt, -2600, 2600) / 420;
    lock.speed = speed;
    lock.root = root;
    const n = lock.seg.length;
    for (let s = 0; s < steps; s++) {
      let turn = 0;
      for (let i = 0; i < n; i++) {
        const tip = (i + 1) / n;
        const cos = Math.cos(turn + lock.a[i]);
        const sin = Math.sin(turn + lock.a[i]);
        const dx = (lock.seg[i][0] * cos - lock.seg[i][1] * sin) / lock.len[i];
        const dy = (lock.seg[i][0] * sin + lock.seg[i][1] * cos) / lock.len[i];
        const air = (wind(t + s * h, lock.p[i][0], lock.p[i][1]) * 9 * power + push) * lock.soft * (0.35 + 0.65 * tip);
        const fx = air - ax * (0.5 + tip);
        const fy = -ay * (0.5 + tip);
        lock.v[i] += ((dx * fy - dy * fx) * 0.42 - (30 - 17 * tip) * lock.stiff * lock.a[i] - (2.1 + 1.1 * (1 - tip)) * lock.damp * lock.v[i]) * h;
        /* 마디 하나와 뿌리부터 합친 각의 한계. 넘으면 머리카락이 옷 위로 구겨짐 */
        const next = clamp(clamp(lock.a[i] + lock.v[i] * h, -BEND, BEND), -TWIST - turn, TWIST - turn);
        if (Math.abs(next - lock.a[i] - lock.v[i] * h) > 1e-9) lock.v[i] *= 0.5;
        lock.a[i] = next;
        turn += next;
      }
    }
    /* 뿌리부터 이어 붙여 마디 자리 */
    let turn = 0;
    let x = lock.p[0][0] + root[0];
    let y = lock.p[0][1] + root[1];
    lock.x[0] = root[0];
    lock.y[0] = root[1];
    for (let i = 0; i < n; i++) {
      turn += lock.a[i];
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      x += lock.seg[i][0] * cos - lock.seg[i][1] * sin;
      y += lock.seg[i][0] * sin + lock.seg[i][1] * cos;
      lock.x[i + 1] = x - lock.p[i + 1][0];
      lock.y[i + 1] = y - lock.p[i + 1][1];
      lock.t[i + 1] = turn;
    }
  }
  /* 떠 있는 것 (편지) 은 물 위처럼 */
  for (const f of mesh.floats) {
    const w = Math.PI * 2 * (f.beat || 0.2);
    f.x = Math.sin(t * w + f.phase) * (f.move ? f.move[0] : 5) * power;
    f.y = Math.sin(t * w * 0.77 + f.phase * 1.7) * (f.move ? f.move[1] : 9) * power;
    f.t = Math.sin(t * w * 0.63 + f.phase * 0.6) * (f.turn ?? 0.05) * power;
  }
}

/** 머리카락을 처음 자리로. 그림이 바뀔 때 */
export function settle(mesh) {
  for (const l of mesh.locks) {
    l.a.fill(0);
    l.v.fill(0);
    l.x.fill(0);
    l.y.fill(0);
    l.t.fill(0);
    l.root = null;
    l.speed = [0, 0];
  }
}

/** 점 전체의 새 자리. out 은 [x, y, ...] */
export function deform(mesh, pose) {
  const { n, px, py, base, start, node, weight, free, out, locks, floats, count } = mesh;
  const k = POSE.length;
  const amount = POSE.map((name) => pose[name] || 0);
  /* 마디마다 [처음 x, y, 옮긴 거리 x, y, cos - 1, sin] */
  const bone = mesh.bone || (mesh.bone = new Float64Array(count * 6));
  for (const l of locks) {
    for (let i = 0; i < l.p.length; i++) {
      const o = (l.at + i) * 6;
      bone[o] = l.p[i][0];
      bone[o + 1] = l.p[i][1];
      bone[o + 2] = l.x[i];
      bone[o + 3] = l.y[i];
      bone[o + 4] = Math.cos(l.t[i]) - 1;
      bone[o + 5] = Math.sin(l.t[i]);
    }
  }
  for (let i = 0; i < n; i++) {
    let dx = 0;
    let dy = 0;
    for (let j = 0, b = i * k * 2; j < k; j++, b += 2) {
      dx += amount[j] * base[b];
      dy += amount[j] * base[b + 1];
    }
    const f = free[i];
    if (f > 0) {
      let hx = 0;
      let hy = 0;
      for (let e = start[i]; e < start[i + 1]; e++) {
        const o = node[e] * 6;
        const rx = px[i] - bone[o];
        const ry = py[i] - bone[o + 1];
        hx += weight[e] * (bone[o + 2] + bone[o + 4] * rx - bone[o + 5] * ry);
        hy += weight[e] * (bone[o + 3] + bone[o + 5] * rx + bone[o + 4] * ry);
      }
      dx = dx * (1 - f) + hx;
      dy = dy * (1 - f) + hy;
    }
    out[i * 2] = px[i] + dx;
    out[i * 2 + 1] = py[i] + dy;
  }
  for (const f of floats) {
    const c = Math.cos(f.t) - 1;
    const s = Math.sin(f.t);
    for (let e = 0; e < f.who.length; e++) {
      const i = f.who[e];
      const rx = px[i] - f.at[0];
      const ry = py[i] - f.at[1];
      out[i * 2] += f.much[e] * (f.x + c * rx - s * ry);
      out[i * 2 + 1] += f.much[e] * (f.y + s * rx + c * ry);
    }
  }
  return out;
}

/** 그림 좌표 (x, y) 가 지금 자세에서 어디에 있나 (빛, 실이 붙는 자리) */
export function follow(mesh, x, y) {
  const c = clamp((x / mesh.w) * COLS, 0, COLS - 1e-3);
  const r = clamp((y / mesh.h) * ROWS, 0, ROWS - 1e-3);
  const i = Math.floor(r) * (COLS + 1) + Math.floor(c);
  const fx = c % 1;
  const fy = r % 1;
  const v = (j, k) => mesh.out[(i + j) * 2 + k];
  return [0, 1].map((k) => (v(0, k) * (1 - fx) + v(1, k) * fx) * (1 - fy) + (v(COLS + 1, k) * (1 - fx) + v(COLS + 2, k) * fx) * fy);
}

/** 칸이 뒤집혀 그림이 접히는 곳. 자료를 만들 때와 시험에서 봄 */
export function folds(mesh) {
  const { out } = mesh;
  const bad = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const a = (r * (COLS + 1) + c) * 2;
      const b = a + 2;
      const d = a + (COLS + 1) * 2;
      const area = (out[b] - out[a]) * (out[d + 1] - out[a + 1]) - (out[b + 1] - out[a + 1]) * (out[d] - out[a]);
      if (area <= 0) bad.push([Math.round((c / COLS) * mesh.w), Math.round((r / ROWS) * mesh.h)]);
    }
  }
  return bad;
}

/** 바둑판 삼각형 번호 */
export function grid() {
  const idx = new Uint16Array(COLS * ROWS * 6);
  for (let r = 0, o = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++, o += 6) {
      const a = r * (COLS + 1) + c;
      idx.set([a, a + 1, a + COLS + 1, a + 1, a + COLS + 2, a + COLS + 1], o);
    }
  }
  return idx;
}
