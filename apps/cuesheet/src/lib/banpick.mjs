// 밴픽의 차례와 이름 찾기
import { jamo, plain } from './words.mjs'

/** 차례. a 왼쪽 b 오른쪽, 작은 글자는 밴 큰 글자는 픽 */
export const LOL = 'abababABBAABbabaBAAB'
/** 먼저 하는 쪽이 오른쪽이면 차례의 두 편을 바꿈. 진영과 첫 픽을 따로 고르는 대회 */
export const flip = (steps, on) => (on ? [...steps].map(c => ({ a: 'b', b: 'a', A: 'B', B: 'A' })[c]).join('') : steps)

/** 맵 n 개로 best 판. 두 번 밴, 픽, 나머지 밴을 하고 하나가 남음 */
export function mapSteps(n, best) {
  const turn = (k, up) => Array.from({ length: Math.max(0, k) }, (_, i) => (up ? 'AB' : 'ab')[i % 2]).join('')
  const picks = Math.max(0, Math.min(best, n % 2 ? n : n - 1) - 1)
  const bans = n - 1 - picks
  const first = picks ? Math.min(2, bans) : bans
  return turn(first) + turn(picks, true) + turn(bans - first)
}

// 겹친 모음과 받침도 풀어 치는 순서대로. "과" 를 치는 중간의 "고" 에서도 맞게
const SPLIT = { 'ㅘ': 'ㅗㅏ', 'ㅙ': 'ㅗㅐ', 'ㅚ': 'ㅗㅣ', 'ㅝ': 'ㅜㅓ', 'ㅞ': 'ㅜㅔ', 'ㅟ': 'ㅜㅣ', 'ㅢ': 'ㅡㅣ', 'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ', 'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ' }
const spell = t => [...t].flatMap(c => jamo(c) ?? [c]).map(c => SPLIT[c] ?? c).join('')
const heads = t => [...t].map(c => jamo(c)?.[0] ?? c).join('')
// 한영 단추를 잊고 친 글자
const KEYS = Object.fromEntries([...'qwertyuiopasdfghjklzxcvbnm'].map((k, i) => [k, 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔㅁㄴㅇㄹㅎㅗㅓㅏㅣㅋㅌㅊㅍㅠㅜㅡ'[i]]))
const SHIFT = { Q: 'ㅃ', W: 'ㅉ', E: 'ㄸ', R: 'ㄲ', T: 'ㅆ', O: 'ㅒ', P: 'ㅖ' }
const typo = t => [...t].map(c => SHIFT[c] ?? KEYS[c.toLowerCase()] ?? c).join('')

const memo = new WeakMap()
function index(x) {
  if (!memo.has(x)) { const all = [x.t, ...(x.also ?? [])].map(plain); memo.set(x, { full: all.map(spell), head: all.map(heads) }) }
  return memo.get(x)
}

/** 친 글에 맞는 이름을 가까운 차례로. list [{ t, also }] */
export function find(q, list) {
  const key = plain(q)
  if (!key) return []
  const want = spell(key)
  const cho = /^[ㄱ-ㅎ]+$/.test(want)
  const lost = /^[a-z]+$/i.test(q.trim()) ? spell(typo(q.trim())) : null
  const rank = x => {
    const { full, head } = index(x)
    if (cho) return head[0].startsWith(want) ? 1 : head.some(h => h.startsWith(want)) ? 2 : head[0].includes(want) ? 5 : 9
    if (full.includes(want)) return 0
    if (full[0].startsWith(want)) return 1
    if (full.some(f => f.startsWith(want))) return 2
    if (lost && full.some(f => f.startsWith(lost))) return 3
    return want.length > 2 && full.some(f => f.includes(want)) ? 4 : 9
  }
  return list.map(x => [rank(x), x]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0]).map(([, x]) => x)
}
