// 벌칙 타이머. 이름 붙은 시간이 여러 개 같이 줄어듦
import { html, Frame, Field, Edit, Rows, Icon, u, fit, useStage, useState, useNow, clock, readTime, newId, px } from '../kit/ui.mjs'
import { effect } from '../lib/effect.mjs'

const NAME = '벌칙'
const HINT = '냥체 5분'
const LINGER = 5000   // 끝난 것이 화면에 남는 시간
/** "냥체 5분", "10분 동안 존댓말" 을 { t, sec } 로. 시간이 없으면 5분, 이름이 없으면 벌칙 */
export function read(text) {
  // 룰렛에서 온 "+5분" 은 더하기가 아니라 그만큼 하기
  const t = text.trim().replace(/^\+\s*(?=\d)/, '')
  if (!t) return null
  const e = effect(t)
  if (e?.hold) return { t: e.hold, sec: e.sec || 300 }
  const sec = readTime(t)
  return sec ? { t: NAME, sec } : { t, sec: 300 }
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
  demo: () => settle({ title: '', run: true, one: false, list: [{ ...make('존댓말', 600), left: 412e3 }, { ...make('냥체', 300), left: 96e3 }, { ...make('왼손으로만', 900), left: 871e3 }] }, Date.now()),
  view: s => ({ title: s.title, list: s.list, run: s.run }),
  tick(s, now, room, act) {
    const list = s.list.filter(x => !x.over || now - x.over < LINGER)
    const end = list.some(x => x.endsAt && now >= x.endsAt)
    if (end) act?.sfx.hit()
    const next = end || list.length !== s.list.length ? { ...s, list: list.map(x => (x.endsAt && now >= x.endsAt ? { ...x, left: 0, endsAt: 0, over: now } : x)) } : s
    return settle(next, now)
  },
  // 멈춤을 되돌리면 멈췄던 데서부터 이어서. 그새 지난 시간은 안 셈
  undo: (back, cur) => (back.run && !cur.run ? settle({ ...cur, run: true }, Date.now()) : back),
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
        put(s => ({ ...s, list: s.list.map(x => { if (x.id !== id || (x.over && sec < 0)) return x; const left = Math.max(1000, leftOf(x, Date.now()) + sec * 1000); return { ...x, over: 0, secs: Math.max(x.secs, Math.ceil(left / 1000)), ...(x.endsAt ? { endsAt: Date.now() + left } : { left }) } }) }))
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
  line: v => { const now = Date.now(); return v.list.length ? v.list.map(x => ({ t: x.t, v: x.over ? '끝' : clock(leftOf(x, now)), p: x.over ? null : leftOf(x, now) / (x.secs * 1000), on: x.over ? true : false })) : [{ t: v.title.trim() || NAME, v: '없음' }] },

  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.run, 200)
    // 세로 화면에는 마우스를 올릴 자리가 없어 누른 줄 아래에 버튼을 펼침
    const [open, setOpen] = useState(null)
    const n = v.list.length
    const soon = v.list.filter(x => x.endsAt).sort((a, b) => a.endsAt - b.endsAt)[0]?.id
    // 뒤집히는 줄은 하나. 막 끝난 것이 있으면 그 줄이 먼저
    const ended = v.list.some(x => x.over)
    const spread = act && S.tall && v.list.some(x => x.id === open)
    const lines = n + (spread ? 1 : 0)
    // 맨 아래 한 줄은 새 벌칙 자리로 비워 둠
    const h = (S.ah * lines) / (lines + 1)
    const max = S.tall ? 110 : [300, 300, 220, 160][n] ?? 120
    const rowH = Math.min(max / .6, h / Math.max(1, lines))
    const end = x => html`<button type="button" aria-label="1분 빼기" onClick=${() => act.plus(x.id, -60)}><${Icon} n="minus" /></button><button type="button" aria-label="1분 더하기" onClick=${() => act.plus(x.id, 60)}><${Icon} n="plus" /></button><button type="button" aria-label="지우기" onClick=${() => act.drop(x.id)}><${Icon} n="close" /></button>`
    const bind = x => ({ value: x.t, on: t => act.name(x.id, t), max: 16 })
    const row = x => ({
      id: x.id, t: x.t, r: x.over ? '끝' : clock(leftOf(x, now)), p: x.over ? 1 : leftOf(x, now) / (x.secs * 1000), on: !!x.over || (!ended && x.id === soon),
      ...(!act ? {} : S.tall ? { click: e => e.target.tagName !== 'INPUT' && setOpen(open === x.id ? null : x.id), ...(open === x.id ? { bind: bind(x) } : {}) } : { end: end(x), bind: bind(x) }),
    })
    const more = x => ({ id: x.id + '-do', t: '', end: html`<button type="button" onClick=${() => act.plus(x.id, -60)}>-1분</button><button type="button" onClick=${() => act.plus(x.id, 60)}>+1분</button><button type="button" onClick=${() => act.drop(x.id)}>지우기</button>` })
    const rows = v.list.flatMap(x => (spread && x.id === open ? [row(x), more(x)] : [row(x)]))
    return html`<${Frame} area cls="t-pen" title=${html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${24} cls="cut" />`} side=${!v.run && n > 0 && html`<span class="d2">멈춤</span>`}>
      <${Rows} rows=${rows} w=${S.bw} h=${h} max=${max} />
      ${act && html`<${New} key=${n ? 'more' : 'first'} on=${act.push} top=${rowH * lines} fs=${n ? rowH * .5 : 0} />`}
    <//>`
  },
  css: px(`
.t-pen .new { position: absolute; left: 0; }
/* 아이콘 둘레의 빈칸만큼 당겨 글과 왼쪽 선을 맞춤 */
.t-pen .new > button { display: block; margin-left: -.2em; color: var(--fg3); }
.t-pen .new > button:hover { color: var(--fg); }
.t-pen .rws .end { order: -1; padding: 0; }
.t-pen .rws .t { order: -2; }
.t-pen li[data-k$="-do"] .end { left: var(--bl); gap: 1em; font-size: .7em; opacity: 1; pointer-events: auto; }
`),
}

/** 새 벌칙 한 줄. 이름과 시간을 같이 쓰고 Enter. 벌칙이 있을 때는 더하기만 두고, 누르면 열림 */
function New({ on, top, fs }) {
  const S = useStage()
  const [t, set] = useState('')
  const [open, setOpen] = useState(!fs)
  const go = () => { const r = read(t); if (r) { on(r.t, r.sec); set('') } }
  const size = fs ? Math.min(fs, 90) : fit(t || HINT, S.bw, S.ah * .5)
  return html`<div class="new" style=${`top:${u(top + (fs ? S.ah * .03 : S.ah * .18))};width:${u(S.bw)};font-size:${u(size)}`}>${open
    ? html`<${Edit} value=${t} on=${set} auto=${fs > 0} hint=${HINT} max=${24} label="벌칙 이름과 시간" onBlur=${() => fs && !t.trim() && setOpen(false)} onKey=${e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go() } else if (e.key === 'Escape') e.target.blur() }} style=${`letter-spacing:-.045em`} />`
    : html`<button type="button" aria-label="벌칙 더하기" onClick=${() => setOpen(true)}><${Icon} n="plus" /></button>`}</div>`
}
