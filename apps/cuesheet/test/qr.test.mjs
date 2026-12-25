// QR: 규격의 형식 정보, 따로 짠 해독기로 다시 읽기, 도구의 줄 고르기
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { qr, qrPath, formatBits, versionBits } from '../src/lib/qr.mjs'
import { full, short } from '../src/tools/qr.mjs'

// 규격 문서 표에 실린 값. 정정 M 의 마스크 0 에서 7, 버전 7 에서 10
const FORMAT = ['101010000010010', '101000100100101', '101111001111100', '101101101001011', '100010111111001', '100000011001110', '100111110010111', '100101010100000']
const VERSION = { 7: '000111110010010100', 8: '001000010110111100', 9: '001001101010011001', 10: '001010010011010011' }
// 버전마다 자료 바이트 (정정 M) 와 [블록 수, 블록마다 정정 바이트]
const DATA = [0, 16, 28, 44, 64, 86, 108, 124, 154, 182, 216, 254, 290, 334, 365, 415, 453, 507, 563, 627, 669]
const BLOCK = [0, [1, 10], [1, 16], [1, 26], [2, 18], [2, 24], [4, 16], [4, 18], [4, 22], [5, 22], [5, 26], [5, 30], [8, 22], [9, 22], [9, 24], [10, 24], [10, 28], [11, 28], [13, 26], [14, 26], [16, 26]]

/** 갈루아체 곱. 표 없이 비트마다 */
function times(a, b) { let r = 0; for (; b; b >>= 1) { if (b & 1) r ^= a; a = a & 128 ? (a << 1) ^ 0x11d : a << 1 } return r }
const MASK = [(i, j) => (i + j) % 2 === 0, i => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0, (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0, (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0, (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2 === 0]
/** 맞춤 무늬의 가운데 줄 번호. 규격 부록의 간격 계산 */
function centers(v) {
  if (v === 1) return []
  const n = Math.floor(v / 7) + 2
  const step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2
  return [6, ...Array.from({ length: n - 1 }, (_, i) => v * 4 + 10 - (n - 2 - i) * step)]
}
/** 자료가 놓이지 않는 자리 */
function reserved(v) {
  const n = v * 4 + 17
  const c = centers(v)
  const near = (r, k) => c.some(y => Math.abs(r - y) < 3 && c.some(x => Math.abs(k - x) < 3 && !((y === 6 && (x === 6 || x === n - 7)) || (y === n - 7 && x === 6))))
  return (r, k) => r === 6 || k === 6 || (r < 9 && (k < 9 || k > n - 9)) || (r > n - 9 && k < 9) || near(r, k) || (v > 6 && ((r < 6 && k > n - 12) || (k < 6 && r > n - 12)))
}
/** 판을 읽어 글로. 무늬, 형식 정보 두 벌, 정정 바이트가 하나라도 어긋나면 던짐 */
function read(g) {
  const n = g.length
  const v = (n - 17) / 4
  const at = (r, c) => g[r][c]
  // 찾기 무늬 셋과 흰 둘레
  for (const [y, x] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let r = -4; r < 5; r++) for (let c = -4; c < 5; c++) {
    if (y + r < 0 || x + c < 0 || y + r >= n || x + c >= n) continue
    const d = Math.max(Math.abs(r), Math.abs(c))
    assert.equal(at(y + r, x + c), d === 4 || d === 2 ? 0 : 1, `찾기 무늬 ${y + r},${x + c}`)
  }
  for (let i = 8; i < n - 8; i++) { assert.equal(at(6, i), (i + 1) % 2); assert.equal(at(i, 6), (i + 1) % 2) }
  assert.equal(at(n - 8, 8), 1, '늘 검은 칸')
  // 형식 정보. 높은 자리부터 두 벌
  const one = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]].map(([r, c]) => at(r, c)).join('')
  const two = [...Array.from({ length: 7 }, (_, i) => at(n - 1 - i, 8)), ...Array.from({ length: 8 }, (_, i) => at(8, n - 8 + i))].join('')
  assert.equal(one, two, '형식 정보 두 벌')
  const mask = FORMAT.indexOf(one)
  assert.ok(mask >= 0, '정정 M 의 형식 정보')
  if (v > 6) {
    const a = Array.from({ length: 18 }, (_, i) => at(5 - Math.floor(i / 3), n - 9 - (i % 3))).join('')
    const b = Array.from({ length: 18 }, (_, i) => at(n - 9 - (i % 3), 5 - Math.floor(i / 3))).join('')
    assert.equal(a, b)
    assert.equal(parseInt(a.slice(0, 6), 2), v)
    if (VERSION[v]) assert.equal(a, VERSION[v])
  }
  // 지그재그로 읽어 바이트로
  const held = reserved(v)
  const bits = []
  let up = true
  for (let c = n - 1; c > 0; c -= 2) {
    if (c === 6) c = 5
    for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const x of [c, c - 1]) if (!held(r, x)) bits.push(at(r, x) ^ (MASK[mask](r, x) ? 1 : 0)) }
    up = !up
  }
  const [blocks, ec] = BLOCK[v]
  const size = DATA[v] + blocks * ec
  assert.equal(bits.length >> 3, size, '들어가는 바이트 수')
  const all = Array.from({ length: size }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2))
  // 엇갈려 놓인 것을 블록으로. 뒤쪽 블록이 자료 하나 더 많음
  const small = Math.floor(DATA[v] / blocks)
  const long = DATA[v] % blocks
  const lens = Array.from({ length: blocks }, (_, i) => small + (i >= blocks - long ? 1 : 0))
  const out = lens.map(() => [])
  let p = 0
  for (let i = 0; i <= small; i++) lens.forEach((k, b) => { if (i < k) out[b].push(all[p++]) })
  for (let i = 0; i < ec; i++) for (const b of out) b.push(all[p++])
  // 정정 바이트까지 넣은 식은 2 의 거듭제곱마다 0
  for (const b of out) for (let i = 0, x = 1; i < ec; i++, x = times(x, 2)) assert.equal(b.reduce((s, y) => times(s, x) ^ y, 0), 0, '정정 바이트')
  const text = out.flatMap((b, i) => b.slice(0, lens[i])).map(x => x.toString(2).padStart(8, '0')).join('')
  assert.equal(text.slice(0, 4), '0100', '바이트 모드')
  const w = v < 10 ? 8 : 16
  const len = parseInt(text.slice(4, 4 + w), 2)
  const bytes = Array.from({ length: len }, (_, i) => parseInt(text.slice(4 + w + i * 8, 12 + w + i * 8), 2))
  // 남은 자리는 236 과 17 을 번갈아
  const from = Math.ceil((4 + w + len * 8 + 4) / 8)
  for (let i = from; i < DATA[v]; i++) assert.equal(parseInt(text.slice(i * 8, i * 8 + 8), 2), (i - from) % 2 ? 17 : 236, '채움')
  return { v, mask, text: new TextDecoder().decode(new Uint8Array(bytes)) }
}

/** 규격의 벌점. 낮을수록 읽기 쉬움 */
function ugly(g) {
  const n = g.length
  const cols = g[0].map((_, c) => g.map(r => r[c]))
  let p = 0
  for (const line of [...g, ...cols]) {
    const s = line.join('')
    for (const m of s.matchAll(/0{5,}|1{5,}/g)) p += m[0].length - 2
    for (const pat of ['10111010000', '00001011101']) for (let i = s.indexOf(pat); i >= 0; i = s.indexOf(pat, i + 1)) p += 40
  }
  for (let r = 1; r < n; r++) for (let c = 1; c < n; c++) if (new Set([g[r][c], g[r - 1][c], g[r][c - 1], g[r - 1][c - 1]]).size === 1) p += 3
  const dark = (g.flat().reduce((a, b) => a + b, 0) * 100) / (n * n)
  return p + Math.floor(Math.abs(dark - 50) / 5) * 10
}

test('형식 정보와 버전 정보가 규격의 표와 같음', () => {
  FORMAT.forEach((b, i) => assert.equal(formatBits(i).toString(2).padStart(15, '0'), b))
  for (const [v, b] of Object.entries(VERSION)) assert.equal(versionBits(+v).toString(2).padStart(18, '0'), b)
})
test('따로 짠 해독기로 다시 읽으면 같은 글. 버전 1 에서 20 까지', () => {
  const seen = new Set()
  const masks = new Set()
  for (let n = 1; n <= 666; n += n < 60 ? 1 : 7) {
    const t = Array.from({ length: n }, (_, i) => 'https://example.com/abcdefghijklmnop?q=0123456789&_-'[(i * 7 + n) % 53]).join('')
    const r = read(qr(t))
    assert.equal(r.text, t)
    seen.add(r.v); masks.add(r.mask)
  }
  assert.deepEqual([...seen], Array.from({ length: 20 }, (_, i) => i + 1))
  assert.ok(masks.size > 4)
})
test('칸이 꽉 차는 길이와 하나 넘는 길이', () => {
  for (let v = 1; v < 21; v++) {
    const most = DATA[v] - (v < 10 ? 2 : 3)
    assert.equal(read(qr('a'.repeat(most))).v, v)
    if (v < 20) assert.equal(read(qr('a'.repeat(most + 1))).v, v + 1)
  }
  assert.equal(qr('a'.repeat(667)), null)
})
test('한글, 기호, 두 바이트 글자도 그대로', () => {
  for (const t of ['오늘 밤 8시 노래방', 'https://예시.한국/가나다?ㄱ=ㄴ', '\u{1F33F} 숲', 'WIFI:T:WPA;S:방송실;P:pass;;', 'a']) assert.equal(read(qr(t)).text, t)
})
test('마스크는 벌점이 가장 낮은 것', () => {
  for (const t of ['a', 'https://example.com/song', 'https://example.com/' + 'x'.repeat(120), '0'.repeat(200)]) {
    const g = qr(t)
    const { v, mask } = read(g)
    const held = reserved(v)
    const n = g.length
    const all = MASK.map((f, k) => {
      const h = g.map((row, r) => row.map((x, c) => (held(r, c) ? x : x ^ (MASK[mask](r, c) ? 1 : 0) ^ (f(r, c) ? 1 : 0))))
      const b = [...FORMAT[k]].map(Number)
      ;[[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]].forEach(([r, c], i) => { h[r][c] = b[i] })
      for (let i = 0; i < 7; i++) h[n - 1 - i][8] = b[i]
      for (let i = 0; i < 8; i++) h[8][n - 8 + i] = b[7 + i]
      return ugly(h)
    })
    assert.deepEqual(read(g).text, t)
    assert.equal(all[mask], Math.min(...all), t.slice(0, 20) + ' ' + all.join())
  }
})
test('그림: 둘레 네 칸이 비고 검은 칸 수가 같음', () => {
  const g = qr('https://example.com')
  let n = 0
  for (const [, x, y, w] of qrPath(g).matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    assert.ok(+x >= 4 && +y >= 4 && +x + +w <= g.length + 4 && +y < g.length + 4)
    n += +w
  }
  assert.equal(n, g.flat().reduce((a, b) => a + b, 0))
})

test('주소: 앞을 채우고, 글과 다른 앱 주소는 그대로', () => {
  assert.equal(full(' talk.example.com/abc '), 'https://talk.example.com/abc')
  assert.equal(full('mailto:a@example.com'), 'mailto:a@example.com')
  assert.equal(full('안녕'), '안녕')
  assert.equal(short('https://www.example.com/'), 'example.com')
})
test('첫 화면: 주소부터 붙여넣고, 하나뿐이면 링크 더하기, 둘부터 다음', async () => {
  const r = await open('qr')
  assert.equal(r.bar().main.label, '주소 붙여넣기')
  r.act.put({ t: '카페', u: 'example.com/cafe' })
  assert.equal(r.press(), '링크 더하기')
  // 새 링크를 쓰는 동안 방송에는 앞의 링크가 남음
  assert.deepEqual([r.view.now.u, r.view.air.t], ['', '카페'])
  assert.equal(r.bar().main.label, '주소 붙여넣기')
  // 빈 링크를 또 더해도 하나
  r.act.add(); assert.equal(r.s.list.length, 2)
  // 안 쓰고 되돌아가기
  r.bar().left[0].on(); assert.equal(r.view.now.t, '카페')
  assert.equal(r.press(), '링크 더하기')
  r.act.put({ t: '노래', u: 'example.com/song' })
  assert.equal(r.view.air, null)
  assert.equal(r.press(), '다음'); assert.equal(r.view.now.t, '카페')
  assert.equal(r.press(), '다음'); assert.equal(r.view.now.t, '노래')
  r.act.add(); assert.equal(r.view.now.t, '')
  r.act.step(1); assert.equal(r.view.now.t, '카페')
})
test('주소 붙여넣기: 복사해 둔 것이 주소일 때만 넣음', async () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const copied = t => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { readText: async () => t } } })
  try {
    const r = await open('qr')
    copied('오늘 할 일 적은 글'); await r.act.paste(); assert.equal(r.view.now.u, '')
    copied(' talk.example.com/yon '); await r.act.paste(); assert.equal(r.view.now.u, 'talk.example.com/yon')
    copied('example.com/b'); await r.act.paste(); assert.equal(r.view.now.u, 'talk.example.com/yon')
  } finally { Object.defineProperty(globalThis, 'navigator', had) }
})
test('지운 뒤에도 남은 것을 띄우고, 다 지우면 새로 하나', async () => {
  const r = await open('qr')
  r.act.put({ t: '카페', u: 'example.com/cafe' }); r.act.add(); r.act.put({ t: '노래', u: 'example.com/song' })
  r.act.set({ list: r.s.list.filter(x => x.t !== '노래') })
  assert.equal(r.view.now.t, '카페')
  r.act.set({ list: [] })
  assert.equal(r.view.now, null)
  assert.equal(r.press(), '주소 붙여넣기')
  assert.ok(r.view.now)
  // 버튼 대신 무대에 바로 써도 들어감
  r.act.set({ list: [] }); r.act.put({ t: '채' }); r.act.put({ t: '채팅방' })
  assert.deepEqual([r.view.now.t, r.s.list.length], ['채팅방', 1])
})
