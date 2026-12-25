// 장부 한 줄 읽기와 묶기
import { norm } from './tally.mjs'

/** 적을 것이 없는 결과 */
export const blank = t => /^(꽝|다음\s?기회에?|한\s?번\s?더|한\s?판\s?더|통과|-*)$/.test(norm(t))
const one = (who, t, n) => ({ who, t, n: Math.max(1, Math.min(999, n || 1)) })
/** "새벽고래 | 노래 1곡 x2, 방셀" 이나 표에서 복사한 줄을 [{ who, t, n }] 으로. 꽝은 뺌 */
export function readOwe(text) {
  const out = []
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const [who, ...rest] = line.split(/\t|\s*\|\s*|\s*[:：]\s+/).map(norm).filter(Boolean)
    if (!rest.length) continue
    if (rest.length === 2 && /^\d+$/.test(rest[1])) { if (!blank(rest[0])) out.push(one(who, rest[0], +rest[1])); continue }
    for (const x of rest.join(',').split(',').map(norm)) {
      const m = /^(.+?)(?:\s*[x×*]\s*(\d+)|\s+(\d+)\s*개?)$/i.exec(x)
      const t = m ? m[1] : x
      if (!blank(t)) out.push(one(who, t, m && +(m[2] ?? m[3])))
    }
  }
  return out
}
/** 사람별 (who) 이나 종류별 (t) 로 묶음. 먼저 적힌 것부터 */
export function groupOwe(list, by) {
  const g = new Map()
  for (const x of list) {
    const k = x[by] || '이름 없음'
    const o = g.get(k) ?? { id: k, t: k, n: 0, in: [] }
    o.n += x.n
    o.in.push(x)
    g.set(k, o)
  }
  return [...g.values()]
}
/** 같은 사람의 같은 것은 수만 늘림 */
export function addOwe(list, rows, make) {
  const out = [...list]
  for (const r of rows) {
    const i = out.findIndex(x => x.who === r.who && x.t === r.t)
    if (i < 0) out.push(make(r))
    else out[i] = { ...out[i], n: out[i].n + r.n, at: make(r).at ?? out[i].at }
  }
  return out
}
