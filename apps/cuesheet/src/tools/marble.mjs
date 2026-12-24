// 구슬 레이스. 이름마다 구슬 하나, 먼저 (또는 맨 나중에) 들어온 사람이 뽑힘
import { html, Frame, Win, Rows, Field, u, fit, px, item, items, useStage, useList, useFrame, useMemo, useRef, useState } from '../kit/ui.mjs'
import { KINDS, MOST, HALF, TAIL, WIDE, bend, course, plan, show, shown, slots, span } from '../lib/marble.mjs'
import { newSeed, randInt, sample, shuffle } from '../lib/rand.mjs'
import { FONT, width100 } from '../lib/fit.mjs'
import { fill } from '../lib/eg.mjs'

const HINT = ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리']
const HOLD = 450   // 누르고 바닥이 열리기까지

/** '새벽고래*3' -> ['새벽고래', 3] */
export function read(t) {
  const m = /^(.*?\S)\s*[*＊×]\s*(\d{1,3})$/.exec(t.trim())
  return m ? [m[1], Math.min(MOST, +m[2])] : [t.trim(), 1]
}
const roll = list => list.flatMap(x => { const [t, n] = read(x.t); return t ? Array(n).fill(t) : [] })
const own = list => fill(list, HINT, roll(list).length)
/** 구슬마다 이름 하나 */
export const marbles = list => roll(own(list))
const lay = kind => ({ kind: kind === 'any' ? KINDS[randInt(KINDS.length)] : kind, seed: newSeed() })
const rank = (s, n) => (s.pick === 'first' ? 1 : s.pick === 'last' ? n : Math.min(s.nth, n))
const tag = s => (s.pick === 'first' ? '1등' : s.pick === 'last' ? '꼴등' : s.nth + '등')
const crew = people => (people.length > MOST ? sample(people, MOST) : people).map(p => item(p.t))

/** 이름은 출발 번호에 무작위로 붙임. 물리는 번호만 알아서 어느 자리가 유리하든 이름에는 안 남음 */
function race(s, map, tries) {
  const all = marbles(s.items)
  const names = all.length > MOST ? sample(all, MOST) : shuffle(all)
  const k = rank(s, names.length)
  const { seed, order, T } = plan(map, names.length, k, tries)
  return { order, run: { map, seed, names, k, tag: s.pick === 'nth' ? k + '등' : tag(s), T, all: all.length, at: Date.now() + HOLD, from: 0, rate: 1 } }
}

export default {
  id: 'marble',
  save: ['title', 'items', 'pick', 'nth', 'kind'],
  // map 다음 판의 코스, run 도는 판 (보이는 것만), order 들어온 순서. 출발할 때 진행 화면이 정한 것이 정본
  init: room => ({ title: '', items: room?.people?.length > 1 ? crew(room.people) : items('', '', '', '', ''), pick: 'first', nth: 3, kind: 'any', map: lay('any'), phase: 'edit', run: null, order: [], all: false }),
  demo: () => {
    const s = { title: '치킨 받을 사람', items: items('새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄', '졸린너구리', '민트수달'), pick: 'first', nth: 3, kind: 'any', map: lay('any'), phase: 'run', all: false }
    const r = race(s, s.map, 6)
    return { ...s, order: r.order, run: { ...r.run, at: Date.now() - (r.run.T - 6.5) * 1000 } }
  },
  demoMs: 12500,
  // 끝나기 전에는 누가 뽑히는지 안 보냄
  view: s => {
    const done = s.phase === 'done'
    const name = i => s.run.names[i]
    return {
      title: s.title, phase: s.phase, map: s.map, tag: s.phase === 'edit' ? tag(s) : s.run.tag, items: s.phase === 'edit' ? s.items : [],
      run: s.phase === 'run' ? s.run : null, win: done ? name(s.order[s.run.k - 1]) : null, k: done ? s.run.k : 0, list: done && s.all ? s.order.map(name) : null,
    }
  },
  tick: (s, now) => (s.phase === 'run' && shown(s.run, now) >= span(s.run.T) ? { ...s, phase: 'done' } : s),

  acts: ({ get, set, room }) => ({
    items: list => set({ items: list }),
    kind: kind => set({ kind, map: lay(kind) }),
    fill: () => set(s => ({ ...s, items: crew(room.get().people), phase: 'edit', run: null, order: [] })),
    start() {
      const s = get()
      if (s.phase === 'run' || marbles(s.items).length < 2) return
      const map = s.phase === 'done' ? lay(s.kind) : s.map
      set({ items: own(s.items), map, ...race(s, map), phase: 'run', all: false })
    },
    fast: () => set(s => { const at = Date.now(); return { ...s, run: { ...s.run, from: shown(s.run, at), at, rate: s.run.rate === 2 ? 1 : 2 } } }, false),
    skip: () => set(s => ({ ...s, phase: 'done' }), false),
    edit: () => set(s => ({ ...s, phase: 'edit', map: lay(s.kind), run: null, order: [], all: false })),
    list: () => set(s => ({ ...s, all: !s.all }), false),
  }),
  bar(s, a, room) {
    const opts = [
      { label: '뽑기', v: s.pick, seg: [['first', '1등'], ['last', '꼴등'], ['nth', 'n등']], on: pick => a.set({ pick }) },
      s.pick === 'nth' && { label: '몇 등', v: s.nth, step: { min: 1, max: MOST }, on: nth => a.set({ nth }) },
      { label: '코스', v: s.kind, seg: [['any', '무작위'], ['pin', '핀'], ['slope', '비탈'], ['mill', '풍차']], on: a.kind },
      { btn: room.people.length > MOST ? `명단에서 무작위 ${MOST}명` : '명단으로 채우기', icon: 'people', off: room.people.length < 2, on: a.fill },
    ].filter(Boolean)
    if (s.phase === 'run') return { main: { label: '출발', off: true }, right: [{ icon: 'ff', tip: '빨리 보기', hot: s.run.rate === 2, on: a.fast }, { icon: 'skip', tip: '결과 바로 보기', on: a.skip }], opts }
    if (s.phase === 'done') return { main: { label: '한 번 더', on: a.start }, left: [{ icon: 'edit', tip: '이름 고치기', on: a.edit }], right: [{ icon: 'list', tip: '순위', hot: s.all, on: a.list }], opts }
    return { main: { label: '출발', on: a.start, off: marbles(s.items).length < 2 }, opts }
  },
  line: v => [{ t: v.title.trim() || '구슬 레이스', v: v.phase === 'done' ? v.win : v.phase === 'run' ? '달리는 중' : marbles(v.items).length + '개', on: v.phase === 'done' }],

  Stage({ v, act }) {
    const S = useStage()
    const title = html`<${Field} v=${v} act=${act} k=title def="구슬 레이스" max=${24} cls="cut" />`
    if (v.phase === 'done' && !v.list) return html`<${Win} cls="t-marble" t=${v.win} title=${title} side=${html`<span class="d2">${v.tag}</span>`} />`
    if (v.phase === 'done') return html`<${Frame} area cls="t-marble" title=${title}><${Order} v=${v} /><//>`
    return html`<${Frame} area cls=${'t-marble ' + v.phase} title=${title} side=${html`<span class="d2">${v.tag} 뽑기</span>`} left=${v.run?.all > MOST && `${v.run.all.toLocaleString('ko-KR')}개 가운데 ${MOST}개`}><${Track} v=${v} act=${act} S=${S} /><//>`
  },
  css: px(`
.t-marble canvas, .t-marble .to { position: absolute; }
.stage[data-plate=clear] .t-marble canvas { filter: drop-shadow(0 1u 5u rgb(0 0 0 / .55)); }
.t-marble .way { position: absolute; width: var(--bar); background: var(--fill); }
.t-marble .way::after { content: ""; position: absolute; inset: 0; background: var(--key); transform-origin: 0 0; transform: scaleY(var(--p, 0)); }
.t-marble .rk, .t-marble .rk > * { position: absolute; top: 0; }
.t-marble .rk i { left: 0; right: 0; }
.t-marble .rk em, .t-marble .rk span { position: absolute; top: 0; white-space: nowrap; }
.t-marble .rk em { font-style: normal; color: var(--fg2); }
.t-marble .rk .inv { inset: 0; }
.t-marble .rk span { letter-spacing: -.03em; }
.t-marble .rk.many em { font-size: .74em; }
.t-marble .rws.many em { font-size: .92em; letter-spacing: -.04em; }
`),
}

/** 판과 이름. 화면 왼쪽 끝의 띠가 코스 전체 */
function Track({ v, act, S }) {
  const way = useRef()
  const [five, setFive] = useState([])
  const L = useList(v.items, act?.items, { max: MOST })
  const top = S.mini ? 126 : 204          // 무대 위 끝에서 몸까지
  const W = S.tall ? S.bw : Math.min(S.bw * (S.mini ? .52 : .56), S.h * 1.04)
  const H = S.tall ? S.h * .58 : S.h
  const lx = S.tall ? 0 : W + (S.mini ? 62 : 132)
  const ly = S.tall ? H - top + 40 : 0
  const [w, h] = [S.bw - lx, S.ah - ly]
  // 방송 화면은 굴릴 수 없음. 넘치면 온 줄까지만 보이고 남은 수
  const names = act ? v.items : own(v.items).filter(x => x.t.trim())
  const fits = Math.max(2, Math.floor(h / ((S.mini ? 34 : 48) * 1.35)))
  const list = act || names.length <= fits ? names : names.slice(0, fits - 1)
  return html`<i ref=${way} class="way" style=${`left:${u(-S.pad)};top:${u(-top)};height:${u(S.h)}`} />
    <${Board} v=${v} act=${act} way=${way} onTop=${setFive} style=${`left:0;top:${u(-top)};width:${u(W)};height:${u(H)}`} W=${W} H=${H} fade=${top} />
    <div class="to" style=${`left:${u(lx)};top:${u(ly)};width:${u(w)};height:${u(h)}`}>${v.phase === 'edit'
      ? html`<${Rows} rows=${[...list.map((x, i) => ({ id: x.id, t: x.t, bind: act && L.bind(x, i), hint: HINT[i] ?? '이름' })), ...(list.length < names.length ? [{ id: 'more', t: `외 ${names.length - list.length}개`, dim: true }] : [])]} w=${w} h=${h} max=${S.mini ? 52 : 84} add=${act && L.add} edit=${{ max: 30 }} />`
      : html`<${Ranks} rows=${five} w=${w} h=${h} />`}</div>`
}

/** 가장 작게 써도 넘치는 이름은 줄임표로 */
function trim(t, box) {
  if (width100(t, 600, -.03) <= box) return t
  const a = [...t]
  while (a.length > 1 && width100(a.join('') + '…', 600, -.03) > box) a.pop()
  return a.join('').trim() + '…'
}

/** 달리는 동안의 다섯. 번호와 띠는 그대로 있고 이름만 자리를 바꿈
 *  미끄러뜨리지 않고 바로 바꿈. 등수가 자주 바뀌어 두 이름이 겹친 채 보이는 때가 많아짐 */
function Ranks({ rows, w, h }) {
  const S = useStage()
  if (!rows.length) return null
  const [max, min] = S.mini ? [58, 36] : [104, 52]
  const rowH = Math.min(max / .56, h / 5)
  const fs = Math.max(min, rowH * .56)
  const num = fs * (rows.at(-1).n > 99 ? 1.75 : rows.at(-1).n > 9 ? 1.6 : 1.05)
  const lap = S.tall ? S.pad : S.mini ? 24 : 36   // 띠가 글 왼쪽으로 나가는 폭. 오른쪽은 화면 끝까지
  const all = html`${rows.map(r => html`<em key=${r.n} style=${`left:${u(lap)};transform:translateY(${u((r.n - rows[0].n) * rowH)})`}>${r.n}</em>`)}
    ${rows.map(r => ({ ...r, y: r.n - rows[0].n, t: trim(r.t, ((w - num) / (fs * .56)) * 98) })).sort((a, b) => a.id - b.id).map(r => html`<span key=${'t' + r.id} style=${`left:${u(lap + num)};font-size:${u(fit(r.t, w - num, fs, fs * .55, 600, -.03))};transform:translateY(${u(r.y * rowH)})`}>${r.t}</span>`)}`
  const y = Math.max(0, rows.findIndex(r => r.on)) * rowH
  // 띠 안팎으로 두 벌 그리므로 겹침 검사에서 뺌
  return html`<div class=${'rk' + (rows.at(-1).n > 99 ? ' many' : '')} data-over style=${`left:${u(-lap)};width:${u(w + lap + S.pad)};height:${u(rowH * rows.length)};font-size:${u(fs)};line-height:${u(rowH)}`}>
    ${all}<div class="inv" aria-hidden="true" style=${`clip-path:inset(${u(y + 4)} 0 calc(100% - ${u(y + rowH - 4)}) 0)`}>${all}</div></div>`
}

/** 들어온 순서 전부. 방송 화면은 굴릴 수 없어 들어가는 데까지만. 뽑힌 하나는 늘 보임 */
function Order({ v }) {
  const S = useStage()
  const n = v.list.length
  const cols = S.tall ? (n > 12 ? 2 : 1) : n <= 5 ? 1 : n <= 14 ? 2 : S.mini ? 2 : n <= 30 ? 3 : 4
  const cw = (S.bw - (cols - 1) * 96) / cols
  const lo = S.mini ? 34 : 48
  const fs = Math.max(lo, Math.min(104, (S.ah / Math.ceil(n / cols)) * .56))
  const row = (t, i) => ({ id: i, n: i + 1, t: trim(t, ((cw - fs * (n > 99 ? 2 : n > 9 ? 1.6 : 1.05)) / (fs * .56)) * 98), on: i === v.k - 1 })
  const fits = Math.max(2, Math.floor(S.ah / (lo * 1.35))) * cols
  const all = v.list.map(row)
  const far = v.k > fits - 1
  const list = !S.live || n <= fits ? all : [...all.slice(0, fits - (far ? 2 : 1)), ...(far ? [all[v.k - 1]] : []), { id: 'more', t: `외 ${n - fits + 1}개`, dim: true }]
  return html`<${Rows} rows=${list} w=${S.bw} h=${S.ah} cols=${cols} cls=${n > 99 ? 'many' : ''} />`
}

const COLOR = ['bg', 'fg', 'fg2', 'fg3', 'line', 'w2', 'key', 'on']

function Board({ v, act, way, onTop, style, W, H, fade }) {
  const S = useStage()
  const ref = useRef()
  const mem = useRef({})
  const n = v.run?.names.length ?? marbles(v.items).length
  const map = v.run?.map ?? v.map
  const R = useMemo(() => (v.run ? show(v.run) : null), [v.run?.seed, map.seed])
  const C = useMemo(() => R?.C ?? course(map.kind, map.seed, Math.max(1, Math.min(MOST, n))), [R, map.seed, map.kind, n])
  useFrame(true, () => {
    const cv = ref.current
    const css = getComputedStyle(cv)
    const c = Object.fromEntries(COLOR.map(k => [k, css.getPropertyValue('--' + k).trim()]))
    const M = mem.current
    const t = v.run ? shown(v.run, Date.now()) : -1
    if (R) {
      const s = bend(t, v.run.T)
      R.to(s)
      paint(cv, { C, R, c, W, H, fade, S, t, s, T: v.run.T, names: v.run.names, k: v.run.k, M })
      const from = Math.max(0, Math.min(n - 5, v.run.k - 3))
      const rows = R.order.slice(from, from + 5).map((i, j) => ({ id: i, n: from + j + 1, t: v.run.names[i], on: i === R.top }))
      const key = rows.map(r => r.id + (r.on ? '*' : '')).join()
      if (key !== M.key) { M.key = key; onTop(rows) }
      way.current?.style.setProperty('--p', Math.max(0, Math.min(1, (R.w.y[R.top] - C.start) / (C.finish - C.start))))
      if (act) {
        const hit = R.w.bump[R.top]
        const now = performance.now()
        if (hit !== M.hit && now - (M.beep ?? 0) > 110 && s < v.run.T - .3) { M.hit = hit; M.beep = now; act.sfx.tick() }
        if (s >= v.run.T && !M.end) { M.end = true; act.sfx.hit() }
        if (s < v.run.T) M.end = false
      }
      return !S.still && t < span(v.run.T) + .5
    }
    const sig = [JSON.stringify(c), W, H, S.u, n].join()
    if (sig !== M.sig || M.C !== C) { M.sig = sig; M.C = C; paint(cv, { C, c, W, H, fade, S, t, n, M }) }
    way.current?.style.setProperty('--p', 0)
    return !S.still
  }, [R, C, v.run?.at, v.run?.rate, W, H, S.u, S.fonts, n])
  return html`<canvas ref=${ref} style=${style} />`
}

/** 한 장 그리기. 길이는 코스 단위, 화면 단위로는 u 를 거침 */
function paint(cv, { C, R, c, W, H, fade, S, t, s = 0, T = 0, names, k, n = 0, M }) {
  const dpr = Math.min(2, window.devicePixelRatio || 1) * S.u
  const [w, h] = [Math.round(W * dpr), Math.round(H * dpr)]
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
  const g = cv.getContext('2d')
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, W, H)
  const zoom = R?.zoom ?? 1
  const q = (W / WIDE) * zoom
  const cx = Math.max(500 / zoom, Math.min(WIDE - 500 / zoom, R?.cx ?? 500))
  const cy = R?.cy ?? C.start - C.r
  const at = (R?.at ?? .36) * H
  const X = x => (x - cx) * q + W / 2
  const Y = y => (y - cy) * q + at
  const y0 = cy - at / q - 60
  const y1 = cy + (H - at) / q + 60
  const f = R?.f ?? 1
  const K = R?.w.k ?? 0
  const dot = (x, y, r) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7) }
  g.lineCap = 'round'

  // 벽
  g.strokeStyle = c.line
  g.lineWidth = S.mini ? 1.5 : 2
  g.beginPath()
  for (const x of [0, WIDE]) { g.moveTo(X(x), 0); g.lineTo(X(x), H) }
  g.stroke()

  // 부딪히는 것. 핀, 선, 도는 막대
  const objs = (R?.w.objs ?? C.all).filter(o => o.on && Math.max(o.y, o.y + o.ey) > y0 - 60 && Math.min(o.y, o.y + o.ey) < y1 + 60 && !C.gates.some(d => d.y === o.y && o.ey === 0 && o.ex))
  g.fillStyle = c.fg3
  g.beginPath()
  for (const o of objs) if (!o.ex && !o.ey && o.h < 20) dot(X(o.x), Y(o.y), o.h * q)
  g.fill()
  g.fillStyle = c.w2
  g.beginPath()
  for (const o of objs) if (!o.ex && !o.ey && o.h >= 20) dot(X(o.x), Y(o.y), o.h * q)
  g.fill()
  for (const [spin, color] of [[false, c.fg3], [true, c.fg2]]) {
    g.strokeStyle = color
    g.beginPath()
    for (const o of objs) if ((o.ex || o.ey) && !!o.l === spin) { g.lineWidth = o.h * 2 * q; g.moveTo(X(o.x), Y(o.y)); g.lineTo(X(o.x + o.ex), Y(o.y + o.ey)) }
    g.stroke()
  }
  // 방금 맞은 핀이 잠깐 밝아짐
  g.fillStyle = c.fg
  for (const o of objs) if (!o.ex && !o.ey && K - o.hot < 40) { g.globalAlpha = (1 - (K - o.hot) / 40) * (o.h < 20 ? 1 : .5); g.beginPath(); dot(X(o.x), Y(o.y), o.h * q); g.fill() }
  g.globalAlpha = 1

  // 가로막는 선은 양옆으로 갈라지며 열림
  const doorLine = (x1, x2, y, p, width, color) => {
    if (p >= 1) return
    const m = ((x2 - x1) / 2) * (1 - p)
    g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'butt'
    g.beginPath(); g.moveTo(X(x1), Y(y)); g.lineTo(X(x1 + m), Y(y)); g.moveTo(X(x2 - m), Y(y)); g.lineTo(X(x2), Y(y)); g.stroke()
    g.lineCap = 'round'
  }
  const bar = S.mini ? 8 : 12
  doorLine(0, WIDE, C.start + HALF, t < 0 ? 0 : t / .25, bar, c.fg)
  for (const d of R?.w.doors ?? []) doorLine(d.x1, d.x2, d.y, d.at < 0 ? 0 : (K - d.at) / 30, bar, c.fg)
  doorLine(0, WIDE, C.finish, 0, S.mini ? 16 : 24, c.key)

  // 구슬. 뽑는 등수에 있는 하나만 꽉 차고 꼬리가 있음
  const r = C.r * q
  if (!R) {
    rings(g, c, r, slots(n, C.start).map(([x, y]) => [X(x), Y(y)]))
  } else {
    const { x, y, px, py } = R.w
    const XX = i => X(px[i] + (x[i] - px[i]) * f)
    const YY = i => Y(py[i] + (y[i] - py[i]) * f)
    const top = R.top
    tail(g, { c, r, K, pts: j => [X(R.tx[top * TAIL + j]), Y(R.ty[top * TAIL + j])], head: [XX(top), YY(top)] })
    rings(g, c, r, R.order.filter(i => i !== top && y[i] > y0 && y[i] < y1).map(i => [XX(i), YY(i)]))
    g.fillStyle = c.key
    g.beginPath(); dot(XX(top), YY(top), r); g.fill()
    labels(g, { R, c, S, W, H, names, k, M, XX, YY, r, zoom, fade })
  }

  // 제목 밑으로 사라짐. 세로 화면에서는 이름 줄 위로도
  const veil = (y0, y1) => { const f = g.createLinearGradient(0, y0, 0, y1); f.addColorStop(0, '#000'); f.addColorStop(1, 'transparent'); g.fillStyle = f; g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)) }
  g.globalCompositeOperation = 'destination-out'
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, fade * .76)
  veil(fade * .76, fade * 1.36)
  if (S.tall) veil(H, H - 120)
  g.globalCompositeOperation = 'source-over'
}

/** 나머지 구슬은 속이 빈 원 */
function rings(g, c, r, at) {
  const b = Math.max(1.5, r * .2)
  g.beginPath()
  for (const [x, y] of at) { g.moveTo(x + r - b / 2, y); g.arc(x, y, r - b / 2, 0, 7) }
  g.fillStyle = c.bg; g.fill()
  g.strokeStyle = c.fg; g.lineWidth = b; g.stroke()
}

/** 지나온 자리. 한 덩어리로 칠해 겹친 데가 진해지지 않음 */
function tail(g, { c, r, K, pts, head }) {
  const now = Math.floor(K / 2)
  const line = [head]
  for (let j = 0; j < TAIL - 1; j++) line.push(pts((((now - j) % TAIL) + TAIL) % TAIL))
  const far = Math.max(...line.map(p => Math.sqrt((p[0] - head[0]) ** 2 + (p[1] - head[1]) ** 2)))
  if (far < r) return
  g.beginPath()
  for (let j = 0; j < line.length - 1; j++) {
    const [[ax, ay], [bx, by]] = [line[j], line[j + 1]]
    const [ra, rb] = [r * .82 * (1 - j / TAIL), r * .82 * (1 - (j + 1) / TAIL)]
    const d = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2)
    g.moveTo(ax + ra, ay); g.arc(ax, ay, ra, 0, Math.PI * 2)
    if (d < .5) continue
    const [nx, ny] = [(by - ay) / d, (ax - bx) / d]   // 원과 같은 쪽으로 돌아야 겹친 자리가 비지 않음
    g.moveTo(ax + nx * ra, ay + ny * ra); g.lineTo(bx + nx * rb, by + ny * rb); g.lineTo(bx - nx * rb, by - ny * rb); g.lineTo(ax - nx * ra, ay - ny * ra); g.closePath()
  }
  const fade = g.createRadialGradient(...head, r * .5, ...head, far)
  fade.addColorStop(0, c.key); fade.addColorStop(1, 'transparent')
  g.globalAlpha = .6
  g.fillStyle = fade
  g.fill()
  g.globalAlpha = 1
}

/** 이름표. 뽑는 등수부터 차례로, 겹치지 않는 것만 */
function labels(g, { R, c, S, W, H, names, k, M, XX, YY, r, zoom, fade }) {
  const n = names.length
  if (M.R !== R) Object.assign(M, { R, on: new Float32Array(n), side: new Uint8Array(n) })
  const time = performance.now()
  const step = 1 - Math.exp(-Math.min(200, time - (M.time ?? 0)) / 70)
  M.time = time
  const bare = g.canvas.closest('.stage')?.dataset.plate === 'clear'
  const base = (S.mini ? 32 : 46) * (1 + (zoom - 1) * .35)
  const few = n <= 12
  const list = R.order.map((i, j) => [Math.abs(j - k + 1), i]).sort((a, b) => a[0] - b[0]).slice(0, few ? 12 : 3).map(a => a[1])
  const dots = R.order.map(i => [i, XX(i), YY(i)]).filter(p => p[2] > 0 && p[2] < H)
  const boxes = []
  const want = new Set()
  const size = i => (i === R.top ? base * 1.2 : base)
  const wide = i => (width100(short(names[i]), 600, -.03) * size(i)) / 100 + (i === R.top ? size(i) * .56 : 0)
  for (const i of list) {
    const [x, y] = [XX(i), YY(i)]
    if (y < fade || y > H - 10) continue
    const [fs, w] = [size(i), wide(i)]
    // 다른 구슬을 덮지 않는 자리가 먼저이고 지금 자리를 되도록 지킴
    const spots = places(r, w, fs).map(([dx, dy], j) => {
      const half = fs * (i === R.top ? .7 : .5)   // 뒤집힌 이름표는 글자보다 큼
      const box = [x + dx - w / 2 - 6, y + dy - half, x + dx + w / 2 + 6, y + dy + half]
      const out = box[0] < 8 || box[2] > W - 8
      const over = boxes.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])
      const hide = dots.filter(([o, a, b]) => o !== i && a > box[0] - r * .7 && a < box[2] + r * .7 && b > box[1] - r * .7 && b < box[3] + r * .7).length
      return { j, box, over, hide, cost: out * 90 + over * 40 + hide * 4 + (j === M.side[i] ? 0 : 3 + (j > 1) * 2) }
    }).sort((a, b) => a.cost - b.cost)
    const p = spots[0]
    if (i !== R.top && (p.over || p.hide > (few ? 0 : 2))) continue
    boxes.push(p.box)
    // 자리를 바꿀 때는 사라졌다가 새 자리에서 나타남. 구슬 위로 안 지나감. 앞선 이름은 한순간도 안 비게 바로 옮김
    if (p.j !== M.side[i] && i !== R.top && M.on[i] > .08) continue
    M.side[i] = p.j
    want.add(i)
  }
  g.textBaseline = 'middle'
  g.textAlign = 'center'
  g.lineJoin = 'round'
  g.strokeStyle = c.bg
  for (const i of [...list].reverse()) {
    M.on[i] += ((want.has(i) ? 1 : 0) - M.on[i]) * step
    if (M.on[i] < .03) continue
    const fs = size(i)
    const t = short(names[i])
    const [dx, dy] = places(r, wide(i), fs)[M.side[i]]
    // 사라지는 중인 이름이 다른 이름이나 판 끝에 닿으면 바로 비킴
    if (!want.has(i)) {
      const [a, b, e] = [XX(i) + dx, YY(i) + dy, wide(i) / 2]
      if (a - e < 0 || a + e > W || boxes.some(q => a - e < q[2] && a + e > q[0] && b - fs * .5 < q[3] && b + fs * .5 > q[1])) { M.on[i] = 0; continue }
    }
    const [x, y] = [XX(i) + dx - fs * .02, YY(i) + dy + fs * .04]
    g.globalAlpha = M.on[i]
    g.font = `600 ${fs}px ${FONT}`
    g.letterSpacing = -.03 * fs + 'px'
    if (i === R.top) { const w = wide(i); g.fillStyle = c.key; g.fillRect(x - w / 2, y - fs * .66, w, fs * 1.24) }
    else if (!bare) { g.lineWidth = fs * .26; g.strokeText(t, x, y) }
    g.fillStyle = i === R.top ? c.on : c.fg
    g.fillText(t, x, y)
  }
  g.globalAlpha = 1
}
/** 이름표 자리. 오른쪽, 왼쪽, 위, 아래 */
const places = (r, w, fs) => [[r + 12 + w / 2, 0], [-r - 12 - w / 2, 0], [0, -r - fs * .76], [0, r + fs * .84]]
const short = t => { const a = [...t]; return a.length > 10 ? a.slice(0, 9).join('') + '…' : t }
