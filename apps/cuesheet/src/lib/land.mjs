// 땅따먹기 판. 글자 하나가 한 칸. '.' 빈 땅, '0' 과 '1' 두 편
export const W = 16
export const H = 8
export function fresh() { const a = Array(W * H).fill('.'); a[W * (H / 2 - 1)] = '0'; a[W * (H / 2 + 1) - 1] = '1'; return a.join('') }
const near = i => { const x = i % W; return [x > 0 && i - 1, x < W - 1 && i + 1, i - W, i + W].filter(j => j !== false && j >= 0 && j < W * H) }
/** side 가 한 칸 넓힘. 제 땅에 붙은 빈 땅부터, 없으면 상대 땅. 앞으로 나갈 칸이 없으면 그대로 */
export function take(land, side, rnd = Math.random) {
  const me = String(side)
  let free = []; let foe = []
  for (let i = 0; i < land.length; i++) if (land[i] !== me && near(i).some(j => land[j] === me)) (land[i] === '.' ? free : foe).push(i)
  // 땅을 다 잃은 편은 제 끝에서 다시 시작
  if (!free.length && !foe.length && !land.includes(me)) foe = Array.from({ length: H }, (_, y) => y * W + (side ? W - 1 : 0))
  const l = free.length && (!foe.length || rnd() < .8) ? free : foe
  if (!l.length) return { land, at: -1 }
  // 이웃이 많은 칸부터 메워서 모양이 덩어리로 남음
  let at = l[0]; let best = -1
  for (const i of l) { const k = near(i).filter(j => land[j] === me).length + rnd() * 2.2; if (k > best) { best = k; at = i } }
  return { land: land.slice(0, at) + me + land.slice(at + 1), at }
}
export const count = land => { let a = 0; let b = 0; for (const c of land) c === '0' ? a++ : c === '1' && b++; return [a, b] }
