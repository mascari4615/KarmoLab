// 팀 칸에 이름을 놓는 법. 팀 나누기와 드래프트가 함께 씀
import { width100 } from './fit.mjs'

const wide = t => width100(t || ' ', 600, -.03) / 100

/** W x H 칸에 이름 n 개. 한 줄로 작아지면 여러 단으로 나누고, 글자가 하한 (lo) 에 닿으면 온 줄까지만 보임
 *  names 는 폭을 잴 이름 전부 (여러 팀이 같은 크기를 쓰게), n 은 가장 많은 팀의 수
 *  돌려주는 것 { cols, rows, fs, rowH, cw, show }. show 가 n 보다 작으면 마지막 자리는 "외 몇 명" */
export function pack(names, n, W, H, { max = 88, lo = 48, gap = 40, lead = 1.4 } = {}) {
  // 모두 같은 크기로. 유난히 긴 이름은 빼고 재서 그것만 줄임
  const w = names.map(wide).sort((a, b) => a - b)
  const usual = Math.max(3, w.findLast(x => x <= w[w.length >> 1] * 1.6) ?? 3) / .98
  const width = c => (W - (c - 1) * gap) / c
  let best = null
  for (let c = 1; c <= Math.max(1, n); c++) {
    if (c > 1 && width(c) < usual * lo) break
    const rows = Math.max(1, Math.ceil(n / c))
    const fs = Math.min(max, H / rows / lead, Math.max(lo, width(c) / usual))
    if (!best || fs > best.fs * 1.05) best = { cols: c, rows, fs }
  }
  if (best.fs < lo) {
    let cols = 1
    while (width(cols + 1) >= usual * lo) cols++
    best = { cols, rows: Math.max(1, Math.floor(H / (lo * lead))), fs: lo }
  }
  const { cols, rows, fs } = best
  return { cols, rows, fs, cw: width(cols), rowH: Math.min(H / rows, fs * 1.75), show: Math.min(n, cols * rows) }
}

/** 화면을 cols 칸으로 가를 때. 글이 놓이는 폭 (box) 은 모두 같고 화면 양 끝 칸은 옆 여백만큼 더 넓음 */
export function split(S, cols, gap) {
  const inner = Math.min(S.pad, (S.w / cols) * .1)
  const box = (S.w - S.pad * 2 - (cols - 1) * (gap + inner * 2)) / cols
  const pad = i => (i % cols ? inner : S.pad)
  return { box, pad, cols: Array.from({ length: cols }, (_, i) => pad(i) + box + (i === cols - 1 ? S.pad : inner)) }
}
