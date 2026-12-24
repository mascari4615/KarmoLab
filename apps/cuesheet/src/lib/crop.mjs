// 화면을 넘치는 목록. 방송 화면은 굴릴 수 없어서 온 줄까지만 보이고 마지막 자리에 남은 수를 적음
import { width100 } from './fit.mjs'

const em = t => width100(t, 600, -.03) / 100

/** 줄 목록 (Rows) 이 높이 h 에 자르지 않고 놓을 수 있는 줄 수. lo 는 그 화면의 가장 작은 글자 */
export const fits = (h, lo) => Math.max(1, Math.floor((h + 2) / (lo * 1.35)))

/** 들어가는 만큼만 남긴 줄들. at 지금 줄의 차례, lead 그 앞에 남길 줄 수, most 많아도 이만큼, total 은 rows 가 이미 잘린 목록일 때 모두 몇 개 */
export function crop(rows, h, lo, { at = 0, unit = '개', most = Infinity, lead = 1, cols = 1, total = rows.length } = {}) {
  const n = Math.min(fits(h, lo), most) * cols
  if (total <= n) return rows
  const from = Math.max(0, Math.min(at - lead, rows.length - n))
  const left = total - from - n
  if (left <= 0) return rows.slice(from)
  const seen = rows.slice(from, from + n - 1)
  return [...seen, { id: 'more', t: `외 ${(total - from - seen.length).toLocaleString('ko-KR')}${unit}`, dim: true }]
}

/** 이름 벽 (Wall) 에서 앞의 몇 명까지 온전히 보이는지. ws 는 이름 폭 (글자 크기에 곱하는 수). 남으면 "외 12명" 이 들어갈 자리까지 비움 */
export function fitCount(ws, W, H, fs, total = ws.length) {
  const lines = Math.max(1, Math.floor((H + .42 * fs) / (1.54 * fs)))
  // 재는 폭과 그려지는 폭의 작은 차이로 다음 줄로 넘어가지 않게 조금 좁게 봄
  const ok = list => { let x = 0; let n = 1; for (const k of list) { if (x && x + k * fs > W * .985) { n++; x = 0 } x += (k + .85) * fs } return n <= lines }
  if (total <= ws.length && ok(ws)) return ws.length
  let [a, b] = [0, ws.length]
  while (a < b) { const m = (a + b + 1) >> 1; if (ok([...ws.slice(0, m), em(`외 ${total - m}명`)])) a = m; else b = m - 1 }
  return a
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

/** 버튼과 설정 줄에 들어갈 만큼만 남긴 이름 */
export const short = (t, n) => { const a = [...t]; return a.length > n ? a.slice(0, n - 1).join('').trimEnd() + '…' : t }
