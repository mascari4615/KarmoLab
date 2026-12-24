// 순서 정하기. 섞어서 차례를 내고, 지금 차례만 뒤집힘
import { html, Frame, Field, Rows, useStage, useList, useNow, items, item } from '../kit/ui.mjs'
import { shuffle } from '../lib/rand.mjs'

const HINT = ['새벽고래', '구름감자', '겨울딸기', '라면참새']
const real = list => list.filter(x => x.t.trim())
const GAP = 130   // 한 줄씩 나오는 간격 (ms)

export default {
  id: 'order',
  // out 섞인 결과, at 섞은 때, open 하나씩 열 때 열린 수, cur 지금 차례 (-1 은 아직)
  init: room => ({ title: '', list: room.people.length ? room.people.slice(0, 100).map(p => item(p.t)) : items('', '', '', ''), out: null, at: 0, step: false, open: 0, cur: -1 }),
  demo: () => ({ title: '노래 순서', list: [], out: ['겨울딸기', '새벽고래', '노을젤리', '라면참새', '구름감자', '민트수달'].map(t => item(t)), at: 0, step: false, open: 6, cur: 1 }),
  acts: ({ get, set, room, sfx }) => ({
    list: list => set({ list }),
    fill: () => set({ list: room.get().people.slice(0, 100).map(p => item(p.t)), out: null }),
    mix() { const s = get(); const l = real(s.list); const out = shuffle(l.length ? l : s.list.map((x, i) => ({ ...x, t: HINT[i] ?? '' })).filter(x => x.t)); set({ out, at: Date.now(), open: s.step ? 0 : out.length, cur: -1 }); sfx.hit() },
    reveal() { const s = get(); set({ open: s.open + 1 }); s.open + 1 === s.out.length ? sfx.hit() : sfx.count() },
    next() { set(s => ({ ...s, cur: s.cur + 1 })); sfx.pop() },
    to: cur => set({ cur }),
    edit: () => set(s => ({ ...s, list: s.list.length ? s.list : s.out.map(x => ({ ...x })), out: null, cur: -1 })),
  }),
  bar(s, a, room) {
    if (!s.out) return { left: [{ icon: 'people', tip: '명단으로 채우기', on: a.fill, off: !room.people.length }], main: { label: '섞기', on: a.mix }, opts: [{ label: '열기', v: s.step, seg: [[false, '한 번에'], [true, '하나씩']], on: step => a.set({ step }) }] }
    const main = s.open < s.out.length ? { label: `${s.open + 1}번 열기`, on: a.reveal } : s.cur < s.out.length - 1 ? { label: s.cur < 0 ? '첫 차례' : '다음 차례', on: a.next } : { label: '다시 섞기', on: a.mix }
    return { left: [{ icon: 'edit', tip: '고치기', on: a.edit }], main, right: main.on === a.mix ? [] : [{ icon: 'shuffle', tip: '다시 섞기', on: a.mix }] }
  },
  line(v) { const at = v.cur < 0 ? null : v.out?.[v.cur]; const next = v.out?.[v.cur + 1]; return v.out && v.open >= v.out.length ? [at && { t: '지금', v: at.t, on: true }, next && { t: '다음', v: next.t }] : [{ t: v.title.trim() || '순서', v: (v.out ?? real(v.list)).length + '명' }] },
  Stage({ v, act }) {
    const S = useStage()
    const { bind, add } = useList(v.list, act?.list ?? (() => {}), { max: 100 })
    const live = v.out && !v.step ? v.at + v.out.length * GAP : 0
    const now = useNow(live > Date.now(), 60)
    const title = html`<${Field} v=${v} act=${act} k=title hint="순서" max=${30} cls="cut" />`
    const n = (v.out ?? v.list).length
    const cols = S.tall ? 1 : n > 16 ? 3 : n > 7 ? 2 : 1
    if (!v.out) return html`<${Frame} area title=${title} side=${real(v.list).length > 0 && html`<span class="d2">${real(v.list).length}명</span>`}>
      <${Rows} w=${S.bw} h=${S.ah} cols=${cols} max=${S.mini ? 60 : 104} edit=${{ max: 24 }} add=${act && add} rows=${v.list.map((x, i) => ({ id: x.id, t: x.t, hint: HINT[i] ?? '이름', bind: act && bind(x, i) }))} /><//>`
    const shown = v.step ? v.open : Math.floor((now - v.at) / GAP)
    return html`<${Frame} area title=${title}>
      <${Rows} w=${S.bw} h=${S.ah} cols=${cols} max=${S.mini ? 60 : 104} rows=${v.out.map((x, i) => ({ id: x.id, n: i + 1, t: i < shown || !v.at ? x.t : '', on: i === v.cur, dim: i < v.cur, click: act && v.open >= n && (() => act.to(i)) }))} /><//>`
  },
}
