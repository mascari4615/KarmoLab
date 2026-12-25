// 구슬 레이스의 물리. 화면 없이 도는 순수 계산
// - 같은 씨앗이면 어느 브라우저에서나 끝자리까지 같은 값. 사칙과 sqrt 만 씀 (삼각함수, hypot, pow 는 엔진마다 끝자리가 다를 수 있음)
// - 구슬은 번호뿐. 어느 이름이 몇 번인지는 부르는 쪽이 따로 섞으므로 출발 자리의 유리함이 이름에 안 남음
import { newSeed, seeded } from './rand.mjs'

export const WIDE = 1000        // 코스 폭. 길이 단위의 기준
export const DT = 1 / 120       // 계산 간격 (초)
export const MOST = 200         // 한 판에 구르는 구슬 수
const G = 1000                  // 중력
const FAST = 900                // 한 간격에 구슬 반지름보다 멀리 못 가게 하는 속도 한도
export const HALF = 3           // 선 두께의 절반
const CELL = 80
const COLS = Math.ceil(WIDE / CELL)

export const KINDS = ['pin', 'slope', 'mill']
/** 많을수록 작은 구슬 */
export const radius = n => Math.max(10.5, Math.min(26, 150 / Math.sqrt(n)))

// 코스 -------------------------------------------------------------------
// 부딪히는 것은 모두 둥근 끝을 가진 선 하나. 핀은 길이 0 인 선, 도는 막대는 매번 자리가 바뀌는 선
const bar = (x1, y1, x2, y2, h, e) => { const [ex, ey] = [x2 - x1, y2 - y1]; const q = ex * ex + ey * ey; return { x: x1, y: y1, ex, ey, inv: q ? 1 / q : 0, h, e, on: true, w: 0, cx: 0, cy: 0, l: 0, c: 1, s: 0, dc: 1, ds: 0, hot: -999 } }

export function course(kind, seed, n) {
  const rnd = seeded(seed)
  const r = radius(n)
  const flip = rnd() < .5
  const X = x => (flip ? WIDE - x : x)
  const near = v => (rnd() - .5) * v
  const all = []
  const gates = []
  let y = 430
  const put = o => { all.push(o); return o }
  const dot = Math.max(4, r * .23)
  const far = n > 40 ? 1.2 : 1   // 많으면 맨 앞이 일찍 닿으므로 길게
  const pin = (x, py, size = dot, e = .5) => put(bar(X(x), py, X(x), py, size, e))
  const line = (x1, y1, x2, y2) => put(bar(X(x1), y1, X(x2), y2, HALF, .3))
  // 도는 막대. 반 각의 탄젠트 t 로 한 간격의 회전을 유리식으로 만듦
  const spin = (x, py, l, speed, a = near(2)) => {
    const t = (speed * (flip ? -1 : 1) * DT) / 2
    const o = put(bar(0, 0, 1, 0, HALF + 1, .45))
    o.cx = X(x); o.cy = py; o.l = l; o.w = (2 * t) / DT; o.inv = 1 / (4 * l * l)
    o.dc = (1 - t * t) / (1 + t * t); o.ds = (2 * t) / (1 + t * t)
    o.c = (1 - a * a) / (1 + a * a); o.s = (2 * a) / (1 + a * a)
    aim(o)
    return o
  }
  // 두 막대가 수직인 바람개비
  const mill = (x, py, l, speed) => { const a = spin(x, py, l, speed); const b = spin(x, py, l, speed); b.c = -a.s; b.s = a.c; aim(b) }

  // 벽과 핀 사이에 구슬이 얹히지 않도록 반 칸이 구슬 하나보다 넓음
  const cols = Math.floor(WIDE / (4 * r + 2 * dot + 10))
  const pitch = WIDE / cols
  const pins = h => {
    const gap = pitch * .8
    for (let k = 0; k < Math.round(h / gap); k++, y += gap) {
      const odd = k % 2
      for (let i = 0; i <= cols - odd; i++) { const edge = !odd && (i === 0 || i === cols) ? 0 : 5; pin((i + odd / 2) * pitch + near(edge), y + near(edge)) }
    }
  }
  // 크게 튕기는 둥근 것
  const balls = rows => { for (let k = 0; k < rows; k++, y += 150) for (let i = 0; i <= 4 - (k % 2 ? 0 : 1); i++) pin((i + (k % 2 ? 0 : .5)) * 250, y, 44, .8) }
  // 엇갈린 비탈. 비탈마다 구멍 하나가 지름길
  const slopes = count => {
    for (let k = 0; k < count; k++, y += 250) {
      const side = k % 2 ? x => WIDE - x : x => x
      const at = 330 + rnd() * 260
      const hole = Math.max(62, r * 3.4)
      const f = x => y + x * .235
      line(side(0), f(0), side(at), f(at))
      line(side(at + hole), f(at + hole), side(850), f(850))
    }
  }
  // 갈라졌다 모이기
  const roofs = count => {
    for (let k = 0; k < count; k++) {
      const m = 500 + near(60)
      line(m, y, m - 270, y + 150); line(m, y, m + 270, y + 150)
      y += 230
      line(0, y, 400, y + 170); line(WIDE, y, 600, y + 170)
      y += 270
    }
  }
  // 짧게 기운 선들
  const blinds = rows => {
    for (let k = 0; k < rows; k++, y += 112) {
      const t = k % 2 ? 24 : -24
      for (let i = 0; i < 4 - (k % 2); i++) { const x = 125 + (k % 2) * 125 + i * 250; line(x - 56, y - t, x + 56, y + t) }
    }
  }
  const mills = rows => {
    for (let k = 0; k < rows; k++, y += 255) (k % 2 ? [350, 650] : [200, 500, 800]).forEach((x, i) => spin(x, y + 105, 103, ((i + k) % 2 ? -1 : 1) * (2.3 + rnd() * .9)))
    y += 40
  }
  const bigs = count => {
    for (let k = 0; k < count; k++, y += 420) {
      mill(500, y + 170, 170, k % 2 ? -1.9 : 1.9)
      for (const [x, d] of [[135, -1], [865, 1]]) { spin(x, y + 60, 66, d * 3); spin(x, y + 290, 66, -d * 3) }
    }
  }
  // 가운데로 모으는 비탈과 닫힌 문. 모두 모이면 열림
  const gate = () => {
    const side = 310
    const h = 190
    y += 50
    line(0, y, side, y + h); line(WIDE, y, WIDE - side, y + h)
    gates.push({ o: line(side, y + h, WIDE - side, y + h), top: y + 20, y: y + h, x1: side, x2: WIDE - side, at: -1, first: -1, full: -1 })
    y += h + 170
  }
  const acts = {
    pin: [() => pins(1100 * far), () => balls(9), () => { pins(700 * far); y += 60; balls(4); y += 30; pins(700 * far) }],
    slope: [() => slopes(4), () => roofs(2), () => { blinds(9); pins(400 * far) }],
    mill: [() => { pins(900 * far); mills(3) }, () => { bigs(2); pins(700 * far) }, () => { mills(4); pins(1200 * far) }],
  }[kind]
  acts[0](); gate(); acts[1](); gate(); acts[2]()
  return { kind, seed, n, r, all, gates, finish: y + 40, start: 250 }
}
/** 도는 막대의 지금 자리 */
function aim(o) { o.x = o.cx - o.c * o.l; o.y = o.cy - o.s * o.l; o.ex = 2 * o.c * o.l; o.ey = 2 * o.s * o.l }

/** 출발 자리. 바닥 선 위에 가지런히 */
export function slots(n, floor) {
  const r = radius(n)
  const most = Math.floor((WIDE - 40) / (r * 2 + 3))
  const per = Math.min(most, Math.max(Math.ceil(n / 3), Math.min(n, 10)))
  const gap = Math.min(110, (WIDE - 40 - r * 2) / Math.max(1, per - 1))
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / per)
    const cnt = Math.min(per, n - row * per)
    return [WIDE / 2 + ((i % per) - (cnt - 1) / 2) * gap, floor - r - HALF - row * (r * 2 + 3)]
  })
}

// 계산 -------------------------------------------------------------------
export function world(C, seed) {
  const { n, r, all, gates, finish } = C
  const rnd = seeded(seed)
  const A = () => new Float64Array(n)
  const [x, y, px, py, vx, vy, ax, ay, best] = [A(), A(), A(), A(), A(), A(), A(), A(), A()]
  const since = new Int32Array(n)   // 제자리에 머문 때
  const last = new Int32Array(n)    // 마지막으로 더 내려간 때
  slots(n, C.start).forEach(([a, b], i) => { x[i] = px[i] = a; y[i] = py[i] = b })
  const objs = all.map(o => ({ ...o }))
  const spins = objs.filter(o => o.l)
  const doors = gates.map(g => ({ ...g, o: objs[all.indexOf(g.o)] }))
  // 자리마다 가까운 것만 적어 둠
  const rows = Math.ceil((finish + 400) / CELL)
  const near = Array.from({ length: rows * COLS }, () => [])
  for (const o of objs) {
    const [x1, x2, y1, y2] = o.l ? [o.cx - o.l, o.cx + o.l, o.cy - o.l, o.cy + o.l] : [Math.min(o.x, o.x + o.ex), Math.max(o.x, o.x + o.ex), Math.min(o.y, o.y + o.ey), Math.max(o.y, o.y + o.ey)]
    const m = r + o.h + 1
    for (let j = Math.max(0, Math.floor((y1 - m) / CELL)); j <= Math.min(rows - 1, Math.floor((y2 + m) / CELL)); j++)
      for (let i = Math.max(0, Math.floor((x1 - m) / CELL)); i <= Math.min(COLS - 1, Math.floor((x2 + m) / CELL)); i++) near[j * COLS + i].push(o)
  }
  const run = [...Array(n).keys()]   // 아직 달리는 구슬. 앞선 순
  const bump = new Int32Array(n)    // 마지막으로 세게 부딪힌 때
  const S = { C, x, y, px, py, vx, vy, run, doors, spins, objs, bump, done: [], times: [], k: 0, hops: 0, step }
  const D = r * 2

  function step() {
    S.k++
    for (const o of spins) {
      const c = o.c * o.dc - o.s * o.ds
      const s = o.s * o.dc + o.c * o.ds
      const f = (3 - c * c - s * s) / 2   // 길이가 1 에서 벗어나지 않게
      o.c = c * f; o.s = s * f
      aim(o)
    }
    for (const i of S.done) { px[i] = x[i]; py[i] = y[i]; vy[i] += G * DT; x[i] += vx[i] * DT; y[i] += vy[i] * DT }
    for (const i of run) {
      px[i] = x[i]; py[i] = y[i]
      vy[i] += G * DT
      vx[i] *= .9985; vy[i] *= .9985
      const q = vx[i] * vx[i] + vy[i] * vy[i]
      if (q > FAST * FAST) { const f = FAST / Math.sqrt(q); vx[i] *= f; vy[i] *= f }
      x[i] += vx[i] * DT; y[i] += vy[i] * DT
    }
    sort()
    pairs()
    if (n > 30) pairs()
    for (const i of run) {
      const j = Math.floor(y[i] / CELL) * COLS + Math.max(0, Math.min(COLS - 1, Math.floor(x[i] / CELL)))
      const list = near[j]
      if (list) for (const o of list) if (o.on) hit(i, o)
      if (x[i] < r) { x[i] = r; if (vx[i] < 0) vx[i] *= -.4 }
      if (x[i] > WIDE - r) { x[i] = WIDE - r; if (vx[i] > 0) vx[i] *= -.4 }
    }
    guard()
    finishing()
  }
  // 거의 정렬된 채로 오므로 끼워 넣기 정렬
  function sort() {
    for (let a = 1; a < run.length; a++) {
      const i = run[a]
      let b = a - 1
      while (b >= 0 && y[run[b]] < y[i]) { run[b + 1] = run[b]; b-- }
      run[b + 1] = i
    }
  }
  function pairs() {
    for (let a = 0; a < run.length; a++) {
      const i = run[a]
      for (let b = a + 1; b < run.length; b++) {
        const j = run[b]
        const dy = y[j] - y[i]
        if (dy < -D - 4) break
        const dx = x[j] - x[i]
        const q = dx * dx + dy * dy
        if (q >= D * D) continue
        const d = Math.sqrt(q)
        const [nx, ny] = d > 1e-6 ? [dx / d, dy / d] : [i < j ? 1 : -1, 0]
        const m = (D - d) / 2
        x[i] -= nx * m; y[i] -= ny * m; x[j] += nx * m; y[j] += ny * m
        const vn = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny
        if (vn < 0) { const p = (-vn * (vn < -60 ? 1.35 : 1)) / 2; vx[i] -= nx * p; vy[i] -= ny * p; vx[j] += nx * p; vy[j] += ny * p }
      }
    }
  }
  function hit(i, o) {
    let t = ((x[i] - o.x) * o.ex + (y[i] - o.y) * o.ey) * o.inv
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const qx = o.x + o.ex * t
    const qy = o.y + o.ey * t
    const dx = x[i] - qx
    const dy = y[i] - qy
    const q = dx * dx + dy * dy
    const R = r + o.h
    if (q >= R * R) return
    const d = Math.sqrt(q)
    const nx = d > 1e-6 ? dx / d : 0
    const ny = d > 1e-6 ? dy / d : -1
    x[i] = qx + nx * R; y[i] = qy + ny * R
    const sx = o.w ? -o.w * (qy - o.cy) : 0
    const sy = o.w ? o.w * (qx - o.cx) : 0
    const vn = (vx[i] - sx) * nx + (vy[i] - sy) * ny
    if (vn >= 0) return
    const hard = vn < -60
    const p = -vn * (hard ? 1 + o.e : 1)
    vx[i] += nx * p; vy[i] += ny * p
    // 꼭대기에 똑바로 얹혀 멈추지 않게 아주 조금 비낌
    const k = (rnd() - .5) * (hard ? .3 * -vn : 6)
    vx[i] -= ny * k; vy[i] += nx * k
    if (hard) bump[i] = o.hot = S.k
  }
  function guard() {
    for (const g of doors) {
      if (g.at >= 0) continue
      let c = 0
      for (const i of run) if (y[i] > g.top) c++; else break
      if (!c) break
      if (g.first < 0) g.first = S.k
      if (g.full < 0 && c >= (n <= 12 ? n : Math.ceil(n * .85))) g.full = S.k
      if ((g.full >= 0 && S.k - g.full > 84) || S.k - g.first > 420) { g.at = S.k; g.o.on = false }
      break
    }
    if (S.k % 12) return
    for (const i of run) {
      if (doors.some(g => g.at < 0 && y[i] > g.top)) { since[i] = last[i] = S.k; continue }
      const [dx, dy] = [x[i] - ax[i], y[i] - ay[i]]
      if (dx * dx + dy * dy > r * r) { ax[i] = x[i]; ay[i] = y[i]; since[i] = S.k }
      if (y[i] > best[i] + r) { best[i] = y[i]; last[i] = S.k }
      if (S.k - since[i] < 300 + n * 3 && S.k - last[i] < 900 + n * 3) continue
      since[i] = last[i] = S.k; S.hops++
      vy[i] = -240 - rnd() * 200; vx[i] += (rnd() - .5) * 500
    }
  }
  function finishing() {
    if (!run.length || y[run[0]] < finish) return
    const now = run.filter(i => y[i] >= finish).map(i => [i, (finish - py[i]) / (y[i] - py[i] || 1)]).sort((a, b) => a[1] - b[1] || a[0] - b[0])
    for (const [i, f] of now) { S.done.push(i); S.times[i] = (S.k - 1 + Math.max(0, Math.min(1, f))) * DT; run.splice(run.indexOf(i), 1) }
  }
  return S
}

// 한 판 ------------------------------------------------------------------
const LIMIT = 60 / DT
/** 출발하기 전에 끝까지 굴려 보고 순서와 결정되는 때를 확정. 몇 판 굴려 막판까지 엎치락뒤치락한 것을 고름
 *  k 등을 뽑음. 꼴등은 끝에서 둘째가 들어오는 순간 정해짐
 *  구슬이 번호뿐이라 어떤 판을 골라도 이름마다 뽑힐 확률은 그대로 */
export function plan(map, n, k, tries = n <= 6 ? 40 : n <= 12 ? 20 : n <= 25 ? 10 : n <= 60 ? 4 : n <= 120 ? 2 : 1) {
  const C = course(map.kind, map.seed, n)
  let best
  for (let i = 0; i < tries * 4 && (!best || best.cost > 0) && (i < tries || best.cost >= 9); i++) {
    const seed = newSeed()
    const w = world(C, seed)
    let who = -1
    let turn = 0
    while (w.run.length && w.k < LIMIT) {
      w.step()
      if (w.done.length >= k || w.k % 6) continue
      const now = w.run[k - 1 - w.done.length]
      if (now !== who) { who = now; turn = w.k * DT }
    }
    const order = [...w.done, ...w.run]
    const at = j => w.times[order[j]] ?? w.k * DT
    const T = at(Math.min(k, n - 1) - 1)
    const gap = Math.min(k < n ? at(k) - at(k - 1) : 9, k > 1 ? at(k - 1) - at(k - 2) : 9)
    const late = T - turn
    const cost = (T < 18.1 || T > 42.4 ? 9 + Math.abs(T - 30) : 0) + Math.max(0, gap - .3) * 1.5 + (gap < .04 ? .3 : 0) + Math.max(0, late - 2) * .3 + (late < .15 ? .2 : 0) + Math.max(0, T - 34) * .05
    if (!best || cost < best.cost) best = { cost, seed, order, T }
  }
  return best
}

// 결승 순간의 느려짐. 정해지기 SLOW 초 전부터 5분의 1 빠르기까지 느려지고, 지나간 뒤에는 거의 멈춤
const SLOW = .62
const LONG = .78
/** 보인 시간 (초) -> 계산 시간 */
export const bend = (t, T) => (t <= T - SLOW ? t : T - SLOW + LONG * (1 - Math.exp((T - SLOW - t) / LONG)))
/** 결과로 넘어가는 보인 시간 */
export const span = T => T + 1.9
/** 지금까지 보인 시간. 2배로 보다가도 결승 순간은 제 빠르기 */
export function shown({ at, from, rate, T }, now) {
  const t = from + ((now - at) / 1000) * rate
  const a = Math.max(from, T - SLOW)
  return t > a ? a + (t - a) / rate : t
}

/** 화면에 보일 것까지 함께 도는 한 판. 등수와 카메라도 계산 간격으로 움직여 두 화면이 같음 */
export const TAIL = 24
export function show({ map, seed, names, k, T }) {
  const n = names.length
  const C = course(map.kind, map.seed, n)
  const w = world(C, seed)
  const { x, y } = w
  const { finish, r } = C
  const V = { C, w, order: [...w.run], top: w.run[k - 1], cx: WIDE / 2, cy: C.start - r, zoom: 1, at: .36, tx: new Float32Array(n * TAIL), ty: new Float32Array(n * TAIL), f: 0, to, near }
  let came = 0
  for (let i = 0; i < n; i++) for (let j = 0; j < TAIL; j++) { V.tx[i * TAIL + j] = x[i]; V.ty[i * TAIL + j] = y[i] }

  function near(j) { return w.done[j] ?? w.run[j - w.done.length] }   // j 번째로 앞선 구슬
  // 스치듯 앞서거니 뒤서거니 하는 동안에는 등수를 안 바꿈. 들어온 순서는 바로 적음
  function rank() {
    const at = new Map(w.done.map((i, j) => [i, j]))
    const ahead = (a, b) => (at.has(a) ? !at.has(b) || at.get(a) < at.get(b) : !at.has(b) && y[a] > y[b] + 26)
    for (let a = 1; a < n; a++) {
      const i = V.order[a]
      let b = a - 1
      while (b >= 0 && ahead(i, V.order[b])) { V.order[b + 1] = V.order[b]; b-- }
      V.order[b + 1] = i
    }
    V.top = V.order[k - 1]
  }
  function one() {
    w.step()
    if (w.k % 2 === 0) for (let i = 0; i < n; i++) { const j = i * TAIL + (w.k / 2) % TAIL; V.tx[j] = x[i]; V.ty[j] = y[i] }
    if (w.done.length !== came || w.k % 36 === 0) { came = w.done.length; rank() }
    // 막판에는 정해지는 둘 (들어올 구슬과 바로 뒤) 이 함께 보이는 만큼만 당김
    const end = w.k * DT > T - 1.05
    const q = Math.min(k, n - 1)
    const [a, b] = end ? [near(q - 1), near(q)] : [near(k - 1), near(k - 1)]
    const wide = Math.max(x[a], x[b]) - Math.min(x[a], x[b]) + 420
    V.cy += (Math.min(finish, y[a]) - V.cy) * .05
    V.cx += ((end ? (x[a] + x[b]) / 2 : WIDE / 2) - V.cx) * .05
    V.zoom += ((end ? Math.max(1, Math.min(1.7, WIDE / wide)) : 1) - V.zoom) * .028
    V.at += ((end ? .62 : k === 1 ? .58 : .46) - V.at) * .012   // 뽑는 구슬이 놓일 높이
  }
  /** 계산 시간 s (초) 까지. f 는 마지막 간격 안의 비율 */
  function to(s) {
    const want = Math.max(0, s) / DT
    while (w.k < want && w.k < LIMIT) one()
    V.f = w.k ? Math.max(0, Math.min(1, want - w.k + 1)) : 1
    return V
  }
  return V
}
