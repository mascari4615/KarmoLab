// 사목 규칙. 판은 글자 42개 (위에서 아래, 왼쪽에서 오른쪽). '.' 빈 칸, '0' 진행자, '1' 채팅
export const COLS = 7
export const ROWS = 6
export const empty = '.'.repeat(COLS * ROWS)
/** 그 줄에 떨어질 칸. 꽉 찼으면 -1 */
export const slot = (b, c) => { for (let r = ROWS - 1; r >= 0; r--) if (b[r * COLS + c] === '.') return r * COLS + c; return -1 }
export const put = (b, i, me) => b.slice(0, i) + me + b.slice(i + 1)
const DIR = [[0, 1], [1, 0], [1, 1], [1, -1]]
/** 넷이 이어진 칸들. 없으면 빈 배열 */
export function line(b) {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const me = b[r * COLS + c]
    if (me !== '.') for (const [y, x] of DIR) {
      const l = [0, 1, 2, 3].map(k => [r + y * k, c + x * k])
      if (l.every(([p, q]) => p < ROWS && q >= 0 && q < COLS && b[p * COLS + q] === me)) return l.map(([p, q]) => p * COLS + q)
    }
  }
  return []
}
