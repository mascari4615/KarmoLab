// 훈민정음의 계산. 화면과 무관한 것만
import { choseong } from './words.mjs'
import { norm } from './tally.mjs'

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
// 자판으로 ㄱ 과 ㅅ 을 이어 치면 한 글자로 붙음
const PAIR = { 'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ', 'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ' }

/** 적은 글에서 초성만 셋까지. "ㄱㅅ", "감사", "ㄳ" 모두 ㄱㅅ */
export const readCho = t => [...choseong(t)].flatMap(c => [...(PAIR[c] ?? c)]).filter(c => CHO.includes(c)).slice(0, 3).join('')

/** 채팅에서 그 초성에 맞는 단어들. 한 줄에 다섯까지. 하나라도 딴말이 섞였으면 빈 배열 */
export function wordsIn(text, cho) {
  const list = norm(text).replace(/[.,!?~]+/g, ' ').split(/\s+/).filter(Boolean)
  return list.length && list.length <= 5 && list.every(w => /^[가-힣]+$/.test(w) && choseong(w) === cho) ? [...new Set(list)] : []
}
