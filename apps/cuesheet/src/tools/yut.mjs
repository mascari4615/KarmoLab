// 윷놀이. 윷을 던지고 말을 눌러 옮김. 모서리와 가운데에 멈추면 지름길, 겹치면 업고, 잡으면 한 번 더
import { html, Frame, Field, Edit, Win, u, fit, useStage, useNow, useFrame, useRef, item, px, ease } from '../kit/ui.mjs'
import { rand01, seeded, newSeed } from '../lib/rand.mjs'
import { NAME, SPOTS, movable, move, out, spot, toss, trail } from '../lib/yut.mjs'

const THROW = 1100
const STEP = 230
const men = n => Array.from({ length: n }, () => ({ at: null, was: [] }))
const NAMES = ['우리 팀', '시청자 팀', '3팀', '4팀']
const crew = (n, k) => Array.from({ length: n }, (_, i) => item(NAMES[i], { men: men(k) }))
const name = (v, i) => v.teams[i].t.trim() || NAMES[i]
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
    return { title: '', k: 4, back: true, teams, turn: 0, got: [3], use: 0, phase: 'move', at: 0, seed: 1, last: { flat: [true, true, true, false], n: 3 }, go: null, win: -1 }
  },
  // 던지는 동안 결과는 방송에 안 보냄
  view: s => (s.phase === 'toss' ? { ...s, last: null } : s),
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
    const left = [{ icon: 'reset', tip: '처음으로', on: a.again, off: !begun && !s.got.length }]
    if (s.phase === 'done') return { main: { label: '새 게임', on: a.again }, opts }
    // 옮길 말이 하나뿐이면 단추로 바로
    const can = s.phase === 'move' ? movable(s.teams[s.turn].men, s.got[s.use]) : []
    if (s.phase === 'move') return { left, main: { label: can.length === 1 ? '말 옮기기' : '말을 누르기', on: () => a.go(can[0]), off: can.length !== 1 }, opts }
    return { left, main: { label: s.got.length ? '한 번 더' : '던지기', on: a.toss, off: s.phase !== 'throw' }, opts }
  },
  line: v => (v.phase === 'done' ? [{ t: name(v, v.win), v: '승리', on: true }] : v.teams.map((t, i) => ({ t: name(v, i), v: `${out(t)} / ${v.k}`, on: v.turn === i }))),

  Stage({ v, act }) {
    const S = useStage()
    useNow(v.phase === 'toss', 80)
    const title = html`<${Field} v=${v} act=${act} k=title def="윷놀이" max=${30} cls="cut" />`
    if (v.phase === 'done') return html`<${Win} title=${title} t=${name(v, v.win)} sub=${v.teams.map((t, i) => i !== v.win && `${name(v, i)} ${out(t)} / ${v.k}`).filter(Boolean).join(', ')} />`
    // 말판은 오른쪽에 화면 높이대로. 세로로 긴 화면에서는 위에
    const up = S.mini ? 92 : 132
    const low = S.mini ? 0 : 80
    const size = S.tall ? Math.min(S.bw, S.ah * .58) : S.ah + up + low
    const rest = S.tall ? S.bw : S.bw - size - (S.mini ? 50 : 130)
    const h = S.tall ? S.ah + low - size - 60 : S.ah + low
    // 아직 안 쓴 것이 둘 이상이면 그것들이 결과 글자를 대신함
    const words = v.phase === 'toss' || !v.last ? [] : v.got.length > 1 ? v.got : [v.last.n]
    const fs = S.mini ? 46 : 76
    const tight = v.teams.length > 2 ? .12 : .3
    // 윷가락과 결과 글자는 팀 줄을 뺀 나머지를 나눠 씀. 낮으면 옆으로 나란히
    const room = h - fs * (1.2 + tight * 2) * v.teams.length - (S.mini ? 24 : 40)
    const row = S.tall || room < (S.mini ? 170 : 380)
    const sh = row ? Math.min(room, 260) : room * .46
    const sw = row ? Math.min(rest * .5, sh * 1.9) : rest
    const ws = fit(words.length > 1 ? words.map(n => NAME[n]).join('가') : '빽도', row ? rest - sw - fs : rest * .96, row ? sh * .86 : room * .41)
    return html`<${Frame} area cls="t-yut" title=${S.tall ? title : html`<div style=${`max-width:${u(rest)}`}>${title}</div>`}>
      <${Board} v=${v} act=${act} size=${size} up=${S.tall ? 0 : up} />
      <div class="info" style=${S.tall ? `left:0;right:0;top:${u(size + 60)};height:${u(h)}` : `left:0;top:0;height:${u(h)};width:${u(rest)}`}>
        <div class=${'won' + (row ? ' row' : '')} style=${row && `gap:${u(fs)}`}>
          <${Sticks} v=${v} h=${sh} w=${sw} />
          <p key=${v.at} class=${words.length ? 'pin' : ''} style=${`font-size:${u(ws)}`}>${words.map((n, i) => (words.length > 1 ? html`<button type="button" key=${i} disabled=${!act || v.phase !== 'move'} class=${i === v.use && v.phase === 'move' ? 'hit' : ''} onClick=${() => act.use(i)}>${NAME[n]}</button>` : NAME[n]))}</p>
        </div>
        <ul style=${`font-size:${u(fs)};--y:${tight}em`}>${v.teams.map((t, i) => html`<li key=${t.id} class=${v.turn === i ? 'inv' : ''}><${Edit} value=${t.t} on=${act && (x => act.name(i, x))} max=${10} cls="cut" def=${NAMES[i]} style=${`font-size:${u(fit(t.t || NAMES[i], rest * .62, fs, 34))}`} /><b>${out(t)}<i> / ${v.k}</i></b></li>`)}</ul>
      </div><//>`
  },
  css: px(`
.t-yut .bd { position: absolute; right: 0; }
.tall .t-yut .bd { right: auto; left: 0; }
/* 길은 바탕과 글자 사이의 한 단. 방송 압축을 거쳐도 남게 */
.t-yut .bd { --way: color-mix(in srgb, var(--ink) 34%, var(--ink-on)); }
.t-yut .bd line { stroke: var(--way); stroke-width: 8; }
.t-yut .bd .p { fill: var(--way); }
.t-yut .bd .p.c { fill: color-mix(in srgb, var(--ink) 52%, var(--ink-on)); }
.t-yut .bd .goal { fill: none; stroke: var(--key); stroke-width: 10; }
.t-yut .man { cursor: default; }
.t-yut .man.can { cursor: pointer; }
.t-yut .man rect { fill: color-mix(in srgb, var(--ink) 22%, var(--ink-on)); stroke: var(--bg); stroke-width: 8; }
.t-yut .man text { fill: var(--ink); font-size: 72px; text-anchor: middle; dominant-baseline: central; text-shadow: none; }
.t-yut .man.on rect { fill: var(--ink); }
.t-yut .man.on text { fill: var(--ink-on); }
.t-yut .man .ring { fill: none; stroke: var(--key); stroke-width: 10; }
.t-yut .man.on .ring { fill: var(--bg); }
.t-yut .man.home rect { fill: var(--ink-on); stroke: var(--key); stroke-dasharray: 20 14; }
.t-yut .man.home text { fill: var(--ink); }
.stage[data-plate=clear] .t-yut .man:not(.home) rect:not(.ring) { stroke: none; }
.stage[data-plate=clear] .t-yut .man.on .ring { fill: none; }
.t-yut .info { position: absolute; display: flex; flex-direction: column; justify-content: space-between; gap: 30u; }
.t-yut .won { min-height: 0; }
.t-yut .won p { letter-spacing: -.045em; line-height: 1.1; margin-top: .12em; white-space: nowrap; display: flex; gap: .4em; }
.t-yut .won.row { display: flex; align-items: center; }
.t-yut .won.row p { margin: 0; }
.t-yut .won .hit { text-shadow: none; box-shadow: 0 0 0 .06em var(--key); margin-inline: .06em; }
.t-yut .won button { opacity: 1; }
.t-yut ul { list-style: none; padding: 0; margin: 0; }
.t-yut li { display: flex; justify-content: space-between; align-items: center; padding: var(--y) 28u var(--y) var(--pad); margin-left: calc(var(--pad) * -1); }
.tall .t-yut li { padding-right: var(--pad); margin-right: calc(var(--pad) * -1); }
.t-yut li b { font-weight: 600; white-space: nowrap; }
.t-yut li i { font-style: normal; color: var(--fg2); }
.t-yut .st { display: flex; }
.t-yut .st rect { fill: color-mix(in srgb, var(--ink) 22%, var(--ink-on)); }
.t-yut .st .fl rect { fill: var(--fg); }
.t-yut .st .fl path { stroke: var(--bg); }
.t-yut .st path { stroke: var(--fg3); stroke-width: 7; fill: none; stroke-linecap: round; }
`),
}
const zero = { turn: 0, got: [], use: 0, phase: 'throw', last: null, go: null, win: -1 }

/** 윷가락 넷. 납작한 쪽이 위면 밝은 면 */
function Sticks({ v, h, w }) {
  const flying = v.phase === 'toss'
  const k = Math.floor((Date.now() - v.at) / 90)
  return html`<div class="st" style=${`height:${u(h)};gap:${u(Math.max(12, Math.min(h * .3, (w - h * 1.28) / 3)))}`}>${[0, 1, 2, 3].map(i => {
    const r = seeded(v.seed + i * 31 + (flying ? k * 7 : 0))
    const flat = flying || !v.last ? (flying ? r() < .5 : i % 2 === 0) : v.last.flat[i]
    const turn = (r() - .5) * (flying ? 60 : 10)
    return html`<svg key=${i} viewBox="0 0 64 200" style=${`height:100%;transform:rotate(${turn}deg)${flying ? ` translateY(${-r() * 22}%)` : ''}`}><g class=${flat ? 'fl' : ''}><rect width="64" height="200" rx="28" />${flat ? i === 0 && html`<path d="M20 88 L44 112 M44 88 L20 112" />` : [52, 100, 148].map(y => html`<path key=${y} d=${`M20 ${y - 11} L44 ${y + 11} M44 ${y - 11} L20 ${y + 11}`} />`)}</g></svg>`
  })}</div>`
}

/** 말판. 1000 칸 그림이고 말은 밭 위의 네모. 지금 차례의 말만 뒤집힘 */
function Board({ v, act, size, up }) {
  const box = useRef()
  const M = 62
  const xy = at => spot(at).map(p => M + p * (1000 - M * 2))
  const go = v.phase === 'walk' ? v.go : null
  useFrame(!!go?.path.length, () => {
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
  // 옮길 수 있는 말과 갈 자리는 방송 화면에도. 채팅이 훈수를 둠
  const can = v.phase === 'move' ? movable(v.teams[v.turn].men, n) : []
  // 도착 밭에서 나가는 말은 밟는 밭이 없음
  const goals = [...new Set(can.map(i => trail(v.teams[v.turn].men[i], n).at(-1) ?? 'o20'))]
  // 밭마다 선 말. 출발 전 말은 옮길 수 있을 때만 출발 밭에
  const piles = v.teams.flatMap((t, k) => {
    const g = new Map()
    t.men.forEach((m, i) => { const at = m.at === 'end' ? null : m.at ?? (k === v.turn && (can.includes(i) || go?.i === i) ? 'home' : null); if (at) g.set(at, [...(g.get(at) ?? []), i]) })
    return [...g].map(([at, ids]) => ({ k, at, ids, t: name(v, k) }))
  }).sort((a, b) => (a.k === v.turn) - (b.k === v.turn))
  return html`<svg ref=${box} class="bd" viewBox="0 0 1000 1000" style=${`width:${u(size)};height:${u(size)};top:${u(-up)}`}>
    ${[['o0', 'o5'], ['o5', 'o10'], ['o10', 'o15'], ['o15', 'o0'], ['o5', 'o15'], ['o10', 'o0']].map(([a, b]) => { const [p, q] = [xy(a), xy(b)]; return html`<line key=${a + b} x1=${p[0]} y1=${p[1]} x2=${q[0]} y2=${q[1]} />` })}
    ${SPOTS.map(at => { const [x, y] = xy(at); const c = /^(o0|o5|o10|o15|c)$/.test(at); return html`<circle key=${at} class=${'p' + (c ? ' c' : '')} cx=${x} cy=${y} r=${c ? 40 : 26} />` })}
    ${goals.map(at => { const [x, y] = xy(at); return html`<circle key=${'g' + at} class="goal" cx=${x} cy=${y} r="46" />` })}
    ${piles.map(p => {
      const home = p.at === 'home'
      // 도착 직전 밭과 출발 밭은 같은 자리라 둘 다 보이게 비켜 놓음
      const [x0, y] = xy(home ? 'o0' : p.at)
      const x = home && piles.some(q => q.at === 'o20') ? x0 - 126 : x0
      const tap = p.k === v.turn && p.ids.some(i => can.includes(i))
      const mine = go && p.k === v.turn && p.ids.includes(go.i)
      return html`<g key=${p.k + p.at} class=${'man' + (p.k === v.turn ? ' on' : '') + (home && !mine ? ' home' : '') + (tap ? ' can' : '') + (mine ? ' going' : '')} transform=${`translate(${x} ${y})`} onClick=${tap && act && (() => act.go(p.ids[0]))}>${tap && !home && html`<rect class="ring" x="-74" y="-74" width="148" height="148" />`}<rect x="-60" y="-60" width="120" height="120" /><text>${home && !mine ? '새' : p.ids.length > 1 ? p.ids.length : [...p.t][0]}</text></g>`
    })}</svg>`
}
