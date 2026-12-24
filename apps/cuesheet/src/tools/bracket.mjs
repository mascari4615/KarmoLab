// 대진표. 이긴 이름을 누르면 다음 칸으로
import { html, Frame, Edit, Field, Win, u, fit, useStage, item, px } from '../kit/ui.mjs'
import { shuffle } from '../lib/rand.mjs'

const SIZES = [4, 8, 16, 32]
/** 1번과 2번 씨드가 결승에서 만나는 차례. 부전승은 뒤쪽 씨드 자리 */
export function seats(n) { let a = [0]; while (a.length < n) a = a.flatMap(x => [x, a.length * 2 - 1 - x]); return a }
export function place(names, size) { const s = seats(size); return s.map(i => names[i] ?? null) }
/** 라운드별 칸. wins[r][m] 은 0 이나 1 (위, 아래). 상대가 없으면 저절로 올라감 */
export function rounds(slots, wins) {
  const out = [slots]
  for (let r = 0; out[r].length > 1; r++) out.push(Array.from({ length: out[r].length / 2 }, (_, m) => {
    const [a, b] = [out[r][m * 2], out[r][m * 2 + 1]]
    if (r === 0 && (!a || !b)) return a ?? b
    const w = wins[r]?.[m]
    return w == null ? undefined : [a, b][w]
  }))
  return out
}

/** 지금 할 경기. 두 자리가 다 찼는데 이긴 사람이 없는 첫 경기 { r, m } */
export function current(R) {
  for (let r = 0; r < R.length - 1; r++) for (let m = 0; m < R[r + 1].length; m++) if (R[r + 1][m] === undefined && R[r][m * 2]?.t?.trim() && R[r][m * 2 + 1]?.t?.trim()) return { r, m }
  return null
}
const table = s => rounds(s.slots.map(x => (x?.t.trim() ? x : s.wins.length ? null : x)), s.wins)
const ROUND = n => (n === 2 ? '결승' : n + '강')

export default {
  id: 'bracket',
  save: ['title', 'slots', 'wins'],
  // all 한 화면에 모두, page 고치는 동안 보는 묶음, end 우승자를 크게
  init: () => ({ title: '', slots: Array.from({ length: 8 }, () => item()), wins: [], all: false, page: 0, end: false }),
  demo: () => ({ all: false, page: 0, end: false, title: '8강 토너먼트', slots: ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄', '졸린너구리', '민트수달'].map(t => item(t)), wins: [[0, 1, 0, 1], [0, 1]] }),
  acts: ({ get, set, room, sfx }) => ({
    slot: (i, t) => set(s => ({ ...s, slots: s.slots.map((x, j) => (j === i ? { ...(x ?? item()), t } : x)) })),
    size: n => set(s => ({ ...s, slots: place(s.slots.filter(x => x?.t.trim()), n).map(x => x ?? item()), wins: [], page: 0, end: false })),
    fill() { const p = shuffle(room.get().people.filter(x => x.t.trim())).slice(0, 32); const n = SIZES.find(z => z >= p.length) ?? 32; set({ slots: place(p.map(x => item(x.t)), n), wins: [] }) },
    mix: () => set(s => ({ ...s, slots: place(shuffle(s.slots.filter(x => x?.t.trim())), s.slots.length), wins: [] })),
    win(r, m, side) {
      const s = get()
      const wins = Array.from({ length: Math.log2(s.slots.length) }, (_, i) => [...(s.wins[i] ?? [])])
      const same = wins[r][m] === side
      wins[r][m] = same ? null : side
      // 앞 경기가 바뀌면 그 뒤 결과는 지움
      for (let k = r + 1, q = m >> 1; k < wins.length; k++, q >>= 1) wins[k][q] = null
      set({ wins, end: !same && r === wins.length - 1 })
      if (!same) r === wins.length - 1 ? sfx.hit() : sfx.pop()
    },
    clear: () => set({ wins: [] }),
  }),
  bar(s, a, room) {
    const names = s.slots.filter(x => x?.t.trim()).length
    const some = s.wins.flat().some(x => x != null)
    const fill = room.people.length > 1 && !names
    const c = some && !s.end ? current(table(s)) : null
    const pages = s.all || some ? 1 : s.slots.length / 8
    return {
      main: s.end ? { label: '대진표 보기', on: () => a.set({ end: false }) }
        : c ? [0, 1].map(k => ({ label: table(s)[c.r][c.m * 2 + k].t, on: () => a.win(c.r, c.m, k) }))
        : { label: fill ? '명단으로 채우기' : '섞기', on: fill ? a.fill : a.mix, off: some || (names < 2 && room.people.length < 2) },
      left: [{ icon: 'reset', tip: '결과 지우기', on: a.clear, off: !some }],
      right: pages > 1 ? [{ icon: 'left', tip: '앞 묶음', on: () => a.set({ page: s.page - 1 }), off: s.page < 1 }, { icon: 'right', tip: '다음 묶음', on: () => a.set({ page: s.page + 1 }), off: s.page >= pages - 1 }] : [],
      opts: [{ label: '크기', v: s.slots.length, seg: SIZES.map(n => [n, String(n)]), on: a.size }, s.slots.length > 8 && { label: '한 화면에 모두', v: s.all, on: all => a.set({ all }) }, { btn: '명단으로 채우기', icon: 'people', off: room.people.length < 2, on: a.fill }].filter(Boolean),
    }
  },
  line(v) {
    const R = table(v)
    const champ = R.at(-1)[0]
    const c = current(R)
    if (champ?.t?.trim() && !c) return [{ t: '우승', v: champ.t, on: true }]
    return c ? [{ v: R[c.r][c.m * 2].t }, { v: 'VS', on: true }, { v: R[c.r][c.m * 2 + 1].t }] : [{ t: v.title.trim() || '토너먼트', v: ROUND(v.slots.length) }]
  },
  Stage({ v, act }) {
    const S = useStage()
    const R = table(v)
    const last = R.length - 1
    const cur = current(R)
    const some = v.wins.flat().some(x => x != null)
    const champ = R[last][0]
    const title = html`<${Field} v=${v} act=${act} k=title hint="토너먼트" max=${30} cls="cut" />`
    if (v.end && champ) return html`<${Win} t=${champ.t} title=${title} />`
    // 글자가 읽히도록 여덟 자리씩만. 지금 경기가 있는 묶음을 저절로 따라감
    const show = v.all ? v.slots.length : S.mini || S.tall ? 4 : 8
    let from = R.findIndex(col => col.length <= show)
    let sec = 0
    if (some && cur && cur.r < from) { from = cur.r; sec = Math.floor((cur.m * 2) / show) }
    if (!some && !v.all) { from = 0; sec = Math.min(v.page * (8 / show), Math.max(0, v.slots.length / show - 1)) }
    const n = Math.min(show, R[from].length)
    const cols = R.slice(from, from + Math.log2(n) + 1).map((col, k) => { const len = n >> k; return col.slice(sec * len, sec * len + len) })
    const W = S.bw
    const H = S.bh - 24
    const gapX = Math.min(96, W / cols.length * (S.tall ? .1 : .2))
    const cw = (W - gapX * (cols.length - 1)) / cols.length
    const rh = H / n
    const bh = Math.min(rh * .8, S.mini ? 80 : 128)
    const fs = Math.min(S.mini ? 56 : 68, bh * .62)
    const mid = (k, i) => (k === 0 ? rh * (i + .5) : (mid(k - 1, i * 2) + mid(k - 1, i * 2 + 1)) / 2)
    const X = k => k * (cw + gapX)
    const inPair = (k, i) => cur && from + k === cur.r && (sec * (n >> k) + i) >> 1 === cur.m
    return html`<${Frame} cls="t-bracket" title=${title} side=${some && cur ? ROUND(R[cur.r].length) : !v.all && v.slots.length > 8 && !some ? `${v.page + 1} / ${v.slots.length / 8}` : ''}>
      <svg viewBox=${`0 0 ${W} ${H}`} style=${`width:${u(W)};height:${u(H)}`}>${cols.slice(0, -1).flatMap((col, k) => col.map((x, i) => html`<path key=${k + '-' + i} d=${`M${X(k) + cw} ${mid(k, i)}h${gapX / 2}V${mid(k + 1, i >> 1)}h${gapX / 2}`} />`))}</svg>
      ${cols.flatMap((col, k) => col.map((x, i) => {
        const next = cols[k + 1]?.[i >> 1]
        const out = next && (!x || next.id !== x.id)
        const can = act && k < cols.length - 1 && x?.t?.trim() && col[i ^ 1]?.t?.trim()
        const now = some && inPair(k, i)
        const pad = S.mini || S.tall ? 18 : 28
        return html`<div key=${from + k + '.' + sec + '.' + i} class=${'s' + (now ? ' inv' : out ? ' out' : '')} style=${`left:${u(X(k))};top:${u(mid(k, i) - bh / 2)};width:${u(cw)};height:${u(bh)};padding:0 ${u(pad)};font-size:${u(fit(x?.t || '', cw - pad * 2, fs, fs * .5, 600, -.03))}`}>
          ${from + k === 0 && act && !some ? html`<${Edit} value=${x?.t ?? ''} on=${t => act.slot(sec * n + i, t)} hint=${String(sec * n + i + 1)} max=${16} cls="cut" />` : html`<span class="cut">${x?.t}</span>`}
          ${can && html`<button type="button" aria-label=${x.t + ' 승'} onClick=${() => act.win(from + k, (sec * (n >> k) + i) >> 1, i & 1)}>승</button>`}</div>`
      }))}
    <//>`
  },
  css: px(`
.t-bracket .fr-b { margin-top: 24u; }
.t-bracket svg { position: absolute; left: 0; top: 0; }
.t-bracket path { stroke: var(--line); stroke-width: 5; fill: none; }
.t-bracket .s { position: absolute; display: flex; align-items: center; justify-content: space-between; background: var(--w1); letter-spacing: -.03em; }
.t-bracket .s.inv { background: var(--bg); }
.t-bracket .out { background: none; color: var(--fg3); }
.t-bracket .s > :first-child { flex: 1; min-width: 0; }
.t-bracket button { position: absolute; right: 0; top: 0; bottom: 0; background: inherit; color: var(--fg2); font-size: .8em; padding: 0 .5em; opacity: 0; }
.t-bracket .s:hover button, .t-bracket button:focus-visible { opacity: 1; }
.t-bracket button:hover { color: var(--fg); }
`),
}
