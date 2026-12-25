// 리그전의 차례와 순위

/** 모두 한 번씩 붙는 차례. 첫 자리를 두고 나머지를 돌림. 홀수면 라운드마다 한 팀이 쉼
 *  돌려주는 것 [{ r 라운드, a, b }]. twice 면 뒤쪽 절반은 자리를 바꿔 한 번 더 */
export function fixtures(ids, twice = false) {
  const ring = ids.length % 2 ? [...ids, null] : [...ids]
  const n = ring.length
  const out = []
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const [x, y] = [ring[i], ring[n - 1 - i]]
      // 첫 자리 팀이 늘 왼쪽에 서지 않게 라운드마다 뒤집음
      if (x != null && y != null) out.push(i === 0 && r % 2 ? { r, a: y, b: x } : { r, a: x, b: y })
    }
    ring.splice(1, 0, ring.pop())
  }
  return twice ? [...out, ...out.map(g => ({ r: g.r + n - 1, a: g.b, b: g.a }))] : out
}

const tally = (ids, games) => {
  const m = new Map(ids.map(id => [id, { id, w: 0, d: 0, l: 0, f: 0, g: 0 }]))
  for (const { a, b, x, y } of games) {
    const [p, q] = [m.get(a), m.get(b)]
    if (!p || !q) continue
    p.f += x; p.g += y; q.f += y; q.g += x
    if (x === y) { p.d++; q.d++ } else if (x > y) { p.w++; q.l++ } else { q.w++; p.l++ }
  }
  return [...m.values()].map(t => ({ ...t, diff: t.f - t.g, pts: t.w * 3 + t.d }))
}
/** 순위. 승점, 득실, 다득점, 승자승 차례. 다 같으면 같은 순위. 끝난 경기만 셈 */
export function standings(ids, games) {
  const done = games.filter(g => g.over)
  const all = tally(ids, done)
  const key = t => [t.pts, t.diff, t.f].join()
  const head = new Map()
  for (const t of all) {
    const tied = all.filter(x => key(x) === key(t)).map(x => x.id)
    // 같은 팀들끼리 한 경기만 따로 셈
    head.set(t.id, tied.length > 1 ? tally(tied, done.filter(g => tied.includes(g.a) && tied.includes(g.b))).find(x => x.id === t.id).pts : 0)
  }
  const order = [...all].sort((a, b) => b.pts - a.pts || b.diff - a.diff || b.f - a.f || head.get(b.id) - head.get(a.id))
  let at = 0
  return order.map((t, i) => {
    const p = order[i - 1]
    // 아직 한 경기도 안 끝났으면 적은 차례대로
    if (!p || !done.length || key(p) !== key(t) || head.get(p.id) !== head.get(t.id)) at = i + 1
    return { ...t, at }
  })
}
