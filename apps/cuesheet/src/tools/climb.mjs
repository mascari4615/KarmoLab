// 후원 계단. 바로 앞보다 한 칸 많게 후원하면 오름
import { html, Frame, Field, Edit, Tall, useStage, px } from '../kit/ui.mjs'

const NAME = '후원 계단'
const comma = n => n.toLocaleString('ko-KR')
/** 다음에 내야 하는 금액. 칸 수만 보이면 얼마인지 모름 */
const next = v => comma((v.n + 1) * v.unit) + '원'
const digits = t => Math.max(1, Math.min(1e6, Number(String(t).replace(/\D/g, '')) || 1))
/** 목표에 닿으면 받기를 멈춰, 한 칸 적은 후원이 다 오른 것을 도로 내리지 않게 */
const step = (s, n, who) => ({ ...s, n, who, best: Math.max(s.best, n), log: [...s.log, n].slice(-300), phase: s.goal && s.n < s.goal && n >= s.goal ? 'done' : s.phase === 'done' ? 'idle' : s.phase })

export default {
  id: 'climb',
  save: ['title', 'unit', 'goal', 'down'],
  // phase idle | open 받는 중 | done 목표에 닿음. unit 한 칸이 몇 원, down 하나 적게 후원하면 내려감
  init: () => ({ title: '', phase: 'idle', n: 0, who: '', best: 0, unit: 100, goal: 0, down: true, log: [] }),
  demo: () => ({ title: '100까지', phase: 'open', n: 37, who: '새벽고래', best: 41, unit: 100, goal: 100, down: true, log: [30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 40, 39, 38, 37, 36, 35, 34, 33, 34, 35, 36, 37] }),
  view: s => ({ ...s, log: s.log.slice(-40) }),
  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open' || !m.pay || m.pay % s.unit) return s
    const k = m.pay / s.unit
    return k === s.n + 1 || (s.down && s.n > 1 && k === s.n - 1) ? step(s, k, m.name) : s
  },
  say: (s, rnd) => (rnd() < .22 ? { pay: (s.n + (rnd() < .8 ? 1 : -1)) * s.unit } : null),
  rate: 3,
  acts: ({ get, set, sfx }) => ({
    start: () => set({ phase: 'open' }),
    stop: () => set({ phase: 'idle' }),
    step(d) { const s = get(); if (s.n + d < 0) return; set(x => step(x, x.n + d, '')); d > 0 && s.goal === s.n + d ? sfx.hit() : sfx.pop() },
    reset: () => set(s => ({ ...s, phase: s.phase === 'done' ? 'idle' : s.phase, n: 0, who: '', best: 0, log: [] })),
  }),
  bar: (s, a) => ({
    main: s.phase === 'open' ? { label: '마감', on: a.stop } : { label: s.n ? '이어서' : '시작', on: a.start },
    left: [{ icon: 'reset', tip: '처음으로', on: a.reset, off: !s.n }],
    right: [{ word: '-1', tip: '한 칸 내리기', on: () => a.step(-1), off: !s.n }, { word: '+1', tip: '한 칸 올리기', on: () => a.step(1) }],
    opts: [
      { label: '한 칸 금액', v: s.unit, step: { min: 1, max: 1e5, by: 100, unit: '원' }, on: unit => a.set({ unit }) },
      { label: '목표', v: s.goal, step: { min: 0, max: 9999, by: 10, unit: '칸', none: '없음' }, on: goal => a.set({ goal }) },
      { label: '한 칸 적으면 내려감', v: s.down, on: down => a.set({ down }) },
    ],
  }),
  line: v => [{ t: v.title.trim() || NAME, v: comma(v.n), p: v.goal ? Math.min(1, v.n / v.goal) : null, on: v.phase === 'done' || undefined }, v.phase === 'open' && { t: '다음', v: next(v), on: true }, v.who && { t: v.who }],

  Stage({ v, act }) {
    const S = useStage()
    const top = Math.max(1, ...v.log)
    const low = Math.max(0, Math.min(...(v.log.length ? v.log : [0])) - 2)
    const list = v.log.map((n, i) => ({ id: i, p: (n - low) / (top - low || 1), on: i === v.log.length - 1 }))
    const unit = v.phase === 'idle' && html`<span class="d2">한 칸 <${Edit} value=${comma(v.unit)} on=${act && (t => act.set({ unit: digits(t) }))} max=${9} label="한 칸 금액" />원</span>`
    return html`<${Frame} cls="t-climb" flip=${v.phase === 'done'} title=${html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${24} cls="cut" />`} say=${`다음 ${next(v)}`} side=${unit}>
      <${Tall} t=${comma(v.n)} unit="칸" list=${list} most=${S.mini ? 24 : 40} room=${v.n < 1000 ? 1 : S.mini ? .56 : .75} side=${[v.who && [v.who, S.mini ? '' : '방금'], v.best > v.n && [comma(v.best), '최고', true]]} />
    <//>`
  },
  // 긴 이름이 화면 밖으로 밀려나지 않고 줄임표로 끝나게
  css: px(`
.t-climb .tl .n { flex: none; }
.t-climb .tl .t { grid-template-columns: minmax(0, 1fr); }
`),
}
