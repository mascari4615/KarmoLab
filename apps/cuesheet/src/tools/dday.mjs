// D-day. 가장 가까운 날이 크게, 나머지는 옆에. 해를 안 적은 날짜는 해마다 돌아옴
import { html, Frame, Rows, Split, Big, Panel, Listing, useStage, useNow, item, u, fit, px } from '../kit/ui.mjs'
import { readDate, daysTo, dtext, dateText } from '../lib/date.mjs'
import { few, fits } from '../lib/few.mjs'

/** 가까운 앞날부터. 지난 날은 뒤로 */
export function sorted(list, now) {
  return list.map(x => { const d = readDate(x.when); return d && x.t.trim() ? { ...x, n: daysTo(d, now), date: dateText(d, now) } : null }).filter(Boolean)
    .sort((a, b) => (a.n < 0) - (b.n < 0) || Math.abs(a.n) - Math.abs(b.n))
}
const HINT = [['새해', '1월 1일'], ['크리스마스', '12월 25일']]
const make = ([t, when]) => item(t, { when })
/** 크게 볼 것. 고른 것이 없거나 못 읽으면 가장 가까운 날 */
const topOf = (l, pick) => l.find(x => x.id === pick) ?? l[0]

export default {
  id: 'dday',
  // pick 크게 볼 것. 없으면 가장 가까운 날
  init: () => ({ list: HINT.map(make), pick: null }),
  demo: () => { const at = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}` }; return { pick: null, list: [['생일 방송', at(12)], ['합방', at(3)], ['첫 방송', at(-642)], ['이사', at(41)]].map(make) } },
  acts: ({ get, set }) => ({
    list: list => set({ list }),
    pick: id => set({ pick: id }),
    next() { const l = sorted(get().list, Date.now()); set({ pick: l[(l.indexOf(topOf(l, get().pick)) + 1) % l.length]?.id ?? null }) },
    /** 넘길 날이 없을 때 예시를 하나 더함 */
    more() { const { list } = get(); const x = HINT.find(h => !list.some(y => y.t === h[0])) ?? HINT[0]; set({ list: [...list.filter(y => y.t.trim() || y.when.trim()), make(x)] }) },
  }),
  side: { icon: 'cal', tip: '날짜' },
  Side: ({ s, act, close }) => html`<${Panel} title="날짜" close=${close}>
    <${Listing} list=${s.list} on=${act.list} hint="무슨 날" make=${(t, m) => item(t, { when: '', ...m })} sub=${{ k: 'when', hint: '1월 3일' }} max=${40} cur=${topOf(sorted(s.list, Date.now()), s.pick)?.id} done=${x => x.when && !readDate(x.when)} pick=${x => act.pick(x.id)} tip="크게" /><//>`,
  bar: (s, a) => ({ main: sorted(s.list, Date.now()).length > 1 ? { label: '다음', on: a.next } : { label: '날짜 더하기', on: a.more } }),
  line(v) {
    const l = sorted(v.list, Date.now())
    const top = topOf(l, v.pick)
    return top ? [top, ...l.filter(x => x !== top)].slice(0, 3).map(x => ({ t: x.t, v: dtext(x.n), on: x.n === 0 })) : [{ t: 'D-day' }]
  },
  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(true, 1000)
    const l = sorted(v.list, now)
    const top = topOf(l, v.pick)
    if (!top) return html`<${Frame} title="D-day">${act && html`<div class="t-dday"><${Big} cls="d3" anim=${false}>D-?<//></div>`}<//>`
    const rest = l.filter(x => x !== top)
    const [max, lo] = S.mini ? [40, 34] : [72, 48]
    const n = rest.length
    const t = dtext(top.n)
    const tall = h => Math.min(h, (n * max) / .6)
    // 큰 글자와 목록 마지막 줄의 밑선을 맞춤. 글자 밑선은 줄 가운데에서 .35, 큰 글자는 상자 바닥에서 .066 위
    const lift = (fs, h) => { const row = tall(h) / Math.min(n, fits(tall(h), lo)); return row / 2 - .35 * Math.max(lo, Math.min(max, row * .56)) - .066 * fs }
    return html`<${Frame} area flip=${top.n === 0} cls="t-dd" title=${html`<span class="cut">${top.t}</span>`} side=${!S.mini && html`<span class="d2">${top.date}</span>`}>
      <${Split} at=${.62} a=${(w, h) => { const most = Math.min(h * .84, n ? 460 : 640); return html`<div class="t-dday" style=${n && !S.tall ? `bottom:${u(lift(fit(t, w, most, 40), h))}` : ''}><${Big} box=${w} max=${most}>${t}<//></div>` }}
        b=${n > 0 && ((w, h) => html`<div class="low"><${Rows} rows=${few(rest.map(x => ({ id: x.id, t: x.t, r: dtext(x.n), dim: x.n < 0, click: act && (() => act.pick(x.id)) })), tall(h), lo)} w=${w} h=${tall(h)} max=${max} /></div>`)} />
    <//>`
  },
  css: px(`
.t-dday { position: absolute; inset: 0; display: grid; align-content: end; }
.t-dday .big { line-height: .84; margin-left: -.03em; }
.t-dd .low { position: absolute; left: 0; bottom: 0; }
`),
}
