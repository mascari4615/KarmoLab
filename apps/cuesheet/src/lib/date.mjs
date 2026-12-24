// 날짜 글 읽기와 며칠 남았는지. 날짜는 이 컴퓨터의 시각 기준
const DAY = 864e5
export const dayOf = ms => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() }
const real = (y, m, d) => { const x = new Date(y, m - 1, d); return x.getMonth() === m - 1 && x.getDate() === d ? x.getTime() : null }

/** "2027-01-03", "2027.1.3", "27/1/3", "1월 3일", "1/3", "20270103", "0103" 을 { y, m, d } 로. 해가 없으면 y 는 0 (해마다). 날짜가 아니면 null */
export function readDate(text) {
  const t = String(text ?? '').trim().replace(/\s+/g, ' ')
  let m
  if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(t)) || (m = /^(\d{2,4})\s?[-./년]\s?(\d{1,2})\s?[-./월]\s?(\d{1,2})\s?[일.]?$/.exec(t))) {
    const y = +m[1] < 100 ? 2000 + +m[1] : +m[1]
    return real(y, +m[2], +m[3]) == null ? null : { y, m: +m[2], d: +m[3] }
  }
  if ((m = /^(\d{1,2})\s?[-./월]\s?(\d{1,2})\s?[일.]?$/.exec(t)) || (m = /^(\d{2})(\d{2})$/.exec(t))) return real(2024, +m[1], +m[2]) == null ? null : { y: 0, m: +m[1], d: +m[2] }
  return null
}
/** 오늘부터 며칠. 앞으로면 양수, 지났으면 음수. 해가 없는 날짜는 다음에 돌아올 날 (2월 29일은 있는 해까지) */
export function daysTo(x, now) {
  const base = dayOf(now)
  if (x.y) return Math.round((real(x.y, x.m, x.d) - base) / DAY)
  for (let y = new Date(now).getFullYear(); ; y++) { const t = real(y, x.m, x.d); if (t != null && t >= base) return Math.round((t - base) / DAY) }
}
/** 12, 0, -100 을 D-12, D-DAY, +100일 로 */
export const dtext = n => (n > 0 ? `D-${n}` : n === 0 ? 'D-DAY' : `+${(-n).toLocaleString('ko-KR')}일`)
const WEEK = '일월화수목금토'
export function dateText(x, now) {
  const at = dayOf(now) + daysTo(x, now) * DAY + 432e5
  return `${x.y && x.y !== new Date(now).getFullYear() ? x.y + '년 ' : ''}${x.m}월 ${x.d}일 (${WEEK[new Date(at).getDay()]})`
}
