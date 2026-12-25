// 숫자 맞히기 계산. 채팅에서 숫자 읽기, 답의 흩어짐, 가까운 순
import { norm } from './tally.mjs'

const MUL = { '만': 1e4, '억': 1e8 }
const TAIL = /(?:킬|개|명|원|점|번|초|분|시간|회|판|등|위|층|살|마리|퍼|퍼센트|%|도|정도|쯤|이요|요|임|각|!|\.|~|\?|ㅋ)+$/

/** 채팅 한 줄의 숫자. "17", "17킬", "1,234", "3만 5천", "-2.5" . 숫자가 아닌 말이 섞이면 null */
export function readNumber(text, unit = '') {
  let t = norm(text).replace(/[\s,]/g, '')
  const w = norm(unit).replace(/\s/g, '')
  if (w && t.endsWith(w)) t = t.slice(0, -w.length)
  t = t.replace(TAIL, '')
  let x = null
  if (/^[+-]?\d+(?:\.\d+)?$/.test(t)) x = +t
  else if (/^(?:\d+(?:\.\d+)?천?[천만억])+\d*$/.test(t)) {
    x = 0
    let part = 0   // 만, 억 앞에 모인 수. "3천만" 은 3천 x 만
    for (const [, n, m] of t.matchAll(/(\d+(?:\.\d+)?)|([천만억])/g)) {
      if (n) part += +n
      else if (m === '천') part = part % 1000 * 1000 + part - part % 1000
      else { x += part * MUL[m]; part = 0 }
    }
    x += part
  }
  return x == null || Math.abs(x) > 1e13 ? null : Math.round(x * 100) / 100
}

/** 답의 흩어짐. mid 가운데 값, lo 와 hi 는 양 끝, bins 는 칸마다 사람 수, at 은 가운데 값이 든 칸
 *  스무 명이 넘으면 양쪽 2% 는 끝 칸에 모음. 장난으로 친 큰 수 하나에 그림이 뭉개지지 않게 */
export function spread(xs, max = 60) {
  if (!xs.length) return null
  const a = [...xs].sort((p, q) => p - q)
  const q = p => a[Math.round((a.length - 1) * p)]
  const mid = q(.5)
  const [lo, hi] = a.length < 20 ? [a[0], a.at(-1)] : [q(.02), q(.98)]
  const whole = a.every(Number.isInteger)
  const len = hi === lo ? 1 : whole && hi - lo < max ? hi - lo + 1 : max
  const slot = x => (hi === lo ? 0 : Math.max(0, Math.min(len - 1, Math.round(((x - lo) / (hi - lo)) * (len - 1)))))
  const bins = Array(len).fill(0)
  for (const x of a) bins[slot(x)]++
  return { mid, lo, hi, bins, at: slot(mid) }
}

/** 가까운 순. 같은 차이면 먼저 낸 사람. over 면 넘긴 사람은 빠짐. picks { 사람: { t, n, k 낸 차례 } } */
export function nearest(picks, ans, over) {
  return Object.entries(picks).map(([id, p]) => ({ id, t: p.t, n: p.n, k: p.k, d: Math.round((p.n - ans) * 100) / 100 }))
    .filter(p => !over || p.d <= 0).sort((a, b) => Math.abs(a.d) - Math.abs(b.d) || a.k - b.k)
}
