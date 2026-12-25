// 대기 화면의 시작 시각 읽기
import { readClock } from './schedule.mjs'

/** "20:00", "8시", "오후 8시 반" 을 now 다음에 처음 돌아오는 그 시각으로. 시각이 아니면 null
 *  오전 오후를 안 쓴 1시에서 12시는 둘 가운데 먼저 오는 쪽 */
export function nextAt(text, now) {
  const m = /^(\d\d):(\d\d)$/.exec(readClock(text))
  if (!m || +m[1] > 24) return null
  const d = new Date(now)
  const at = h => { const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, +m[2]).getTime(); return t > now ? t : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, h, +m[2]).getTime() }
  const h = +m[1] % 24
  const either = h > 0 && h <= 12 && /^\s*[1-9]/.test(text)
  return either ? Math.min(at(h % 12), at(h % 12 + 12)) : at(h)
}
/** 버튼에 적을 말. 20:00 은 그대로, 8시처럼 쓴 것은 정해진 시각으로 */
export function atText(text, now) {
  const t = nextAt(text, now)
  if (t == null) return ''
  const d = new Date(t)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}
