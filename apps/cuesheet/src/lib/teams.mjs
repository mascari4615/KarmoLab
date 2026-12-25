// 팀 나누기. 같은 팀으로 묶기, 떨어뜨리기, 실력 맞추기
import { shuffle } from './rand.mjs'

/** ids 를 크기 목록대로. 못 지키는 조건이 있으면 ok: false 와 이유 */
export function splitTeams(ids, { teams = 2, size = 0, together = [], apart = [], score = null, tries = 300 } = {}) {
  const uniq = [...new Set(ids)]
  const n = size > 0 ? Math.floor(uniq.length / size) : Math.max(1, Math.min(teams, uniq.length || 1))
  if (size > 0 && n < 1) return { teams: [], bench: uniq, ok: false, why: '인원 부족' }
  const caps = size > 0 ? Array(n).fill(size) : Array.from({ length: n }, (_, i) => Math.floor(uniq.length / n) + (i < uniq.length % n ? 1 : 0))
  const has = new Set(uniq)
  const parent = Object.fromEntries(uniq.map(i => [i, i]))
  const root = i => (parent[i] === i ? i : (parent[i] = root(parent[i])))
  for (const g of together) {
    const m = g.filter(i => has.has(i))
    for (const x of m.slice(1)) parent[root(x)] = root(m[0])
  }
  const units = Object.values(Object.groupBy(uniq, root))
  const no = new Map(uniq.map(i => [i, new Set()]))
  for (const [a, b] of apart) if (has.has(a) && has.has(b)) (no.get(a).add(b), no.get(b).add(a))
  if (units.some(u => u.some(a => u.some(b => no.get(a).has(b))))) return { teams: [], bench: uniq, ok: false, why: '묶기와 떨어뜨리기가 서로 어긋남' }
  if (units.some(u => u.length > Math.max(...caps))) return { teams: [], bench: uniq, ok: false, why: '묶은 사람이 한 팀보다 많음' }
  const val = score ? u => u.reduce((a, i) => a + (score(i) || 0), 0) : () => 0
  let best = null
  for (let t = 0; t < tries; t++) {
    const order = shuffle(units).sort((a, b) => b.length - a.length || (score ? val(b) - val(a) : 0))
    const out = caps.map(() => [])
    const sum = caps.map(() => 0)
    const bench = []
    let ok = true
    for (const u of order) {
      const can = shuffle(out.map((_, i) => i)).filter(i => out[i].length + u.length <= caps[i] && !u.some(a => out[i].some(b => no.get(a).has(b))))
      if (!can.length) {
        if (size > 0 && u.length === 1) { bench.push(...u); continue }
        ok = false
        break
      }
      const i = score ? can.reduce((a, b) => (sum[b] / (caps[b] || 1) < sum[a] / (caps[a] || 1) ? b : a)) : can.reduce((a, b) => (out[b].length / caps[b] < out[a].length / caps[a] ? b : a))
      out[i].push(...u)
      sum[i] += val(u)
    }
    if (!ok || (size > 0 && out.some((o, i) => o.length < caps[i]))) continue
    const avg = out.map((o, i) => sum[i] / (o.length || 1))
    const gap = score ? Math.max(...avg) - Math.min(...avg) : 0
    if (!best || gap < best.gap) best = { teams: out.map(o => shuffle(o)), bench, gap }
    if (!score || gap === 0) break
  }
  return best ? { teams: best.teams, bench: best.bench, gap: best.gap, ok: true, why: '' } : { teams: [], bench: uniq, ok: false, why: '조건을 모두 지키는 조합이 없음' }
}
