// 오늘 할 일. 지금 할 것 하나만 뒤집힘, 끝낸 것은 흐리게
import { html, Frame, Field, Rows, Icon, useStage, useList, items, item, px } from '../kit/ui.mjs'

const HINT = ['출석 부르기', '사연 읽기', '게임 두 판', '다음 방송 공지']
const own = list => (list.some(x => x.t.trim()) ? list : list.map((x, i) => ({ ...x, t: HINT[i] ?? '' })))
const real = list => list.filter(x => x.t.trim())

export default {
  id: 'today',
  save: ['title', 'list'],
  init: () => ({ title: '', list: items('', '', '', '') }),
  demo: () => ({ title: '오늘 할 일', list: [['출석 부르기', 1], ['시참 내전 세 판', 1], ['사연 읽기'], ['신곡 부르기'], ['다음 주 일정 공지']].map(([t, done]) => item(t, { done: !!done })) }),
  acts: ({ get, set, sfx }) => ({
    list: list => set({ list }),
    flip(id) { const s = get(); const list = own(s.list); const x = list.find(y => y.id === id); set({ list: list.map(y => (y === x ? { ...y, done: !y.done } : y)) }); if (!x.done) list.every(y => y === x || y.done || !y.t.trim()) ? sfx.hit() : sfx.pop() },
    done() { const x = real(own(get().list)).find(y => !y.done); if (x) this.flip(x.id) },
    again: () => set(s => ({ ...s, list: s.list.map(x => ({ ...x, done: false })) })),
  }),
  bar(s, a) {
    const left = real(own(s.list)).filter(x => !x.done).length
    return { left: [{ icon: 'reset', tip: '모두 되돌리기', on: a.again, off: s.list.every(x => !x.done) }], main: { label: left === 1 ? '다 했음' : '했음', on: () => a.done(), off: !left } }
  },
  line(v) { const l = real(v.list); const n = l.filter(x => x.done).length; const cur = l.find(x => !x.done); return [{ t: cur ? cur.t : v.title.trim() || '오늘 할 일', v: l.length && !cur ? '다 했음' : `${n} / ${l.length}`, p: l.length ? n / l.length : 0, on: (l.length > 0 && !cur) || undefined }] },
  Stage({ v, act }) {
    const S = useStage()
    const { bind, add } = useList(v.list, act?.list ?? (() => {}), { max: 30 })
    const list = act ? v.list : real(v.list)
    const cur = real(own(v.list)).find(x => !x.done)
    const n = real(v.list).length
    const all = n > 0 && !cur
    return html`<${Frame} area cls="t-today" title=${html`<${Field} v=${v} act=${act} k=title hint="오늘 할 일" max=${30} cls="cut" />`} side=${n > 0 && html`<span class=${all ? 'k' : ''}>${real(v.list).filter(x => x.done).length}<span class="d2"> / ${n}</span></span>`}>
      <${Rows} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 104} edit=${{ max: 40 }} add=${act && list.length < 30 && add}
        rows=${list.map((x, i) => ({ id: x.id, t: x.t, hint: HINT[i] ?? '할 일', bind: act && bind(x, i), on: x.id === cur?.id && !!x.t, dim: x.done, end: act && html`<button type="button" aria-label=${x.done ? '안 했음' : '했음'} onClick=${() => act.flip(x.id)}><${Icon} n=${x.done ? 'undo' : 'check'} /></button>` }))} /><//>`
  },
  css: px(`
.t-today .rws .d3 .cut { text-decoration: line-through; text-decoration-thickness: max(2px, .06em); }
`),
}
