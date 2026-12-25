// 대진표 계산. 자리 놓기, 부전승, 지금 할 경기

export const SIZES = [4, 8, 16, 32]
/** 1번과 2번 씨드가 결승에서 만나는 차례. 부전승은 앞쪽 씨드에게 */
export function seats(n) { let a = [0]; while (a.length < n) a = a.flatMap(x => [x, a.length * 2 - 1 - x]); return a }
export function place(names, size) { return seats(size).map(i => names[i] ?? null) }
/** 이 수가 다 들어가는 가장 작은 크기 */
export const fitSize = n => SIZES.find(z => z >= n) ?? SIZES.at(-1)

/** 라운드별 칸. wins[r][m] 은 0 이나 1 (위, 아래)
 *  undefined 는 아직 모르는 자리, null 은 올 사람이 없는 자리. 어느 라운드든 한쪽이 null 이면 남은 쪽이 그대로 올라감 */
export function rounds(slots, wins) {
  const out = [slots]
  for (let r = 0; out[r].length > 1; r++) out.push(Array.from({ length: out[r].length / 2 }, (_, m) => {
    const [a, b] = [out[r][m * 2], out[r][m * 2 + 1]]
    if (a === null) return b
    if (b === null) return a
    const w = wins[r]?.[m]
    return a && b && w != null ? [a, b][w] : undefined
  }))
  return out
}

const named = x => !!x?.t?.trim()
/** 지금 할 경기. 두 자리가 다 찼는데 이긴 쪽이 없는 첫 경기 { r, m } */
export function current(R) {
  for (let r = 0; r < R.length - 1; r++) for (let m = 0; m < R[r + 1].length; m++) if (R[r + 1][m] === undefined && named(R[r][m * 2]) && named(R[r][m * 2 + 1])) return { r, m }
  return null
}
