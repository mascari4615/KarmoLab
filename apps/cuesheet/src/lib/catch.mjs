// 그림판 계산. 선 솎기, 짧게 싸기, 중간점 곡선. 화면 없이도 돌아감
// 선 하나 = { id, c 색 번호 (ERASE 는 지우개), w 굵기 번호, p [x, y, x, y, ...] }
// 좌표는 16:9 화면의 폭을 1000 으로 본 정수. 가운데와 높이를 맞추므로 창이 더 넓으면 양옆으로 0 과 1000 을 넘어감
export const BOARD = [1000, 562.5]
export const ERASE = 6
export const WIDTH = [4.5, 10, 26]
export const wide = l => WIDTH[l.w] * (l.c === ERASE ? 2.2 : 1)
/** 그은 선이 차지한 자리 [왼쪽, 위, 오른쪽, 아래]. 없으면 null */
export function extent(ink) {
  const b = [1e9, 1e9, -1e9, -1e9]
  for (const l of ink) if (l.c !== ERASE) for (let i = 0; i < l.p.length; i++) { b[i % 2] = Math.min(b[i % 2], l.p[i]); b[2 + (i % 2)] = Math.max(b[2 + (i % 2)], l.p[i]) }
  return b[0] > b[2] ? null : b
}
/** 판 W x H 에 놓는 자리 { k 배율, x, y }. 높이에 맞추고, 그은 선이 옆으로 잘릴 때만 줄임
 *  into 를 주면 그림을 그 칸 [왼쪽, 위, 폭, 높이] 에 꽉 차게 */
export function place(ink, W, H, into) {
  const b = extent(ink)
  const full = H / BOARD[1]
  if (b && into) {
    const k = Math.min(full * 1.3, into[2] / (b[2] - b[0] + 20), into[3] / (b[3] - b[1] + 20))
    return { k, x: into[0] + into[2] / 2 - ((b[0] + b[2]) / 2) * k, y: into[1] + into[3] / 2 - ((b[1] + b[3]) / 2) * k }
  }
  const [cx, cy] = [BOARD[0] / 2, BOARD[1] / 2]
  const need = b ? Math.min(W / 2 / Math.max(1, cx - b[0], b[2] - cx), H / 2 / Math.max(1, cy - b[1], b[3] - cy)) : full
  const k = need > full * .985 ? full : need * .97
  return { k, x: W / 2 - cx * k, y: H / 2 - cy * k }
}

/** 지나간 점을 하나씩 받아 모양에 필요한 점만 남김. 나가던 방향에서 eps 넘게 벗어날 때와 되돌아갈 때만 남기므로 곧은 선은 두 점, 굽을수록 촘촘
 *  한 번 남긴 점은 뒤에 무엇이 와도 그대로라 방송 화면이 이어서 그릴 수 있음. 마지막 점만 임시 */
export function thinner(eps = 2.2) {
  const out = []
  let win = []      // 마지막으로 남긴 점부터 지나간 점들
  let dir = null    // 남긴 점에서 나가던 방향
  let far = 0       // 그 방향으로 가장 멀리 간 거리
  const put = q => { const [x, y] = q.map(Math.round); if (out.at(-2) !== x || out.at(-1) !== y) out.push(x, y) }
  const unit = (a, b) => { const n = Math.hypot(b[0] - a[0], b[1] - a[1]); return n < 1e-6 ? null : [(b[0] - a[0]) / n, (b[1] - a[1]) / n] }
  const off = q => Math.hypot(q[0] - Math.round(q[0]), q[1] - Math.round(q[1]))
  /** 지나온 길을 most 만큼 되짚어 정수에 가장 가까운 자리. 반올림 때문에 곡선이 각지지 않게 */
  const neat = most => {
    let [best, at, e, gone] = [win.at(-1), win.length - 1, off(win.at(-1)), 0]
    for (let i = win.length - 1; i > 0 && gone < most; i--) {
      const [a, b] = [win[i], win[i - 1]]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      for (let k = .25; k <= len && gone + k < most; k += .25) {
        const p = [a[0] + ((b[0] - a[0]) * k) / len, a[1] + ((b[1] - a[1]) * k) / len]
        if (off(p) < e - .02) [best, at, e] = [p, i, off(p)]
      }
      gone += len
    }
    return [best, at]
  }
  return {
    add(x, y) {
      const q = [x, y]
      if (!win.length) { win = [q]; put(q); return }
      win.push(q)
      const o = win[0]
      const [vx, vy] = [x - o[0], y - o[1]]
      const len = Math.hypot(vx, vy)
      if (!dir) { if (len >= 5) { dir = unit(o, q); far = len } return }
      const go = vx * dir[0] + vy * dir[1]
      if (go > far) far = go
      if (Math.abs(vx * dir[1] - vy * dir[0]) <= eps && go > far - eps) return
      // 벗어남. 꺾인 자리가 있으면 그 점과 바로 뒤 점을 같이 남겨 모서리가 둥글어지지 않게
      const line = unit(o, q)
      const side = p => (line ? Math.abs((p[0] - o[0]) * line[1] - (p[1] - o[1]) * line[0]) + Math.max(0, (p[0] - o[0]) * line[0] + (p[1] - o[1]) * line[1] - len) : Math.hypot(p[0] - o[0], p[1] - o[1]))
      let top = 0
      for (let i = 1; i < win.length - 1; i++) if (side(win[i]) > side(win[top])) top = i
      const bent = top > 0 && side(win[top]) > eps * .55
      const [best, at] = bent ? [q, win.length - 1] : neat(Math.min(9, len * .4))
      if (bent) put(win[top])
      put(best)
      // 나가는 방향은 조금 앞 점에서. 바로 앞 점은 떨림이 섞임
      let back = at - 1
      while (back > (bent ? top : 0) && Math.hypot(best[0] - win[back][0], best[1] - win[back][1]) < 7) back--
      dir = unit(win[back], best)
      far = 0
      win = [best, ...win.slice(at).filter(p => p !== best)]
      if (at === win.length - 1 && best === q) win = [best]
    },
    /** 지금까지의 점. 마지막으로 지나간 자리까지 */
    get p() {
      const [x, y] = (win.at(-1) ?? []).map(Math.round)
      return win.length < 2 || (out.at(-2) === x && out.at(-1) === y) ? [...out] : [...out, x, y]
    },
  }
}

// 싸기. 앞 점과의 차이를 글자 하나로 (멀면 셋). 점 하나에 2바이트쯤
const A = [...'#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_`abcdefghijklmnopqrstuvwxyz{|}~']
const N = A.length
const AT = Object.fromEntries(A.map((c, i) => [c, i]))
const HALF = N >> 1
const put = d => (d >= -HALF && d < N - HALF ? A[d + HALF] : '!' + A[Math.floor((d + 4000) / N)] + A[(d + 4000) % N])
const packed = new WeakMap()
export function pack(l) {
  if (packed.has(l)) return packed.get(l)
  let [x, y] = [0, 0]
  let t = A[l.c * 3 + l.w]
  for (let i = 0; i < l.p.length; i += 2) { t += put(l.p[i] - x) + put(l.p[i + 1] - y); x = l.p[i]; y = l.p[i + 1] }
  packed.set(l, t)
  return t
}
const opened = new Map()
export function unpack(t) {
  if (opened.has(t)) return opened.get(t)
  let i = 1
  const read = () => { if (t[i] !== '!') return AT[t[i++]] - HALF; i += 3; return AT[t[i - 2]] * N + AT[t[i - 1]] - 4000 }
  const p = []
  let [x, y] = [0, 0]
  while (i < t.length) p.push((x += read()), (y += read()))
  const l = { c: Math.floor(AT[t[0]] / 3), w: AT[t[0]] % 3, p }
  if (opened.size > 3000) opened.clear()
  opened.set(t, l)
  return l
}
export const bytes = ink => ink.reduce((n, t) => n + t.length + 3, 0)
/** 다음 것을 보낼 때까지 쉴 시간 (ms). 그림을 통째로 보내므로 커질수록 뜸하게. 1분에 200KB 아래 */
export const pause = size => Math.max(90, (size + 300) * .33)

/** 긋는 중인 선. 손떨림을 가볍게 펴서 쥐고 있다가 알맞은 간격으로만 상태에 넘김
 *  put(선, 처음 넣는지) 상태에 넣기, size() 지금 그림의 바이트 */
export function holder({ put, size }) {
  let wet = []
  let next = 0
  const cur = () => (wet.at(-1)?.open ? wet.at(-1) : null)
  const push = (l, x, y) => { l.at = [x, y]; l.q.push(x, y); l.thin.add(x, y); l.more = true }
  return {
    get wet() { return wet },
    get open() { return !!cur() },
    down(l, x, y) { this.up(); const n = { ...l, open: true, sent: false, tip: [x, y], q: [], thin: thinner() }; wet = [...wet, n]; push(n, x, y) },
    move(x, y) {
      const l = cur()
      if (!l) return
      l.tip = [x, y]
      const d = Math.hypot(x - l.at[0], y - l.at[1])
      if (d < 1.3) return
      // 천천히 그을수록 많이 펴고, 빠를수록 손을 바로 따라감
      const k = Math.min(.92, .28 + d / 24)
      push(l, l.at[0] + (x - l.at[0]) * k, l.at[1] + (y - l.at[1]) * k)
    },
    up() { const l = cur(); if (!l) return; if (l.tip[0] !== l.at[0] || l.tip[1] !== l.at[1]) push(l, ...l.tip); l.open = false },
    /** 지금 바로 다 넣기 */
    flush() {
      for (const l of wet) if (l.more || !l.sent) { put({ id: l.id, c: l.c, w: l.w, p: l.thin.p }, !l.sent); l.sent = true; l.more = false }
      wet = wet.filter(l => l.open)
    },
    /** 넣을 때가 되었으면 넣기. 매 화면마다 부름 */
    beat(now) { if (now < next || !wet.some(l => l.more || !l.sent)) return; this.flush(); next = now + pause(size()) },
  }
}

/** 긋는 동안 보일 선. 앞뒤 몇 점을 고르게 펴고 끝은 손끝에 붙임 */
export function soft(l) {
  const { q } = l
  const n = q.length / 2
  const out = []
  for (let i = 0; i < n; i++) {
    let r = Math.min(3, i, n - 1 - i)
    while (r && Math.hypot(q[(i + r) * 2] - q[(i - r) * 2], q[(i + r) * 2 + 1] - q[(i - r) * 2 + 1]) > 16) r--
    let [x, y] = [0, 0]
    for (let k = i - r; k <= i + r; k++) { x += q[k * 2]; y += q[k * 2 + 1] }
    out.push(x / (2 * r + 1), y / (2 * r + 1))
  }
  return [...out, ...l.tip]
}

const evened = new WeakMap()
/** 솎은 점을 그리기 전에 고르게. 앞뒤 점 쪽으로 당겼다가 그만큼 되밀어 굽은 데가 줄지 않음. 모서리와 두 끝은 그대로 */
export function even(l) {
  if (evened.has(l)) return evened.get(l)
  const { p } = l
  const n = p.length
  const turn = i => { const t = Math.abs(Math.atan2(p[i + 3] - p[i + 1], p[i + 2] - p[i]) - Math.atan2(p[i + 1] - p[i - 1], p[i] - p[i - 2])); return Math.min(t, 2 * Math.PI - t) }
  const fix = Array.from({ length: n / 2 }, (_, i) => !i || i === n / 2 - 1 || turn(i * 2) > .8)
  let q = p
  for (const w of [.5, -.52, .5, -.52, .5, -.52]) q = q.map((v, i) => (fix[i >> 1] ? v : v + w * ((q[i - 2] + q[i + 2]) / 2 - v)))
  evened.set(l, q)
  return q
}

/** b 가 a 를 이어 그린 것인지. 마지막 선의 마지막 점은 임시라 달라도 됨 */
export function grows(a, b) {
  if (!a.length) return true
  if (a.length > b.length) return false
  for (let i = 0; i < a.length - 1; i++) if (a[i] !== b[i]) return false
  const t = a.at(-1)
  return b[a.length - 1].startsWith(t.slice(0, Math.max(1, t.length - 6)))
}

export const span = p => { let n = 1; for (let i = 2; i < p.length; i += 2) n += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return n }
/** 앞에서부터 길이 n 만큼만 */
export function cut(p, n) {
  const out = [p[0], p[1]]
  for (let i = 2; i < p.length; i += 2) {
    const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])
    if (d >= n) { const k = n / (d || 1); out.push(p[i - 2] + (p[i] - p[i - 2]) * k, p[i - 1] + (p[i + 1] - p[i - 1]) * k); return out }
    out.push(p[i], p[i + 1])
    n -= d
  }
  return out
}

/** 점 사이 가운데를 지나는 곡선. 남긴 점은 잡아당기는 점이 됨 */
export function trace(g, p) {
  const n = p.length
  g.beginPath()
  g.moveTo(p[0], p[1])
  for (let i = 2; i < n - 2; i += 2) g.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2)
  g.lineTo(p[n - 2] + (n < 4 ? .01 : 0), p[n - 1])
  g.stroke()
}
