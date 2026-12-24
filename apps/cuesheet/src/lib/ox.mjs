// OX 서바이벌의 계산. 화면과 무관한 것만
import { plain } from './words.mjs'

// 한글 자판에서 친 o, x (ㅐ, ㅌ) 와 이어 친 것 (ㅇㅇㅇ, xxx) 도 같은 답
const O = /^(?:[o0ㅇㅐ오\u2b55\u25cb\u25ef]+|동그라미)$/u
const X = /^(?:[xㄴㅌ엑\u274c\u2715\u00d7]+|엑스|가위표)$/u
/** 채팅이나 답 칸의 글을 0 (O), 1 (X) 로. 답이 아니면 -1 */
export function readOX(text) {
  const t = plain(text).replace(/\ufe0f/g, '')
  return O.test(t) ? 0 : X.test(t) ? 1 : -1
}

// 사람 표. 채팅 한 줄마다 2,000칸을 베끼지 않게 64칸으로 나눠 담음
const cell = id => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return h & 63 }
export const look = (book, id) => book[cell(id)]?.[id]
export const put = (book, id, x) => { const c = cell(id); return { ...book, [c]: { ...book[c], [id]: x } } }
/** 표를 통째로 새로. f 가 undefined 를 돌려준 사람은 빠짐 */
export function sift(book, f) {
  const r = {}
  for (const c in book) for (const id in book[c]) { const x = f(book[c][id], id); if (x !== undefined) (r[c] ??= {})[id] = x }
  return r
}
/** [아이디, 값] 목록 */
export const flat = book => Object.values(book).flatMap(c => Object.entries(c))
