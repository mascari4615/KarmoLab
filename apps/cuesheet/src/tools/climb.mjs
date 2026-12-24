// 하나씩 쌓기. 바로 앞보다 하나 많게 후원하면 한 칸 오름
import { html, Frame, Field, Tall, useStage } from '../kit/ui.mjs'

const won = n => n.toLocaleString('ko-KR')

export default {
  id: 'climb',
  save: ['title', 'unit', 'goal', 'down'],
  // unit 한 칸이 몇 원, down 하나 적게 후원하면 내려감
  init: () => ({ title: '', phase: 'idle', n: 0, who: '', best: 0, unit: 100, goal: 0, down: true, log: [] }),
  demo: () => ({ title: '100까지', phase: 'open', n: 37, who: '새벽고래', best: 41, unit: 100, goal: 100, down: true, log: [30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 40, 39, 38, 37, 36, 35, 34, 33, 34, 35, 36, 37] }),
  view: s => ({ ...s, log: s.log.slice(-40) }),
  open: s => s.phase === 'open',
  chat(s, m, room, live) {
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
    reset: () => set({ n: 0, who: '', best: 0, log: [] }),
  }),
  bar: (s, a) => ({
    main: s.phase === 'open' ? { label: '그만 받기', on: a.stop } : { label: '시작', on: a.start },
    left: [{ icon: 'reset', tip: '0으로', on: a.reset, off: !s.n }],
    right: [{ word: '-1', tip: '한 칸 내리기', on: () => a.step(-1), off: !s.n }, { word: '+1', tip: '한 칸 올리기', on: () => a.step(1) }],
    opts: [
      { label: '한 칸 (원)', v: s.unit, step: { min: 1, max: 1e5, by: 100 }, on: unit => a.set({ unit }) },
      { label: '목표 (0은 없음)', v: s.goal, step: { min: 0, max: 9999, by: 10 }, on: goal => a.set({ goal }) },
      { label: '하나 적으면 내려감', v: s.down, on: down => a.set({ down }) },
    ],
  }),
  line: v => [{ t: v.title.trim() || '하나씩 쌓기', v: v.n, p: v.goal ? Math.min(1, v.n / v.goal) : null }, { t: '다음', v: v.n + 1, on: true }, v.who && { t: v.who }],

  Stage({ v, act }) {
    const S = useStage()
    const top = Math.max(1, ...v.log)
    const low = Math.max(0, Math.min(...(v.log.length ? v.log : [0])) - 2)
    const list = v.log.map((n, i) => ({ id: i, p: (n - low) / (top - low || 1), on: i === v.log.length - 1 }))
    return html`<${Frame} title=${html`<${Field} v=${v} act=${act} k=title hint="하나씩 쌓기" max=${24} cls="cut" />`} side=${html`<span class="k">다음 ${won(v.n + 1)}</span>`}>
      <${Tall} t=${won(v.n)} list=${list} most=${S.mini ? 24 : 40} side=${[v.who && !S.mini && [v.who], v.best > v.n && [won(v.best), '최고', true]]} />
    <//>`
  },
}
const step = (s, n, who) => ({ ...s, n, who, best: Math.max(s.best, n), log: [...s.log, n].slice(-300) })
