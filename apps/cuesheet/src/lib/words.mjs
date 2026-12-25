// 채팅 글 읽기. 명령, 초성, 같은 말인지
import { norm } from './tally.mjs'

/** 빈칸과 대소문자, 문장 부호를 뺀 비교용 글 */
export const plain = t => norm(t).toLowerCase().replace(/[\s.,!?~'"ㆍ·_-]+/g, '')

/** "!신청 아이유 좋은 날" 에서 "아이유 좋은 날". 그 명령이 아니면 null, 뒤가 비었으면 '' */
export function cmd(text, word) {
  const t = norm(text)
  const w = norm(word)
  if (!w || t.slice(0, w.length).toLowerCase() !== w.toLowerCase()) return null
  const rest = t.slice(w.length)
  return rest && !/^\s/.test(rest) ? null : rest.trim()
}

const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ']
const JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ']
const JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ']
/** 한 글자를 [초성, 중성, 종성] 으로. 한글 음절이 아니면 null */
export function jamo(c) {
  const n = c.charCodeAt(0) - 0xac00
  return n < 0 || n > 11171 ? null : [CHO[Math.floor(n / 588)], JUNG[Math.floor((n % 588) / 28)], JONG[n % 28]]
}
/** "겨울딸기" -> "ㄱㅇㄸㄱ" */
export const choseong = t => [...norm(t)].map(c => jamo(c)?.[0] ?? c).join('')
/** 앞말에 붙는 조사. josa('고래', '이/가') -> '가' */
export function josa(t, pair) {
  const [a, b] = pair.split('/')
  const j = jamo([...norm(t)].at(-1) ?? '')
  if (!j) return b
  return j[2] && !(j[2] === 'ㄹ' && a === '으로') ? a : b
}
