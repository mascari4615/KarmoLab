// 오늘 할 일. 지금 할 것 하나만 뒤집힘, 끝낸 것은 흐리게
import { html, Frame, Field, Rows, Icon, useStage, useList, useRef, useEffect, items, item, px } from '../kit/ui.mjs'
import { near, bring } from '../lib/near.mjs'
import { Only } from '../lib/only.mjs'
import { titleFit } from '../lib/title.mjs'

const NAME = '오늘 할 일'
const HINT = ['출석 부르기', '사연 읽기', '게임 두 판', '다음 방송 공지']
const own = list => (list.some(x => x.t.trim()) ? list : HINT.map((t, i) => ({ ...(list[i] ?? item('')), t, done: false })))
const real = list => list.filter(x => x.t.trim())

export default {
  id: 'today',
  save: ['title', 'list'],
  init: () => ({ title: '', list: items('', '', '', '') }),
  demo: () => ({ title: '', list: [['출석 부르기', 1], ['시참 내전 세 판', 1], ['사연 읽기'], ['신곡 부르기'], ['다음 주 일정 공지']].map(([t, done]) => item(t, { done: !!done })) }),
  acts: ({ get, set, sfx }) => ({
    list: list => set({ list }),
    flip(id) { const s = get(); const list = own(s.list); const x = list.find(y => y.id === id); set({ list: list.map(y => (y === x ? { ...y, done: !y.done } : y)) }); if (!x.done) list.every(y => y === x || y.done || !y.t.trim()) ? sfx.hit() : sfx.pop() },
    // 하나도 안 쓰고 누르면 흐리게 보이던 예시가 그대로 들어감
    start: () => set(s => ({ ...s, list: own(s.list) })),
    done() { const x = real(own(get().list)).find(y => !y.done); if (x) this.flip(x.id) },
    again: () => set(s => ({ ...s, list: s.list.map(x => ({ ...x, done: false })) })),
  }),
  bar(s, a) {
    const l = real(s.list)
    const left = l.filter(x => !x.done).length
    return {
      main: !l.length ? { label: '시작', on: a.start } : left ? { label: left === 1 ? '다 했음' : '했음', on: () => a.done() } : { label: '처음으로', on: a.again },
      left: left && left < l.length ? [{ icon: 'reset', tip: '처음으로', on: a.again }] : [],
      opts: [{ btn: '모두 지우기', icon: 'trash', off: !l.length, on: () => a.set({ list: items('', '', '', '') }) }],
    }
  },
  line(v) { const l = real(v.list); const n = l.filter(x => x.done).length; const cur = l.find(x => !x.done); return [{ t: cur ? cur.t : v.title.trim() || NAME, v: l.length && !cur ? '다 했음' : `${n} / ${l.length}`, p: l.length ? n / l.length : 0, on: (l.length > 0 && !cur) || undefined }] },
  Stage({ v, act }) {
    const S = useStage()
    const { bind, add } = useList(v.list, act?.list ?? (() => {}), { max: 30 })
    const list = act ? v.list : real(v.list)
    const cur = real(v.list).find(x => !x.done)
    const n = real(v.list).length
    const ok = n - real(v.list).filter(x => !x.done).length
    const box = useRef()
    useEffect(() => { const ul = act && box.current?.querySelector('ul'); bring(ul, ul?.querySelector('li.k')) }, [cur?.id])
    if (!act && !n) return html`<${Only} t=${v.title.trim() || NAME} />`
    const all = n > 0 && !cur
    const rows = list.map((x, i) => ({ id: x.id, t: x.t, hint: HINT[i] ?? '할 일', bind: act && bind(x, i), on: x.id === cur?.id, dim: x.done, end: act && html`<button type="button" aria-label=${x.done ? '안 했음' : '했음'} title=${x.done ? '안 했음' : '했음'} onClick=${() => act.flip(x.id)}><${Icon} n=${x.done ? 'undo' : 'check'} /></button>` }))
    return html`<${Frame} area flip=${all} cls="t-today" title=${html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${30} cls="cut" style=${titleFit(S, v.title.trim() || NAME, { side: `${ok} / ${n}` })} />`} side=${n > 0 && html`${ok}<span class="d2"> / ${n}</span>`}>
      <div ref=${box}><${Rows} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 104} edit=${{ max: 40 }} add=${act && list.length < 30 && add} rows=${act ? rows : near(rows, rows.findIndex(x => x.on), S.ah, S.mini ? 34 : 48, { most: S.mini ? 5 : Infinity })} /></div><//>`
  },
  css: px(`
.t-today .rws .d3:not([data-k=more]) .cut { text-decoration: line-through; text-decoration-thickness: max(2px, .06em); }
`),
}
