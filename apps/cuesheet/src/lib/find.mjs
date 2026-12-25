// 도구 찾기. 띄어 쓴 말마다 이름과 다른 이름에서 찾고 많이 맞은 것부터
const flat = t => t.replace(/\s/g, '').toLowerCase()
/** "룰렛 돌리기" 나 "사다리게임" 처럼 더 붙여 친 말도 맞는 부분으로 찾음 */
export function find(list, q) {
  const all = flat(q)
  if (!all) return list
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean)
  const score = x => {
    const name = flat(x.name)
    const words = [...x.name.split(/\s+/), ...(x.alias ?? '').split(/\s+/)].map(flat).filter(Boolean)
    if (name === all) return 100
    if (name.startsWith(all)) return 90
    if (name.includes(all)) return 80
    if (words.some(w => w.startsWith(all))) return 70
    if ((name + flat(x.alias ?? '')).includes(all)) return 60
    const hits = ws.map(w => (name.includes(w) ? 3 : words.some(k => k.includes(w)) ? 2 : words.some(k => k.length > 1 && w.includes(k)) ? 1 : 0))
    const n = hits.filter(Boolean).length
    return n ? (n === ws.length ? 40 : 0) + hits.reduce((a, b) => a + b, 0) * 3 / ws.length : 0
  }
  const got = list.map(x => [score(x), x]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0])
  // 다 맞은 것이 있으면 일부만 맞은 것은 뺌
  return got.filter(([n]) => n >= 40 || got[0][0] < 40).map(([, x]) => x)
}
