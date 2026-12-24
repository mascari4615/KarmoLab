// 추첨. 채팅으로 명단을 모으고 뽑음. 명단은 다른 도구와 같이 씀
import { html, Frame, Field, Num, Call, Win, Wall, Rows, u, fit, useStage, useNow, useFrame, useRef, useMemo, clock, px, ease } from '../kit/ui.mjs'
import { sample, seeded, newSeed } from '../lib/rand.mjs'
import { norm } from '../lib/tally.mjs'
import { LATE } from '../lib/late.mjs'

const ROLL = 4600
const pool = (s, room) => room.people.filter(p => p.t.trim() && !(s.once && s.used.includes(p.id)))

export default {
  id: 'draw',
  init: () => ({ word: '!참가', note: '', phase: 'idle', secs: 0, endsAt: 0, n: 1, once: true, used: [], picks: [], roll: null }),
  demo: () => ({ word: '!참가', note: '내전 한 판 하실 분', phase: 'join', secs: 0, endsAt: 0, n: 1, once: true, used: [], picks: [], roll: null }),
  // 방송 화면에는 최근에 들어온 이름만. 수천 명을 다 보내지 않음
  view: (s, room) => ({ ...s, used: null, count: room.people.length, names: room.people.slice(-140).map(p => p.t) }),

  open: s => s.phase === 'join',
  chat(s, m, room, live) {
    if (s.phase !== 'join' || norm(m.text) !== norm(s.word) || room.people.some(p => p.id === m.id)) return s
    live.set({ people: [...room.people, { id: m.id, t: m.name, p: m.p }] })
    return s
  },
  say: (s, rnd) => (rnd() < .7 ? s.word : null),
  rate: 7,
  demoPress: [3200, 3400],
  demoMs: 10000,
  demoPeople: () => [],
  tick(s, now) {
    if (s.phase === 'join' && s.endsAt && now >= s.endsAt + LATE) return { ...s, phase: 'idle', endsAt: 0 }
    if (s.phase === 'roll' && now >= s.roll.at + ROLL) return { ...s, phase: 'done' }
    return s
  },

  acts: ({ get, set, room, go, sfx }) => ({
    join() { const s = get(); set({ phase: 'join', endsAt: s.secs ? Date.now() + s.secs * 1000 : 0, picks: [], roll: null }) },
    stop: () => set({ phase: 'idle', endsAt: 0 }),
    pick(more) {
      const s = get()
      const from = pool(s, room.get())
      if (!from.length) return
      const picks = sample(from, more ? 1 : s.n)
      const rnd = seeded(newSeed())
      // 지나가는 이름은 연출. 당첨자는 위에서 이미 정해짐
      const reel = Array.from({ length: 34 }, () => from[Math.floor(rnd() * from.length)].t)
      reel[31] = picks[0].t
      set({ phase: 'roll', endsAt: 0, used: [...s.used, ...picks.map(p => p.id)], picks: more ? [...s.picks, ...picks] : picks, roll: { at: Date.now(), reel } })
    },
    clear: () => { room.set({ people: [] }); set({ used: [], picks: [], roll: null, phase: 'idle' }) },
    keep: () => { const ids = new Set(get().picks.map(p => p.id)); room.set({ people: room.get().people.filter(p => ids.has(p.id)) }); go('team') },
  }),
  bar(s, a, room) {
    const left = pool(s, room).length
    const opts = [
      { label: '뽑을 사람', v: s.n, step: { min: 1, max: 50 }, on: n => a.set({ n }) },
      { label: '뽑힌 사람 빼기', v: s.once, on: once => a.set({ once }) },
      { label: '모으는 시간', v: s.secs, seg: [[0, '없음'], [60, '1분'], [180, '3분']], on: secs => a.set({ secs }) },
      { btn: '명단 비우기', icon: 'trash', off: !room.people.length, on: a.clear },
    ]
    if (s.phase === 'join') return { main: { label: '모집 끝', on: a.stop }, opts }
    if (s.phase === 'roll') return { main: { label: '뽑기', off: true, on() {} } }
    if (s.phase === 'done') return { main: { label: '한 명 더', on: () => a.pick(true), off: !left }, left: [{ icon: 'people', tip: '다시 모으기', on: a.join }], right: s.picks.length > 1 ? [{ word: '팀 나누기', tip: '뽑힌 사람으로', on: a.keep }] : [], opts }
    return room.people.length ? { main: { label: '뽑기', on: () => a.pick(), off: !left }, left: [{ icon: 'people', tip: '모집 열기', on: a.join }], opts } : { main: { label: '모집 시작', on: a.join, off: !s.word.trim() }, opts }
  },
  line: v => (v.phase === 'done' ? v.picks.slice(0, 4).map(p => ({ v: p.t, on: true })) : v.phase === 'roll' ? [{ v: '뽑는 중' }] : [{ t: '채팅에', v: v.word, on: true }, v.count > 0 && { t: '참가', v: v.count + '명' }]),

  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.phase === 'join' && v.endsAt > 0, 200)
    if (v.phase === 'roll') return html`<${Reel} v=${v} act=${act} />`
    const note = html`<${Field} v=${v} act=${act} k=note hint="어떤 모집인지" max=${40} cls="cut" />`
    if (v.phase === 'done') return html`<${Picks} v=${v} title=${note} />`
    const names = [...v.names].reverse()
    // 첫 이름이 들어오기 전에는 칠 말을 크게
    if (!v.count) return html`<${Frame} cls="t-draw" title=${note} side=${v.endsAt > 0 && clock(Math.max(0, v.endsAt - now))}><${Call} v=${v} act=${act} /><//>`
    return html`<${Frame} cls="t-draw" title=${html`<span class="cut"><span class="d2">채팅에</span> <${Field} v=${v} act=${act} k=word hint="!참가" max=${12} /></span>`}
      side=${html`<${Num} v=${v.count} />명`}
      left=${note}
      right=${v.endsAt > 0 && clock(Math.max(0, v.endsAt - now))}>
      <${Wall} names=${names} first=${v.phase === 'join'} w=${S.bw} h=${S.bh - 100} />
    <//>`
  },
  css: px(`
.t-reel, .t-reel .inv { position: absolute; inset: 0; overflow: hidden; }
.t-reel { color: var(--fg3); }
.t-reel span { position: absolute; left: var(--pad); top: 50%; white-space: nowrap; will-change: transform; letter-spacing: -.045em; line-height: 1; }
`),
}

/** 이름이 세로로 흐르고 가운데 띠 안에서만 뒤집힘. 같은 줄을 두 겹으로 그려 위 겹은 띠만큼만 보임 */
function Reel({ v, act }) {
  const S = useStage()
  const base = useRef([])
  const over = useRef([])
  const last = useRef(0)
  const { reel, at } = v.roll
  const gap = S.h * .3
  const size = useMemo(() => reel.map(t => fit(t, S.bw, S.h * .27)), [reel, S.bw, S.h])
  useFrame(true, () => {
    const k = Math.min(1, (Date.now() - at) / ROLL)
    const pos = 31 * ease.out4(k)
    const mid = Math.round(pos)
    if (mid !== last.current) { last.current = mid; act?.sfx.tick() }
    for (const els of [base, over]) els.current.forEach((el, i) => {
      if (!el) return
      const d = i - pos
      el.style.visibility = Math.abs(d) > 2.6 ? 'hidden' : 'visible'
      el.style.transform = `translateY(calc(-50% + ${d * gap} * var(--u)))`
    })
    if (k >= 1) { act?.sfx.hit(); return false }
  }, [v.roll, gap])
  const list = els => reel.map((t, i) => html`<span key=${i} ref=${el => { els.current[i] = el }} style=${`font-size:${u(size[i])};visibility:hidden`}>${t}</span>`)
  return html`<div class="t-reel" data-over>${list(base)}<div class="inv" style=${`clip-path:inset(calc(50% - ${u(gap / 2)}) 0)`} aria-hidden="true">${list(over)}</div></div>`
}

function Picks({ v, title }) {
  const S = useStage()
  const n = v.picks.length
  if (n === 1) return html`<${Win} t=${v.picks[0].t} title=${title} band />`
  const cols = S.tall ? (n > 12 ? 2 : 1) : n <= 5 ? 1 : n <= 14 ? 2 : n <= 27 ? 3 : 4
  return html`<${Frame} flip area title=${title} side=${n + '명'}><${Rows} rows=${v.picks.map(p => ({ id: p.id, t: p.t }))} w=${S.bw} h=${S.ah} cols=${cols} max=${S.h * .15} /><//>`
}
