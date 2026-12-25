export const now = () => Date.now()
/** 시각 표시. 1시간 미만은 0:00, 이상은 0:00:00. 남은 시간은 올림, up 이면 (지나온 시간) 내림 */
export function clock(ms, { tenth = false, up = false } = {}) {
  const neg = ms < 0
  const s = tenth || up ? Math.floor(Math.abs(ms) / 1000) : Math.ceil(Math.abs(ms) / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const p = n => String(n).padStart(2, '0')
  return (neg && s ? '-' : '') + (h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`) + (tenth ? '.' + Math.floor((Math.abs(ms) % 1000) / 100) : '')
}
/** 걸린 시간을 말로. 3시간 12분, 12분 30초, 40초. 1시간을 넘으면 초는 뺌 */
export function spell(ms) {
  const s = Math.floor(ms / 1000)
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60]
  return h ? `${h.toLocaleString('ko-KR')}시간${m ? ` ${m}분` : ''}` : m ? `${m}분${s % 60 ? ` ${s % 60}초` : ''}` : `${s}초`
}
