// 메뉴판. 후원 금액마다 무엇을 하는지, 룰렛 칸마다 확률이 얼마인지
import { html, Frame, Field, Rows, Panel, Listing, useStage, useNow, item } from '../kit/ui.mjs'

const SHOW = { own: '', won: '원', ball: '개', both: '' }
/** 적힌 값에서 원 단위 수. 숫자가 없으면 null */
const num = t => { const m = /[\d,.]+/.exec(String(t ?? '')); const n = m ? +m[0].replace(/,/g, '') : NaN; return Number.isFinite(n) ? n * (/만/.test(t) ? 1e4 : /천/.test(t) ? 1e3 : 1) : null }
/** 값을 고른 단위로. 별풍선 하나는 100원 */
export function price(t, unit) {
  const n = num(t)
  if (unit === 'own' || n == null || /%/.test(t)) return t ?? ''
  const won = n.toLocaleString('ko-KR')
  const ball = Math.ceil(n / 100).toLocaleString('ko-KR')
  return unit === 'won' ? won + '원' : unit === 'ball' ? ball + '개' : `${won} / ${ball}`
}
const make = (t, more) => item(t, { v: '', ...more })
const HINT = [['노래 한 곡', '5,000'], ['삼행시', '3,000'], ['룰렛 한 번', '1,000']]

export default {
  id: 'menu',
  save: ['title', 'list', 'unit'],
  init: () => ({ title: '', list: [], unit: 'own' }),
  demo: () => ({ title: '리액션', unit: 'own', list: [['인사', '1,000'], ['삼행시', '3,000'], ['성대모사', '5,000'], ['노래 한 곡', '10,000'], ['춤', '20,000'], ['시청자 게임', '30,000'], ['방송 1시간 연장', '50,000'], ['벌칙 음료', '100,000']].map(([t, v]) => make(t, { v })) }),
  acts: ({ get, set, of }) => ({
    put: (id, p) => set(s => ({ ...s, list: s.list.map(x => (x.id === id ? { ...x, ...p } : x)) })),
    sort: () => set(s => ({ ...s, list: [...s.list].sort((a, b) => (num(a.v) ?? 1e12) - (num(b.v) ?? 1e12)) })),
    hint: () => set({ list: HINT.map(([t, v]) => make(t, { v })) }),
    // 룰렛 칸을 확률표로
    wheel(items) { const all = items.reduce((n, x) => n + (x.w || 1), 0); set({ title: '룰렛 확률', unit: 'own', list: items.map(x => make(x.t, { v: +(((x.w || 1) / all) * 100).toFixed(2) + '%' })) }) },
  }),
  bar(s, a, room) {
    const items = room.tools.wheel?.items?.filter(x => x.t.trim()) ?? []
    return {
      main: s.list.length ? { label: '금액 순서로', on: a.sort, off: s.list.length < 2 } : { label: '보기 넣기', on: a.hint },
      opts: [
        { label: '값', v: s.unit, seg: [['own', '적은 대로'], ['won', '원'], ['ball', '별풍선'], ['both', '둘 다']], on: unit => a.set({ unit }) },
        { btn: '룰렛 확률로 채우기', icon: 'refresh', off: items.length < 2, on: () => a.wheel(items) },
      ],
    }
  },
  Stage({ v, act }) {
    const S = useStage()
    const all = v.list.length ? v.list : act ? HINT.map(([t, x], i) => ({ id: 'h' + i, t, v: x, hint: true })) : []
    const per = S.mini ? 5 : S.tall ? 14 : all.length > 18 ? 27 : 18
    const pages = Math.max(1, Math.ceil(all.length / per))
    // 한 장에 다 못 들어가면 8초마다 다음 장
    const page = Math.floor(useNow(pages > 1, 500) / 8000) % pages
    const rows = all.slice(page * per, page * per + per)
    const cols = S.mini || S.tall ? 1 : rows.length > 18 ? 3 : rows.length > 8 ? 2 : 1
    return html`<${Frame} area cls="t-menu" title=${html`<${Field} v=${v} act=${act} k=title hint="메뉴" max=${24} cls="cut" />`} side=${v.unit === 'both' && html`<span class="d2">원 / 별풍선</span>`} right=${pages > 1 && `${page + 1} / ${pages}`}>
      <${Rows} key=${page} rows=${rows.map(x => ({ id: x.id, t: x.t, r: price(x.v, v.unit), dim: x.hint, bind: act && !x.hint && { value: x.t, on: t => act.put(x.id, { t }), max: 30 } }))} w=${S.bw} h=${S.ah} cols=${cols} gap=${cols > 2 ? 80 : 130} max=${S.mini ? 60 : 100} />
    <//>`
  },
  side: { icon: 'list', tip: '메뉴' },
  Side: ({ s, act, close }) => html`<${Panel} title="메뉴" n=${s.list.length} close=${close}>
    <${Listing} list=${s.list} on=${list => act.set({ list })} hint="삼행시 | 3,000" sub=${{ k: 'v', hint: '값' }} make=${make} /><//>`,
}
