// 후원 벽. 후원 하나가 벽돌 하나. 아래부터 쌓여 방송이 끝날 때 벽 하나가 참. 금액이 크면 벽돌이 길고 밝음
import { html, Frame, Field, Panel, Listing, useStage, useMemo, u, item, newId, px } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'
import { width100 } from '../lib/fit.mjs'

const MAX = 400
const won = n => (n >= 1e4 ? `${Math.round(n / 1000) / 10}만` : n >= 1000 ? `${Math.round(n / 100) / 10}천` : String(n))
/** 금액의 네 단계 */
const step = n => (n >= 5e4 ? 3 : n >= 1e4 ? 2 : n >= 5e3 ? 1 : 0)
/** 벽돌을 아래 줄부터 채움. 한 줄이 넘치면 위로. 모두 h 안에 들어가는 가장 큰 글자를 찾음
 *  돌려주는 것: { fs, rows: [[{ i, w }]] } 아래 줄 먼저 */
export function lay(list, W, H, { max = 84, min = 26, gap = 8, wide = t => width100(t, 600, -.03) / 100 } = {}) {
  const w0 = list.map(x => wide(x.t + (x.n ? ' ' + won(x.n) : '')) + 1.1 + step(x.n) * .7)
  for (let fs = max; ; fs *= .93) {
    const rows = [[]]
    let x = 0
    w0.forEach((k, i) => {
      const w = Math.min(W, k * fs)
      if (x && x + w > W) { rows.push([]); x = 0 }
      rows.at(-1).push({ i, w })
      x += w + gap
    })
    if (rows.length * (fs * 1.9 + gap) <= H || fs <= min) return { fs, rows }
  }
}

export default {
  id: 'wall',
  // list { id, t 이름, n 금액 } 온 차례 / sum 금액 보이기
  init: () => ({ title: '', list: [], sum: true, min: 0 }),
  demo: () => ({ title: '', list: ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄', '졸린너구리', '민트수달', '반숙호두', '우주만두', '바삭한식빵', '비오는여우', '작은해달', '느긋한오리', '새벽고래', '하얀토끼', '숨은두더지', '구름감자', '달콤한곰탱이', '포도다람쥐', '라면참새', '민트수달'].map((t, i) => ({ id: 'w' + i, t, n: [1000, 5000, 1000, 10000, 2000, 1000, 1000, 50000, 3000, 1000, 5000, 1000][i % 12] })), sum: true, min: 0 }),
  demoMs: 9000,
  open: () => true,
  sig: false,
  chat: (s, m) => (m.pay > 0 && m.pay >= s.min ? { ...s, list: [...s.list, { id: newId(), t: m.name, n: m.pay }].slice(-MAX) } : s),
  say: (s, rnd) => (rnd() < .16 ? { pay: [1000, 1000, 1000, 2000, 5000, 10000, 50000][Math.floor(rnd() ** 1.6 * 7)] } : null),
  rate: 5,
  acts: ({ get, set }) => ({
    list: list => set({ list }),
    clear: () => set({ list: [] }),
    names: () => copyText([...new Set(get().list.map(x => x.t))].join('\n')),
  }),
  bar: (s, a) => ({
    left: [{ icon: 'trash', tip: '새 벽', on: a.clear, off: !s.list.length }],
    main: { label: '이름 복사', on: a.names, off: !s.list.length },
    opts: [
      { label: '금액 보이기', v: s.sum, on: sum => a.set({ sum }) },
      { label: '이만큼부터', v: s.min, step: { min: 0, max: 1e6, by: 1000, unit: '원' }, on: min => a.set({ min }) },
    ],
  }),
  line: v => [{ t: v.list.at(-1)?.t || '후원 벽', v: v.list.length && v.sum ? won(v.list.at(-1).n) : null, on: v.list.length > 0 }, { t: '모두', v: v.list.length + '장' }],
  side: { icon: 'list', tip: '벽돌', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="벽돌" n=${s.list.length} close=${close}><${Listing} list=${s.list} on=${act.list} make=${(t, m) => { const x = /^(.+?)\s+([\d,]+)$/.exec(t); return x ? item(x[1], { ...m, n: +x[2].replace(/,/g, '') }) : item(t, { ...m, n: 0 }) }} hint="이름 1000" max=${MAX} /><//>`,
  Stage({ v, act }) {
    const S = useStage()
    const head = v.title || act
    const [gap, H] = [S.mini ? 5 : 8, S.h - (head ? (S.mini ? 110 : 170) : 0)]
    const list = useMemo(() => (v.sum ? v.list : v.list.map(x => ({ ...x, n: 0 }))), [v.list, v.sum])
    const { fs, rows } = useMemo(() => lay(list, S.w, H, { gap, max: S.mini ? 46 : 84, min: S.mini ? 18 : 26 }), [list, S.w, H, S.fonts])
    const last = v.list.length - 1
    return html`<${Frame} cls="t-wall" title=${html`<${Field} v=${v} act=${act} k=title hint="후원 벽" max=${30} cls="cut" />`} side=${act && !v.list.length ? null : v.title && `${v.list.length}장`}>
      <div class="bk" style=${`gap:${u(gap)};font-size:${u(fs)}`} data-bleed>${rows.map((r, k) => html`<div key=${k} style=${`gap:${u(gap)}`}>${r.map(({ i, w }) => { const x = v.list[i]; return html`<span key=${x.id} class=${'s' + step(x.n) + (i === last ? ' inv' : '') + (i === last && !S.still ? ' drop' : '')} style=${`width:${u(w)}`}>${x.t}${v.sum && x.n > 0 && html`<i>${won(x.n)}</i>`}</span>` })}</div>`)}</div><//>`
  },
  css: px(`
.t-wall .fr-h { z-index: 3; }
.t-wall .bk { position: absolute; left: -96u; right: -96u; bottom: -112u; display: flex; flex-direction: column-reverse; letter-spacing: -.03em; }
.mini .t-wall .bk { left: -44u; right: -44u; bottom: -40u; }
.t-wall .bk > div { display: flex; height: 1.9em; }
.t-wall .bk span { flex: none; display: flex; align-items: center; justify-content: center; gap: .35em; white-space: nowrap; overflow: hidden; background: var(--w1); color: var(--fg2); }
.t-wall .bk > div:not(:last-child) span { flex-grow: 1; }
.t-wall .bk .s1 { background: var(--w3); }
.t-wall .bk .s2 { background: var(--w2); color: var(--fg); }
.t-wall .bk .s3 { background: var(--fg3); color: var(--bg); }
.t-wall .bk .inv { background: var(--bg); color: var(--fg); }
.t-wall .bk i { font-style: normal; opacity: .8; }
.stage[data-plate=clear] .t-wall .bk .s3 { background: #74777f; color: #131416; text-shadow: none; }
.t-wall .bk .drop { animation: brick .42s cubic-bezier(.5, 0, .9, .6); }
@keyframes brick { from { transform: translateY(-900u); } }
@media (prefers-reduced-motion: reduce) { .t-wall .bk .drop { animation: none; } }
`),
}
