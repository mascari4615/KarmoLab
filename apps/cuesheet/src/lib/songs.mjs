// 노래책에서 찾기
import { plain, choseong } from './words.mjs'

const JA = /^[ㄱ-ㅎ]+$/
/** 친 글에 맞는 곡. 제목이 똑같은 것 -> 제목 앞 -> 제목 안 -> 가수까지 넣어 모든 낱말이 있는 것 -> 초성 */
export function find(list, text) {
  const q = plain(text)
  if (!q) return []
  const words = String(text).trim().split(/\s+/).map(plain).filter(Boolean)
  const rank = x => {
    const t = plain(x.t)
    const all = plain(x.t + (x.a ?? ''))
    if (t === q) return 0
    if (t.startsWith(q)) return 1
    if (t.includes(q)) return 2
    if (words.every(w => all.includes(w))) return 3
    if (JA.test(q) && choseong(all).includes(q)) return 4
    // "제목 가수" 를 다 붙여 쳤을 때
    return t.length > 1 && q.includes(t) && x.a && q.includes(plain(x.a)) ? 3 : 9
  }
  return list.map(x => [rank(x), x]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0]).map(([, x]) => x)
}
/** "제목 | 가수", "제목 - 가수", 탭으로 나눈 줄 */
export function readSong(line) {
  const [t, ...a] = String(line).split(/\t|\s*\|\s*|\s+[-–—]\s+/)
  return { t: t.trim(), a: a.join(' ').trim() }
}
