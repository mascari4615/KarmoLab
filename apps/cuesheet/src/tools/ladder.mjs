// 사다리. 이름을 누르면 그 길만, 단추를 누르면 하나씩 모두
import { html, Frame, Edit, Field, Rows, u, useStage, useList, item, items, px } from '../kit/ui.mjs'
import { randInt, shuffle } from '../lib/rand.mjs'
import { width100 } from '../lib/fit.mjs'

const STEP = 900
/** 도착 순서를 먼저 고르게 정하고 그대로 가는 가로줄을 만듦. 가로줄을 아무렇게나 그으면 가까운 자리로 쏠림 */
export function build(n) {
  const to = shuffle([...Array(n).keys()])
  const cur = [...to]
  const lines = []
  // 이웃 바꾸기로 정렬. 바꾼 자리가 가로줄 하나
  for (let round = 0; round < n; round++) for (let i = (round + 1) % 2; i + 1 < n; i += 2) if (cur[i] > cur[i + 1]) { [cur[i], cur[i + 1]] = [cur[i + 1], cur[i]]; lines.push(i) }
  // 같은 자리에 두 줄을 더하면 도착은 그대로고 모양만 복잡해짐. 이웃과 안 이어진 세로줄은 누르기 전에 답이 보이므로 빈 칸부터
  const pair = c => lines.splice(randInt(lines.length + 1), 0, c, c)
  const empty = [...Array(n - 1).keys()].filter(c => !lines.includes(c))
  empty.forEach(pair)
  for (let k = empty.length; k < Math.max(2, n - 2); k++) pair(randInt(n - 1))
  // 겹치지 않는 줄은 같은 높이에
  const rows = []
  for (const c of lines) {
    const last = rows.at(-1)
    if (last && !last.some(x => Math.abs(x - c) < 2)) last.push(c)
    else rows.push([c])
  }
  return rows
}
/** 빈 칸에 들어가는 글. 이름은 번호, 결과는 꽝. 결과를 하나도 안 쓰면 당첨 하나 */
const name = i => `${i + 1}번`
const prize = (ends, i) => (!i && ends.every(x => !x.t.trim()) ? '당첨' : '꽝')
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
    make: () => set(s => ({ ...s, tops: s.tops.map((x, i) => (x.t.trim() ? x : { ...x, t: name(i) })), ends: s.ends.map((x, i) => (x.t.trim() ? x : { ...x, t: prize(s.ends, i) })), rows: build(s.tops.length), open: [], run: null })),
    go(i) { const s = get(); if (!s.rows || s.run || s.open.includes(i)) return; set({ run: { i, at: Date.now() } }, false); sfx.pop() },
    all() { const s = get(); const i = s.tops.findIndex((_, j) => !s.open.includes(j)); if (i >= 0) set({ run: { i, at: Date.now(), all: true } }, false) },
    /** 남은 길을 기다리지 않고 모두 */
    skip() { set(s => ({ ...s, run: null, open: [...s.open, ...s.tops.map((_, i) => i).filter(i => !s.open.includes(i))] }), false); sfx.hit() },
    people() { const p = room.get().people.filter(x => x.t.trim()).slice(0, 12); set({ tops: p.map(x => item(x.t)), ends: p.map((_, i) => get().ends[i] ?? item()), rows: null, open: [], run: null }) },
    reset: () => set({ rows: null, open: [], run: null }),
  }),
  bar(s, a, room) {
    const all = s.open.length === s.tops.length
    return {
      main: !s.rows ? { label: '사다리 만들기', on: a.make } : all ? { label: '다시 만들기', on: a.make } : s.run?.all ? { label: '바로 보기', on: a.skip } : { label: '모두 내려가기', on: a.all, off: !!s.run },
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
    const [W, H] = [S.bw, S.ah]
    const cw = W / n
    const x = i => cw * (i + .5)
    const lo = S.mini ? 34 : 48
    const rows = v.rows ?? []
    const from = Object.fromEntries(v.tops.map((_, i) => [goal(rows, i), i]))
    const names = v.tops.map((t, i) => t.t.trim() || name(i))
    const results = v.ends.map((t, i) => t.t.trim() || prize(v.ends, i))
    // 다 내려갔으면 하나만 도드라지지 않게
    const all = v.open.length === n && !v.run
    const hot = all ? null : v.run?.i ?? v.open.at(-1)
    const title = html`<${Field} v=${v} act=${act} k=title def="사다리" max=${30} cls="cut" />`
    // 작은 판에 줄이 많으면 결과마다 이름을 달 자리가 없음. 방금 나온 것만 위에, 다 나오면 짝 목록
    const tight = S.mini && n > 6
    if (tight && all) return html`<${Frame} title=${title}><${Rows} rows=${names.map((t, i) => ({ id: i, t, r: results[goal(rows, i)] }))} w=${W} h=${H} cols=${2} /><//>`
    const em = list => list.map(t => width100(t, 600, -.03) / 100)
    // 이웃과 안 닿는 가장 큰 글자. k 가 2 면 하나 걸러 두 층
    const room = (k, ...lists) => Math.min(...lists.flatMap(l => em(l).map((w, i, a) => (k * cw) / ((w + (a[i + k] ?? 0)) / 2 + .25))))
    const lay = (max, ...lists) => {
      const k = room(1, ...lists) < lo ? 2 : 1
      const fit = room(k, ...lists)
      return { k, w: cw * k * (fit < lo ? .985 : 1.5), fs: Math.max(lo, Math.min(k > 1 ? lo * 1.1 : max, fit)) }
    }
    // 폰에서 두 층도 모자라면 세워 씀
    const up2 = S.tall && room(2, names, results) < lo
    const top = up2 ? { k: 1, w: cw, fs: lo } : lay(Math.min(84, H * .1), names)
    // 결과 아래에 도착한 사람. 자리는 처음부터 비워 둠
    const end = up2 ? top : lay(top.fs, results, tight ? [] : names.map((_, i) => names[from[i]] ?? ''))
    const ws = up2 ? lo : Math.max(lo, end.fs * .8)
    const pad = top.fs * .45
    const tallest = list => Math.min(H * .28, Math.max(...list.map(t => [...t].reduce((a, c) => a + (c === ' ' ? .8 : 1.08), .2))) * lo)
    const th = up2 ? tallest(names) : top.fs * 1.25
    const [rh, wh] = up2 ? [tallest(results) + lo * .4, tallest(names)] : [end.fs * 1.25, tight ? 0 : ws * 1.35]
    const eh = rh + wh
    const y0 = th * top.k + pad
    const y1 = H - eh * end.k - pad
    const y = r => y0 + ((y1 - y0) * (r + 1)) / (rows.length + 1)
    const wide = (t, fs) => em([t])[0] * fs
    // 엇갈린 칸까지 선을 이음. 옆 이름이 길어 선에 닿으면 잇지 않음
    const clear = (list, fs, i) => [i - 1, i + 1].every(j => !list[j] || wide(list[j], fs) / 2 < cw - 8)
    const up = i => (top.k > 1 && !(i % 2) && clear(names, top.fs, i) ? th + pad * .3 : y0)
    const down = i => (end.k > 1 && i % 2 && clear(results, end.fs, i) ? H - eh - pad * .3 : y1)
    const path = i => { let c = i; let d = `M${x(c)} ${up(i)}`; rows.forEach((r, k) => { const to = r.includes(c) ? c + 1 : r.includes(c - 1) ? c - 1 : c; if (to !== c) d += `V${y(k)}H${x(to)}`; c = to }); return d + `V${down(c)}` }
    // 줄이 촘촘하면 선도 가늘게. 가로줄끼리 붙어 한 덩이로 보임
    const gap = (y1 - y0) / (rows.length + 1)
    const thin = `--l:${Math.min(8, gap * .5)};--h:${Math.min(20, gap * .65)}`
    const done = i => v.open.includes(i)
    // 양 끝의 긴 이름은 판 안쪽으로 당김
    const cell = (i, g, at, h, w) => {
      const half = up2 ? 0 : Math.min(g.w, w) / 2 - S.pad * .8
      return `left:${u(Math.max(half, Math.min(W - half, x(i))) - g.w / 2)};width:${u(g.w)};top:${u(at)};height:${u(h)};font-size:${u(g.fs)}`
    }
    return html`<${Frame} area cls=${'t-ladder' + (up2 ? ' up' : '')} title=${title} side=${tight && hot != null && !v.run && `${names[hot]} ${results[goal(rows, hot)]}`}>
      <svg viewBox=${`0 0 ${W} ${H}`} style=${`width:${u(W)};height:${u(H)};${thin}`}>
        ${v.tops.map((t, i) => html`<line key=${t.id} x1=${x(i)} x2=${x(i)} y1=${up(i)} y2=${down(i)} />`)}
        ${rows.flatMap((r, k) => r.map(c => html`<line key=${k + '-' + c} x1=${x(c)} x2=${x(c + 1)} y1=${y(k)} y2=${y(k)} />`))}
        ${v.open.filter(i => i !== hot).map(i => html`<path key=${'o' + i} class="old" d=${path(i)} />`)}
        ${hot != null && v.rows && html`<path key=${'h' + hot} class=${v.run ? 'run' : ''} pathLength="1" d=${path(hot)} style=${v.run ? `animation-duration:${STEP}ms` : ''} />`}
      </svg>
      ${v.tops.map((t, i) => html`<div key=${t.id} class=${'c' + (v.run?.i === i ? ' now' : v.rows && !done(i) && act ? ' tap' : done(i) ? ' d2' : '')} style=${cell(i, top, top.k > 1 && i % 2 ? th : 0, th, wide(names[i], top.fs))} onClick=${v.rows && act ? () => act.go(i) : undefined}><${Edit} ...${act ? T.bind(t, i) : { value: t.t }} lock=${!!v.rows} def=${name(i)} cls="cut" max=${12} /></div>`)}
      ${v.ends.map((t, i) => { const w = from[i]; const shown = v.rows && done(w); return html`<div key=${t.id} class=${'c e' + (shown && w === hot && !v.run ? ' now' : v.rows && !shown ? ' d2' : '')} style=${cell(i, end, y1 + pad + (end.k > 1 && i % 2 ? eh : 0), eh, Math.max(wide(results[i], end.fs), shown && !tight ? wide(names[w], ws) : 0))}><div><${Edit} ...${act ? E.bind(t, i) : { value: t.t }} lock=${!!v.rows} def=${prize(v.ends, i)} cls="cut" max=${12} />${shown && !tight && html`<span class="cut who" style=${`font-size:${u(ws)};${up2 ? 'max-height' : 'max-width'}:${u(up2 ? wh : end.w)}`}>${names[w]}</span>`}</div></div>` })}
    <//>`
  },
  css: px(`
.t-ladder .c { position: absolute; display: grid; justify-items: center; text-align: center; line-height: 1.2; letter-spacing: -.03em; pointer-events: none; }
.t-ladder .c > * { pointer-events: auto; }
.t-ladder .c .ed { text-align: center; }
.t-ladder .c .cut { max-width: 100%; }
.t-ladder .e { align-content: start; }
.t-ladder .e > div { display: grid; justify-items: center; max-width: 100%; min-width: 0; }
.t-ladder.up .c { display: flex; justify-content: flex-end; align-items: center; writing-mode: vertical-rl; text-orientation: upright; letter-spacing: -.18em; }
.t-ladder.up .c .cut { max-width: none; max-height: 100%; padding: 0 0 .18em; margin: 0; }
.t-ladder.up .e { justify-content: flex-start; }
.t-ladder.up .e > div { display: flex; gap: .2em; max-width: none; max-height: 100%; }
.t-ladder.up .e .cut { flex: none; }
.t-ladder .who { color: var(--fg2); }
.t-ladder .tap { cursor: pointer; }
.t-ladder .tap:hover { color: var(--fg2); }
.t-ladder .now > * { background: var(--key); color: var(--on); box-shadow: 0 0 0 .16em var(--key); text-shadow: none; }
.t-ladder .now .who { color: inherit; }
.t-ladder svg { position: absolute; left: 0; top: 0; }
.t-ladder line { stroke: var(--fg3); stroke-width: var(--l); stroke-linecap: square; }
.t-ladder path { stroke: var(--key); stroke-width: var(--h); fill: none; stroke-linejoin: round; stroke-linecap: round; }
.t-ladder path.old { stroke: var(--fg2); stroke-width: var(--l); }
.t-ladder path.run { stroke-dasharray: 1; stroke-dashoffset: 1; animation: ladder linear forwards; }
@keyframes ladder { to { stroke-dashoffset: 0; } }
`),
}
