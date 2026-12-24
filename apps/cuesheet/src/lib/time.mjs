export const now = () => Date.now()
/** 남은 시간 표시. 1시간 미만은 0:00, 이상은 0:00:00 */
export function clock(ms, { tenth = false } = {}) {
  const neg = ms < 0
  const s = tenth ? Math.floor(Math.abs(ms) / 1000) : Math.ceil(Math.abs(ms) / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const p = n => String(n).padStart(2, '0')
  return (neg && s ? '-' : '') + (h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`) + (tenth ? '.' + Math.floor((Math.abs(ms) % 1000) / 100) : '')
}
