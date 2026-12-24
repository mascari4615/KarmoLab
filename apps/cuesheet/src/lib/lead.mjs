// 한 줄 화면에 넣을 칸 고르기. 칸이 많으면 모든 칸의 글자가 함께 작아지고 말줄임이 되므로 앞 칸부터 제 크기로 들어가는 만큼만
/** 재지 않고 어림한 폭 (글자 크기에 곱하는 수). 시험에서도 돌아야 해서 화면을 안 씀 */
const em = t => [...String(t ?? '')].reduce((n, c) => n + (/\s/.test(c) ? .26 : /[\d.,:!/]/.test(c) ? .56 : /[ㄱ-힣]/.test(c) ? .88 : .62), 0)
/** 첫 칸은 늘 남음. 폭 960 기준 (Band 의 글자 44 와 58, 칸 여백 64) */
export function lead(cells) {
  const out = []
  let w = 0
  for (const c of cells.filter(Boolean)) {
    w += em(c.t) * 44 + em(c.v) * 58 + (c.t && c.v ? 24 : 0) + 64
    if (out.length && w > 940) break
    out.push(c)
  }
  return out
}
