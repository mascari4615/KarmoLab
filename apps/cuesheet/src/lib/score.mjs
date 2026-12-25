// 사람별 점수. { 사람: { t: 이름, n: 점수 } }
export const addScore = (sc, m, n = 1) => ({ ...sc, [m.id]: { t: m.name, n: (sc[m.id]?.n ?? 0) + n } })
/** 높은 순. 같은 점수는 같은 등수, 먼저 낸 사람이 위 */
export function ranking(sc, max = 10) {
  const all = Object.entries(sc).map(([id, x]) => ({ id, t: x.t, n: x.n })).sort((a, b) => b.n - a.n)
  let at = 0
  return all.map((x, i) => { if (!i || all[i - 1].n !== x.n) at = i + 1; return { ...x, at } }).slice(0, max)
}
