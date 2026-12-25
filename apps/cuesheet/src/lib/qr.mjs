// QR 부호. 바이트 모드, 오류 정정 M, 버전 1 에서 20. 바깥 서비스에 주소를 보내지 않으려고 직접 계산
// 버전마다 [블록마다 정정 바이트, 첫 묶음 블록 수, 첫 묶음 자료 바이트, 둘째 묶음 블록 수 (자료는 1 바이트 많음)]
const M = [, [10, 1, 16, 0], [16, 1, 28, 0], [26, 1, 44, 0], [18, 2, 32, 0], [24, 2, 43, 0], [16, 4, 27, 0], [18, 4, 31, 0], [22, 2, 38, 2], [22, 3, 36, 2], [26, 4, 43, 1],
  [30, 1, 50, 4], [22, 6, 36, 2], [22, 8, 37, 1], [24, 4, 40, 5], [24, 5, 41, 5], [28, 7, 45, 3], [28, 10, 46, 1], [26, 9, 43, 4], [26, 3, 44, 11], [26, 3, 41, 13]]
const ALIGN = [, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90]]

const EXP = new Uint8Array(512)
const LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x << 1 ^ (x & 128 ? 0x11d : 0) }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0)

/** 리드 솔로몬 정정 바이트 n 개 */
export function parity(data, n) {
  let gen = [1]
  for (let i = 0; i < n; i++) { const g = Array(gen.length + 1).fill(0); gen.forEach((c, k) => { g[k] ^= c; g[k + 1] ^= mul(c, EXP[i]) }); gen = g }
  const r = [...data, ...Array(n).fill(0)]
  for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) for (let k = 1; k < gen.length; k++) r[i + k] ^= mul(gen[k], f) }
  return r.slice(data.length)
}

const bch = (v, poly, bits) => { let r = v << bits; const top = 31 - Math.clz32(poly); for (let i = 31 - Math.clz32(r || 1); i >= top; i--) if (r >> i & 1) r ^= poly << i - top; return v << bits | r }
/** 형식 정보 15비트. 정정 M 은 00 */
export const formatBits = mask => bch(mask, 0x537, 10) ^ 0x5412
export const versionBits = v => bch(v, 0x1f25, 12)

export const MASKS = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2]

const room = v => M[v][1] * M[v][2] + M[v][3] * (M[v][2] + 1)

/** 글을 담은 판. 1 이 검은 칸인 줄들의 배열. 너무 길면 null */
export function qr(text) {
  const bytes = new TextEncoder().encode(text)
  let v = 1
  while (v < M.length && bytes.length + (v < 10 ? 2 : 3) > room(v)) v++
  if (v >= M.length) return null
  // 자료: 0100, 길이, 글, 끝맺음, 채움
  const bits = []
  const push = (n, w) => { for (let i = w - 1; i >= 0; i--) bits.push(n >> i & 1) }
  push(4, 4)
  push(bytes.length, v < 10 ? 8 : 16)
  for (const b of bytes) push(b, 8)
  const all = room(v)
  for (let i = 0; i < 4 && bits.length < all * 8; i++) bits.push(0)
  while (bits.length % 8) bits.push(0)
  const data = Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((a, b) => a << 1 | b, 0))
  for (let i = 0; data.length < all; i++) data.push(i % 2 ? 17 : 236)
  // 블록으로 나눠 정정 바이트를 붙이고 엇갈려 놓기
  const [ec, n1, k1, n2] = M[v]
  const blocks = []
  for (let i = 0, at = 0; i < n1 + n2; i++) { const k = k1 + (i >= n1); blocks.push(data.slice(at, at += k)) }
  const pars = blocks.map(b => parity(b, ec))
  const out = []
  for (let i = 0; i <= k1; i++) for (const b of blocks) if (i < b.length) out.push(b[i])
  for (let i = 0; i < ec; i++) for (const p of pars) out.push(p[i])

  const n = 17 + v * 4
  const g = Array.from({ length: n }, () => new Uint8Array(n))
  const fixed = Array.from({ length: n }, () => new Uint8Array(n))
  const put = (r, c, x) => { if (r >= 0 && c >= 0 && r < n && c < n) { g[r][c] = x; fixed[r][c] = 1 } }
  // 모서리 셋과 흰 둘레
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) { const d = Math.max(Math.abs(r - 3), Math.abs(c - 3)); put(r0 + r, c0 + c, d === 3 || d < 2 ? 1 : 0) }
  // 가운데 맞춤 무늬. 모서리와 겹치는 자리는 뺌
  const al = ALIGN[v]
  for (const r of al) for (const c of al) if (!((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6))) for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) put(r + y, c + x, Math.max(Math.abs(y), Math.abs(x)) === 1 ? 0 : 1)
  for (let i = 8; i < n - 8; i++) { if (!fixed[6][i]) put(6, i, 1 - i % 2); if (!fixed[i][6]) put(i, 6, 1 - i % 2) }
  const format = mask => {
    const f = formatBits(mask)
    for (let i = 0; i < 15; i++) {
      const x = f >> i & 1
      put(i < 6 ? i : i < 8 ? i + 1 : n - 15 + i, 8, x)
      put(8, i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i, x)
    }
    put(n - 8, 8, 1)
  }
  format(0)
  if (v > 6) { const b = versionBits(v); for (let i = 0; i < 18; i++) { const x = b >> i & 1; put(Math.floor(i / 3), n - 11 + i % 3, x); put(n - 11 + i % 3, Math.floor(i / 3), x) } }
  // 자료를 오른쪽 아래부터 두 칸씩 지그재그로
  let k = 0
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) {
    if (c === 6) c--
    for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const x of [c, c - 1]) if (!fixed[r][x]) { g[r][x] = k < out.length * 8 ? out[k >> 3] >> 7 - k % 8 & 1 : 0; k++ } }
  }
  // 벌점이 가장 낮은 마스크
  let best = null
  MASKS.forEach((m, i) => {
    format(i)
    const t = g.map((row, r) => row.map((x, c) => (fixed[r][c] ? x : x ^ (m(r, c) === 0 ? 1 : 0))))
    const p = penalty(t)
    if (!best || p < best.p) best = { p, t }
  })
  return best.t.map(r => [...r])
}

function penalty(g) {
  const n = g.length
  let p = 0
  let dark = 0
  for (const at of [(a, b) => g[a][b], (a, b) => g[b][a]]) for (let a = 0; a < n; a++) {
    let run = 0
    let line = ''
    for (let b = 0; b < n; b++) { const x = at(a, b); line += x; run = b && x === at(a, b - 1) ? run + 1 : 1; if (run === 5) p += 3; else if (run > 5) p++ }
    for (let i = 0; i + 11 <= n; i++) { const w = line.slice(i, i + 11); if (w === '10111010000' || w === '00001011101') p += 40 }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { dark += g[r][c]; if (r && c && g[r][c] === g[r - 1][c] && g[r][c] === g[r][c - 1] && g[r][c] === g[r - 1][c - 1]) p += 3 }
  return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10
}

/** svg path. 가로로 이어진 칸은 한 번에. 둘레 빈 칸 pad */
export function qrPath(g, pad = 4) {
  let d = ''
  g.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c]) { const s = c; while (row[c + 1]) c++; d += `M${s + pad} ${r + pad}h${c - s + 1}v1h${s - c - 1}z` } })
  return d
}
