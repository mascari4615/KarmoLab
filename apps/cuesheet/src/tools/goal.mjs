// 목표. 지금 수가 화면 가득, 화면이 왼쪽부터 차오름
import { html, Frame, Edit, Rows, Split, Num, Icon, Panel, Listing, u, fit, useStage, useList, item, px, NumEdit, readCount } from '../kit/ui.mjs'
import { fits, short } from '../lib/crop.mjs'

const NAME = '목표'
const make = (t = '', m) => item(t, { n: 0, goal: 100, unit: '', ...m })
const comma = n => n.toLocaleString('ko-KR')
const nameOf = (x, i, n) => x.t.trim() || (n > 1 ? `${NAME} ${i + 1}` : NAME)
/** 단위를 비워 두면 사람 수. 후원을 더하는 목표는 금액 */
const unitOf = (v, i) => (v.pay && !i ? '원' : '명')
/** 중간 목표를 수 순서로. 글 앞의 숫자가 자리: "50 치킨 먹방", "5만원 여행". 띄어 쓴 "5 만두" 의 만은 글 */
export const steps = marks => marks.map(x => { const m = /^\s*((?:\d[\d,.]*[천만억]?)+)(?:(?:명|원|개|점|%)(?=\s|$))?\s*(.*)$/.exec(x.t); return m && { id: x.id, at: readCount(m[1]), t: m[2].trim() } }).filter(x => x?.at > 0).sort((a, b) => a.at - b.at)

export default {
  id: 'goal',
  save: ['list', 'marks', 'by', 'pay'],
  // by 한 번에 더할 수, pay 후원 금액을 첫 목표에 자동으로 더함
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
  side: { icon: 'flag', tip: '중간 목표', off: s => s.list.length > 1 },
  // 목표가 여럿이면 중간 목표를 화면에 안 쓰므로 판도 안 엶
  Side: ({ s, act, close }) => html`<${Panel} title="중간 목표" close=${close}><${Listing} list=${s.marks} on=${act.marks} hint="50 치킨 먹방" max=${12} /><//>`,
  bar(s, a) {
    const many = s.list.length > 1
    const by = s.by >= 1000 ? 1000 : s.by >= 10 ? 10 : 1
    return {
      left: many ? [] : [{ icon: 'minus', tip: '빼기', on: () => a.add(0, -s.by), off: !s.list[0].n }],
      main: many ? s.list.map((x, i) => ({ label: `${short(nameOf(x, i, s.list.length), s.list.length > 3 ? 6 : 10)} +${comma(s.by)}`, on: () => a.add(i, s.by) })) : { label: '+' + comma(s.by), on: () => a.add(0, s.by) },
      right: [{ icon: 'plus', tip: '목표 더하기', on: () => a.list([...s.list, make()]), off: s.list.length >= 5 }],
      opts: [
        { label: '한 번에 더할 수', v: s.by, step: { min: 1, max: 1e6, by }, on: x => a.set({ by: x }) },
        // 100원짜리 목표는 없으므로 처음 값 그대로면 첫 후원에 다 차지 않게 10만원으로
        { label: '후원 금액 더하기', v: s.pay, on: pay => a.set({ pay, ...(pay && s.list[0].goal === 100 && { by: 1000, list: s.list.map((x, i) => (i ? x : { ...x, goal: 1e5 })) }) }) },
        ...s.list.flatMap((x, i) => {
          const pre = many ? short(nameOf(x, i, s.list.length), 6) + ' ' : ''
          return [{ label: pre + '지금 수', v: x.n, step: { min: 0, max: 1e9, by }, on: n => a.put(i, { n }) }, many && { label: pre + '목표', v: x.goal, step: { min: 0, max: 1e9, by }, on: goal => a.put(i, { goal }) }]
        }),
      ],
    }
  },
  line: v => v.list.map((x, i) => ({ t: nameOf(x, i, v.list.length), v: v.list.length > 2 ? comma(x.n) : `${comma(x.n)} / ${comma(x.goal)}${x.unit || unitOf(v, i)}`, p: x.goal ? Math.min(1, x.n / x.goal) : 0, on: (x.goal > 0 && x.n >= x.goal) || undefined })),
  Stage({ v, act }) {
    const S = useStage()
    const { bind } = useList(v.list, act?.list ?? (() => {}), { max: 5, make })
    if (v.list.length > 1) {
      const btn = (label, n, on) => html`<button type="button" aria-label=${label} onClick=${on}><${Icon} n=${n} /></button>`
      return html`<${Frame} area title=${NAME} say=${`후원은 ${nameOf(v.list[0], 0, 2)}에`}><${Rows} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 100} edit=${{ max: 24 }}
        rows=${v.list.map((x, i) => ({ id: x.id, t: act ? x.t : nameOf(x, i, 2), hint: nameOf({ t: '' }, i, 2), bind: act && { ...bind(x, i), def: nameOf({ t: '' }, i, 2) }, p: x.goal ? Math.min(1, x.n / x.goal) : 0, on: x.goal > 0 && x.n >= x.goal, r: `${comma(x.n)} / ${comma(x.goal)}${x.unit || unitOf(v, i)}`, end: act && html`${btn('빼기', 'minus', () => act.add(i, -v.by))}${btn('지우기', 'trash', () => act.list(v.list.filter(y => y.id !== x.id)))}` }))} /><//>`
    }
    const x = v.list[0]
    const p = x.goal ? Math.min(1, x.n / x.goal) : 0
    const lo = S.mini ? 34 : 48
    const marks = (w, h) => {
      const max = S.mini ? 44 : 84
      const H = Math.min(h, (v.marks.length * max) / .6)
      // 다 못 놓으면 남은 목표만
      const left = v.marks.filter(m => m.at > x.n)
      const list = v.marks.length > fits(H, lo) && left.length ? left : v.marks
      return html`<div class="low"><${Rows} w=${w} h=${H} max=${max} rows=${list.map(m => ({ id: m.id, t: m.t || comma(m.at), r: m.t ? comma(m.at) : null, dim: m.at <= x.n }))} /></div>`
    }
    return html`<${Frame} area flip=${x.goal > 0 && x.n >= x.goal} cls="t-goal" title=${html`<${Edit} value=${x.t} on=${act && (t => act.put(0, { t }))} def=${NAME} max=${30} cls="cut" />`} say="후원 금액만큼" side=${html`<span class="d2">/ <${NumEdit} n=${x.goal} on=${act && (goal => act.put(0, { goal }))} max=${12} label="목표" /><${Edit} value=${x.unit} on=${act && (unit => act.put(0, { unit }))} def=${unitOf(v, 0)} max=${4} label="단위" /></span>`}>
      <div class="up"><${Split} h=${S.ah - 20} at=${.6} a=${(w, h) => { const t = comma(x.n); const fs = fit(t, w, h / .84); return html`<div class="n" style=${`font-size:${u(fs)};bottom:${u(t.length > 3 ? Math.max(0, .174 * fs - (S.mini ? 14 : 68)) : 0)}`}><${Num} v=${x.n} /></div>` }}
        b=${v.marks.length > 0 && marks} /></div>
      <div class="line"><i class="ln on" style=${`--p:${p}`} />${v.marks.filter(m => m.at < x.goal).map(m => html`<u key=${m.id} style=${`left:${(m.at / x.goal) * 100}%`} />`)}</div><//>`
  },
  css: px(`
.t-goal .up { position: absolute; inset: 0 0 20u; }
.mini .t-goal .up { bottom: 20u; }
.t-goal .n { position: absolute; left: -.03em; bottom: 0; line-height: .84; font-variant-numeric: proportional-nums; letter-spacing: -.045em; white-space: nowrap; }
.t-goal .low { position: absolute; left: 0; bottom: 0; }
.t-goal .line { position: absolute; left: -96u; right: -96u; bottom: -140u; --bar: 64u; }
.mini .t-goal .line { left: -44u; right: -44u; bottom: -40u; --bar: 32u; }
.t-goal .line u { position: absolute; top: 0; bottom: 0; width: 8u; background: var(--bg); }
`),
}
