// 빈 칸 채우기. 룰렛, 구슬 레이스, 채팅 레이스가 같이 씀
/** 쓴 것 (n) 이 둘이 안 되면 빈 칸을 흐리게 보이던 예시로 채움. 자리가 모자라면 둘이 되게 늘림 */
export function fill(list, eg, n = list.filter(x => x.t.trim()).length) {
  if (n > 1) return list
  const left = eg.filter(t => !list.some(x => x.t.trim() === t))
  const take = t => left.splice(Math.max(0, left.indexOf(t)), 1)[0] ?? ''
  const full = list.map((x, i) => (x.t.trim() ? x : { ...x, t: take(eg[i]) }))
  while (full.filter(x => x.t).length < 2 && left.length) full.push({ id: 'eg' + full.length, t: take() })
  return full
}
