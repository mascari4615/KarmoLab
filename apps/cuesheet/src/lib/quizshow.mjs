// 퀴즈쇼의 계산. 화면과 무관한 것만
import { plain } from './words.mjs'
import { randInt } from './rand.mjs'

const cut = t => String(t ?? '').split(',').map(x => x.trim()).filter(Boolean)
/** "문제 | 답, 다른 답 | 보기1, 보기2" 한 줄. 표에서 붙이면 탭으로 나뉨. a 에는 답과 보기가 그대로 남음 */
export function readLine(line) {
  const [t = '', ...r] = String(line).split(/\t|\|/).map(x => x.trim())
  return { t, a: r.filter(Boolean).join(' | ') }
}
/** 답 칸을 [답들, 보기들] 로 */
export const answers = q => { const [a, ...c] = String(q?.a ?? '').split('|'); return [cut(a), cut(c.join(','))] }

/** 채팅이 그 답인지. 답이 숫자면 단위를 붙여 쳐도 맞음 */
export function same(answer, text) {
  const a = plain(answer)
  const b = plain(text).replace(/^정답은?/, '')
  if (!a || !b) return false
  if (a === b) return true
  const m = /^\d+$/.test(a) && /^(\d+)[가-힣]{1,4}$/.exec(b)
  return !!m && +m[1] === +a
}
export const right = (q, text) => answers(q)[0].some(a => same(a, text))

/** 화면에 낼 보기. 답이 보기에 없으면 아무 자리에나 끼움. 보기가 없는 문제는 null */
export function choices(q) {
  const [a, c] = answers(q)
  if (!c.length) return null
  if (c.slice(0, 8).some(x => right(q, x))) return c.slice(0, 8)
  const list = c.filter(x => !right(q, x)).slice(0, 7)
  list.splice(randInt(list.length + 1), 0, a[0])
  return list
}
/** 몇 번째로 맞혔는지에 따라. 처음 10점, 열 번째부터는 1점 */
export const worth = i => Math.max(1, 10 - i)
