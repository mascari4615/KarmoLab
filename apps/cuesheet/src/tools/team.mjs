// 팀 나누기. 이름을 끌어 옮기고, 두 이름을 차례로 누르면 자리 바꿈
import { html, Frame, Edit, Field, Wall, u, fit, useStage, useState, useRef, useFlip, px } from '../kit/ui.mjs'
import { splitTeams } from '../lib/teams.mjs'

const name = i => `${i + 1}팀`
const who = (s, room) => (s.from ?? room.people).filter(p => p.t.trim())

export default {
  id: 'team',
  needs: s => s.phase === 'idle' && !s.from,
  // from: 추첨이나 대기열에서 넘겨받은 사람들. 없으면 (null) 명단 전체
  init: () => ({ title: '', n: 2, names: [], teams: [], bench: [], at: 0, phase: 'idle', from: null }),
  demo: () => {
    const p = ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄', '졸린너구리', '민트수달', '반숙호두', '우주만두'].map((t, i) => ({ id: 'd' + i, t }))
    return { title: '내전 5 대 5', n: 2, names: [], teams: [p.slice(0, 5), p.slice(5)], bench: [], at: Date.now(), phase: 'done' }
  },
  view: (s, room) => (s.phase === 'idle' ? { ...s, from: null, all: who(s, room).length, bench: who(s, room).slice(0, 200), teams: Array.from({ length: s.n }, () => []) } : { ...s, from: null }),
  acts: ({ get, set, room, go, sfx }) => ({
    n: n => set({ n, phase: 'idle' }),
    name: (i, t) => set(s => ({ ...s, names: Object.assign([...s.names], { [i]: t }) })),
    deal() {
      const people = who(get(), room.get())
      const by = Object.fromEntries(people.map(p => [p.id, { id: p.id, t: p.t }]))
      const r = splitTeams(people.map(p => p.id), { teams: get().n })
      set({ teams: r.teams.map(t => t.map(id => by[id])), bench: [], at: Date.now(), phase: 'done' })
      sfx.hit()
    },
    swap(a, b) {
      const s = get()
      const A = s.teams.flat().find(p => p.id === a)
      const B = s.teams.flat().find(p => p.id === b)
      if (A && B && a !== b) set({ teams: s.teams.map(t => t.map(p => (p.id === a ? B : p.id === b ? A : p))) })
    },
    move(id, to) {
      const s = get()
      const p = s.teams.flat().find(x => x.id === id)
      if (p && !s.teams[to].some(x => x.id === id)) set({ teams: s.teams.map((t, i) => (i === to ? [...t, p] : t.filter(x => x.id !== id))) })
    },
    back: () => set({ phase: 'idle' }),
    score: () => { const s = get(); const sides = s.teams.map((t, i) => ({ id: 't' + i, t: s.names[i] || name(i), n: 0 })); go('score'); room.setTool('score', { sides }, true) },
  }),
  line: v => (v.phase === 'done' ? v.teams.map((t, i) => ({ t: v.names[i] || name(i), v: t.length > 3 ? t.length + '명' : t.map(p => p.t).join(' ') })) : [{ t: v.title.trim() || '팀 나누기', v: `${v.n}팀` }]),
  bar(s, a, room) {
    const n = who(s, room).length
    return {
      main: { label: s.phase === 'done' ? '다시 나누기' : '나누기', on: a.deal, off: n < s.n },
      left: s.phase === 'done' ? [{ icon: 'back', tip: '나누기 전으로', on: a.back }] : s.from ? [{ icon: 'people', tip: '명단 전체로', on: () => a.set({ from: null }) }] : [],
      right: s.phase === 'done' && s.n <= 4 ? [{ word: '점수판', tip: '이 팀으로', on: a.score }] : [],
      opts: [{ label: '팀', v: s.n, step: { min: 2, max: 8 }, on: a.n }],
    }
  },
  Stage({ v, act }) {
    const S = useStage()
    const [hold, setHold] = useState(null)
    const [over, setOver] = useState(null)
    const root = useRef()
    useFlip(root, v.teams)
    const n = v.teams.length || v.n
    const cols = S.tall ? 2 : n <= 5 ? n : Math.ceil(n / 2)
    const lines = Math.ceil(n / cols)
    const most = Math.max(1, ...v.teams.map(t => t.length))
    const gap = S.mini ? 6 : 8
    const cw = (S.w - (cols - 1) * gap) / cols
    const pad = i => (i % cols ? Math.min(S.pad, cw * .12) : S.pad)
    const box = cw - pad(0) - 24
    const idle = v.phase === 'idle'
    const head = S.mini ? 80 : 150
    const rowH = Math.min(S.mini ? 80 : 132, ((S.bh + (S.mini ? 18 : 84)) / lines - head - 20) / most)
    const fs = Math.min(rowH * .62, 84)
    const title = html`<${Field} v=${v} act=${act} k=title hint="팀 나누기" max=${30} cls="cut" />`
    if (idle) return html`<${Frame} cls="t-team" title=${title} side=${v.all ? v.all + '명' : ''}>
      <${Wall} names=${v.bench.map(p => p.t)} w=${S.bw} h=${S.bh - 100} />
      ${!v.bench.length && act && html`<p class="d3" style=${`font-size:${u(68)};margin-top:${u(60)}`}>명단이 비어 있음</p>`}
    <//>`
    return html`<${Frame} cls="t-team" title=${title}>
      <div class="cols" ref=${root} style=${`grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${u(gap)}`}>${v.teams.map((t, i) => html`<div key=${i} class=${over === i ? 'over' : ''} style=${`padding-left:${u(pad(i))}`}
        onDragOver=${act && (e => { e.preventDefault(); setOver(i) })} onDragLeave=${() => setOver(null)} onDrop=${act && (e => { e.preventDefault(); act.move(e.dataTransfer.getData('text'), i); setOver(null); setHold(null) })}>
        <h2 style=${`height:${u(head)}`}><${Edit} value=${v.names[i] ?? (act ? '' : name(i))} on=${act && (x => act.name(i, x))} hint=${name(i)} max=${14} cls="cut" /></h2>
        ${t.map((p, j) => html`<p key=${p.id} data-k=${p.id} draggable=${!!act} style=${`height:${u(rowH)};animation-delay:${(j * n + i) * 60}ms`}
          onDragStart=${e => { e.dataTransfer.setData('text', p.id); setHold(p.id) }} onDragEnd=${() => { setHold(null); setOver(null) }}
          onClick=${act && (() => { if (hold && hold !== p.id) { act.swap(hold, p.id); setHold(null) } else setHold(hold ? null : p.id) })}><span class=${'cut' + (hold === p.id ? ' hit' : '')} style=${`font-size:${u(fit(p.t, box, fs))}`}>${p.t}</span></p>`)}
      </div>`)}</div>
    <//>`
  },
  css: px(`
.t-team .cols { position: absolute; inset: 28u -96u -112u; display: grid; grid-auto-rows: minmax(0, 1fr); }
.mini .t-team .cols { inset: 22u -44u -40u; }
.t-team .cols > div { background: var(--w1); min-width: 0; overflow: hidden; }
.t-team .cols > .over { background: var(--w2); }
.t-team h2 { font-size: 56u; font-weight: 600; color: var(--fg2); display: flex; align-items: center; margin: 0; }
.mini .t-team h2 { font-size: 40u; }
.t-team .cols p { display: flex; align-items: center; animation: pin .4s var(--ease) backwards; }
.t-team .cols p[draggable=true] { cursor: grab; }
.t-team .cols p[draggable=true]:hover { color: var(--fg2); }
`),
}
