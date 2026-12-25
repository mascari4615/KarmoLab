// 긴 글을 쪽으로 나눔. 진행 화면과 방송 화면이 같은 쪽을 보여야 하므로 화면을 재지 않고 어림한 글자 폭으로 계산
// 한 쪽은 작은 판에서 34u, 전체 화면에서 66u 로 들어가는 만큼
const WIDE = 25
const TALL = 8

const em = c => (/[ㄱ-ㅣ가-힣]/.test(c) ? .83 : /[a-z0-9]/.test(c) ? .56 : /[A-Z@#%&]/.test(c) ? .76 : c < '\u0250' ? .3 : 1.15)
const wide = w => { let n = 0; for (const c of w) n += em(c); return n }
/** 말이 끝나는 자리면 그 앞뒤에서 나누기를 더 좋아함 */
const stop = w => (/[.?!~]$/.test(w) ? .3 : /[요다죠까네ㅋㅎㅠㅜ]$/.test(w) ? .12 : 0)

function rows(words) {
  let n = 1
  let x = 0
  for (const w of words) { const k = wide(w); if (x && x + .2 + k > WIDE) { n++; x = 0 } x += (x ? .2 : 0) + k }
  return n
}
/** 띄어쓰기 없이 한 줄보다 긴 낱말은 줄 폭에서 자름 */
function chop(w) {
  if (wide(w) <= WIDE) return [w]
  const out = ['']
  let x = 0
  for (const c of w) { const k = em(c); if (x + k > WIDE) { out.push(''); x = 0 } out[out.length - 1] += c; x += k }
  return out
}

/** 한 쪽에 들어가면 [글], 아니면 길이가 비슷한 쪽들로 */
export function pages(text) {
  let rest = String(text ?? '').trim().split(/\s+/).flatMap(chop)
  const out = []
  for (let left = Math.ceil(rows(rest) / TALL); left > 1 && rest.length > 1; left--) {
    const goal = rest.reduce((a, w) => a + wide(w) + .2, 0) / left
    let best = 1
    let cost = Infinity
    let x = 0
    for (let i = 1; i < rest.length; i++) {
      x += wide(rest[i - 1]) + .2
      if (x < goal * .6) continue
      if (x > goal * 1.4 || rows(rest.slice(0, i)) > TALL) break
      const c = Math.abs(x / goal - 1) - stop(rest[i - 1]) + (rows(rest.slice(i)) > (left - 1) * TALL ? 9 : 0)
      if (c < cost) { cost = c; best = i }
    }
    out.push(rest.slice(0, best))
    rest = rest.slice(best)
    // 줄 끝이 남아 넘치면 한 쪽 더
    if (left === 2 && rows(rest) > TALL) left++
  }
  return [...out, rest].map(p => p.join(' '))
}
