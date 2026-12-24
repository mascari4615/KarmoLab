// 선착순. 열리는 순간부터 먼저 친 사람. 열리기 전에 치면 그 판은 빠짐
import { html, Frame, Edit, Call, Huge, Win, Rows, useStage, useNow, useFrame, useState, useEffect, useRef, px } from '../kit/ui.mjs'
import { cmd } from '../lib/words.mjs'
import { rand01 } from '../lib/rand.mjs'

const MAX = 20
const STEP = 1000
const WORD = '!손'
export const sec = ms => (ms / 1000).toFixed(2) + '초'

export default {
  id: 'first',
  // at 세기 시작한 때, openAt 열리는 때, hits 들어온 차례 { id, t, ms }, early 열리기 전에 친 사람 { id: 이름 }
  init: () => ({ word: WORD, n: 3, blind: false, phase: 'idle', at: 0, openAt: 0, hits: [], early: {} }),
  demo: () => {
    const openAt = Date.now() - 1900
    return { word: WORD, n: 5, blind: false, phase: 'open', at: openAt - 3 * STEP, openAt, early: { e1: 'a', e2: 'b' }, hits: [['새벽두더지', 840], ['우주참새', 1170], ['작은여우', 1620]].map(([t, ms], i) => ({ id: 'h' + i, t, ms })) }
  },
  demoPress: [5200],
  demoMs: 11000,
  // openAt 은 방송 화면에도 안 보냄. 언제 열릴지는 열린 뒤에만 앎
  view: s => ({ word: s.word, n: s.n, phase: s.phase, at: s.at, hits: s.hits, early: Object.keys(s.early).length }),

  // 세는 동안에도 채팅은 봄 (부정 출발). 받는 중 표시는 열린 뒤에만
  open: s => s.phase === 'count' || s.phase === 'open',
  sig: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase === 'count' && m.at >= s.openAt) s = { ...s, phase: 'open' }   // tick 은 0.1초마다라 채팅이 더 먼저 올 수 있음
    if ((s.phase !== 'count' && s.phase !== 'open') || cmd(m.text, s.word) === null || s.early[m.id] || s.hits.some(h => h.id === m.id)) return s
    if (s.phase === 'count') return { ...s, early: { ...s.early, [m.id]: m.name } }
    const hits = [...s.hits, { id: m.id, t: m.name, ms: m.at - s.openAt }]
    return { ...s, hits, phase: hits.length >= s.n ? 'done' : 'open' }
  },
  say: (s, rnd) => (rnd() < (s.phase === 'open' ? .5 : .06) ? s.word : null),
  rate: 4,
  tick: (s, now) => (s.phase === 'count' && now >= s.openAt ? { ...s, phase: 'open' } : s),

  acts: ({ get, set, room }) => ({
    n: n => set(s => (s.phase === 'open' && s.hits.length >= n ? { ...s, n, hits: s.hits.slice(0, n), phase: 'done' } : { ...s, n })),
    start() {
      const s = get()
      const at = Date.now()
      set({ word: s.word.trim() || WORD, phase: 'count', at, openAt: at + 3 * STEP + (s.blind ? 500 + rand01() * 2500 : 0), hits: [], early: {} })
    },
    // 아무도 안 왔으면 보일 결과가 없음
    close: () => set(s => ({ ...s, phase: s.hits.length ? 'done' : 'idle' })),
    home: () => set({ phase: 'idle', hits: [], early: {} }),
    list: () => room.set({ people: get().hits.map(h => ({ id: h.id, t: h.t })) }),
  }),
  bar(s, a, room) {
    const opts = [
      { label: '정원', v: s.n, step: { min: 1, max: MAX }, on: a.n },
      { label: '언제 열릴지 모르게', v: s.blind, on: blind => a.set({ blind }) },
    ]
    if (s.phase === 'count') return { main: { label: '시작', off: true }, opts }
    if (s.phase === 'open') return { main: { label: '마감', on: a.close }, opts }
    if (s.phase === 'idle') return { main: { label: '시작', on: a.start }, opts }
    const same = room.people.length === s.hits.length && s.hits.every((h, i) => room.people[i].id === h.id)
    return { main: { label: '한 번 더', on: a.start }, left: [{ icon: 'reset', tip: '처음으로', on: a.home }], right: [{ word: '명단으로', tip: '이 사람들로 명단 바꾸기', on: a.list, off: same }], opts }
  },

  Stage({ v, act }) {
    const S = useStage()
    useEcho(v, act)
    const foul = v.early > 0 && html`<span class="d2">부정 출발 ${v.early}</span>`
    const say = `채팅에 ${v.word}`
    const quota = html`선착순 <${Quota} n=${v.n} on=${act?.n} lock=${v.phase !== 'idle'} />명`
    if (v.phase === 'idle') return html`<${Frame} title=${quota}><${Call} v=${v} act=${act} pre="열리면 채팅에" hint=${WORD} /><//>`
    if (v.phase === 'count') return html`<${Frame} cls="t-first" title=${html`<div class="cut">열리면 ${say}</div>`} side=${foul}><${Count} at=${v.at} act=${act} /><//>`
    // 열리는 순간 화면이 뒤집힘. 빨리 치는 놀이라 연출 없이 바로
    if (!v.hits.length) return html`<${Frame} flip cls="t-first now" title=${quota} say=${say}><${Huge} t=${v.word} tall=${.94} /><//>`
    const done = v.phase === 'done'
    if (done && v.hits.length === 1) return html`<${Win} cls="t-first" title="선착순" side=${foul} t=${v.hits[0].t} sub=${sec(v.hits[0].ms)} />`
    // 남은 자리는 번호만 있는 줄. 몇 자리 남았는지 따로 안 적음
    const n = done ? v.hits.length : v.n
    const cols = S.mini ? Math.ceil(n / 5) : S.tall ? (n > 14 ? 2 : 1) : Math.max(1, Math.min(n > 12 ? 3 : n > 6 ? 2 : 1, Math.floor(S.bw / 500)))
    const bare = S.mini ? cols > 2 : S.tall && cols > 1
    const rows = Array.from({ length: n }, (_, i) => { const h = v.hits[i]; return { id: h?.id ?? 's' + i, n: S.mini && bare ? null : i + 1, t: h?.t ?? '', r: h && !bare ? sec(h.ms) : null, on: !!h && i === 0 } })
    return html`<${Frame} area cls="t-first" title=${done ? '선착순' : quota} say=${say} side=${done && foul} right=${!done && foul}><${Rows} rows=${rows} w=${S.bw} h=${S.ah} cols=${cols} gap=${S.mini ? 36 : 96} max=${S.mini ? 60 : 124} /><//>`
  },
  line(v) {
    if (v.phase === 'done') return v.hits.slice(0, 3).map((h, i) => ({ t: String(i + 1), v: h.t, on: i === 0 }))
    if (v.phase === 'count') return [{ t: `열리면 채팅에 ${v.word}`, v: Math.max(1, Math.min(3, Math.ceil((v.at + 3 * STEP - Date.now()) / STEP))) }]
    if (v.phase === 'idle') return [{ t: '선착순', v: v.n + '명' }]
    return [{ t: `채팅에 ${v.word}`, v: `${v.hits.length} / ${v.n}`, p: v.hits.length / v.n, on: true }]
  },
  css: px(`
.t-first.now { animation: none; }
.t-first .huge { font-variant-numeric: proportional-nums; }
.t-first .rws li, .t-first .rws .cut { letter-spacing: -.03em; }
.t-first .rws b { color: var(--fg2); font-size: .76em; position: relative; top: .1em; }
.t-first .rws .k b { color: inherit; }
.t-first .rws .cut, .t-first .rws b { animation: pin .5s var(--ease); }
`),
}

/** 3, 2, 1. 시간을 모르게 여는 판에서는 1 이 흐려진 채로 기다림 */
function Count({ at, act }) {
  const { mini } = useStage()
  const left = 3 - Math.floor((useNow(true, 50) - at) / STEP)
  const n = Math.max(1, Math.min(3, left))
  const line = useRef()
  useEffect(() => { if (left > 0) act?.sfx.count() }, [n])
  useFrame(true, () => { const p = Math.max(0, 1 - (Date.now() - at) / (3 * STEP)); line.current?.style.setProperty('--p', p); return p > 0 }, [at, n])
  return html`<${Huge} key=${n} t=${String(n)} tall=${mini ? .9 : 1.04} cls=${left > 0 ? 'pin' : 'd3'} foot=${html`<i ref=${line} class="ln on now" />`} />`
}

/** 열릴 때와 들어올 때 소리. 처음 그릴 때는 조용히 */
function useEcho(v, act) {
  const was = useRef()
  useEffect(() => {
    const w = was.current
    was.current = v
    if (!w || !act) return
    if (w.phase === 'count' && v.phase === 'open') act.sfx.hit()
    else if (v.hits.length > w.hits.length) v.phase === 'done' ? act.sfx.end() : act.sfx.pop()
  }, [v.phase, v.hits.length])
}

function Quota({ n, on, lock }) {
  const [t, set] = useState(null)
  const done = () => { const x = parseInt(t, 10); if (x) on(Math.max(1, Math.min(MAX, x))); set(null) }
  return html`<${Edit} value=${t ?? String(n)} on=${on && set} onBlur=${done} lock=${lock} max=${2} label="정원" />`
}
