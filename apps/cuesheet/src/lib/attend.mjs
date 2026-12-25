// 출석 장부. 하루는 오전 6시에 바뀌고, 연속은 출석을 받은 날끼리 이어짐 (방송을 쉰 날은 끊지 않음)
const CUT = 6 * 36e5
const KEEP = 90
const FULL = 5000

/** 시각을 날짜 번호로. 새벽 방송은 전날 */
export const dayNo = ms => { const d = new Date(ms - CUT); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 }
export const dayText = no => { const d = new Date(no * 864e5); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일` }

/** 날이 바뀌었으면 새 장으로. prev 는 사람이 온 마지막 날. 거기서 90일 넘게 안 온 사람은 지움 */
export function roll(s, day) {
  // 시계가 하루이틀 뒤로 간 것은 무시
  if (day === s.day || (day < s.day && s.day - day < 3)) return s
  const prev = s.today.length ? s.day : s.prev
  let book = Object.entries(s.book).filter(([, p]) => prev - p.d <= KEEP)
  if (book.length > FULL) book = book.sort((a, b) => b[1].d - a[1].d || b[1].n - a[1].n).slice(0, FULL)
  return { ...s, day, prev, phase: 'idle', today: [], book: Object.fromEntries(book) }
}

/** 한 사람 출석. 오늘 이미 왔으면 그대로 */
export function mark(s, id, t) {
  const p = s.book[id]
  if (p?.d === s.day) return s
  return { ...s, no: s.no + 1, today: [...s.today, id], book: { ...s.book, [id]: { t, d: s.day, n: p && p.d === s.prev ? p.n + 1 : 1, sum: (p?.sum ?? 0) + 1 } } }
}

/** 아직 안 끊긴 사람들의 연속 순위. 같은 일수는 같은 등수 */
export function ranking(s, k = 10) {
  const l = Object.entries(s.book).filter(([, p]) => p.d === s.day || p.d === s.prev).sort((a, b) => b[1].n - a[1].n || b[1].sum - a[1].sum).slice(0, k)
  return l.map(([id, p]) => ({ id, t: p.t, n: p.n, at: l.findIndex(x => x[1].n === p.n) + 1 }))
}
