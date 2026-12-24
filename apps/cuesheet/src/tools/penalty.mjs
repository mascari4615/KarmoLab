// 벌칙 타이머. 이름 붙은 시간이 여러 개 같이 줄어듦
import { html, Frame, Field, Edit, Rows, Icon, u, fit, useStage, useState, useNow, clock, readTime, newId, px } from '../kit/ui.mjs'
import { effect } from '../lib/effect.mjs'

const HINT = '냥체 5분'
const LINGER = 5000   // 끝난 것이 화면에 남는 시간
/** "냥체 5분" 을 { t, sec } 로. 시간이 없으면 5분, 이름이 없으면 벌칙 */
export function read(text) {
  const t = text.trim()
  if (!t) return null
  const e = effect(t)
  if (e?.hold) return { t: e.hold, sec: e.sec }
  const sec = readTime(t)
  return sec ? { t: '벌칙', sec } : { t, sec: 300 }
}
const leftOf = (x, now) => Math.max(0, x.endsAt ? x.endsAt - now : x.left)
/** 돌아야 할 것만 돌게 맞춤. one 이면 맨 위 하나만 */
function settle(s, now) {
  const first = s.list.find(x => !x.over)
  let moved = false
  const list = s.list.map(x => {
    const go = s.run && !x.over && (!s.one || x === first)
    if (go === !!x.endsAt || x.over) return x
    moved = true
    return go ? { ...x, endsAt: now + x.left } : { ...x, left: x.endsAt - now, endsAt: 0 }
  })
  return moved ? { ...s, list } : s
}
const make = (t, sec) => ({ id: newId(), t, secs: sec, left: sec * 1000, endsAt: 0, over: 0 })

export default {
  id: 'penalty',
  save: ['title', 'list', 'one'],
  init: () => ({ title: '', list: [], run: true, one: false }),
  demo: () => settle({ title: '벌칙', run: true, one: false, list: [{ ...make('존댓말', 600), left: 412e3 }, { ...make('냥체', 300), left: 96e3 }, { ...make('왼손으로만', 900), left: 871e3 }] }, Date.now()),
  view: s => ({ title: s.title, list: s.list, run: s.run }),
  tick(s, now, room, act) {
    const list = s.list.filter(x => !x.over || now - x.over < LINGER)
    const end = list.some(x => x.endsAt && now >= x.endsAt)
    if (end) act?.sfx.hit()
    const next = end || list.length !== s.list.length ? { ...s, list: list.map(x => (x.endsAt && now >= x.endsAt ? { ...x, left: 0, endsAt: 0, over: now } : x)) } : s
    return settle(next, now)
  },
  acts: ({ get, set }) => {
    const put = f => set(s => settle(f(s), Date.now()))
    return {
      put,
      // 같은 이름이면 시간만 더함
      push(t, sec) {
        put(s => {
          const x = s.list.find(y => y.t === t && !y.over)
          if (!x) return { ...s, run: s.list.length ? s.run : true, list: [...s.list, make(t, sec)] }
          const left = leftOf(x, Date.now()) + sec * 1000
          return { ...s, list: s.list.map(y => (y === x ? { ...y, secs: Math.max(y.secs, Math.ceil(left / 1000)), ...(y.endsAt ? { endsAt: Date.now() + left } : { left }) } : y)) }
        })
      },
      plus(id, sec) {
        put(s => ({ ...s, list: s.list.map(x => { if (x.id !== id) return x; const left = Math.max(1000, leftOf(x, Date.now()) + sec * 1000); return { ...x, secs: Math.max(x.secs, Math.ceil(left / 1000)), ...(x.endsAt ? { endsAt: Date.now() + left } : { left }) } }) }))
      },
      drop: id => put(s => ({ ...s, list: s.list.filter(x => x.id !== id) })),
      name: (id, t) => set({ list: get().list.map(x => (x.id === id ? { ...x, t } : x)) }),
    }
  },
  bar: (s, a) => ({
    main: !s.list.length ? { label: '시작', on: () => { const r = read(HINT); a.push(r.t, r.sec) } } : s.run ? { label: '멈춤', on: () => a.put(x => ({ ...x, run: false })) } : { label: '이어서', on: () => a.put(x => ({ ...x, run: true })) },
    left: s.list.length ? [{ icon: 'trash', tip: '모두 지우기', on: () => a.set({ list: [] }) }] : [],
    opts: [{ label: '줄어드는 차례', v: s.one, seg: [[false, '모두 같이'], [true, '하나씩']], on: one => a.put(x => ({ ...x, one })) }],
  }),
  line: v => { const now = Date.now(); return v.list.map(x => ({ t: x.t, v: x.over ? '끝' : clock(leftOf(x, now)), p: x.over ? null : leftOf(x, now) / (x.secs * 1000), on: x.over ? true : false })) },

  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.run, 200)
    const n = v.list.length
    const soon = v.list.filter(x => x.endsAt).sort((a, b) => a.endsAt - b.endsAt)[0]?.id
    // 맨 아래 한 줄은 새 벌칙 자리로 비워 둠
    const h = (S.ah * n) / (n + 1)
    const max = S.tall ? 110 : [300, 300, 220, 160][n] ?? 120
    const rowH = Math.min(max / .6, h / Math.max(1, n))
    const end = x => html`<button type="button" aria-label="1분 빼기" onClick=${() => act.plus(x.id, -60)}><${Icon} n="minus" /></button><button type="button" aria-label="1분 더하기" onClick=${() => act.plus(x.id, 60)}><${Icon} n="plus" /></button><button type="button" aria-label="지우기" onClick=${() => act.drop(x.id)}><${Icon} n="close" /></button>`
    return html`<${Frame} area cls="t-pen" title=${html`<${Field} v=${v} act=${act} k=title hint="벌칙" max=${24} cls="cut" />`} side=${!v.run && n > 0 && html`<span class="d2">멈춤</span>`}>
      <${Rows} rows=${v.list.map(x => ({ id: x.id, t: x.t, r: x.over ? '끝' : clock(leftOf(x, now)), p: leftOf(x, now) / (x.secs * 1000), on: x.over || x.id === soon, end: act && end(x), bind: act && { value: x.t, on: t => act.name(x.id, t), max: 16 } }))} w=${S.bw} h=${h} max=${max} />
      ${act && html`<${New} on=${act.push} top=${rowH * n} fs=${n ? rowH * .5 : 0} />`}
    <//>`
  },
  css: px(`
.t-pen .new { position: absolute; left: 0; }
.tall .t-pen .end { display: none; }
.t-pen .rws .end { order: -1; padding: 0; }
.t-pen .rws .t { order: -2; }
`),
}

/** 새 벌칙 한 줄. 이름과 시간을 같이 쓰고 Enter */
function New({ on, top, fs }) {
  const S = useStage()
  const [t, set] = useState('')
  const go = () => { const r = read(t); if (r) { on(r.t, r.sec); set('') } }
  return html`<div class="new" style=${`top:${u(top + (fs ? S.ah * .03 : S.ah * .18))};width:${u(S.bw)}`}><${Edit} value=${t} on=${set} hint=${HINT} max=${24} label="벌칙 이름과 시간" onKey=${e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go() } }} style=${`font-size:${u(fs ? Math.min(fs, 90) : fit(t || HINT, S.bw, S.ah * .5))};letter-spacing:-.045em`} /></div>`
}
