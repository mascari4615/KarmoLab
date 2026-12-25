// 결과를 정하는 난수. 연출용 난수 (seeded) 와 섞지 않음
const buf = new Uint32Array(2)

/** 0 이상 n 미만 정수. 나머지 연산의 치우침은 버리고 다시 뽑기 */
export function randInt(n) {
  if (!Number.isInteger(n) || n < 1 || n > 0xffffffff) throw new RangeError('randInt: 1 이상의 정수 필요')
  const limit = Math.floor(0x100000000 / n) * n
  do crypto.getRandomValues(buf)
  while (buf[0] >= limit)
  return buf[0] % n
}

/** 0 이상 1 미만, 53비트 */
export function rand01() {
  crypto.getRandomValues(buf)
  return ((buf[0] >>> 5) * 0x4000000 + (buf[1] >>> 6)) / 0x20000000000000
}

export function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export const sample = (list, k) => shuffle(list).slice(0, Math.max(0, k))

/** 비율 배열에서 하나. 0 이하는 안 나옴. 뽑을 것이 없으면 -1 */
export function pickWeighted(weights) {
  const w = weights.map(x => (x > 0 ? x : 0))
  const total = w.reduce((a, b) => a + b, 0)
  if (!total) return -1
  let r = rand01() * total
  for (let i = 0; i < w.length; i++) if ((r -= w[i]) < 0) return i
  return w.findLastIndex(x => x > 0)
}

/** 같은 씨앗이면 같은 움직임. 진행 화면과 방송 화면의 연출을 맞추는 용도, 당첨 결정에는 금지 */
export function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000
  }
}
export const newSeed = () => randInt(0x7fffffff)
