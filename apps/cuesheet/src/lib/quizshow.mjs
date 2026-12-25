// 퀴즈쇼의 계산. 화면과 무관한 것만
import { plain } from './words.mjs'
import { randInt, shuffle } from './rand.mjs'

const cut = t => String(t ?? '').split(',').map(x => x.trim()).filter(Boolean)
/** "문제 | 답, 다른 답 | 보기1, 보기2" 한 줄. 표에서 붙이면 탭으로 나뉨. a 에는 답과 보기가 그대로 남음 */
export function readLine(line) {
  const [t = '', ...r] = String(line).split(/\t|\|/).map(x => x.trim())
  return { t, a: r.filter(Boolean).join(' | ') }
}
/** 답 칸을 [답들, 보기들] 로 */
export const answers = q => { const [a, ...c] = String(q?.a ?? '').split('|'); return [cut(a), cut(c.join(','))] }

const ONE = { '하나': 1, '한': 1, '둘': 2, '두': 2, '셋': 3, '세': 3, '넷': 4, '네': 4, '다섯': 5, '여섯': 6, '일곱': 7, '여덟': 8, '여덜': 8, '아홉': 9 }
const TEN = { '열': 10, '스물': 20, '스무': 20, '서른': 30, '마흔': 40, '쉰': 50, '예순': 60, '일흔': 70, '여든': 80, '아흔': 90 }
const DIGIT = '영일이삼사오육칠팔구'
const MUL = { '십': 10, '백': 100, '천': 1000, '만': 1e4, '억': 1e8 }
const OLD = new RegExp(`^(${Object.keys(TEN).join('|')})?(${Object.keys(ONE).join('|')})?$`)
// 한글 수 뒤에는 이 말만. 아무 말이나 받으면 '오리', '팔다리' 가 수로 읽힘
const UNIT = new Set('개 명 마리 번 번째 살 세 년 월 일 시 시간 분 초 장 권 대 병 잔 줄 칸 층 도 원 점 판 회 위 쌍 벌 송이 그루 가지 글자 자 인 나라 팀 단계 조각 알 군데 곳 배 프로 퍼센트 미터 센티 킬로 킬로미터 그램 리터 주 주일 달 개월 박자 면 음 등'.split(' '))

/** 여덟, 팔, 스물다섯, 천오백, 3만 을 수로. 수가 아니면 null */
function read(t) {
  const old = OLD.exec(t)
  if (old && t) return (TEN[old[1]] ?? 0) + (ONE[old[2]] ?? 0)
  let [sum, part, n] = [0, 0, null]
  for (const w of t.match(/\d+|./g) ?? []) {
    const d = /^\d/.test(w) ? +w : DIGIT.indexOf(w)
    if (d >= 0) { if (n !== null) return null; n = d } else if (MUL[w] > 1000) { sum += (part + (n ?? 0) || 1) * MUL[w]; part = 0; n = null } else if (MUL[w]) { part += (n ?? 1) * MUL[w]; n = null } else return null
  }
  return t ? sum + part + (n ?? 0) : null
}
/** 글을 [수, 단위] 로 읽는 길 모두. "이십일" 은 21 도 되고 20일도 됨 */
function numbers(t) {
  if (!/^[\d가-힣]{1,14}$/.test(t)) return []
  const out = []
  for (const b of new Set([t, t.replace(/요$/, ''), t.replace(/(이요|이?에요|이?예요|입니다|임)$/, '')])) for (let i = 1; i <= b.length; i++) {
    const [head, unit] = [b.slice(0, i), b.slice(i)]
    if (unit && !UNIT.has(unit) && !(/^\d+$/.test(head) && /^(?![십백천만억])[가-힣]{1,4}$/.test(unit))) continue
    const n = read(head)
    if (n !== null) out.push([n, unit])
  }
  return out
}
const bare = t => plain(t).replace(/[°%]/g, '')
/** 채팅이 그 답인지. 수는 어떻게 쳐도 같게 봄 (8, 8개, 여덟, 여덟 개, 팔). 양쪽에 단위가 있으면 단위도 같아야 함 */
export function same(answer, text) {
  const a = bare(answer)
  const b = bare(text).replace(/^정답은?/, '')
  if (!a || !b) return false
  if (a === b) return true
  const want = numbers(a)
  return want.length > 0 && numbers(b).some(([n, u]) => want.some(([m, w]) => m === n && (u === w || !u || !w)))
}
export const right = (q, text) => answers(q)[0].some(a => same(a, text))

/** 화면에 낼 보기. 답이 보기에 없으면 아무 자리에나 끼움. 기본 문제 (mix) 는 답이 늘 같은 번호가 되지 않게 섞음. 보기가 없는 문제는 null */
export function choices(q) {
  const [a, c] = answers(q)
  if (!c.length) return null
  if (c.slice(0, 8).some(x => right(q, x))) return q.mix ? shuffle(c.slice(0, 8)) : c.slice(0, 8)
  const list = c.filter(x => !right(q, x)).slice(0, 7)
  list.splice(randInt(list.length + 1), 0, a[0])
  return list
}
/** 몇 번째로 맞혔는지에 따라. 처음 10점, 열 번째부터는 1점 */
export const worth = i => Math.max(1, 10 - i)
