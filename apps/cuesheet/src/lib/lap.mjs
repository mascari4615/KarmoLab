// 둘레를 도는 말판. 화면과 무관한 계산만
/** 칸 수마다 가로 x 세로. 둘레가 꼭 그 수가 됨 */
export const SIZES = { 16: [6, 4], 22: [8, 5], 28: [10, 6] }
/** i 번째 칸의 [열, 줄]. 왼쪽 위에서 시계 방향 */
export function cell(i, n) {
  const [c, r] = SIZES[n]
  if (i < c) return [i, 0]
  if (i < c + r - 1) return [c - 1, i - c + 1]
  if (i < 2 * c + r - 2) return [2 * c + r - 3 - i, r - 1]
  return [0, n - i]
}
/** 칸에 적힌 이동. "3칸 뒤로" 는 -3, "2칸 앞으로" 는 2, "출발로" 는 'home', 없으면 0 */
export function hop(text) {
  const t = String(text ?? '').replace(/\s+/g, '')
  const m = /(\d+)칸(앞|뒤|더|전진|후퇴)/.exec(t) ?? /(앞|뒤)으?로(\d+)칸/.exec(t)
  if (m) { const [n, w] = /\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]]; return /뒤|후퇴/.test(w) ? -n : n }
  return /^(출발|처음|시작)(칸|점)?으?로/.test(t) ? 'home' : 0
}
/** at 에서 step 칸 간 뒤의 자리와 출발을 지난 수. 뒤로 가서 출발을 넘으면 세지 않음 */
export function land(at, step, n) {
  const to = at + step
  return { at: ((to % n) + n) % n, laps: step > 0 ? Math.floor(to / n) : 0 }
}
