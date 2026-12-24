// 순서 정하기. 섞어서 차례를 내고, 지금 차례를 크게
import { html, Frame, Field, Rows, Split, Big, useStage, useList, useNow, items, item, u, px } from '../kit/ui.mjs'
import { shuffle } from '../lib/rand.mjs'
import { cutRows, fitRows } from '../lib/crowd.mjs'

const HINT = ['새벽고래', '구름감자', '겨울딸기', '라면참새']
const real = list => list.filter(x => x.t.trim())
/** 섞을 이름. 둘이 안 되면 빈 줄은 흐리게 보이던 예시로 */
const filled = list => { const l = real(list); return l.length > 1 ? l : Array.from({ length: Math.max(4, list.length) }, (_, i) => list[i] ?? item()).map((x, i) => ({ ...x, t: x.t.trim() || HINT[i] || '' })).filter(x => x.t) }
const GAP = 130   // 한 줄씩 나오는 간격 (ms)

export default {
  id: 'order',
  // out 섞인 결과, at 섞은 때, open 하나씩 열 때 열린 수, cur 지금 차례 (-1 은 아직)
  init: room => ({ title: '', list: room.people.length ? room.people.slice(0, 100).map(p => item(p.t)) : items('', '', '', ''), out: null, at: 0, step: false, open: 0, cur: -1 }),
  demo: () => ({ title: '노래 순서', list: [], out: ['겨울딸기', '새벽고래', '노을젤리', '라면참새', '구름감자', '민트수달'].map(t => item(t)), at: 0, step: false, open: 6, cur: 1 }),
  // 아직 안 연 이름은 보내지 않음. 번호에서도 누구인지 알 수 없게
  view: s => ({ ...s, list: s.out ? [] : s.list, out: s.out?.map((x, i) => (i < s.open ? x : { id: 'no' + i, t: '' })) ?? null }),
  acts: ({ get, set, room, sfx }) => ({
    list: list => set({ list }),
    fill: () => set({ list: room.get().people.slice(0, 100).map(p => item(p.t)), out: null }),
    mix() { const s = get(); const out = shuffle(s.list.length ? filled(s.list) : s.out); set({ out, at: Date.now(), open: s.step ? 0 : out.length, cur: -1 }); sfx.hit() },
    reveal() { const s = get(); set({ open: s.open + 1 }); s.open + 1 === s.out.length ? sfx.hit() : sfx.count() },
    next() { set(s => ({ ...s, cur: s.cur + 1 })); sfx.pop() },
    to: cur => set({ cur }),
    edit: () => set(s => ({ ...s, list: s.list.length ? s.list : s.out.map(x => ({ ...x })), out: null, cur: -1 })),
  }),
  bar(s, a, room) {
    if (!s.out) return { left: [{ icon: 'people', tip: '명단으로 채우기', on: a.fill, off: !room.people.length }], main: { label: '섞기', on: a.mix }, opts: [{ label: '이름 열기', v: s.step, seg: [[false, '한 번에'], [true, '하나씩']], on: step => a.set({ step }) }] }
    const main = s.open < s.out.length ? { label: `${s.open + 1}번 열기`, on: a.reveal } : s.cur < s.out.length - 1 ? { label: s.cur < 0 ? '첫 차례' : '다음 차례', on: a.next } : { label: '다시 섞기', on: a.mix }
    return { left: [{ icon: 'edit', tip: '고치기', on: a.edit }, s.cur >= 0 && { icon: 'left', tip: '앞 차례', on: () => a.to(s.cur - 1) }], main, right: main.on === a.mix ? [] : [{ icon: 'shuffle', tip: '다시 섞기', on: a.mix }] }
  },
  line(v) { const at = v.cur < 0 ? null : v.out?.[v.cur]; const next = v.out?.[v.cur + 1]; return v.out && v.open >= v.out.length ? [at && { t: '지금', v: at.t, on: true }, next && { t: '다음', v: next.t }] : [{ t: v.title.trim() || '순서', v: (v.out ?? real(v.list)).length + '명' }] },
  Stage({ v, act }) {
    const S = useStage()
    const { bind, add } = useList(v.list, act?.list ?? (() => {}), { max: 100 })
    const live = v.out && !v.step ? v.at + v.out.length * GAP : 0
    const now = useNow(live > Date.now(), 60)
    const title = html`<${Field} v=${v} act=${act} k=title def="순서" max=${30} cls="cut" />`
    const lo = S.mini ? 34 : 48
    const max = S.mini ? 60 : 124
    const n = (v.out ?? v.list).length
    const cols = S.tall ? (n > 14 ? 2 : 1) : n > 16 ? 3 : n > 5 ? 2 : 1
    const list = { w: S.bw, h: S.ah, cols, max, min: lo, gap: S.mini ? 40 : 96 }
    if (!v.out) {
      const rows = v.list.map((x, i) => ({ id: x.id, t: x.t, hint: HINT[i] ?? '이름', bind: act && bind(x, i) }))
      return html`<${Frame} area title=${title} side=${real(v.list).length > 0 && `${real(v.list).length}명`}><${Rows} ...${list} edit=${{ max: 24 }} add=${act && add} rows=${act ? rows : cutRows(rows, S.ah, lo, cols)} /><//>`
    }
    // 차례가 시작되면 지금 사람을 크게, 다음 사람들은 옆에
    if (v.cur >= 0) {
      const [fs, top] = S.mini ? [38, 58] : [56, 92]
      const hd = t => html`<div class="hd" style=${`font-size:${u(fs)};height:${u(top)}`}>${t}</div>`
      const rest = v.out.slice(v.cur + 1).map((x, i) => ({ id: x.id, n: v.cur + i + 2, t: x.t, click: act && (() => act.to(v.cur + i + 1)) }))
      return html`<${Frame} area cls="t-order" title=${title} side=${`${v.cur + 1}/${n}`}>
        <${Split} flip at=${.62} a=${(w, h) => html`${hd('지금')}<div class="me" style=${`height:${u(h - top)}`}><${Big} box=${w} max=${S.h * .3}>${v.out[v.cur].t}<//></div>`}
        b=${rest.length > 0 && ((w, h) => html`${hd('다음')}<${Rows} w=${w} h=${h - top} max=${S.mini ? 46 : 84} min=${lo} rows=${cutRows(rest, h - top, lo)} />`)} /><//>`
    }
    const shown = v.step ? v.open : Math.floor((now - v.at) / GAP)
    // 한 화면에 다 안 들어가면 방금 연 줄이 있는 쪽을 보임
    const fits = fitRows(n, S.ah, lo, cols)
    const from = fits < n && v.step ? Math.floor(Math.max(0, v.open - 1) / fits) * fits : 0
    const rows = v.out.map((x, i) => ({ id: x.id, n: i + 1, t: i < shown || !v.at ? x.t : '', on: v.step && i === v.open - 1, click: act && v.open >= n && (() => act.to(i)) })).slice(from)
    return html`<${Frame} area title=${title}><${Rows} ...${list} nw=${n > 9 ? 1.6 : 1.05} rows=${cutRows(rows, S.ah, lo, cols)} /><//>`
  },
  css: px(`
.t-order .hd { color: var(--fg2); line-height: 1.1; }
.t-order .me { display: grid; align-content: center; }
`),
}
