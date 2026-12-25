// 티어표 계산. 줄에 넣기, 채팅에서 줄 읽기, 표가 모인 자리, 카드가 놓일 자리
import { norm } from './tally.mjs'

export const NAMES = [...'SABCDEFG']
/** 자판을 한글로 둔 채 친 글자 */
const HAN = { 'ㄴ': 'S', 'ㅁ': 'A', 'ㅠ': 'B', 'ㅊ': 'C', 'ㅇ': 'D', 'ㄷ': 'E', 'ㄹ': 'F', 'ㅎ': 'G' }
const key = t => norm(t).replace(/[Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).toUpperCase().replace(/[\s.,!?~'"]+/g, '')

/** 줄을 늘릴 때의 이름. 아직 안 쓴 글자 가운데 첫째 */
export const nextName = rows => NAMES.find(k => !rows.some(r => key(r.t) === k)) ?? ''
/** 줄 수 맞추기. 없어진 줄의 카드는 어느 줄에도 없으므로 바닥으로 돌아감 */
export function resize(rows, n, make) {
  const out = rows.slice(0, n)
  while (out.length < n) out.push(make(nextName(out)))
  return out
}
export const rowOf = (rows, id) => rows.findIndex(r => r.ids.includes(id))
/** 아직 안 놓은 카드. 차례는 카드 목록 그대로 */
export function poolOf(cards, rows) {
  const used = new Set(rows.flatMap(r => r.ids))
  return cards.filter(c => !used.has(c.id))
}
/** 카드를 to 줄의 at 번째로. to 가 -1 이면 바닥으로 */
export const put = (rows, id, to, at = Infinity) => rows.map((r, k) => {
  if (k !== to && !r.ids.includes(id)) return r
  const ids = r.ids.filter(x => x !== id)
  if (k === to) ids.splice(Math.max(0, Math.min(at, ids.length)), 0, id)
  return { ...r, ids }
})

/** 채팅 한 줄이 가리키는 줄 (0부터). 아니면 -1. "S", "s티어", "SSS", "S급", "!a", "2", 줄 이름 그대로, 한글 자판으로 친 ㄴ */
export function readRow(text, rows) {
  const names = rows.map(r => key(r.t))
  const t = key(text).replace(/^!/, '')
  if (!t) return -1
  const hit = names.indexOf(t)
  if (hit >= 0) return hit
  const cut = t.replace(/(티어|등급|급|줄|요|임)$/, '')
  // SSS, ㄴㄴ 처럼 같은 글자를 거듭 친 것
  const one = /^(.)\1*$/u.test(cut) ? [...cut][0] : cut
  for (const k of [cut, one, HAN[one]]) { const i = k ? names.indexOf(k) : -1; if (i >= 0) return i }
  return /^\d$/.test(cut) && +cut >= 1 && +cut <= rows.length ? +cut - 1 : -1
}
/** 누른 자판이 가리키는 줄. 한글 자판에서도 되게 글자가 아니라 자리 (code) 로 */
export function rowKey(code, rows) {
  const names = rows.map(r => key(r.t))
  const [, c] = /^(?:Key|Digit|Numpad)([A-Z0-9])$/.exec(code) ?? []
  if (!c) return -1
  const i = names.indexOf(c)
  if (i >= 0) return i
  if (/\d/.test(c)) return +c >= 1 && +c <= rows.length ? +c - 1 : -1
  return names.findIndex(n => n.startsWith(c))
}

/** 표의 평균이 떨어지는 줄. 두 줄의 한가운데면 표가 많은 쪽, 그것도 같으면 윗줄. 표가 없으면 null */
export function landing(counts) {
  const n = counts.reduce((a, b) => a + b, 0)
  if (!n) return null
  const avg = counts.reduce((a, c, i) => a + c * i, 0) / n
  const [lo, hi] = [Math.floor(avg), Math.ceil(avg)]
  const k = avg - lo
  return { avg, row: k < .5 ? lo : k > .5 ? hi : counts[hi] > counts[lo] ? hi : lo }
}

/** 줄마다 카드를 왼쪽부터 놓고 넘치면 아래로. W x H 에 다 들어가는 가장 큰 칸을 찾음
 *  rows 줄마다의 카드, wide(card, s) 칸 크기가 s 일 때의 폭
 *  돌려주는 것: s 칸 크기, h 한 줄 높이 (s 이상), rows [{ y, h }], at 카드 id -> { x, y, w, row } */
export function layout(rows, W, H, wide) {
  const lines = s => rows.map(list => {
    let [n, x] = [1, 0]
    for (const c of list) { const w = Math.min(W, wide(c, s)); if (x && x + w > W + .5) { n++; x = 0 } x += w }
    return n
  })
  const sum = a => a.reduce((p, q) => p + q, 0)
  const most = rows.length + sum(rows.map(r => r.length))
  let found
  for (let L = rows.length; L <= most && !found; L++) for (let s = H / L; s >= (H / L) * .74; s *= .98) if (sum(lines(s)) <= L) { found = s; break }
  const s = found ?? H / most
  const each = lines(s)
  const h = H / sum(each)
  const at = new Map()
  let y = 0
  const out = rows.map((list, r) => {
    let [x, k] = [0, 0]
    for (const c of list) { const w = Math.min(W, wide(c, s)); if (x && x + w > W + .5) { k++; x = 0 } at.set(c.id, { x, y: y + k * h, w, row: r }); x += w }
    const one = { y, h: each[r] * h }
    y += one.h
    return one
  })
  return { s, h, rows: out, at }
}
/** 표 안의 점 (x, y) 에 놓으면 들어갈 자리. 표 아래면 row 가 -1 */
export function spot(geo, x, y) {
  const last = geo.rows.at(-1)
  if (y > last.y + last.h) return { row: -1, at: 0 }
  const row = Math.max(0, geo.rows.findLastIndex(r => y >= r.y))
  const line = Math.max(0, Math.floor((y - geo.rows[row].y) / geo.h))
  let at = 0
  for (const c of geo.at.values()) {
    if (c.row !== row) continue
    const k = Math.round((c.y - geo.rows[row].y) / geo.h)
    if (k < line || (k === line && c.x + c.w / 2 < x)) at++
  }
  return { row, at }
}
