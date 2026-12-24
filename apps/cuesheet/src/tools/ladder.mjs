// 사다리. 이름을 누르면 그 길만, 단추를 누르면 하나씩 모두
import { html, Frame, Edit, Field, u, fit, useStage, useList, item, items, px } from '../kit/ui.mjs'
import { randInt, shuffle } from '../lib/rand.mjs'

const STEP = 900
/** 도착 순서를 먼저 고르게 정하고 그대로 가는 가로줄을 만듦. 가로줄을 아무렇게나 그으면 가까운 자리로 쏠림 */
export function build(n) {
  const to = shuffle([...Array(n).keys()])
  const cur = [...to]
  const lines = []
  // 이웃 바꾸기로 정렬. 바꾼 자리가 가로줄 하나
  for (let round = 0; round < n; round++) for (let i = (round + 1) % 2; i + 1 < n; i += 2) if (cur[i] > cur[i + 1]) { [cur[i], cur[i + 1]] = [cur[i + 1], cur[i]]; lines.push(i) }
  // 같은 자리에 두 줄을 더하면 도착은 그대로고 모양만 복잡해짐
  for (let k = 0; k < Math.max(2, n - 2); k++) { const at = randInt(lines.length + 1); const c = randInt(n - 1); lines.splice(at, 0, c, c) }
  // 겹치지 않는 줄은 같은 높이에
  const rows = []
  for (const c of lines) {
    const last = rows.at(-1)
    if (last && !last.some(x => Math.abs(x - c) < 2)) last.push(c)
    else rows.push([c])
  }
  return rows
}
export const goal = (rows, i) => rows.reduce((c, r) => (r.includes(c) ? c + 1 : r.includes(c - 1) ? c - 1 : c), i)

export default {
  id: 'ladder',
  save: ['title', 'tops', 'ends'],
  init: () => ({ title: '', tops: items('', '', '', ''), ends: items('', '', '', ''), rows: null, open: [], run: null }),
  demo: () => { const rows = build(6); return { title: '벌칙 사다리', tops: items('새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄'), ends: items('통과', '벌칙', '통과', '노래', '통과', '커피'), rows, open: [], run: null } },
  demoPress: [700],
  demoMs: 8000,
  tick(s, now) {
    if (!s.run || now < s.run.at + STEP) return s
    const open = [...s.open, s.run.i]
    const next = s.run.all ? s.tops.findIndex((_, i) => !open.includes(i)) : -1
    return { ...s, open, run: next < 0 ? null : { i: next, at: now, all: true } }
  },
  acts: ({ get, set, room, sfx }) => ({
    tops: tops => set(s => ({ ...s, tops, ends: tops.map((_, i) => s.ends[i] ?? item()), rows: null, open: [], run: null })),
    ends: ends => set(s => ({ ...s, ends, tops: ends.map((_, i) => s.tops[i] ?? item()), rows: null, open: [], run: null })),
    // 빈 칸은 번호와 꽝으로 채움. 결과를 하나도 안 쓰면 당첨 하나
    make: () => set(s => ({ ...s, tops: s.tops.map((x, i) => (x.t.trim() ? x : { ...x, t: `${i + 1}번` })), ends: s.ends.map((x, i) => (x.t.trim() ? x : { ...x, t: !i && s.ends.every(y => !y.t.trim()) ? '당첨' : '꽝' })), rows: build(s.tops.length), open: [], run: null })),
    go(i) { const s = get(); if (!s.rows || s.run || s.open.includes(i)) return; set({ run: { i, at: Date.now() } }, false); sfx.pop() },
    all() { const s = get(); const i = s.tops.findIndex((_, j) => !s.open.includes(j)); if (i >= 0) set({ run: { i, at: Date.now(), all: true } }, false) },
    people() { const p = room.get().people.filter(x => x.t.trim()).slice(0, 12); set({ tops: p.map(x => item(x.t)), ends: p.map((_, i) => get().ends[i] ?? item()), rows: null, open: [], run: null }) },
    reset: () => set({ rows: null, open: [], run: null }),
  }),
  bar(s, a, room) {
    const all = s.open.length === s.tops.length
    return {
      main: !s.rows ? { label: '사다리 만들기', on: a.make } : all ? { label: '다시 만들기', on: a.make } : { label: '모두 내려가기', on: a.all, off: !!s.run },
      left: s.rows ? [{ icon: 'edit', tip: '이름과 결과 고치기', on: a.reset }] : [],
      opts: [
        { label: '줄', v: s.tops.length, step: { min: 2, max: 12 }, on: n => a.tops(Array.from({ length: n }, (_, i) => s.tops[i] ?? item())) },
        { btn: '명단으로 채우기', icon: 'people', off: room.people.length < 2, on: a.people },
      ],
    }
  },
  line(v) {
    const i = v.run ? null : v.open.at(-1)
    return i == null ? [{ t: v.title.trim() || '사다리', v: v.run ? v.tops[v.run.i].t : v.tops.length + '줄', on: !!v.run }] : [{ t: v.tops[i].t, v: v.ends[goal(v.rows, i)].t, on: true }]
  },
  Stage({ v, act }) {
    const S = useStage()
    const T = useList(v.tops, act?.tops, { max: 12 })
    const E = useList(v.ends, act?.ends, { max: 12 })
    const n = v.tops.length
    const W = S.bw
    const H = S.bh - 40
    const cw = W / n
    const x = i => cw * (i + .5)
    const fs = Math.min(60, cw * .3, H * .1)
    const y0 = fs * 1.9
    const y1 = H - fs * 1.7
    const rows = v.rows ?? []
    const y = r => y0 + ((y1 - y0) * (r + 1)) / (rows.length + 1)
    const path = i => { let c = i; let d = `M${x(c)} ${y0}`; rows.forEach((r, k) => { const to = r.includes(c) ? c + 1 : r.includes(c - 1) ? c - 1 : c; if (to !== c) d += `V${y(k)}H${x(to)}`; c = to }); return d + `V${y1}` }
    const hot = v.run?.i ?? v.open.at(-1)
    const done = i => v.open.includes(i)
    const from = Object.fromEntries(v.tops.map((_, i) => [goal(rows, i), i]))
    const cell = (i, top) => `left:${u(cw * i)};width:${u(cw)};top:${u(top)};font-size:${u(fs)}`
    return html`<${Frame} cls="t-ladder" title=${html`<${Field} v=${v} act=${act} k=title hint="사다리" max=${30} cls="cut" />`}>
      ${v.tops.map((t, i) => html`<div key=${t.id} class=${'c' + (hot === i ? ' now' : v.rows && !done(i) && act ? ' tap' : done(i) ? ' d2' : '')} style=${cell(i, 0)} onClick=${v.rows && act ? () => act.go(i) : undefined}><${Edit} ...${act ? T.bind(t, i) : { value: t.t }} lock=${!!v.rows} hint="이름" cls="cut" max=${12} style=${`font-size:${u(fit(t.t, cw * .88, fs))}`} /></div>`)}
      <svg viewBox=${`0 0 ${W} ${H}`} style=${`width:${u(W)};height:${u(H)}`}>
        ${v.tops.map((t, i) => html`<line key=${t.id} x1=${x(i)} x2=${x(i)} y1=${y0} y2=${y1} />`)}
        ${rows.flatMap((r, k) => r.map(c => html`<line key=${k + '-' + c} x1=${x(c)} x2=${x(c + 1)} y1=${y(k)} y2=${y(k)} />`))}
        ${v.open.filter(i => i !== hot).map(i => html`<path key=${'o' + i} class="old" d=${path(i)} />`)}
        ${hot != null && v.rows && html`<path key=${'h' + hot} class=${v.run ? 'run' : ''} pathLength="1" d=${path(hot)} style=${v.run ? `animation-duration:${STEP}ms` : ''} />`}
      </svg>
      ${v.ends.map((t, i) => { const w = from[i]; const shown = !v.rows || done(w); return html`<div key=${t.id} class=${'c' + (v.rows && w === hot && done(w) ? ' now' : v.rows ? (shown ? ' d2' : ' d3') : '')} style=${cell(i, H - fs * 1.2)}><${Edit} ...${act ? E.bind(t, i) : { value: t.t }} lock=${!!v.rows} hint="결과" cls="cut" max=${12} style=${`font-size:${u(fit(t.t, cw * .88, fs))}`} /></div>` })}
    <//>`
  },
  css: px(`
.t-ladder .fr-b { margin-top: 24u; }
.t-ladder .c { position: absolute; text-align: center; display: grid; place-items: center; height: 1.2em; }
.t-ladder .c .ed { text-align: center; }
.t-ladder .tap { cursor: pointer; }
.t-ladder .tap:hover { color: var(--fg2); }
.t-ladder .now > * { background: var(--key); color: var(--on); box-shadow: 0 0 0 .16em var(--key); text-shadow: none; }
.t-ladder svg { position: absolute; left: 0; top: 0; }
.t-ladder line { stroke: var(--fill); stroke-width: 8; stroke-linecap: square; }
.stage[data-plate=clear] .t-ladder line { stroke: var(--line); }
.t-ladder path { stroke: var(--key); stroke-width: 20; fill: none; stroke-linejoin: round; stroke-linecap: round; }
.t-ladder path.old { stroke: var(--fg3); stroke-width: 8; }
.t-ladder path.run { stroke-dasharray: 1; stroke-dashoffset: 1; animation: ladder linear forwards; }
@keyframes ladder { to { stroke-dashoffset: 0; } }
`),
}
