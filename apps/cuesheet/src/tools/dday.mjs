// D-day. 가장 가까운 날이 크게, 나머지는 옆에. 해를 안 적은 날짜는 해마다 돌아옴
import { html, Frame, Rows, Split, Big, Panel, Listing, useStage, useNow, item, px } from '../kit/ui.mjs'
import { readDate, daysTo, dtext, dateText } from '../lib/date.mjs'

/** 가까운 앞날부터. 지난 날은 뒤로 */
export function sorted(list, now) {
  return list.map(x => { const d = readDate(x.when); return d && x.t.trim() ? { ...x, n: daysTo(d, now), date: dateText(d, now) } : null }).filter(Boolean)
    .sort((a, b) => (a.n < 0) - (b.n < 0) || Math.abs(a.n) - Math.abs(b.n))
}

export default {
  id: 'dday',
  // pick 크게 볼 것. 없으면 가장 가까운 날
  init: () => ({ list: [item('새해', { when: '1월 1일' })], pick: null }),
  demo: () => { const at = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}` }; return { pick: null, list: [item('생일 방송', { when: at(12) }), item('합방', { when: at(3) }), item('방송 켠 지', { when: at(-642) }), item('이사', { when: at(41) })] } },
  acts: ({ get, set }) => ({
    list: list => set({ list }),
    pick: id => set({ pick: id }),
    next() { const l = sorted(get().list, Date.now()); const i = l.findIndex(x => x.id === get().pick); set({ pick: l[(Math.max(0, i) + 1) % l.length]?.id ?? null }) },
  }),
  side: { icon: 'cal', tip: '날짜' },
  Side: ({ s, act, close }) => html`<${Panel} title="날짜" close=${close}>
    <${Listing} list=${s.list} on=${act.list} hint="무슨 날" make=${(t, m) => item(t, { when: '', ...m })} sub=${{ k: 'when', hint: '1월 3일' }} max=${40} cur=${s.pick} done=${x => x.when && !readDate(x.when)} pick=${x => act.pick(x.id)} tip="크게" /><//>`,
  bar(s, a) { return { main: { label: '다음', on: a.next, off: sorted(s.list, Date.now()).length < 2 } } },
  line: v => sorted(v.list, Date.now()).slice(0, 3).map(x => ({ t: x.t, v: dtext(x.n), on: x.n === 0 })),
  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(true, 1000)
    const l = sorted(v.list, now)
    const top = l.find(x => x.id === v.pick) ?? l[0]
    if (!top) return html`<${Frame} title=${html`<span class="d3">무슨 날</span>`} side=""><div class="t-dday"><${Big} cls="d3" anim=${false}>D-?<//></div><//>`
    const rest = l.filter(x => x !== top)
    return html`<${Frame} area flip=${top.n === 0} cls="t-dd" title=${html`<span class="cut">${top.t}</span>`} side=${!S.mini && html`<span class="d2">${top.date}</span>`}>
      <${Split} at=${.62} a=${(w, h) => html`<div class="t-dday"><${Big} box=${w} max=${Math.min(h * .84, rest.length ? 460 : 640)} >${dtext(top.n)}<//></div>`}
        b=${rest.length > 0 && ((w, h) => {
          // 큰 글자와 밑줄을 맞추려고 아래에 붙임
          const max = S.mini ? 40 : 72
          return html`<div class="low"><${Rows} rows=${rest.map(x => ({ id: x.id, t: x.t, r: dtext(x.n), dim: x.n < 0, click: act && (() => act.pick(x.id)) }))} w=${w} h=${Math.min(h, (rest.length * max) / .6)} max=${max} /></div>`
        })} />
    <//>`
  },
  css: px(`
.t-dday { position: absolute; inset: 0; display: grid; align-content: end; }
.t-dday .big { line-height: .84; margin-left: -.03em; }
.t-dd .low { position: absolute; left: 0; bottom: 0; }
`),
}
