// 채팅 레이스. 채팅을 칠 때마다 한 걸음, 이름이 띠의 앞머리에 붙어 결승선까지
import { html, Frame, Call, Win, Rows, Field, u, fit, px, items, useStage, useList, useEffect, useRef } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { cmd, plain } from '../lib/words.mjs'

const MAX = 12
const HORSES = 8
const WORD = '!달려'
const HINT = ['번개', '두부', '까망', '모찌']
const HOLD = 900     // 결승선에 닿은 모습을 보이고 결과로
const CROWD = 3      // 응원이 1초에 이보다 몰리면 한 걸음이 줄어 순식간에 안 끝남

/** 앞선 순. 같은 자리면 먼저 온 쪽 */
export const ranked = runs => runs.map((r, i) => ({ ...r, i })).sort((a, b) => b.n - a.n || a.at - b.at || a.i - b.i)
const horses = list => { const a = list.filter(x => x.t.trim()); return a.length ? a : list.slice(0, HINT.length).map((x, i) => ({ ...x, t: HINT[i] })) }
/** 채팅에 들어 있는 말 이름. 여럿이면 앞에 나온 것, 겹치면 긴 것 */
export function cheered(text, runs) {
  const t = plain(text)
  let best = -1
  let at = Infinity
  runs.forEach((r, i) => {
    const w = plain(r.t)
    const p = w ? t.indexOf(w) : -1
    if (p >= 0 && (p < at || (p === at && w.length > plain(runs[best].t).length))) { best = i; at = p }
  })
  return best
}
const lineUp = list => list.map(x => ({ id: x.id, t: x.t, n: 0, at: 0 }))

export default {
  id: 'race',
  save: ['title', 'mode', 'word', 'horses', 'goal'],
  // mode join 사람이 참가 / cheer 말 이름을 응원, runs { id, t, n 걸음, at 거기 닿은 때 }, hits 사람마다 최근 두 번, pace 응원이 몰리는 정도, endAt 결과로 넘어갈 때
  init: () => ({ title: '', mode: 'join', word: WORD, horses: items('', '', '', ''), goal: 40, phase: 'idle', runs: [], hits: {}, pace: { r: 0, at: 0 }, endAt: 0, all: false }),
  demo: () => {
    const runs = [['새벽고래', 22], ['구름감자', 25], ['겨울딸기', 17], ['라면참새', 24], ['졸린너구리', 20], ['민트수달', 23]].map(([t, n], i) => ({ id: 'demo:r' + i, t, n, at: i + 1 }))
    return { title: '치킨 걸고', mode: 'join', word: WORD, horses: items('', '', '', ''), goal: 40, phase: 'run', runs, hits: {}, pace: { r: 0, at: 0 }, endAt: 0, all: false }
  },
  demoMs: 13000,
  view: s => {
    const list = s.phase === 'done' ? ranked(s.runs) : s.runs
    return { title: s.title, mode: s.mode, word: s.word, horses: s.mode === 'cheer' && s.phase === 'idle' ? s.horses : [], phase: s.phase, end: s.endAt > 0, all: s.phase === 'done' && s.all,
      runs: list.map(r => ({ id: r.id, t: r.t, p: Math.min(1, r.n / s.goal) })), top: ranked(s.runs).find(r => r.n > 0)?.id ?? null }
  },

  open: s => s.phase === 'join' || (s.phase === 'run' && !s.endAt),
  chat(s, m) {
    if (s.phase === 'join') {
      if (cmd(m.text, s.word) === null || s.runs.length >= MAX || s.runs.some(r => r.id === m.id)) return s
      return { ...s, runs: [...s.runs, ...lineUp([{ id: m.id, t: m.name }])] }
    }
    if (s.phase !== 'run' || s.endAt) return s
    const i = s.mode === 'join' ? s.runs.findIndex(r => r.id === m.id) : cheered(m.text, s.runs)
    if (i < 0) return s
    const mine = (s.hits[m.id] ?? []).filter(t => m.at - t < 1000)
    if (mine.length >= 2) return s
    const old = Object.keys(s.hits).length > 400 ? Object.fromEntries(Object.entries(s.hits).filter(([, h]) => m.at - h.at(-1) < 1000)) : s.hits
    const pace = { r: s.pace.r * Math.exp(-Math.max(0, m.at - s.pace.at) / 2000) + .5, at: m.at }
    const step = s.mode === 'join' ? 1 : Math.min(1, CROWD / pace.r)
    const n = Math.min(s.goal, s.runs[i].n + step)
    return { ...s, pace, hits: { ...old, [m.id]: [...mine, m.at] }, runs: s.runs.map((r, j) => (j === i ? { ...r, n, at: m.at } : r)), endAt: n >= s.goal ? m.at + HOLD : 0 }
  },
  // 연습 채팅. 달리는 동안에는 주자들이 엎치락뒤치락 침
  say(s, rnd) {
    if (s.phase === 'join') return rnd() < .28 ? s.word : null
    if (s.phase !== 'run' || rnd() < .12) return null
    const all = s.runs.reduce((a, r) => a + r.n, 0)
    const w = s.runs.map((_, i) => 1 + .8 * Math.sin(all / 14 + i * 2.1))
    let k = rnd() * w.reduce((a, b) => a + b, 0)
    const r = s.runs[Math.max(0, w.findIndex(x => (k -= x) < 0))]
    if (s.mode === 'cheer') return r.t + ['', '', ' 가자', ' 달려', ' 제발'][Math.floor(rnd() * 5)]
    return r.id.startsWith('demo:') ? { uid: r.id.slice(5), name: r.t, text: ['달려', 'ㄱㄱㄱ', '가자', 'ㅋㅋㅋ', '으아아'][Math.floor(rnd() * 5)] } : null
  },
  rate: 14,
  tick(s, now, room, act) {
    if (s.phase !== 'run' || !s.endAt || now < s.endAt) return s
    act?.sfx.hit()
    return { ...s, phase: 'done' }
  },

  acts: ({ get, set, sfx }) => {
    const run = runs => set({ phase: 'run', runs: lineUp(runs), hits: {}, pace: { r: 0, at: 0 }, endAt: 0, all: false })
    return {
      horses: list => set({ horses: list }),
      mode: mode => set({ mode, phase: 'idle', runs: [], all: false }),
      join: () => set(s => ({ ...s, word: s.word.trim() || WORD, phase: 'join', runs: [], all: false })),
      home: () => set({ phase: 'idle', runs: [], all: false }),
      run() { const s = get(); if (s.mode === 'cheer') { const list = horses(s.horses); if (s.phase === 'idle') set({ horses: list }); run(list) } else run(s.runs) },
      // 아무도 안 움직였으면 보일 결과가 없음. 출발선으로
      close() { const s = get(); if (!s.runs.some(r => r.n > 0)) return set({ phase: s.mode === 'join' ? 'join' : 'idle', runs: s.mode === 'join' ? s.runs : [] }); set({ phase: 'done', endAt: 0 }); sfx.hit() },
      list: () => set(s => ({ ...s, all: !s.all }), false),
    }
  },
  bar(s, a) {
    const opts = [
      (s.phase === 'idle' || s.phase === 'done') && { label: '방식', v: s.mode, seg: [['join', '참가', '참가한 사람이 달림'], ['cheer', '응원', '응원받은 이름이 달림']], on: a.mode },
      { label: '거리', v: s.goal, seg: [[20, '짧게'], [40, '보통'], [80, '길게']], on: goal => a.set({ goal }) },
    ].filter(Boolean)
    if (s.phase === 'join') return { main: { label: '출발', on: a.run, off: s.runs.length < 2 }, left: [{ icon: 'reset', tip: '처음으로', on: a.home }], opts }
    if (s.phase === 'run') return { main: { label: '끝내기', on: a.close, off: s.endAt > 0 }, opts }
    if (s.phase === 'done') return { main: { label: '한 번 더', on: a.run }, left: [s.mode === 'join' ? { icon: 'people', tip: '다시 모으기', on: a.join } : { icon: 'edit', tip: '이름 고치기', on: a.home }], right: [{ icon: 'list', tip: '순위', hot: s.all, on: a.list }], opts }
    return { main: s.mode === 'join' ? { label: '모집 시작', on: a.join } : { label: '출발', on: a.run, off: horses(s.horses).length < 2 }, opts }
  },
  line: v => (v.phase === 'done' ? [{ v: v.runs[0].t, on: true }] : v.phase === 'run' ? [...v.runs].sort((a, b) => b.p - a.p).slice(0, 4).map(r => ({ t: r.t, p: r.p, on: r.id === v.top }))
    : v.mode === 'join' ? [{ t: '채팅에', v: v.word }, v.runs.length > 0 && { t: '참가', v: v.runs.length + '명' }] : v.horses.map((x, i) => ({ t: x.t.trim() || HINT[i] })).filter(x => x.t)),

  Stage({ v, act }) {
    const S = useStage()
    const two = !S.tall && v.runs.length > (S.mini ? 5 : 8)   // 순위가 한 줄로 다 안 들어가면 두 단. 띠는 뺌
    const L = useList(v.horses, act?.horses, { max: HORSES })
    useEcho(v, act)
    const note = html`<${Field} v=${v} act=${act} k=title hint="무엇을 걸고 달릴까" max=${24} cls="cut" />`
    if (v.phase === 'done' && !v.all) return html`<${Win} t=${v.runs[0].t} title=${note} />`
    if (v.phase === 'done') return html`<${Frame} area title=${note}><${Rows} rows=${v.runs.map((r, i) => ({ id: r.id, n: i + 1, t: r.t, p: two ? null : Math.max(.002, r.p), on: i === 0 }))} w=${S.bw} h=${S.ah} cols=${two ? 2 : 1} /><//>`
    if (v.phase === 'idle' && v.mode === 'cheer') return html`<${Frame} area title=${note}><${Rows} rows=${v.horses.map((x, i) => ({ id: x.id, t: x.t, bind: act && L.bind(x, i), hint: HINT[i] ?? '이름' }))} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 104} add=${act && L.add} edit=${{ max: 12 }} /><//>`
    if (!v.runs.length) return html`<${Frame} title=${note}><${Call} v=${v} act=${act} hint=${WORD} /><//>`
    const join = v.phase === 'join'
    return html`<${Frame} cls="t-race" title=${join ? html`<span class="cut"><span class="d2">채팅에</span> ${v.word}</span>` : note} side=${join && `${v.runs.length} / ${MAX}`}
      left=${join ? v.title : v.mode === 'join' ? '채팅을 칠 때마다 앞으로' : '채팅에 이름을 치면 앞으로'}><${Lanes} v=${v} /><//>`
  },
  css: px(`
.t-race .goal { position: absolute; width: var(--bar); background: var(--fg3); transition: background-color .3s; }
.t-race .goal.on { background: var(--key); }
.t-race .lanes { position: absolute; }
.t-race .lane { position: absolute; left: 0; right: 0; top: 0; }
.t-race .swap .lane { transition: transform .45s var(--ease); }
.t-race .lane i { position: absolute; left: 0; top: 3u; bottom: 3u; font-style: normal; white-space: nowrap; text-align: right; letter-spacing: -.03em; transition: width .5s cubic-bezier(.3, .7, .4, 1), background-color .3s, color .3s; animation: lane .4s var(--ease); }
.t-race .lane i:not(.inv) { background: var(--fill); color: var(--fg); }
@keyframes lane { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
`),
}

/** 줄. 띠의 앞머리가 곧 자리. 이름 길이가 달라도 출발선은 같음 */
function Lanes({ v }) {
  const S = useStage()
  const top = S.mini ? 86 : 148
  const bar = S.mini ? 16 : 24
  // 작은 판에서는 앞선 다섯만 등수대로
  const few = S.mini && v.runs.length > 5
  const list = few ? [...v.runs].sort((a, b) => b.p - a.p || (b.id === v.top) - (a.id === v.top)).slice(0, 5) : v.runs
  const from = S.mini ? 34 : 44
  const h = S.bh - from - (S.mini ? 0 : 26)
  // 모집 중에는 칸을 미리 잡아 둠. 한 명 들어올 때마다 줄이 줄어들면 정신없음
  const room = v.phase === 'join' && !S.mini ? [4, 8, MAX].find(n => n >= list.length) : list.length
  const rowH = Math.min(S.mini ? 124 : S.tall ? 220 : 250, h / room)
  const fs = Math.min(S.mini ? 70 : 136, rowH * (room > 9 ? .73 : .56))
  const pad = fs * .42
  const W = S.w - bar
  const most = W * (S.tall ? .5 : .34)
  const size = t => fit(t, most, fs, fs * .5, 600, -.03)
  const x0 = Math.max(S.pad + fs * 2.4, ...list.map(r => (width100(r.t, 600, -.03) * size(r.t)) / 100 + S.pad)) + pad
  return html`<i class=${'goal' + (v.end ? ' on' : '')} style=${`right:${u(-S.pad)};top:${u(-top)};height:${u(S.h)}`} />
    <div class=${few ? 'lanes swap' : 'lanes'} data-over=${few || undefined} style=${`left:${u(-S.pad)};top:${u(from)};width:${u(W)};height:${u(rowH * list.length)}`}>${[...list.entries()].sort((a, b) => (a[1].id < b[1].id ? -1 : 1)).map(([i, r]) => html`<div key=${r.id} class="lane" style=${`height:${u(rowH)};transform:translateY(${u(i * rowH)})`}><i class=${r.id === v.top ? 'inv' : ''} style=${`width:${u(x0 + (W - x0) * r.p)};line-height:${u(rowH - 6)};font-size:${u(size(r.t))};padding-right:${u(pad)}`}>${r.t}</i></div>`)}</div>`
}

/** 들어올 때와 선두가 바뀔 때 소리. 처음 그릴 때는 조용히 */
function useEcho(v, act) {
  const was = useRef()
  useEffect(() => {
    const w = was.current
    was.current = v
    if (!w || !act) return
    if (v.phase === 'join' && v.runs.length > w.runs.length) act.sfx.pop()
    if (v.phase === 'run' && w.top && v.top !== w.top) act.sfx.tick()
  }, [v.runs.length, v.top, v.phase])
}
