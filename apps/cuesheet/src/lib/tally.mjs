// 채팅 투표 집계. 화면과 무관한 계산만
const WIDE = /[０-９]/g
export const norm = t => String(t ?? '').normalize('NFC').replace(WIDE, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim()
const key = t => norm(t).toLowerCase().replace(/\s+/g, '')

/** 채팅 한 줄에서 고른 번호 (0부터). 투표가 아니면 -1. "1", "1번", "!투표 1", "!1", 선택지 이름 그대로 */
export function readChoice(text, options) {
  const t = norm(text)
  const m = /^(?:!\s*(?:투표|vote)\s+|!)?(\d{1,3})\s*(?:번|\.|!)?$/i.exec(t)
  if (m) {
    const i = +m[1] - 1
    if (i >= 0 && i < options.length) return i
  }
  // 보기가 숫자면 (64칸, 100칸) 번호가 아닌 수는 이름으로 봄
  const k = key(t.replace(/^!\s*(?:투표|vote)\s+/i, ''))
  if (!k) return -1
  const hit = options.findIndex(o => key(o) === k)
  return hit
}

/** 표 넣기. votes 는 { 사람: 번호 }. 바뀐 것이 없으면 같은 객체 그대로 */
export function castVote(votes, uid, choice, { change = true } = {}) {
  if (choice < 0) return votes
  const had = votes[uid]
  if (had === choice || (had !== undefined && !change)) return votes
  return { ...votes, [uid]: choice }
}

export function countVotes(votes, n) {
  const c = Array(n).fill(0)
  for (const k in votes) if (votes[k] < n) c[votes[k]]++
  return c
}

/** 합이 100 인 백분율. 나머지가 큰 쪽부터 1씩.
 *  표가 같은 보기가 있으면 그냥 반올림. 동점인데 27% 와 26% 로 보이는 것보다 합이 1 어긋나는 편이 나음 */
export function percents(counts) {
  const total = counts.reduce((a, b) => a + b, 0)
  if (!total) return counts.map(() => 0)
  const raw = counts.map(c => (c * 100) / total)
  const some = counts.filter(Boolean)
  if (new Set(some).size < some.length) return raw.map(Math.round)
  const out = raw.map(Math.floor)
  const left = 100 - out.reduce((a, b) => a + b, 0)
  raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, left).forEach(([, i]) => out[i]++)
  return out
}

/** 1등 번호들. 표가 없으면 빈 배열, 동점이면 여럿 */
export function leaders(counts) {
  const top = Math.max(0, ...counts)
  return top ? counts.flatMap((c, i) => (c === top ? [i] : [])) : []
}
