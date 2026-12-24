// 이름이 화면을 넘칠 때. 방송 화면은 굴릴 수 없어 온 줄까지만 남기거나 쪽으로 나눔
import { width100 } from './fit.mjs'

const em = t => width100(t, 600, -.03) / 100

/** 이름 벽에서 앞의 몇 명까지 온전히 보이는지. ws 는 이름 폭 (글자 크기에 곱하는 수), total 은 모두 몇 명. 남으면 "외 12명" 이 들어갈 자리까지 비움 */
export function fitCount(ws, W, H, fs, total = ws.length) {
  const lines = Math.max(1, Math.floor((H + .42 * fs) / (1.54 * fs)))
  // 재는 폭과 그려지는 폭의 작은 차이로 다음 줄로 넘어가지 않게 조금 좁게 봄
  const fits = list => { let x = 0; let n = 1; for (const k of list) { if (x && x + k * fs > W * .985) { n++; x = 0 } x += (k + .85) * fs } return n <= lines }
  if (total <= ws.length && fits(ws)) return ws.length
  let [a, b] = [0, ws.length]
  while (a < b) { const m = (a + b + 1) >> 1; if (fits([...ws.slice(0, m), em(`외 ${total - m}명`)])) a = m; else b = m - 1 }
  return a
}

/** Wall 에 넣을 이름과 가장 큰 글자. 제일 작은 글자 lo 로도 넘치면 잘라 남은 수를 붙임 */
export function crowd(names, w, h, { lo, max, total = names.length }) {
  // Wall 이 넘친 것으로 보지 않을 만큼만 lo 보다 큼
  const fs = lo * 1.01
  const k = fitCount(names.map(em), w, h, fs, total)
  return k === names.length && k >= total ? { names, w, h, max } : { names: [...names.slice(0, k), `외 ${(total - k).toLocaleString('ko-KR')}명`], w, h, max: fs }
}

/** 이름을 몇 쪽, 몇 칸으로 나눌지. 한 쪽에 들어가는 가장 큰 글자를 고르고, lo 아래로 내려가면 쪽을 늘림 */
export function sheet(names, W, H, { lo, max, gap }) {
  // 유난히 긴 이름 하나 때문에 모두 작아지지 않게 아홉 글자까지만 봄. 넘는 이름은 그 줄만 줄어듦
  const long = Math.min(8.5, Math.max(1, ...names.map(em)))
  for (let pages = 1; ; pages++) {
    const per = Math.ceil(names.length / pages)
    let best = { fs: 0 }
    for (let cols = 1; cols <= Math.min(5, per); cols++) {
      const fs = Math.min(max, (H / Math.ceil(per / cols)) * .56, ((W - (cols - 1) * gap) / cols / long) * .98)
      if (fs > best.fs * 1.05) best = { pages, per, cols, fs }
    }
    if (best.fs >= lo || per <= 1) return best
  }
}

/** 줄 목록 (Rows) 에 보일 줄 수. 다 들어가면 그대로, 넘치면 마지막 줄을 "외 12명" 에 비움 */
export function fitRows(n, h, lo, cols = 1) {
  if (n <= Math.floor((h + 2) / (lo * 1.35)) * cols) return n
  return Math.max(1, Math.floor((h + 2) / (lo / .56)) * cols - 1)
}
/** 넘치는 만큼 자르고 남은 수를 붙인 줄들. total 은 모두 몇 명 */
export function cutRows(rows, h, lo, cols = 1, total = rows.length) {
  const k = fitRows(total, h, lo, cols)
  return total <= k ? rows : [...rows.slice(0, k), { id: 'more', n: rows[0]?.n == null ? null : '', t: `외 ${total - Math.min(k, rows.length)}명`, dim: true }]
}
