// 시계. 방송 켠 시각을 눌러 두면 얼마나 했는지도 같이
import { html, Frame, Field, useStage, useNow, clock } from '../kit/ui.mjs'
import { BigTime, bigCss } from '../kit/big-time.mjs'

const DAY = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일']
const HMS = ['시', '분', '초']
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
    right: s.from ? [{ icon: 'swap', tip: s.big === 'air' ? '시각을 크게' : '방송 시간을 크게', on: a.swap }] : [],
    opts: [
      { label: '초 보이기', v: s.secs, on: secs => a.set({ secs }) },
      { label: '표시', v: s.h12, seg: [[false, '24시간'], [true, '오전 오후']], on: h12 => a.set({ h12 }) },
    ],
  }),
  line(v) { const now = Date.now(); const f = face(now, v); const air = v.from && { t: '방송', v: clock(now - v.from, { up: true }) }; const t = { t: v.title.trim() || today(now), v: `${f.half} ${f.t}`.trim() }; return v.big === 'air' && air ? [air, t] : [t, air] },
  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(true, 200)
    const f = face(now, v)
    const air = v.from ? clock(now - v.from, { up: true }) : null
    // 방송 시간이 크면 제목이 그 이름이 되고, 날짜와 시각은 오른쪽으로
    if (v.big === 'air' && air) {
      const small = face(now, { ...v, secs: false })
      return html`<${Frame} title="방송 시간" side=${html`<span class="d2">${!S.mini && !S.tall && today(now) + ' '}${small.half} ${small.t}</span>`}><${BigTime} t=${air} tall=${1.06} /><//>`
    }
    return html`<${Frame} title=${html`<${Field} v=${v} act=${act} k=title def=${today(now)} max=${30} cls="cut" />`} side=${air && html`<span class="d2">방송</span> ${air}`}>
      <${BigTime} t=${f.t} pre=${f.half} units=${v.secs ? HMS : [''].concat(HMS.slice(0, 2))} tall=${1.06} /><//>`
  },
  css: bigCss,
}
