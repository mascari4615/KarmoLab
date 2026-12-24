// 후원 벽. 후원 하나가 벽돌 하나. 아래부터 쌓여 방송이 끝날 때 벽 하나가 참. 금액이 크면 벽돌이 길고 밝음
import { html, Frame, Field, Panel, Listing, useStage, useMemo, u, item, newId, px } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'
import { width100 } from '../lib/fit.mjs'

const MAX = 2000
const SHOW = 240   // 방송 화면으로 보내는 벽돌. 가장 작은 글자로도 한 화면을 넘는 수
const won = n => (n >= 1e4 ? `${Math.round(n / 1000) / 10}만` : n >= 1000 ? `${Math.round(n / 100) / 10}천` : String(n))
/** 금액의 네 단계 */
const step = n => (n >= 5e4 ? 3 : n >= 1e4 ? 2 : n >= 5e3 ? 1 : 0)
/** 벽돌을 아래 줄부터 채움. 한 줄이 넘치면 위로. 모두 h 안에 들어가는 가장 큰 글자를 찾음
 *  가장 작은 글자로도 넘치면 새 줄을 남기고 오래된 아래 줄 cut 개를 화면 밖으로 내림
 *  돌려주는 것: { fs, cut, rows: [[{ i, w }]] } 아래 줄 먼저 */
export function lay(list, W, H, { max = 84, min = 48, gap = 8, wide = t => width100(t, 600, -.03) / 100 } = {}) {
  const w0 = list.map(x => wide(x.t + (x.n ? ' ' + won(x.n) : '')) + 1.1 + step(x.n) * .7)
  for (let fs = max; ; fs = Math.max(min, fs * .93)) {
    const rows = [[]]
    let x = 0
    w0.forEach((k, i) => {
      const w = Math.min(W, k * fs)
      if (x && x + w > W) { rows.push([]); x = 0 }
      rows.at(-1).push({ i, w })
      x += w + gap
    })
    const most = Math.max(1, Math.floor((H + gap) / (fs * 1.9 + gap)))
    if (rows.length <= most || fs <= min) return { fs, rows, cut: Math.max(0, rows.length - most) }
  }
}

export default {
  id: 'wall',
  // list { id, t 이름, n 금액 } 온 차례 / gone 너무 많아 목록에서 빠진 수 / sum 금액 보이기 / min 최소 금액
  init: () => ({ title: '', list: [], gone: 0, sum: true, min: 0 }),
  demo: () => ({ title: '', list: ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄', '졸린너구리', '민트수달', '반숙호두', '우주만두', '바삭한식빵', '비오는여우', '작은해달', '느긋한오리', '새벽고래', '하얀토끼', '숨은두더지', '구름감자', '달콤한곰탱이', '포도다람쥐', '라면참새', '민트수달'].map((t, i) => ({ id: 'w' + i, t, n: [1000, 5000, 1000, 10000, 2000, 1000, 1000, 50000, 3000, 1000, 5000, 1000][i % 12] })), gone: 0, sum: true, min: 0 }),
  demoMs: 9000,
  // 앞을 40장씩 끊어 버림. 한 장마다 자르면 벽 전체가 다시 짜임
  view: s => ({ title: s.title, sum: s.sum, n: s.gone + s.list.length, list: s.list.slice(Math.max(0, Math.ceil((s.list.length - SHOW) / 40) * 40)) }),
  open: () => true,
  sig: false,
  chat(s, m) {
    if (!(m.pay > 0 && m.pay >= s.min)) return s
    const old = s.list.length >= MAX ? 200 : 0
    return { ...s, gone: s.gone + old, list: [...s.list.slice(old), { id: newId(), t: m.name, n: m.pay }] }
  },
  say: (s, rnd) => (rnd() < .16 ? { pay: [1000, 1000, 1000, 2000, 5000, 10000, 50000][Math.floor(rnd() ** 1.6 * 7)] } : null),
  rate: 5,
  acts: ({ get, set }) => ({
    list: list => set({ list }),
    clear: () => set({ list: [], gone: 0 }),
    names: () => copyText([...new Set(get().list.map(x => x.t))].join('\n')),
  }),
  bar: (s, a) => ({
    left: [{ icon: 'trash', tip: '모두 지우기', on: a.clear, off: !s.list.length }],
    main: s.list.length ? { label: '이름 복사', on: a.names } : undefined,
    opts: [
      { label: '금액 보이기', v: s.sum, on: sum => a.set({ sum }) },
      { label: '최소 금액', v: s.min, step: { min: 0, max: 1e6, by: 1000, unit: '원' }, on: min => a.set({ min }) },
    ],
  }),
  line: v => [{ t: v.list.at(-1)?.t || '후원 벽', v: v.list.length && v.sum ? won(v.list.at(-1).n) : null, on: v.list.length > 0 }, { t: '모두', v: v.n + '장' }],
  side: { icon: 'list', tip: '벽돌', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="벽돌" n=${s.list.length} close=${close}><${Listing} list=${s.list} on=${act.list} make=${(t, m) => { const x = /^(.+?)\s+([\d,]+)$/.exec(t); return x ? item(x[1], { ...m, n: +x[2].replace(/,/g, '') }) : item(t, { ...m, n: 0 }) }} hint="이름 1000" max=${MAX} /><//>`,
  Stage({ v, act }) {
    const S = useStage()
    const gap = S.mini ? 5 : 8
    const list = useMemo(() => (v.sum ? v.list : v.list.map(x => ({ ...x, n: 0 }))), [v.list, v.sum])
    const { fs, rows, cut } = useMemo(() => lay(list, S.w, S.h - (S.mini ? 110 : S.tall ? 256 : 170), { gap, max: S.mini ? 46 : 84, min: S.mini ? 34 : 48 }), [list, S.w, S.h, S.fonts])
    const last = v.list.length - 1
    const high = fs * 1.9 + gap
    // 방금 내려간 줄도 화면 밖에 하나 그려 두어 벽이 미끄러져 내려감
    const from = Math.max(0, cut - 1)
    return html`<${Frame} cls="t-wall" title=${html`<${Field} v=${v} act=${act} k=title def="후원 벽" max=${30} cls="cut" />`} side=${v.n > 0 && `${v.n.toLocaleString('ko-KR')}장`}>
      ${act && !v.n && html`<p class="none d3">후원이 여기 쌓임</p>`}
      <div class="bk" style=${`font-size:${u(fs)};height:${u(S.h)}`} data-bleed data-over>${rows.slice(from).map((r, j) => { const k = from + j; return html`<div key=${k} class=${k === rows.length - 1 ? 'top' : ''} style=${`gap:${u(gap)};transform:translateY(${u((cut - k) * high)})`}>${r.map(({ i, w }) => { const x = v.list[i]; return html`<span key=${x.id} class=${'s' + step(x.n) + (i === last ? ' inv' : '') + (i === last && !S.still ? ' drop' : '')} style=${`width:${u(w)}`}><b class="cut">${x.t}</b>${v.sum && x.n > 0 && won(x.n)}</span>` })}</div>` })}</div><//>`
  },
  css: px(`
.t-wall .fr-h { z-index: 3; }
.t-wall .none { position: absolute; bottom: 60u; font-size: 104u; letter-spacing: -.045em; }
.tall .t-wall .none { font-size: 80u; }
.t-wall .bk { position: absolute; left: -96u; right: -96u; bottom: -112u; overflow: hidden; letter-spacing: -.03em; }
.mini .t-wall .bk { left: -44u; right: -44u; bottom: -40u; }
.t-wall .bk > div { position: absolute; left: 0; right: 0; bottom: 0; display: flex; height: 1.9em; transition: transform .42s var(--ease); }
.t-wall .bk span { flex: none; display: flex; align-items: center; justify-content: center; gap: .35em; white-space: nowrap; overflow: hidden; padding: 0 .3em; background: var(--w1); color: var(--fg2); }
.t-wall .bk b { font-weight: 600; }
.t-wall .bk > div:not(.top) span { flex-grow: 1; }
.t-wall .bk .s1 { background: var(--w3); }
.t-wall .bk .s2 { background: var(--w2); color: var(--fg); }
.t-wall .bk .s3 { background: color-mix(in srgb, var(--fg) 26%, var(--ink-on)); color: var(--fg); }
.t-wall .bk .inv { background: var(--bg); color: var(--fg); }
.t-wall .bk .drop { animation: brick .42s cubic-bezier(.5, 0, .9, .6); }
@keyframes brick { from { transform: translateY(-900u); } }
@media (prefers-reduced-motion: reduce) { .t-wall .bk .drop { animation: none; } .t-wall .bk > div { transition: none; } }
`),
}
