// 추첨. 채팅으로 명단을 모으고 뽑음. 명단은 다른 도구와 같이 씀
import { html, Frame, Field, Num, Remain, Call, Win, Wall, Rows, u, fit, useStage, useNow, useFrame, useRef, useMemo, px, ease } from '../kit/ui.mjs'
import { sample, seeded, newSeed } from '../lib/rand.mjs'
import { cmd } from '../lib/words.mjs'
import { crowd, sheet } from '../lib/crowd.mjs'
import { LATE } from '../lib/late.mjs'
import { toTeam } from '../lib/hand.mjs'

const WORD = '!참가'
const TITLE = '추첨'
const ROLL = 4600
const PAGE = 5000   // 뽑힌 사람이 한 쪽에 안 들어갈 때 쪽마다 머무는 시간
const pool = (s, room) => room.people.filter(p => p.t.trim() && !(s.once && s.used.includes(p.id)))

export default {
  id: 'draw',
  init: () => ({ word: WORD, note: '', phase: 'idle', secs: 0, endsAt: 0, n: 1, once: true, used: [], picks: [], roll: null }),
  demo: () => ({ word: WORD, note: '내전 한 판 하실 분', phase: 'join', secs: 0, endsAt: 0, n: 1, once: true, used: [], picks: [], roll: null }),
  // 방송 화면에는 최근에 들어온 이름만. 수천 명을 다 보내지 않음. 뽑힌 사람은 다 돈 뒤에
  view: (s, room) => ({ ...s, used: null, picks: s.phase === 'roll' ? [] : s.picks, count: room.people.length, names: room.people.slice(-140).map(p => p.t) }),

  open: s => s.phase === 'join',
  chat(s, m, room, live) {
    if (s.phase !== 'join' || cmd(m.text, s.word.trim() || WORD) === null || room.people.some(p => p.id === m.id)) return s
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
    join() { const s = get(); set({ word: s.word.trim() || WORD, phase: 'join', endsAt: s.secs ? Date.now() + s.secs * 1000 : 0, picks: [], roll: null }) },
    stop: () => set({ phase: 'idle', endsAt: 0 }),
    /** more 는 한 명 더, fresh 는 뽑힌 적 있는 사람까지 다시 */
    pick(more, fresh) {
      const s = fresh ? { ...get(), used: [] } : get()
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
    keep: () => toTeam({ room, go }, get().picks),
  }),
  bar(s, a, room) {
    const left = pool(s, room).length
    const opts = [
      { label: '뽑을 인원', v: s.n, step: { min: 1, max: 50 }, on: n => a.set({ n }) },
      { label: '뽑힌 사람 빼기', v: s.once, on: once => a.set({ once }) },
      { label: '제한 시간', v: s.secs, seg: [[0, '없음'], [60, '1분'], [180, '3분']], on: secs => a.set({ secs }) },
      { btn: '명단 모두 지우기', icon: 'trash', off: !room.people.length, on: a.clear },
    ]
    if (s.phase === 'join') return { main: { label: '마감', on: a.stop }, opts }
    if (s.phase === 'roll') return { main: { label: '뽑기', off: true, on() {} } }
    // 명단을 다 뽑았으면 처음부터
    const all = { label: '다시 뽑기', on: () => a.pick(false, true) }
    if (s.phase === 'done') return { main: left ? { label: '한 명 더', on: () => a.pick(true) } : all, left: [{ icon: 'people', tip: '다시 모으기', on: a.join }], right: s.picks.length > 1 ? [{ word: '팀 나누기', tip: '뽑힌 사람으로', on: a.keep }] : [], opts }
    return room.people.some(p => p.t.trim()) ? { main: left ? { label: '뽑기', on: () => a.pick() } : all, left: [{ icon: 'people', tip: '모집 열기', on: a.join }], opts } : { main: { label: '모집 시작', on: a.join }, opts }
  },
  line: v => (v.phase === 'done' ? [...v.picks.slice(0, v.picks.length > 4 ? 3 : 4).map(p => ({ v: p.t, on: true })), v.picks.length > 4 && { v: `외 ${v.picks.length - 3}명` }] : v.phase === 'roll' ? [{ v: '뽑는 중' }] : [v.phase === 'join' ? { t: `채팅에 ${v.word}`, on: true } : { t: v.note.trim() || TITLE }, v.count > 0 && { t: '참가', v: v.count + '명' }]),

  Stage({ v, act }) {
    const S = useStage()
    if (v.phase === 'roll') return html`<${Reel} v=${v} act=${act} />`
    const note = html`<${Field} v=${v} act=${act} k=note def=${TITLE} max=${40} cls="cut" />`
    if (v.phase === 'done') return html`<${Picks} v=${v} title=${note} />`
    const join = v.phase === 'join'
    const side = join && v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`
    // 첫 이름이 들어오기 전에는 칠 말을 크게
    if (!v.count) return html`<${Frame} title=${note} side=${side}><${Call} v=${v} act=${act} pre=${join ? '채팅에' : '시작하면 채팅에'} hint=${WORD} /><//>`
    const wall = crowd([...v.names].reverse(), S.bw, S.bh - 100, { lo: S.mini ? 34 : 48, total: v.count })
    return html`<${Frame} title=${note} say=${html`채팅에 <${Field} v=${v} act=${act} k=word hint=${WORD} max=${12} />`} side=${side} right=${html`<${Num} v=${v.count} />명`}>
      <${Wall} ...${wall} first=${join} /><//>`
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
  return html`<div class="t-reel" data-over data-bleed>${list(base)}<div class="inv" style=${`clip-path:inset(calc(50% - ${u(gap / 2)}) 0)`} aria-hidden="true">${list(over)}</div></div>`
}

/** 뽑힌 사람. 한 쪽에 다 안 들어가면 쪽이 돌아가며 모두 보임 */
function Picks({ v, title }) {
  const S = useStage()
  const n = v.picks.length
  const gap = S.mini ? 40 : 80
  const g = n > 1 && sheet(v.picks.map(p => p.t), S.bw, S.ah, { lo: S.mini ? 34 : 48, max: S.h * .15, gap })
  const now = useNow(g.pages > 1, 250)
  if (n === 1) return html`<${Win} t=${v.picks[0].t} title=${title} band />`
  const page = Math.floor(Math.max(0, now - v.roll.at - ROLL) / PAGE) % g.pages
  return html`<${Frame} flip area title=${title} side=${html`${g.pages > 1 && html`<span class="d2">${page + 1}/${g.pages}</span> `}${n}명`}>
    <${Rows} key=${page} rows=${v.picks.slice(page * g.per, (page + 1) * g.per).map(p => ({ id: p.id, t: p.t }))} w=${S.bw} h=${S.ah} cols=${g.cols} gap=${gap} max=${S.h * .15} /><//>`
}
