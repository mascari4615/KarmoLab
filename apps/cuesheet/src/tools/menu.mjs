// 리액션 메뉴판. 후원 금액마다 무엇을 하는지, 룰렛 칸마다 확률이 얼마인지
import { html, Frame, Field, Rows, Panel, Listing, Icon, useStage, useNow, item, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { titleFit } from '../lib/title.mjs'
import { Only } from '../lib/only.mjs'

const NAME = '리액션 메뉴판'
/** 적힌 값에서 원 단위 수. "1만 5천" 도 읽음. 숫자가 없으면 null */
export function num(t) {
  const n = x => +String(x ?? 0).replace(/,/g, '')
  const m = /([\d,.]+)\s*만(?:\s*([\d,.]+)\s*(천)?)?/.exec(String(t ?? ''))
  const k = /([\d,.]+)\s*(천)?/.exec(String(t ?? ''))
  const v = m ? n(m[1]) * 1e4 + n(m[2]) * (m[3] ? 1e3 : 1) : k ? n(k[1]) * (k[2] ? 1e3 : 1) : NaN
  return Number.isFinite(v) ? v : null
}
/** 값을 고른 단위로. 별풍선 하나는 100원 */
export function price(t, unit) {
  const n = num(t)
  if (unit === 'own' || n == null || /%/.test(t)) return t ?? ''
  const won = n.toLocaleString('ko-KR')
  const ball = Math.ceil(n / 100).toLocaleString('ko-KR')
  return unit === 'won' ? won + '원' : unit === 'ball' ? ball + '개' : `${won} / ${ball}`
}
const make = (t, more) => item(t, { v: '', ...more })
const real = s => s.list.filter(x => x.t.trim())
/** 금액 순서. 값에 숫자가 없으면 맨 뒤 */
const sorted = l => [...l].sort((a, b) => (num(a.v) ?? 1e12) - (num(b.v) ?? 1e12))
/** "삼행시 | 3,000" 을 이름과 값으로. 치는 도중에 나누면 뒤에 칠 자리가 없어져 다 치고 나서 */
const cut = x => { const [t, ...v] = x.t.split(/\t|\|/); return v.length ? { ...x, t: t.trim(), v: v.join(' ').trim() || x.v } : x }
const btn = (tip, icon, on) => html`<button type="button" aria-label=${tip} title=${tip} onClick=${on}><${Icon} n=${icon} /></button>`
const HINT = [['노래 한 곡', '5,000'], ['삼행시', '3,000'], ['룰렛 한 번', '1,000']]

export default {
  id: 'menu',
  save: ['title', 'list', 'unit'],
  // aim 새 줄에 커서를 놓을 때마다 하나씩 늘어남
  init: () => ({ title: '', list: [], unit: 'own', aim: 0 }),
  demo: () => ({ title: '', unit: 'own', aim: 0, list: [['인사', '1,000'], ['삼행시', '3,000'], ['성대모사', '5,000'], ['노래 한 곡', '10,000'], ['춤', '20,000'], ['시청자 게임', '30,000'], ['방송 1시간 연장', '50,000'], ['벌칙 음료', '100,000']].map(([t, v]) => make(t, { v })) }),
  view: s => ({ title: s.title, unit: s.unit, list: real(s) }),
  acts: ({ get, set, of }) => ({
    put: (id, p) => set(s => ({ ...s, list: s.list.map(x => (x.id === id ? { ...x, ...p } : x)) })),
    cut: id => set(s => ({ ...s, list: s.list.map(x => (x.id === id ? cut(x) : x)) })),
    drop: id => set(s => ({ ...s, list: s.list.filter(x => x.id !== id) })),
    // 맨 끝에 빈 줄이 이미 있으면 그 줄에 커서만
    add: () => set(s => ({ ...s, aim: s.aim + 1, list: s.list.length && !s.list.at(-1).t.trim() ? s.list : [...s.list, make('')] })),
    sort: () => set(s => ({ ...s, list: sorted(s.list) })),
    hint: () => set({ list: HINT.map(([t, v]) => make(t, { v })) }),
    // 룰렛 칸을 확률표로
    wheel(items) { const all = items.reduce((n, x) => n + (x.w || 1), 0); set({ title: '룰렛 확률', unit: 'own', list: items.map(x => make(x.t, { v: +(((x.w || 1) / all) * 100).toFixed(2) + '%' })) }) },
  }),
  bar(s, a, room) {
    const items = room.tools.wheel?.items?.filter(x => x.t.trim()) ?? []
    return {
      main: s.list.length ? { label: '메뉴 더하기', on: a.add } : { label: '예시 넣기', on: a.hint },
      opts: [
        { label: '값', v: s.unit, seg: [['own', '적은 대로'], ['won', '원'], ['ball', '별풍선'], ['both', '둘 다']], on: unit => a.set({ unit }) },
        { btn: '금액 순서로', icon: 'sort', off: sorted(s.list).every((x, i) => x === s.list[i]), on: a.sort },
        { btn: '룰렛 확률로 채우기', icon: 'refresh', off: items.length < 2, on: () => a.wheel(items) },
        { btn: '모두 지우기', icon: 'trash', off: !s.list.length, on: () => a.set({ list: [] }) },
      ],
    }
  },
  Stage({ v, act, s }) {
    const S = useStage()
    const list = act ? s.list : v.list
    const all = list.length ? list : act ? HINT.map(([t, x], i) => ({ id: 'h' + i, t, v: x, hint: true })) : []
    // 진행 화면은 굴릴 수 있어 고치는 줄이 넘어가지 않게 한 장으로
    const per = act ? 999 : S.mini ? 5 : S.tall ? 14 : all.length > 18 ? 27 : 18
    const pages = Math.max(1, Math.ceil(all.length / per))
    // 한 장에 다 못 들어가면 8초마다 다음 장
    const page = Math.floor(useNow(pages > 1, 500) / 8000) % pages
    const cols = S.mini || S.tall ? 1 : Math.min(per, all.length) > 18 ? 3 : Math.min(per, all.length) > 8 ? 2 : 1
    const gap = cols > 2 ? 80 : 130
    const rows = all.slice(page * per, page * per + per).map(x => ({ id: x.id, t: x.t, r: price(x.v, v.unit), dim: x.hint, hint: '삼행시 | 3,000', end: act && !x.hint && btn('빼기', 'close', () => act.drop(x.id)),
      bind: act && !x.hint && { value: x.t, max: 40, auto: x === all.at(-1) && !x.t && s.aim, on: t => act.put(x.id, { t }), onBlur: () => act.cut(x.id), onKey: e => { if (e.key !== 'Enter') return; e.preventDefault(); if (x === all.at(-1) && x.t.trim()) { act.cut(x.id); act.add() } else e.target.blur() } } }))
    // 여러 장이면 가득 찬 장의 줄 높이와 가장 긴 줄에 맞춘 글자로. 장이 바뀔 때 크기가 튀지 않게
    let max = S.mini ? 60 : 100
    if (pages > 1) {
      const row = S.ah / Math.ceil(per / cols)
      const cw = (S.bw - (cols - 1) * gap) / cols
      const em = t => width100(t || ' ', 600, -.03) / 100
      const fits = Math.min(...all.map(x => cw / (em(x.t) / .97 + em(price(x.v, v.unit)) + .52)))
      max = Math.min(max, (Math.max(row * .56 * .68, Math.min(row * .56, fits)) / .56) * .58)
    }
    if (!all.length) return html`<${Only} t=${v.title.trim() || NAME} />`
    const count = pages > 1 && `${page + 1} / ${pages}`
    const both = v.unit === 'both'
    return html`<${Frame} area cls="t-menu" title=${html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${24} cls="cut" style=${titleFit(S, v.title.trim() || NAME, { side: (both ? '원 / 별풍선 ' : '') + (count || '') })} />`} side=${(both || count) && html`${both && html`<span class="d2">원 / 별풍선</span>`}${count && html`<span class="pg">${count}</span>`}`}>
      <${Rows} key=${page} rows=${rows} w=${S.bw} h=${S.ah} cols=${cols} gap=${gap} max=${max} />
    <//>`
  },
  side: { icon: 'list', tip: '메뉴' },
  Side: ({ s, act, close }) => html`<${Panel} title=${NAME} n=${s.list.length} close=${close}>
    <${Listing} list=${s.list} on=${list => act.set({ list })} hint="삼행시 | 3,000" sub=${{ k: 'v', hint: '값' }} make=${make} /><//>`,
  css: px(`.t-menu .pg:not(:first-child) { margin-left: .7em; }`),
}
