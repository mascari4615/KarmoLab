// 낱말을 자모 칸으로 풀고 맞은 자리를 셈
// 자판에서 한 번에 치는 것이 한 칸. ㄲ ㄸ ㅃ ㅆ ㅉ ㅐ ㅒ ㅔ ㅖ 는 한 칸, 이어 치는 겹모음과 겹받침은 두 칸
import { jamo } from './words.mjs'
import { norm } from './tally.mjs'

const TWO = { 'ㅘ': 'ㅗㅏ', 'ㅙ': 'ㅗㅐ', 'ㅚ': 'ㅗㅣ', 'ㅝ': 'ㅜㅓ', 'ㅞ': 'ㅜㅔ', 'ㅟ': 'ㅜㅣ', 'ㅢ': 'ㅡㅣ', 'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ', 'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ' }
/** "딸기" -> ㄸ ㅏ ㄹ ㄱ ㅣ. 한글이 아닌 글자는 버림 */
export const cells = t => [...norm(t)].flatMap(c => jamo(c) ?? (/[ㄱ-ㅎㅏ-ㅣ]/.test(c) ? [c] : [])).flatMap(j => [...(TWO[j] ?? j)])

/** 칸마다 2 자리까지 맞음, 1 다른 자리에 있음, 0 없음. 같은 자모를 여러 번 쓰면 정답에 있는 수만큼만 표시 */
export function mark(guess, answer) {
  const g = cells(guess)
  const a = cells(answer)
  const left = {}
  a.forEach((c, i) => { if (g[i] !== c) left[c] = (left[c] ?? 0) + 1 })
  return g.map((c, i) => (a[i] === c ? 2 : left[c]-- > 0 ? 1 : 0))
}
/** 자모마다 지금까지 알아낸 가장 좋은 표시. 아직 안 쓴 자모는 없음 */
export function known(rows) {
  const k = {}
  for (const { c, m } of rows) c.forEach((x, i) => { k[x] = Math.max(k[x] ?? 0, m[i]) })
  return k
}
/** 채팅 한 줄에서 낱말. 한글 두 글자 이상만, 끝의 웃음과 부호는 뗌 */
export function wordIn(text) {
  const t = norm(text).replace(/[\s.,!?~ㄱ-ㅎㅏ-ㅣ]+$/, '')
  return /^[가-힣]{2,4}$/.test(t) ? t : null
}
/** 지금까지의 표시와 어긋나지 않는 낱말만 */
export const fits = (list, tries, answer) => { const want = tries.map(t => mark(t, answer).join('')); return list.filter(w => tries.every((t, i) => mark(t, w).join('') === want[i])) }
