// 드래프트. 팀장이 명단에서 번갈아 한 명씩 뽑음. 뽑은 결과는 점수판으로 이어짐
import { html, Frame, Field, u, fit, useStage, Remain, px } from '../kit/ui.mjs'
import { shuffle } from '../lib/rand.mjs'
import { plain } from '../lib/words.mjs'
import { norm } from '../lib/tally.mjs'

/** 몇 번째 뽑기 (0부터) 가 어느 팀 차례인지. snake 면 한 바퀴마다 거꾸로 */
export const turnOf = (k, n, snake) => { const r = Math.floor(k / n); return snake && r % 2 ? n - 1 - (k % n) : k % n }
const pool = (s, room) => { const out = new Set([...s.caps, ...s.picks].map(p => p.id)); return room.people.filter(p => p.t.trim() && !out.has(p.id)) }
/** 모두가 같은 수를 뽑고 끝남. 남는 사람은 대기 */
const need = (s, room) => { const n = Math.floor((s.picks.length + pool(s, room).length) / s.n); return (s.size ? Math.min(s.size - 1, n) : n) * s.n }

export default {
  id: 'draft',
  needs: s => s.phase === 'ready',
  // caps 팀장 (앞이 먼저 뽑음) / picks 뽑힌 차례대로 { id, t, team } / size 한 팀 사람 수, 0 이면 다 나눌 때까지
  init: () => ({ title: '', n: 2, size: 0, snake: true, secs: 0, endsAt: 0, caps: [], picks: [], phase: 'ready' }),
  demo: () => {
    const d = i => ({ id: 'd' + i, t: ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄', '졸린너구리', '민트수달', '반숙호두', '우주만두'][i] })
    return { title: '내전 드래프트', n: 2, size: 0, snake: true, secs: 0, endsAt: 0, caps: [d(0), d(1)], picks: [{ ...d(5), team: 0 }, { ...d(3), team: 1 }, { ...d(7), team: 1 }], phase: 'play' }
  },
  view(s, room) {
    const all = need(s, room)
    return { ...s, pool: pool(s, room).slice(0, 120), all, turn: s.phase === 'play' ? turnOf(s.picks.length, s.n, s.snake) : -1 }
  },
  demoMs: 6000,

  // 팀장이 채팅에 이름을 치면 그 사람을 뽑음
  sig: false,
  open: s => s.phase === 'play',
  chat(s, m, room, live) {
    if (s.phase !== 'play' || s.caps[turnOf(s.picks.length, s.n, s.snake)]?.id !== m.id) return s
    const k = plain(norm(m.text).replace(/^!?\s*(?:픽|뽑기|지명)\s+/, ''))
    const p = k && pool(s, room).find(x => plain(x.t) === k)
    return p ? put(s, p, room) : s
  },
  tick(s, now, room, act) {
    if (s.phase !== 'play' || !s.endsAt || now < s.endsAt) return s
    const p = shuffle(pool(s, room))[0]
    act.sfx.end()
    return p ? put(s, p, room) : { ...s, phase: 'done', endsAt: 0 }
  },

  acts: ({ get, set, room, go, sfx }) => ({
    cap(p) { const s = get(); set({ caps: s.caps.some(c => c.id === p.id) ? s.caps.filter(c => c.id !== p.id) : [...s.caps, { id: p.id, t: p.t }].slice(-s.n) }) },
    n: n => set(s => ({ ...s, n, caps: s.caps.slice(0, n) })),
    mix: () => set(s => ({ ...s, caps: shuffle(s.caps) })),
    start() { const s = get(); set({ phase: 'play', picks: [], endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 }); sfx.pop() },
    pick(p) { const s = get(); if (s.phase === 'play') { set(put(s, p, room.get())); sfx.count() } },
    any() { const p = shuffle(pool(get(), room.get()))[0]; if (p) this.pick(p) },
    back: () => set({ phase: 'ready', picks: [], endsAt: 0 }),
    score() { const s = get(); go('score'); room.setTool('score', { title: s.title, sides: s.caps.map((c, i) => ({ id: 't' + i, t: c.t, n: 0 })) }, true) },
  }),
  bar(s, a, room) {
    const opts = [
      { label: '팀', v: s.n, step: { min: 2, max: 6 }, on: a.n },
      { label: '한 팀에', v: s.size, step: { min: 0, max: 20, unit: '명' }, on: size => a.set({ size: size === 1 ? (s.size > 1 ? 0 : 2) : size }) },
      { label: '한 바퀴마다 거꾸로', v: s.snake, on: snake => a.set({ snake }) },
      { label: '고르는 시간', v: s.secs, seg: [[0, '없음'], [30, '30초'], [60, '1분']], on: secs => a.set({ secs }) },
    ]
    if (s.phase === 'ready') return { left: [{ icon: 'shuffle', tip: '순서 섞기', on: a.mix, off: s.caps.length < 2 }], main: { label: '시작', on: a.start, off: s.caps.length < s.n || pool(s, room).length < s.n }, opts }
    if (s.phase === 'play') return { left: [{ icon: 'reset', tip: '처음부터', on: a.back }], main: { label: '아무나', on: () => a.any() }, opts }
    return { left: [{ icon: 'reset', tip: '처음부터', on: a.back }], main: { label: '점수판으로', on: a.score }, opts }
  },
  line: v => v.caps.map((c, i) => ({ t: c.t, v: `${v.picks.filter(p => p.team === i).length}명`, on: v.turn === i })),

  Stage({ v, act }) {
    const S = useStage()
    const ready = v.phase === 'ready'
    const title = html`<${Field} v=${v} act=${act} k=title hint="드래프트" max=${30} cls="cut" />`
    const side = ready ? (v.caps.length < v.n ? `팀장 ${v.caps.length} / ${v.n}` : `${v.pool.length}명`) : v.phase === 'play' && (v.endsAt ? html`<${Remain} at=${v.endsAt} />` : `${v.picks.length + 1} / ${v.all}`)
    const gap = S.mini ? 6 : 8
    const H = S.bh + (S.mini ? 18 : 84)
    const wait = v.phase !== 'done' && (!S.mini || ready)
    const names = v.pool.concat(ready ? v.caps.filter(c => !v.pool.some(p => p.id === c.id)) : [])
    // 고르는 이름 칸. 사람이 많으면 두 줄, 세 줄로
    const cols = !wait ? 0 : S.tall ? 2 : names.length > 24 ? 3 : names.length > 10 ? 2 : 1
    const teams = v.n + (S.tall ? 0 : cols)
    const cw = (S.w - gap * (teams - 1)) / teams
    const th = S.tall && wait ? H * .5 : H
    const rows = Math.max(1, ...Array.from({ length: v.n }, (_, i) => v.picks.filter(p => p.team === i).length), Math.min(12, ready ? 4 : v.all / v.n))
    const pad = i => (i ? Math.min(S.pad, cw * .1) : S.pad)
    const big = Math.min(S.mini ? 60 : 104, ...v.caps.map((c, i) => fit(c.t, cw - pad(i) * 1.5, 999)))
    const fs = Math.max(S.mini ? 34 : 48, Math.min(S.mini ? 48 : 80, (th - big * 2) / rows / 1.36))
    return html`<${Frame} cls="t-draft" title=${title} side=${side}>
      <div class="cols" style=${`gap:${u(gap)};grid-template-columns:repeat(${teams},minmax(0,1fr))${S.tall && wait ? `;grid-template-rows:${u(th)} minmax(0,1fr)` : ''}`}>
        ${Array.from({ length: v.n }, (_, i) => html`<section key=${i} class=${v.turn === i ? 'inv' : ''} style=${`padding-left:${u(pad(i))}`}>
          <h3 class="cut" style=${`font-size:${u(big)}`}>${v.caps[i]?.t ?? html`<span class="d3">팀장</span>`}</h3>
          ${v.picks.filter(p => p.team === i).map(p => html`<p key=${p.id} class="cut pin" style=${`font-size:${u(Math.min(fs, fit(p.t, cw - pad(i) * 1.5, fs, 34)))}`}>${p.t}</p>`)}</section>`)}
        ${wait && html`<div class="pool" style=${`grid-column:${S.tall ? '1 / -1' : `span ${cols}`};grid-template-columns:repeat(${cols},minmax(0,1fr));padding-left:${u(S.tall ? S.pad : pad(1))}`}>${names.map(p => html`<button type="button" key=${p.id} disabled=${!act} class=${'cut' + (ready && v.caps.some(c => c.id === p.id) ? ' d3' : '')} style=${`font-size:${u(Math.max(S.mini ? 34 : 48, Math.min(S.mini ? 46 : 72, ((S.tall ? H - th : H) - 60) / Math.ceil(names.length / cols) / 1.36)))}`} onClick=${() => (ready ? act.cap(p) : act.pick(p))}>${p.t}</button>`)}${!names.length && html`<p class="d3" style=${`font-size:${u(S.mini ? 40 : 60)}`}>명단이 비었음</p>`}</div>`}
      </div><//>`
  },
  css: px(`
.t-draft .cols { position: absolute; inset: 28u -96u -112u; display: grid; }
.mini .t-draft .cols { inset: 22u -44u -40u; }
.t-draft section { background: var(--w1); padding: 48u 0; min-width: 0; min-height: 0; overflow: hidden; }
.t-draft section.inv { background: var(--bg); }
.t-draft h3 { font-weight: 600; letter-spacing: -.045em; line-height: 1.1; margin-bottom: .3em; }
.t-draft section p { line-height: 1.36; color: var(--fg2); padding: 0; margin: 0; }
.t-draft section.inv p { color: var(--fg); }
.t-draft .pool { display: grid; align-content: start; padding: 48u 0; overflow-y: auto; scrollbar-width: none; column-gap: 40u; min-height: 0; }
.t-draft .pool button { text-align: left; line-height: 1.36; padding: 0; margin: 0; opacity: 1; }
.t-draft .pool button:hover:not(:disabled) { color: var(--fg2); }
.mini .t-draft section, .mini .t-draft .pool { padding-block: 24u; }
`),
}

/** 한 명을 지금 차례 팀에 넣고 다음 차례로. 다 뽑았으면 끝 */
function put(s, p, room) {
  const all = need(s, room)
  const picks = [...s.picks, { id: p.id, t: p.t, team: turnOf(s.picks.length, s.n, s.snake) }]
  const done = picks.length >= all
  return { ...s, picks, phase: done ? 'done' : 'play', endsAt: done || !s.secs ? 0 : Date.now() + s.secs * 1000 }
}
