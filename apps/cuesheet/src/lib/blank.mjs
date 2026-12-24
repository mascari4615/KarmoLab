// 비워 둔 보기에 넣을 예시
/** 칸마다 흐리게 보일 예시. 시작하면 이 글이 그대로 들어감. 이미 쓴 말과 겹치지 않고, 남은 예시가 없으면 빈 글 */
export function blanks(ts, pool) {
  const left = pool.filter(p => !ts.some(t => t.trim() === p))
  return ts.map((t, i) => (t.trim() ? '' : left.splice(Math.max(0, left.indexOf(pool[i])), 1)[0] ?? ''))
}
