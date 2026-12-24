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
