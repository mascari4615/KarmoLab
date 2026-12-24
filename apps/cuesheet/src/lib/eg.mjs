// 비워 둔 칸에 넣을 예시. 아무것도 안 쓰고 연 사람도 버튼 한 번이면 돌아가게
/** 쓴 것 (n) 이 둘이 안 되면 빈 칸을 흐리게 보이던 예시로 채움. 자리가 모자라면 둘이 되게 늘림 */
export function fill(list, eg, n = list.filter(x => x.t.trim()).length) {
  if (n > 1) return list
  const left = eg.filter(t => !list.some(x => x.t.trim() === t))
  const take = t => left.splice(Math.max(0, left.indexOf(t)), 1)[0] ?? ''
  const full = list.map((x, i) => (x.t.trim() ? x : { ...x, t: take(eg[i]) }))
  while (full.filter(x => x.t).length < 2 && left.length) full.push({ id: 'eg' + full.length, t: take() })
  return full
}
/** 칸마다 흐리게 보일 예시. 시작하면 이 글이 그대로 들어감. 이미 쓴 말과 겹치지 않고, 남은 예시가 없으면 빈 글 */
export function blanks(ts, pool) {
  const left = pool.filter(p => !ts.some(t => t.trim() === p))
  return ts.map((t, i) => (t.trim() ? '' : left.splice(Math.max(0, left.indexOf(pool[i])), 1)[0] ?? ''))
}
