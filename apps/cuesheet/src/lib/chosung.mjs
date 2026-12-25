// 초성 퀴즈의 계산. 화면과 무관한 것만
import { plain, jamo, choseong } from './words.mjs'
import { ALT } from '../data/chosung.mjs'

const LONG = 8   // 이보다 긴 말 (속담) 은 힌트가 한 단어씩, 채점은 몇 글자 틀려도 봐줌

/** 연 자리만 글자로, 나머지는 초성으로 */
export const mask = (w, shown) => [...w].map((c, i) => (shown.includes(i) ? c : jamo(c)?.[0] ?? c)).join('')

/** 힌트로 한 번에 열 자리 묶음들. 짧은 말은 한 글자씩, 긴 말은 한 단어씩 */
export function parts(w) {
  const cs = [...w]
  const at = cs.flatMap((c, i) => (jamo(c) ? [i] : []))
  if (at.length < LONG) return at.map(i => [i])
  const out = []
  cs.forEach((c, i) => { if (c === ' ') return; if (!i || cs[i - 1] === ' ') out.push([]); out.at(-1).push(i) })
  return out
}
/** 아직 안 연 묶음. 마지막 하나는 남겨 둠 */
export const closed = (w, shown) => { const left = parts(w).filter(p => !p.every(i => shown.includes(i))); return left.length > 1 ? left : [] }

/** 글자를 몇 번 고쳐야 같아지는지. top 을 넘으면 그만 셈 */
function far(a, b, top) {
  if (Math.abs(a.length - b.length) > top) return top + 1
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    if (Math.min(...next) > top) return top + 1
    row = next
  }
  return row[b.length]
}
// 된소리와 거센소리는 예사소리로. 돈까스와 돈가스, 부리또와 부리토가 같아짐
const SOFT = { 'ㄲ': 'ㄱ', 'ㅋ': 'ㄱ', 'ㄸ': 'ㄷ', 'ㅌ': 'ㄷ', 'ㅃ': 'ㅂ', 'ㅍ': 'ㅂ', 'ㅆ': 'ㅅ', 'ㅉ': 'ㅈ', 'ㅊ': 'ㅈ' }
const soft = t => [...t].map(c => { const j = jamo(c); return j ? j.map(x => SOFT[x] ?? x).join('') : c }).join()
/** 채팅이 그 단어인지. 세 글자부터는 된소리와 거센소리 차이를 봐줌 (두 글자는 가지와 까치처럼 다른 말이 됨). 속담처럼 긴 말은 네 글자에 하나까지 달라도 맞음 */
export function hits(w, text) {
  const [a, b] = [plain(w), plain(text)]
  if (!a || !b) return false
  if (a === b || (ALT[w] ?? []).some(x => plain(x) === b)) return true
  if (a.length > 2 && a.length === b.length && soft(a) === soft(b)) return true
  const top = a.length < LONG ? 0 : Math.floor(a.length / 4)
  return top > 0 && b.length < 60 && far(a, b, top) <= top
}
/** 같은 묶음에 있으면서 지금 보이는 글 (초성과 연 글자) 도 똑같은 단어. 무엇을 쳐도 맞은 것 */
export const twins = (w, shown, list) => { const m = mask(w, shown); return list.filter(x => x !== w && mask(x, shown) === m) }
/** 초성이 같은 다른 말이면 그 말, 아니면 '' */
export function rhyme(w, text) {
  const [a, b] = [plain(w), plain(text)]
  return a !== b && a.length === b.length && a.length < LONG && /^[가-힣]+$/.test(b) && choseong(a) === choseong(b) ? b : ''
}
