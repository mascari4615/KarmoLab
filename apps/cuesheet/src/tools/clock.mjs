// 시계. 방송 켠 시각을 눌러 두면 얼마나 했는지도 같이
import { html, Frame, Field, Huge, useNow, clock, px } from '../kit/ui.mjs'

const DAY = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일']
const two = n => String(n).padStart(2, '0')
/** 시각을 글로. 12시간이면 오전, 오후는 따로 돌려줌 */
export function face(ms, { secs = true, h12 = false } = {}) {
  const d = new Date(ms)
  const h = d.getHours()
  return { t: `${h12 ? h % 12 || 12 : two(h)}:${two(d.getMinutes())}${secs ? ':' + two(d.getSeconds()) : ''}`, half: h12 ? (h < 12 ? '오전' : '오후') : '' }
}
export const today = ms => { const d = new Date(ms); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${DAY[d.getDay()]}` }

export default {
  id: 'clock',
  // from 방송 켠 시각, big 크게 볼 것
  init: () => ({ title: '', secs: true, h12: false, from: 0, big: 'now' }),
  demo: () => ({ title: '', secs: true, h12: false, from: Date.now() - 11525e3, big: 'now' }),
  acts: ({ set }) => ({
    start: () => set({ from: Date.now() }),
    end: () => set({ from: 0, big: 'now' }),
    swap: () => set(s => ({ ...s, big: s.big === 'now' ? 'air' : 'now' })),
  }),
  bar: (s, a) => ({
    main: s.from ? { label: '방송 끝', on: a.end } : { label: '방송 시작', on: a.start },
    right: s.from ? [{ icon: 'swap', tip: '방송 시간을 크게', on: a.swap }] : [],
    opts: [
      { label: '초', v: s.secs, on: secs => a.set({ secs }) },
      { label: '표시', v: s.h12, seg: [[false, '24시간'], [true, '오전 오후']], on: h12 => a.set({ h12 }) },
    ],
  }),
  line(v) { const now = Date.now(); const f = face(now, v); const air = v.from && { t: '방송', v: clock(now - v.from, { up: true }) }; const t = { t: v.title.trim() || today(now), v: `${f.half} ${f.t}`.trim() }; return v.big === 'air' && air ? [air, t] : [t, air] },
  Stage({ v, act }) {
    const now = useNow(true, 200)
    const f = face(now, v)
    const air = v.from ? clock(now - v.from, { up: true }) : null
    const big = v.big === 'air' && air
    return html`<${Frame} title=${html`<${Field} v=${v} act=${act} k=title hint=${today(now)} max=${30} cls="cut" />${!act && !v.title && html`<span class="cut">${today(now)}</span>`}${f.half && !big && html`<span class="d2 half">${f.half}</span>`}`}
      side=${big ? html`<span class="d2">${f.half} ${f.t}</span>` : air ? html`<span><span class="d2">방송</span> ${air}</span>` : ''}>
      <${Huge} t=${big || f.t} tall=${1.06} />
    <//>`
  },
  css: px(`
.half { margin-left: .4em; white-space: nowrap; }
`),
}
