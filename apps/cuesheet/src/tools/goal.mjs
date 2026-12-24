// 목표. 지금 수가 화면 가득, 화면이 왼쪽부터 차오름
import { html, Frame, Edit, Rows, Split, Num, Icon, Panel, Listing, u, fit, useStage, useList, item, px } from '../kit/ui.mjs'

const make = (t = '', m) => item(t, { n: 0, goal: 100, unit: '', ...m })
const num = t => { const n = Number(String(t).replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? Math.max(0, Math.min(1e12, n)) : 0 }
const won = n => n.toLocaleString('ko-KR')
/** 중간 목표를 수 순서로. 글 앞의 숫자가 자리: "50 치킨 먹방" */
export const steps = marks => marks.map(x => { const m = /^\s*([\d,.]+)\s*(만)?\s*(.*)$/.exec(x.t); return m && { id: x.id, at: num(m[1]) * (m[2] ? 1e4 : 1), t: m[3].trim() } }).filter(x => x?.at > 0).sort((a, b) => a.at - b.at)

export default {
  id: 'goal',
  save: ['list', 'marks', 'by', 'pay'],
  // by 한 번에 더할 수, pay 후원 금액을 첫 목표에 저절로 더함
  init: () => ({ list: [make()], marks: [], by: 1, pay: false }),
  demo: () => ({ list: [make('이번 달 구독', { n: 72, goal: 100, unit: '명' })], marks: [item('50 치킨 먹방'), item('80 노래 한 곡'), item('100 삭발')], by: 1, pay: false }),
  view: s => ({ ...s, marks: s.list.length === 1 ? steps(s.marks) : [] }),
  chat: (s, m) => (s.pay && m.pay > 0 ? { ...s, list: s.list.map((x, i) => (i ? x : { ...x, n: x.n + m.pay })) } : s),
  open: s => s.pay,
  say: (s, rnd) => (rnd() < .3 ? { pay: [1000, 2000, 5000, 10000][Math.floor(rnd() * 4)] } : null),
  rate: 1.5,
  acts: ({ get, set, sfx }) => ({
    list: list => set({ list }),
    put: (i, p) => set(s => ({ ...s, list: s.list.map((x, j) => (j === i ? { ...x, ...p } : x)) })),
    add(i, d) { const x = get().list[i]; const n = Math.max(0, x.n + d); if (n === x.n) return; set(s => ({ ...s, list: s.list.map((y, j) => (j === i ? { ...y, n } : y)) })); const st = [x.goal, ...steps(get().marks).map(m => m.at)]; st.some(g => x.n < g && n >= g) ? sfx.hit() : sfx.pop() },
    marks: marks => set({ marks }),
  }),
  side: { icon: 'flag', tip: '중간 목표' },
  Side: ({ s, act, close }) => html`<${Panel} title="중간 목표" close=${close}><${Listing} list=${s.marks} on=${act.marks} hint="50 치킨 먹방" max=${12} /><//>`,
  bar: (s, a) => ({
    left: s.list.length === 1 ? [{ icon: 'minus', tip: '빼기', on: () => a.add(0, -s.by), off: !s.list[0].n }] : [],
    main: s.list.length === 1 ? { label: '+' + won(s.by), on: () => a.add(0, s.by) } : null,
    right: [{ icon: 'plus', tip: '목표 더하기', on: () => a.list([...s.list, make()]), off: s.list.length >= 5 }],
    opts: [{ label: '한 번에', v: s.by, step: { min: 1, max: 1e6, by: s.by >= 1000 ? 1000 : s.by >= 10 ? 10 : 1 }, on: by => a.set({ by }) }, { label: '후원 금액 더하기', v: s.pay, on: pay => a.set({ pay }) }],
  }),
  line: v => v.list.map(x => ({ t: x.t.trim() || '목표', v: v.list.length > 2 ? won(x.n) : `${won(x.n)} / ${won(x.goal)}${x.unit}`, p: x.goal ? Math.min(1, x.n / x.goal) : 0, on: (x.goal > 0 && x.n >= x.goal) || undefined })),
  Stage({ v, act }) {
    const S = useStage()
    const { bind } = useList(v.list, act?.list ?? (() => {}), { max: 5, make })
    if (v.list.length > 1) {
      const btn = (label, n, on) => html`<button type="button" aria-label=${label} onClick=${on}><${Icon} n=${n} /></button>`
      return html`<${Frame} area><${Rows} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 100} hint="목표" edit=${{ max: 24 }}
        rows=${v.list.map((x, i) => ({ id: x.id, t: x.t, bind: act && bind(x, i), p: x.goal ? Math.min(1, x.n / x.goal) : 0, on: x.goal > 0 && x.n >= x.goal, r: `${won(x.n)} / ${won(x.goal)}${x.unit}`, end: act && html`${btn('빼기', 'minus', () => act.add(i, -v.by))}${btn('더하기', 'plus', () => act.add(i, v.by))}` }))} /><//>`
    }
    const x = v.list[0]
    const p = x.goal ? Math.min(1, x.n / x.goal) : 0
    const nextAt = v.marks.find(m => m.at > x.n)
    return html`<${Frame} area flip=${x.goal > 0 && x.n >= x.goal} cls="t-goal" title=${html`<${Edit} value=${x.t} on=${act && (t => act.put(0, { t }))} hint="구독" max=${30} cls="cut" />`} side=${html`<span class="d2"><${Edit} value=${won(x.goal)} on=${act && (t => act.put(0, { goal: num(t) }))} max=${12} label="목표" /><${Edit} value=${x.unit} on=${act && (unit => act.put(0, { unit }))} hint="단위" max=${4} /></span>`}>
      <div class="up"><${Split} h=${S.ah - 20} at=${.6} a=${(w, h) => { const t = won(x.n); return html`<div class="n" style=${`font-size:${u(fit(t, w, h / .84))}`}><${Num} v=${x.n} /></div>` }}
        b=${v.marks.length > 0 && ((w, h) => { const max = S.mini ? 44 : 84; return html`<div class="low"><${Rows} w=${w} h=${Math.min(h, (v.marks.length * max) / .6)} max=${max} rows=${v.marks.map(m => ({ id: m.id, t: m.t || won(m.at), r: m.t ? won(m.at) : null, dim: m.at <= x.n }))} /></div>` })} /></div>
      <div class="line"><i class="ln on" style=${`--p:${p}`} />${v.marks.filter(m => m.at < x.goal).map(m => html`<u key=${m.id} style=${`left:${(m.at / x.goal) * 100}%`} />`)}</div><//>`
  },
  css: px(`
.t-goal .up { position: absolute; inset: 0 0 20u; }
.mini .t-goal .up { bottom: 20u; }
.t-goal .n { position: absolute; left: -.03em; bottom: 0; line-height: .84; letter-spacing: -.045em; white-space: nowrap; }
.t-goal .low { position: absolute; left: 0; bottom: 0; }
.t-goal .line { position: absolute; left: -96u; right: -96u; bottom: -140u; --bar: 64u; }
.mini .t-goal .line { left: -44u; right: -44u; bottom: -40u; --bar: 32u; }
.t-goal .line u { position: absolute; top: 0; bottom: 0; width: 8u; background: var(--bg); }
`),
}
