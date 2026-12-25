// 끝말잇기의 규칙. 다음 말의 첫 글자와 받아 줄지 말지
import { norm } from './tally.mjs'
import { josa } from './words.mjs'

const JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ']
const [N, R, NG] = [2, 5, 11]   // 초성 차례에서 ㄴ ㄹ ㅇ
/** 이어 갈 수 있는 첫 글자. 두음법칙이 걸리면 둘 다. "력" -> 력 역, "라" -> 라 나 */
export function heads(c) {
  const n = c.charCodeAt(0) - 0xac00
  if (n < 0 || n > 11171) return []
  const cho = Math.floor(n / 588)
  const v = JUNG[Math.floor((n % 588) / 28)]
  const to = cho === R && 'ㅏㅐㅗㅚㅜㅡ'.includes(v) ? N : (cho === R && 'ㅑㅕㅖㅛㅠㅣ'.includes(v)) || (cho === N && 'ㅕㅛㅠㅣ'.includes(v)) ? NG : cho
  return to === cho ? [c] : [c, String.fromCharCode(0xac00 + to * 588 + (n % 588))]
}
/** 다음 말의 첫 글자를 알리는 말. "력" -> '력'이나 '역'으로 시작 */
export const begin = c => { const h = heads(c); return `${h[1] ? `'${h[0]}'${josa(h[0], '이나/나')} ` : ''}'${h.at(-1)}'${josa(h.at(-1), '으로/로')} 시작` }
/** 채팅 한 줄에서 단어. 뒤에 붙은 웃음과 부호는 뗌 */
export const wordOf = text => { const t = norm(text).replace(/[\s.,!?~ㄱ-ㅎㅏ-ㅣ]+$/, ''); return /^[가-힣]{1,12}$/.test(t) ? t : null }
/** 못 받는 까닭. 받을 수 있으면 '' */
export function why(w, last, had, cut) {
  if (!w) return '한글만'
  if (w.length < 2) return '두 글자부터'
  if (!heads(last.at(-1)).includes(w[0])) return begin(last.at(-1))
  if (had.includes(w)) return '이미 나온 말'
  return cut.includes(w) ? '뺀 말' : ''
}
