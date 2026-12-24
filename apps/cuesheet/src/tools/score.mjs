// 점수판. 숫자를 누르면 1점, 오른쪽 단추로 누르면 빼기
import { html, Frame, Blocks, Edit, Field, u, fit, useStage, item, items } from '../kit/ui.mjs'
import { short } from '../lib/crop.mjs'

export default {
  id: 'score',
  save: ['title', 'note', 'sides'],
  // from 은 어느 편 나누기에서 온 편인지 (lib/match.mjs). 같은 것을 다시 넘기면 점수를 남김
  init: () => ({ title: '', note: '', sides: items('', '').map(x => ({ ...x, n: 0 })), from: null }),
  demo: () => ({ title: '결승 5판 3선승', note: '4세트', sides: [item('새벽팀', { n: 2 }), item('노을팀', { n: 1 })], from: null }),
  acts: ({ get, set, sfx }) => ({
    name: (i, t) => set(s => ({ ...s, sides: s.sides.map((x, j) => (j === i ? { ...x, t } : x)) })),
    add(i, d) { const s = get(); if (!s.sides[i] || s.sides[i].n + d < 0) return; set({ sides: s.sides.map((x, j) => (j === i ? { ...x, n: x.n + d } : x)) }); if (d > 0) sfx.pop() },
    // 안 쓴 이름은 자리에서 나온 것이라 함께 옮김. 1팀의 점수가 2팀으로 바뀌어 보이지 않게
    swap: () => set(s => ({ ...s, sides: s.sides.map((x, i) => (x.t.trim() ? x : { ...x, t: `${i + 1}팀` })).reverse() })),
    zero: () => set(s => ({ ...s, sides: s.sides.map(x => ({ ...x, n: 0 })) })),
    many: n => set(s => ({ ...s, sides: Array.from({ length: n }, (_, i) => s.sides[i] ?? item('', { n: 0 })) })),
  }),
  // 숫자 키 1 2 3 4 는 그 편 1점, Shift 와 함께면 빼기
  key(e, a) { const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code); if (m) a.add(m[1] - 1, e.shiftKey ? -1 : 1) },
  bar: (s, a) => ({
    left: [{ icon: 'reset', tip: '처음으로', on: a.zero, off: s.sides.every(x => !x.n) }, { icon: 'swap', tip: '자리 바꾸기', on: a.swap }],
    main: s.sides.map((x, i) => ({ label: `${short(x.t.trim() || `${i + 1}팀`, s.sides.length > 3 ? 6 : 12)} +1`, on: () => a.add(i, 1) })),
    opts: [{ label: '편', v: s.sides.length, step: { min: 2, max: 4 }, on: a.many }],
  }),
  line(v) { const top = Math.max(...v.sides.map(x => x.n)); const lead = v.sides.filter(x => x.n === top).length === 1; return v.sides.map((x, i) => ({ t: x.t.trim() || `${i + 1}팀`, v: x.n, on: top > 0 && lead && x.n === top })) },
  Stage({ v, act }) {
    const S = useStage()
    const top = Math.max(...v.sides.map(x => x.n))
    const lead = top > 0 && v.sides.filter(x => x.n === top).length === 1
    const cols = S.tall ? 1 : v.sides.length
    // 이름은 모두 같은 크기라 그 아래 수도 한 줄에 섬. 긴 이름은 하한까지 줄이고 그래도 넘치면 말줄임
    const w = S.w / cols
    const name = u(Math.min(...v.sides.map((x, i) => fit(x.t || `${i + 1}팀`, w - Math.min(S.pad, w * .1) - S.pad - 8, S.mini ? 56 : 88, S.mini ? 34 : 48, 600, -.03))))
    return html`<${Frame} title=${html`<${Field} v=${v} act=${act} k=title def="점수판" max=${30} cls="cut" />`} side=${html`<${Field} v=${v} act=${act} k=note hint=${top ? '' : '1세트'} max=${10} />`}>
      <${Blocks} cols=${cols} list=${v.sides.map((x, i) => ({
        id: x.id, v: x.n, p: 1, on: lead && x.n === top, label: `${x.t || i + 1} 1점`, click: act && (() => act.add(i, 1)), alt: act && (() => act.add(i, -1)),
        t: html`<${Edit} value=${x.t} on=${act && (t => act.name(i, t))} def=${`${i + 1}팀`} max=${16} cls="cut" style=${`letter-spacing:-.03em;font-size:min(1em,${name})`} />`,
      }))} /><//>`
  },
}
