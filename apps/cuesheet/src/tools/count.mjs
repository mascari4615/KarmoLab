// 카운터. 숫자를 누르면 1, 오른쪽 단추로 누르면 빼기
import { html, Frame, Blocks, Edit, Field, useStage, item } from '../kit/ui.mjs'

const make = (t = '', n = 0, goal = 0) => item(t, { n, goal })
const HINT = ['데스', '킬', '실수', '욕', '웃음', '물 마시기']

export default {
  id: 'count',
  save: ['title', 'list'],
  init: () => ({ title: '', list: [make()] }),
  demo: () => ({ title: '노데스 도전', list: [make('데스', 17), make('리트', 42)] }),
  acts: ({ get, set, sfx }) => {
    const put = (i, f) => set(s => ({ ...s, list: s.list.map((x, j) => (j === i ? { ...x, ...f(x) } : x)) }))
    return {
      put: (i, p) => put(i, () => p),
      add(i, d) { const x = get().list[i]; if (!x || x.n + d < 0) return; put(i, y => ({ n: y.n + d })); if (d > 0) x.goal && x.n + d === x.goal ? sfx.hit() : sfx.pop() },
      plus: (i, d) => put(i, x => ({ n: Math.max(0, x.n + d) })),
      zero: () => set(s => ({ ...s, list: s.list.map(x => ({ ...x, n: 0 })) })),
      many: n => set(s => ({ ...s, list: Array.from({ length: n }, (_, i) => s.list[i] ?? make()) })),
    }
  },
  key(e, a) { const m = /^(?:Digit|Numpad)([1-6])$/.exec(e.code); if (m) a.add(m[1] - 1, e.shiftKey ? -1 : 1) },
  bar: (s, a) => ({
    left: [{ icon: 'reset', tip: '0으로', on: a.zero, off: s.list.every(x => !x.n) }, s.list.length === 1 && { icon: 'minus', tip: '하나 빼기', on: () => a.add(0, -1), off: !s.list[0].n }],
    main: s.list.length === 1 ? { label: '+1', on: () => a.add(0, 1) } : s.list.map((x, i) => ({ label: x.t.trim() || HINT[i], on: () => a.add(i, 1) })),
    opts: [{ label: '몇 개', v: s.list.length, step: { min: 1, max: 6 }, on: a.many }, ...s.list.map((x, i) => ({ label: (x.t.trim() || HINT[i]) + ' 목표', v: x.goal, step: { min: 0, max: 99999 }, on: goal => a.put(i, { goal }) }))],
  }),
  line: v => v.list.map((x, i) => ({ t: x.t.trim() || HINT[i], v: x.n.toLocaleString('ko-KR'), p: x.goal ? Math.min(1, x.n / x.goal) : null, on: (x.goal > 0 && x.n >= x.goal) || undefined })),
  Stage({ v, act }) {
    const S = useStage()
    const n = v.list.length
    return html`<${Frame} title=${html`<${Field} v=${v} act=${act} k=title hint="카운터" max=${30} cls="cut" />`}>
      <${Blocks} cols=${S.tall ? (n > 3 ? 2 : 1) : n > 3 ? 3 : n} list=${v.list.map((x, i) => ({
        id: x.id, v: x.n, p: x.goal ? Math.min(1, x.n / x.goal) : 0, on: x.goal > 0 && x.n >= x.goal, note: x.goal > 0 && x.goal.toLocaleString('ko-KR'),
        label: `${x.t || HINT[i]} 더하기`, click: act && (() => act.add(i, 1)), alt: act && (() => act.add(i, -1)),
        t: html`<${Edit} value=${x.t} on=${act && (t => act.put(i, { t }))} hint=${HINT[i]} max=${12} cls="cut" />`,
      }))} /><//>`
  },
}
