// 점수판. 숫자를 누르면 1점, 오른쪽 단추로 누르면 빼기
import { html, Frame, Blocks, Edit, Field, useStage, item, items } from '../kit/ui.mjs'

export default {
  id: 'score',
  save: ['title', 'note', 'sides'],
  init: () => ({ title: '', note: '', sides: items('', '').map(x => ({ ...x, n: 0 })) }),
  demo: () => ({ title: '결승 5판 3선승', note: '4세트', sides: [item('새벽팀', { n: 2 }), item('노을팀', { n: 1 })] }),
  acts: ({ get, set, sfx }) => ({
    name: (i, t) => set(s => ({ ...s, sides: s.sides.map((x, j) => (j === i ? { ...x, t } : x)) })),
    add(i, d) { const s = get(); if (!s.sides[i] || s.sides[i].n + d < 0) return; set({ sides: s.sides.map((x, j) => (j === i ? { ...x, n: x.n + d } : x)) }); if (d > 0) sfx.pop() },
    swap: () => set(s => ({ ...s, sides: [...s.sides].reverse() })),
    zero: () => set(s => ({ ...s, sides: s.sides.map(x => ({ ...x, n: 0 })) })),
    many: n => set(s => ({ ...s, sides: Array.from({ length: n }, (_, i) => s.sides[i] ?? item('', { n: 0 })) })),
  }),
  // 숫자 키 1 2 3 4 는 그 편 1점, Shift 와 함께면 빼기
  key(e, a) { const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code); if (m) a.add(m[1] - 1, e.shiftKey ? -1 : 1) },
  bar: (s, a) => ({
    left: [{ icon: 'reset', tip: '0점으로', on: a.zero, off: s.sides.every(x => !x.n) }, { icon: 'swap', tip: '자리 바꾸기', on: a.swap }],
    main: s.sides.map((x, i) => ({ label: `${x.t.trim() || `${i + 1}팀`} +1`, on: () => a.add(i, 1) })),
    opts: [{ label: '편', v: s.sides.length, step: { min: 2, max: 4 }, on: a.many }],
  }),
  line(v) { const top = Math.max(...v.sides.map(x => x.n)); const lead = v.sides.filter(x => x.n === top).length === 1; return v.sides.map((x, i) => ({ t: x.t.trim() || `${i + 1}팀`, v: x.n, on: top > 0 && lead && x.n === top })) },
  Stage({ v, act }) {
    const S = useStage()
    const top = Math.max(...v.sides.map(x => x.n))
    const lead = top > 0 && v.sides.filter(x => x.n === top).length === 1
    return html`<${Frame} title=${html`<${Field} v=${v} act=${act} k=title hint="경기 이름" max=${30} cls="cut" />`} side=${html`<${Field} v=${v} act=${act} k=note hint="1세트" max=${10} />`}>
      <${Blocks} cols=${S.tall ? 1 : v.sides.length} list=${v.sides.map((x, i) => ({
        id: x.id, v: x.n, p: 1, on: lead && x.n === top, label: `${x.t || i + 1} 1점`, click: act && (() => act.add(i, 1)), alt: act && (() => act.add(i, -1)),
        t: html`<${Edit} value=${x.t} on=${act && (t => act.name(i, t))} hint=${`${i + 1}팀`} max=${16} cls="cut" />`,
      }))} /><//>`
  },
}
