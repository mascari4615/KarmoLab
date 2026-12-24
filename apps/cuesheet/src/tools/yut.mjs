// 윷놀이. 윷을 던지고 말을 눌러 옮김. 모서리와 가운데에 멈추면 지름길, 겹치면 업고, 잡으면 한 번 더
import { html, Frame, Field, Edit, Win, u, fit, useStage, useNow, useFrame, useRef, item, px, ease } from '../kit/ui.mjs'
import { rand01, seeded, newSeed } from '../lib/rand.mjs'
import { NAME, SPOTS, movable, move, out, spot, toss, trail } from '../lib/yut.mjs'

const THROW = 1100
const STEP = 230
const men = n => Array.from({ length: n }, () => ({ at: null, was: [] }))
const NAMES = ['우리 팀', '시청자 팀', '3팀', '4팀']
const crew = (n, k) => Array.from({ length: n }, (_, i) => item(NAMES[i], { men: men(k) }))
/** 이번에 옮길 수 있는 [말, 몇 칸] 이 하나라도 있는지 */
const any = s => s.got.some(n => movable(s.teams[s.turn].men, n).length)
/** 던진 것을 다 썼거나 옮길 말이 없으면 다음 차례 */
const pass = s => (any(s) ? { ...s, phase: 'move', use: Math.max(0, s.got.findIndex(n => movable(s.teams[s.turn].men, n).length)) } : { ...s, phase: 'throw', turn: (s.turn + 1) % s.teams.length, got: [] })

export default {
  id: 'yut',
  // got 던져 놓고 아직 안 쓴 것 / use 그 가운데 고른 것 / last 마지막에 던진 것 / go 움직이는 중인 말
  init: () => ({ title: '', k: 4, back: true, teams: crew(2, 4), turn: 0, got: [], use: 0, phase: 'throw', at: 0, seed: 1, last: null, go: null, win: -1 }),
  demo() {
    const teams = crew(2, 4)
    const put = (t, i, at, was) => { teams[t].men[i] = { at, was } }
    put(0, 0, 'b2', ['o5', 'b1', 'b2']); put(0, 1, 'o3', ['o3']); put(0, 2, 'o3', ['o3']); put(1, 0, 'o12', ['o12']); put(1, 1, 'o7', ['o7'])
    teams[1].men[3] = { at: 'end', was: [] }
    return { title: '벌칙 걸고 윷놀이', k: 4, back: true, teams, turn: 0, got: [3], use: 0, phase: 'move', at: 0, seed: 1, last: { flat: [true, true, true, false], n: 3 }, go: null, win: -1 }
  },
  demoMs: 7000,
  demoPress: [900],

  tick(s, now, room, act) {
    if (s.phase === 'toss' && now >= s.at + THROW) {
      const n = s.last.n
      const got = [...s.got, n]
      act.sfx[n > 3 ? 'hit' : 'pop']()
      // 윷과 모는 한 번 더
      return n > 3 ? { ...s, got, phase: 'throw' } : pass({ ...s, got })
    }
    if (s.phase === 'walk' && now >= s.at + s.go.path.length * STEP + 160) {
      const { i, n } = s.go
      const r = move(s.teams, s.turn, i, n)
      const next = { ...s, teams: r.teams, go: null }
      if (out(r.teams[s.turn]) === s.k) { act.sfx.hit(); return { ...next, phase: 'done', win: s.turn, got: [] } }
      if (r.caught) { act.sfx.end(); return { ...next, phase: 'throw' } }
      act.sfx.count()
      return pass(next)
    }
    return s
  },
  acts: ({ get, set, sfx }) => ({
    toss() { const s = get(); if (s.phase !== 'throw') return; sfx.tick(); set({ phase: 'toss', at: Date.now(), seed: newSeed(), last: toss(rand01, s.back) }) },
    use: use => set({ use }),
    go(i) {
      const s = get()
      const n = s.got[s.use]
      if (s.phase !== 'move' || !movable(s.teams[s.turn].men, n).includes(i)) return
      set({ phase: 'walk', at: Date.now(), got: s.got.filter((_, j) => j !== s.use), use: 0, go: { i, n, path: trail(s.teams[s.turn].men[i], n) } })
    },
    name: (i, t) => set(s => ({ ...s, teams: s.teams.map((x, j) => (j === i ? { ...x, t } : x)) })),
    n: n => set(s => ({ ...s, teams: n > s.teams.length ? [...s.teams, item(NAMES[s.teams.length], { men: men(s.k) })] : s.teams.slice(0, n), ...zero })),
    k: k => set(s => ({ ...s, k, teams: s.teams.map(t => ({ ...t, men: men(k) })), ...zero })),
    again: () => set(s => ({ ...s, teams: s.teams.map(t => ({ ...t, men: men(s.k) })), ...zero })),
  }),
  bar(s, a) {
    const begun = s.teams.some(t => t.men.some(m => m.at))
    const opts = [
      { label: '팀', v: s.teams.length, step: { min: 2, max: 4 }, on: a.n },
      { label: '말', v: s.k, step: { min: 1, max: 4 }, on: a.k },
      { label: '빽도', v: s.back, on: back => a.set({ back }) },
    ]
    const left = [{ icon: 'reset', tip: '처음부터', on: a.again, off: !begun && !s.got.length }]
    if (s.phase === 'done') return { main: { label: '새 게임', on: a.again }, opts }
    // 옮길 말이 하나뿐이면 단추로 바로
    const can = s.phase === 'move' ? movable(s.teams[s.turn].men, s.got[s.use]) : []
    if (s.phase === 'move') return { left, main: { label: can.length === 1 ? '말 옮기기' : '말을 누르기', on: () => a.go(can[0]), off: can.length !== 1 }, opts }
    return { left, main: { label: s.got.length ? '한 번 더' : '던지기', on: a.toss, off: s.phase !== 'throw' }, opts }
  },
  line: v => (v.phase === 'done' ? [{ t: v.teams[v.win].t, v: '승리', on: true }] : v.teams.map((t, i) => ({ t: t.t, v: `${out(t)} / ${v.k}`, on: v.turn === i }))),

  Stage({ v, act }) {
    const S = useStage()
    useNow(v.phase === 'toss', 80)
    const title = html`<${Field} v=${v} act=${act} k=title hint="윷놀이" max=${30} cls="cut" />`
    if (v.phase === 'done') return html`<${Win} title=${title} t=${v.teams[v.win].t} sub=${v.teams.filter((_, i) => i !== v.win).map(t => `${t.t} ${out(t)} / ${v.k}`).join(', ')} />`
    // 말판은 오른쪽에 화면 높이대로. 세로로 긴 화면에서는 위에
    const up = S.mini ? 92 : 132
    const low = S.mini ? 0 : 80
    const size = S.tall ? Math.min(S.bw, S.ah * .58) : S.ah + up + low
    const rest = S.tall ? S.bw : S.bw - size - (S.mini ? 50 : 130)
    const h = S.tall ? S.ah + low - size - 60 : S.ah + low
    const word = v.phase === 'toss' ? '' : v.phase === 'throw' && !v.got.length && !v.last ? '' : NAME[v.last?.n] ?? ''
    const fs = S.mini ? 46 : 76
    // 윷가락과 결과 글자는 팀 두 줄을 뺀 나머지를 나눠 씀
    const room = h - fs * 1.85 * v.teams.length - (S.mini ? 24 : 40) - (v.got.length > 1 ? (S.mini ? 70 : 110) : 0)
    return html`<${Frame} area cls="t-yut" title=${S.tall ? title : html`<div style=${`max-width:${u(rest)}`}>${title}</div>`}>
      <${Board} v=${v} act=${act} size=${size} up=${S.tall ? 0 : up} />
      <div class="info" style=${S.tall ? `left:0;right:0;top:${u(size + 60)};height:${u(h)}` : `left:0;top:0;height:${u(h)};width:${u(rest)}`}>
        <div class="won">
          <${Sticks} v=${v} h=${Math.min(rest * .4, room * .44)} />
          <b key=${v.at} class=${word ? 'pin' : ''} style=${`font-size:${u(fit('빽도', rest, room * .42))}`}>${word || ' '}</b>
          ${v.got.length > 1 && html`<p>${v.got.map((n, i) => html`<button type="button" key=${i} disabled=${!act || v.phase !== 'move'} class=${i === v.use && v.phase === 'move' ? 'hit' : ''} onClick=${() => act.use(i)}>${NAME[n]}</button>`)}</p>`}
        </div>
        <ul style=${`font-size:${u(fs)}`}>${v.teams.map((t, i) => html`<li key=${t.id} class=${v.turn === i ? 'inv' : ''}><${Edit} value=${t.t} on=${act && (x => act.name(i, x))} max=${10} cls="cut" hint=${NAMES[i]} style=${`font-size:${u(fit(t.t || NAMES[i], rest * .62, fs, 34))}`} /><b>${out(t)}<i> / ${v.k}</i></b></li>`)}</ul>
      </div><//>`
  },
  css: px(`
.t-yut .bd { position: absolute; right: 0; }
.tall .t-yut .bd { right: auto; left: 0; }
.t-yut .bd line { stroke: var(--line); stroke-width: 6; }
.t-yut .bd .p { fill: var(--w2); }
.t-yut .bd .p.c { fill: var(--fg3); }
.t-yut .man { cursor: default; }
.t-yut .man.can { cursor: pointer; }
.t-yut .man rect { fill: var(--w2); stroke: var(--bg); stroke-width: 8; }
.t-yut .man text { fill: var(--fg); font-size: 72px; text-anchor: middle; dominant-baseline: central; }
.t-yut .man.on rect { fill: var(--ink); }
.t-yut .man.on text { fill: var(--ink-on); }
.t-yut .man .goal { fill: none; stroke: var(--fg); stroke-width: 6; }
.t-yut .info { position: absolute; display: flex; flex-direction: column; justify-content: space-between; gap: 30u; }
.t-yut .won { min-height: 0; }
.t-yut .won b { display: block; font-weight: 600; letter-spacing: -.045em; line-height: 1.1; margin-top: .12em; white-space: pre; }
.t-yut .won p { display: flex; gap: .7em; font-size: 72u; margin-top: 20u; }
.mini .t-yut .won p { font-size: 44u; }
.t-yut .won button { opacity: 1; }
.t-yut ul { list-style: none; padding: 0; margin: 0; }
.t-yut li { display: flex; justify-content: space-between; align-items: center; padding: .3em 28u; margin-left: -28u; }
.t-yut li b { font-weight: 600; white-space: nowrap; }
.t-yut li i { font-style: normal; color: var(--fg2); }
.t-yut .st { display: flex; gap: 22u; }
.t-yut .st rect { fill: var(--w2); }
.t-yut .st .fl rect { fill: var(--fg); }
.t-yut .st .fl path { stroke: var(--bg); }
.t-yut .st path { stroke: var(--fg3); stroke-width: 5; fill: none; stroke-linecap: round; }
`),
}
const zero = { turn: 0, got: [], use: 0, phase: 'throw', last: null, go: null, win: -1 }

/** 윷가락 넷. 납작한 쪽이 위면 밝은 면 */
function Sticks({ v, h }) {
  const flying = v.phase === 'toss'
  const k = Math.floor((Date.now() - v.at) / 90)
  return html`<div class="st" style=${`height:${u(h)}`}>${[0, 1, 2, 3].map(i => {
    const r = seeded(v.seed + i * 31 + (flying ? k * 7 : 0))
    const flat = flying ? r() < .5 : v.last ? v.last.flat[i] : i % 2 === 0
    const turn = (r() - .5) * (flying ? 60 : 10)
    return html`<svg key=${i} viewBox="0 0 44 200" style=${`height:100%;transform:rotate(${turn}deg)${flying ? ` translateY(${-r() * 22}%)` : ''}`}><g class=${flat ? 'fl' : ''}><rect width="44" height="200" rx="20" />${flat ? i === 0 && html`<path d="M12 92 L32 112 M32 92 L12 112" />` : [60, 100, 140].map(y => html`<path key=${y} d=${`M13 ${y - 8} L31 ${y + 8} M31 ${y - 8} L13 ${y + 8}`} />`)}</g></svg>`
  })}</div>`
}

/** 말판. 1000 칸 그림이고 말은 밭 위의 네모. 지금 차례의 말만 뒤집힘 */
function Board({ v, act, size, up }) {
  const box = useRef()
  const M = 62
  const xy = at => spot(at).map(p => M + p * (1000 - M * 2))
  const go = v.phase === 'walk' ? v.go : null
  useFrame(!!go, () => {
    const el = box.current?.querySelector('.going')
    if (!el) return true
    const t = Math.min(go.path.length, (Date.now() - v.at) / STEP)
    const pts = [v.teams[v.turn].men[go.i].at ?? 'o0', ...go.path].map(xy)
    const i = Math.min(go.path.length - 1, Math.floor(t))
    const e = ease.inOut(Math.min(1, t - i))
    const [a, b] = [pts[i], pts[i + 1]]
    el.setAttribute('transform', `translate(${a[0] + (b[0] - a[0]) * e} ${a[1] + (b[1] - a[1]) * e - Math.sin(e * Math.PI) * 34})`)
    return t < go.path.length
  }, [v.at])
  const n = v.got[v.use]
  const can = act && v.phase === 'move' ? movable(v.teams[v.turn].men, n) : []
  // 밭마다 선 말. 출발 전 말은 옮길 수 있을 때만 출발 밭에
  const piles = v.teams.flatMap((t, k) => {
    const g = new Map()
    t.men.forEach((m, i) => { const at = m.at === 'end' ? null : m.at ?? (k === v.turn && (can.includes(i) || go?.i === i) ? 'home' : null); if (at) g.set(at, [...(g.get(at) ?? []), i]) })
    return [...g].map(([at, ids]) => ({ k, at, ids, t: t.t }))
  }).sort((a, b) => (a.k === v.turn) - (b.k === v.turn))
  return html`<svg ref=${box} class="bd" viewBox="0 0 1000 1000" style=${`width:${u(size)};height:${u(size)};top:${u(-up)}`}>
    ${[['o0', 'o5'], ['o5', 'o10'], ['o10', 'o15'], ['o15', 'o0'], ['o5', 'o15'], ['o10', 'o0']].map(([a, b]) => { const [p, q] = [xy(a), xy(b)]; return html`<line key=${a + b} x1=${p[0]} y1=${p[1]} x2=${q[0]} y2=${q[1]} />` })}
    ${SPOTS.map(at => { const [x, y] = xy(at); const c = /^(o0|o5|o10|o15|c)$/.test(at); return html`<circle key=${at} class=${'p' + (c ? ' c' : '')} cx=${x} cy=${y} r=${c ? 40 : 24} />` })}
    ${piles.map(p => {
      const home = p.at === 'home'
      const [x, y] = xy(home ? 'o0' : p.at)
      const tap = p.k === v.turn && p.ids.some(i => can.includes(i))
      const mine = go && p.k === v.turn && p.ids.includes(go.i)
      return html`<g key=${p.k + p.at} class=${'man' + (p.k === v.turn ? ' on' : '') + (tap ? ' can' : '') + (mine ? ' going' : '')} transform=${`translate(${x} ${y})`} onClick=${tap && (() => act.go(p.ids[0]))}><rect x="-60" y="-60" width="120" height="120" /><text>${home ? '새말'.slice(0, 1) : p.ids.length > 1 ? p.ids.length : [...p.t][0]}</text></g>`
    })}</svg>`
}
