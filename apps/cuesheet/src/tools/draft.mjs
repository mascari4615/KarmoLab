// 드래프트. 팀장이 명단에서 번갈아 한 명씩 뽑음. 뽑은 결과는 점수판과 대진표로 이어짐
import { html, Frame, Field, Panel, u, fit, clock, useStage, useState, Remain, px } from '../kit/ui.mjs'
import { shuffle } from '../lib/rand.mjs'
import { plain } from '../lib/words.mjs'
import { norm } from '../lib/tally.mjs'
import { LATE } from '../lib/late.mjs'
import { pack, split } from '../lib/squad.mjs'
import { toScore, toBracket } from '../lib/match.mjs'

/** 몇 번째 뽑기 (0부터) 가 어느 팀 차례인지. snake 면 한 바퀴마다 거꾸로 */
export const turnOf = (k, n, snake) => { const r = Math.floor(k / n); return snake && r % 2 ? n - 1 - (k % n) : k % n }
const people = room => room.people.filter(p => p.t.trim())
const pool = (s, room) => { const out = new Set([...s.caps, ...s.picks].map(p => p.id)); return people(room).filter(p => !out.has(p.id)) }
/** 모두가 같은 수를 뽑고 끝남. 남는 사람은 대기 */
const need = (s, room) => { const n = Math.floor((s.picks.length + pool(s, room).length) / s.n); return (s.size ? Math.min(s.size - 1, n) : n) * s.n }
/** 방송 화면에 보내는 이름 수. 전체 수는 따로 */
const SHOW = 120

export default {
  id: 'draft',
  needs: s => s.phase === 'ready',
  // caps 팀장 (앞이 먼저 뽑음) / picks 뽑힌 차례대로 { id, t, team } / size 한 팀 사람 수, 0 이면 다 나눌 때까지 / at 시작한 때 / left 멈춰 둔 동안 남은 시간
  init: () => ({ title: '', n: 2, size: 0, snake: true, secs: 0, endsAt: 0, left: null, caps: [], picks: [], at: 0, phase: 'ready' }),
  demo: () => {
    const d = i => ({ id: 'd' + i, t: ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄', '졸린너구리', '민트수달', '반숙호두', '우주만두'][i] })
    return { title: '내전 드래프트', n: 2, size: 0, snake: true, secs: 0, endsAt: 0, left: null, caps: [d(0), d(1)], picks: [{ ...d(5), team: 0 }, { ...d(3), team: 1 }, { ...d(7), team: 1 }], at: Date.now(), phase: 'play' }
  },
  view(s, room) {
    const all = s.phase === 'ready' ? people(room) : pool(s, room)
    return { ...s, pool: all.slice(0, SHOW).map(({ id, t }) => ({ id, t })), rest: all.length, all: need(s, room), turn: s.phase === 'play' ? turnOf(s.picks.length, s.n, s.snake) : -1 }
  },
  demoMs: 6000,

  // 팀장이 채팅에 이름을 치면 그 사람을 뽑음. 시청자가 치는 것은 아니라 받는 중 표시는 끔
  sig: false,
  open: s => s.phase === 'play',
  chat(s, m, room, live) {
    if (s.phase !== 'play' || s.caps[turnOf(s.picks.length, s.n, s.snake)]?.id !== m.id) return s
    const k = plain(norm(m.text).replace(/^!?\s*(?:픽|뽑기|지명)\s+/, ''))
    const p = k && pool(s, room).find(x => plain(x.t) === k)
    // 채팅으로 뽑은 것도 한 명씩 되돌리기에 남김
    if (p) live.setTool('draft', x => put(x, p, room), true)
    return s
  },
  tick(s, now, room, act) {
    if (s.phase !== 'play' || !s.endsAt) return s
    // 한 명 뽑았거나, 되돌렸거나, 새로고침한 뒤. 남은 시간을 처음부터 다시. 끝난 지 오래면 (다른 날 연 것) 멈춰 둠
    if (act.old(s.endsAt)) return now - s.endsAt > 60e3 ? { ...s, endsAt: 0, left: s.secs * 1000 } : { ...s, endsAt: act.until() }
    if (now >= s.endsAt + LATE) act.late()
    return s
  },

  acts: ({ get, set, room, go, sfx }) => {
    let mine = 0
    const until = () => (mine = get().secs ? Date.now() + get().secs * 1000 : 0)
    return {
      until, old: at => at !== mine,
      cap(p) { const s = get(); set({ caps: s.caps.some(c => c.id === p.id) ? s.caps.filter(c => c.id !== p.id) : [...s.caps, { id: p.id, t: p.t }].slice(-s.n) }) },
      /** 빈 팀장 자리를 아무나로 */
      luck() { const s = get(); set({ caps: [...s.caps, ...shuffle(pool(s, room.get())).slice(0, s.n - s.caps.length).map(({ id, t }) => ({ id, t }))] }); sfx.hit() },
      n: n => set(s => ({ ...s, n, caps: s.caps.slice(0, n) })),
      time(secs) { const on = get().endsAt > 0 || get().left != null || (get().phase === 'play' && !get().secs); set({ secs }); if (on) set({ endsAt: until(), left: null }, false) },
      mix: () => set(s => ({ ...s, caps: shuffle(s.caps) })),
      start() { set({ phase: 'play', picks: [], at: Date.now(), endsAt: until(), left: null }); sfx.pop() },
      pick(p) { const s = get(); if (s.phase === 'play' && pool(s, room.get()).some(x => x.id === p.id)) { set(x => put(x, p, room.get())); sfx.count() } },
      any() { const p = shuffle(pool(get(), room.get()))[0]; if (p) this.pick(p) },
      /** 시간이 다 되면 아무나 */
      late() { const p = shuffle(pool(get(), room.get()))[0]; set(s => (p ? put(s, p, room.get()) : { ...s, phase: 'done', endsAt: 0 })); sfx.end() },
      pause: () => (get().left == null ? set(s => ({ ...s, left: Math.max(0, s.endsAt - Date.now()), endsAt: 0 })) : set(s => ({ ...s, left: null, endsAt: (mine = Date.now() + s.left) }))),
      back: () => set({ phase: 'ready', picks: [], endsAt: 0, left: null }),
      score() { const s = get(); toScore({ room, go }, s.caps.map(c => c.t), 'draft:' + s.at, s.title.trim()) },
      bracket() { const s = get(); toBracket({ room, go }, s.caps.map(c => c.t), s.title.trim()) },
    }
  },
  bar(s, a, room) {
    const opts = [
      { label: '팀', v: s.n, step: { min: 2, max: 6 }, on: a.n },
      { label: '한 팀 인원', v: s.size, seg: [[0, '모두'], ...[2, 3, 4, 5, 6].map(n => [n, n + '명'])], on: size => a.set({ size }) },
      { label: '한 바퀴마다 순서 거꾸로', v: s.snake, on: snake => a.set({ snake }) },
      { label: '제한 시간', v: s.secs, seg: [[0, '없음'], [30, '30초'], [60, '1분'], [120, '2분']], on: a.time },
    ]
    const back = { icon: 'reset', tip: '처음으로', on: a.back }
    if (s.phase === 'ready') {
      const few = people(room).length < s.n * 2
      return { left: [{ icon: 'shuffle', tip: '팀장 순서 섞기', on: a.mix, off: s.caps.length < 2 }], main: few ? { label: `${s.n * 2}명부터`, off: true } : s.caps.length < s.n ? { label: '팀장 뽑기', on: a.luck } : { label: '시작', on: a.start }, opts }
    }
    if (s.phase === 'play') return { left: [back, (s.endsAt > 0 || s.left != null) && { icon: s.left == null ? 'pause' : 'play', tip: s.left == null ? '시간 멈춤' : '이어서', on: a.pause }], main: { label: '아무나 뽑기', on: () => a.any() }, opts }
    const [score, bracket] = [{ word: '점수판', tip: '이 팀으로', on: a.score }, { word: '대진표', tip: '이 팀으로', on: a.bracket }]
    return s.n < 5 ? { left: [back], main: { label: '점수판으로', on: a.score }, right: s.n > 2 ? [bracket] : [], opts } : { left: [back], main: { label: '대진표로', on: a.bracket }, opts }
  },
  line: v => (v.phase === 'ready' && !v.caps.length ? [{ t: v.title.trim() || '드래프트', v: v.rest ? v.rest + '명' : null }] : v.caps.map((c, i) => ({ t: c.t, v: `${v.picks.filter(p => p.team === i).length}명`, on: v.turn === i }))),

  Stage({ v, act }) {
    const S = useStage()
    const ready = v.phase === 'ready'
    const title = html`<${Field} v=${v} act=${act} k=title def="드래프트" max=${30} cls="cut" />`
    const side = ready ? (v.caps.length < v.n ? `팀장 ${v.caps.length} / ${v.n}` : `${v.rest}명`) : v.phase === 'play' && (v.endsAt ? html`<${Remain} at=${v.endsAt} />` : v.left != null ? html`<span class="d3">${clock(v.left)}</span>` : `${v.picks.length + 1} / ${v.all}`)
    // 작은 판에 팀이 다섯 이상이면 두 줄로 쌓고 고를 이름은 뺌. 한 줄로는 다섯 글자 이름이 안 들어감
    const many = S.mini && v.n > 4
    const [gap, lo, inner, py] = S.mini ? [6, 34, 20, many ? 6 : 18] : [8, 48, 40, 44]
    const H = S.bh + (S.mini ? 18 : 84)
    const wait = v.phase !== 'done' && v.pool.length > 0 && !many
    // 고를 이름은 오른쪽 칸. 작은 판과 세로로 긴 화면은 아래
    const under = S.mini || S.tall
    const pc = !wait || under ? 0 : v.n > 4 ? 1 : v.rest > 24 ? Math.max(1, 5 - v.n) : v.rest > 10 ? 2 : 1
    const cols = S.tall ? Math.min(2, v.n) : many ? 3 : v.n
    const lines = Math.ceil(v.n / cols)
    const at = split(S, cols + pc, gap)
    const low = !wait || !under ? 0 : S.mini ? 122 : H * .42
    const ch = (H - (low ? low + gap : 0) - (lines - 1) * gap) / lines
    // 팀마다 팀장 이름 아래로 뽑힌 사람, 남은 자리는 밑줄
    const big = Math.min(many ? 44 : S.mini ? 60 : 104, ch * .24, ...v.caps.map(c => fit(c.t, at.box, 999)))
    const cap = Math.max(lo, big)
    const seats = ready ? 0 : Math.max(1, v.all / v.n)
    const P = pack([...v.pool, ...v.picks].map(p => p.t), seats, at.box, ch - py * 2 - cap * 1.35, { max: S.tall ? 96 : S.mini ? 48 : 80, lo, gap: inner, lead: many ? 1.25 : 1.4 })
    const pw = under ? S.w - S.pad * 2 : at.box * pc + (pc - 1) * (gap + at.pad(1) * 2)
    const Q = pack(v.pool.map(p => p.t), v.rest, pw, (low || H) - (under ? 26 : py * 2), { max: S.tall ? 96 : S.mini ? 40 : 72, lo, gap: inner })
    const pool = v.rest > Q.show ? v.pool.slice(0, Q.show - 1) : v.pool
    const grid = p => `grid-template-columns:repeat(${p.cols},minmax(0,1fr));grid-template-rows:repeat(${p.rows},${u(p.rowH)});column-gap:${u(inner)};font-size:${u(p.fs)}`
    const fs = (t, p) => `font-size:${u(fit(t, p.cw - 8, p.fs, lo, 600, -.03))}`
    return html`<${Frame} cls="t-draft" title=${title} side=${side}>
      <div class=${v.phase === 'done' ? 'cols done' : 'cols'} style=${`gap:${u(gap)};grid-template-columns:${at.cols.map(u).join(' ')};grid-template-rows:repeat(${lines},minmax(0,1fr))${low ? ' ' + u(low) : ''}`}>
        ${Array.from({ length: v.n }, (_, i) => {
          const own = v.picks.filter(p => p.team === i)
          const some = own.length > P.show ? own.slice(0, P.show - 1) : own
          return html`<section key=${i} class=${v.turn === i ? 'inv' : ''} style=${`padding:${u(py)} 0 0 ${u(at.pad(i))}`}>
          <h3 class=${'cut' + (v.caps[i] ? '' : ' d3')} style=${`font-size:${u(cap)};width:${u(at.box)}`}>${v.caps[i]?.t ?? '팀장'}</h3>
          ${seats > 0 && html`<div class="nms" style=${`width:${u(at.box)};${grid(P)}`}>
            ${some.map(p => html`<p key=${p.id} class="pin"><span class="cut" style=${fs(p.t, P)}>${p.t}</span></p>`)}
            ${some !== own ? html`<p key="more">외 ${own.length - some.length}명</p>` : v.phase === 'play' && seats <= P.show && Array.from({ length: Math.max(0, seats - own.length) }, (_, k) => html`<p key=${'s' + k}><i /></p>`)}</div>`}</section>`
        })}
        ${wait && html`<div class="pool" style=${`grid-column:${under ? 1 : cols + 1} / -1;${under ? '' : `grid-row:1 / -1;`}padding:${u(under ? 13 : py)} 0 0 ${u(under ? S.pad : at.pad(1))}`}><div class="nms" style=${`width:${u(pw)};${grid(Q)}`}>
          ${pool.map(p => html`<button type="button" key=${p.id} disabled=${!act} class=${ready && v.caps.some(c => c.id === p.id) ? 'd3' : ''} onClick=${() => (ready ? act.cap(p) : act.pick(p))}><span class="cut" style=${fs(p.t, Q)}>${p.t}</span></button>`)}
          ${pool !== v.pool && html`<p class="d2">외 ${v.rest - pool.length}명</p>`}</div></div>`}
        ${!v.pool.length && ready && act && html`<div class="pool" style=${`grid-column:1 / -1;padding:${u(under ? 13 : py)} 0 0 ${u(S.pad)}`}><p class="d3" style=${`font-size:${u(S.mini ? 40 : 60)}`}>명단이 비어 있음</p></div>`}
      </div><//>`
  },

  side: { icon: 'search', tip: '이름 찾기', auto: false },
  Side: ({ s, act, room, close }) => html`<${Find} s=${s} act=${act} room=${room} close=${close} />`,
  css: px(`
.t-draft .cols { position: absolute; inset: 28u -96u -112u; display: grid; }
.mini .t-draft .cols { inset: 22u -44u -40u; }
.t-draft section { background: var(--fill); min-width: 0; min-height: 0; overflow: hidden; }
.t-draft section.inv { background: var(--bg); }
.t-draft h3 { font-weight: 600; letter-spacing: -.045em; line-height: 1.1; margin-bottom: .25em; }
.t-draft .nms { display: grid; grid-auto-flow: column; letter-spacing: -.03em; white-space: nowrap; }
.t-draft .nms > * { display: flex; align-items: center; min-width: 0; margin: 0; padding: 0; text-align: left; opacity: 1; }
.t-draft section .nms { color: var(--fg2); }
.t-draft section.inv .nms, .t-draft .done .nms { color: var(--fg); }
/* 남은 자리. 팀장 경매와 같은 짧은 밑줄 */
.t-draft .nms i { width: 1em; height: var(--hair); background: var(--fg3); transform: translateY(.4em); }
.t-draft .pool { min-width: 0; min-height: 0; overflow: hidden; }
.t-draft .pool button:hover:not(:disabled) { color: var(--fg2); }
.dr-find { padding: 0 20px 12px; }
.dr-find input { width: 100%; height: 44px; }
.dr-all { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: max-content; align-content: start; overflow-y: auto; min-height: 0; padding: 0 14px 20px; }
.dr-all button { text-align: left; font-size: 16px; padding: 9px 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--fg2); opacity: 1; }
.dr-all button:hover:not(:disabled) { background: var(--fill); color: var(--fg); }
.dr-all .cap { color: var(--fg); }
.dr-all :disabled { color: var(--fg3); text-decoration: line-through; }
`),
}

/** 명단 전체에서 찾아 누르기. 무대에 다 못 놓을 만큼 많을 때 */
function Find({ s, act, room, close }) {
  const [q, set] = useState('')
  const all = people(room)
  const free = new Set(pool(s, room).map(p => p.id))
  const list = all.filter(p => !plain(q) || plain(p.t).includes(plain(q)))
  const tap = p => { if (s.phase === 'ready') act.cap(p); else if (s.phase === 'play') { act.pick(p); set('') } }
  return html`<${Panel} title=${s.phase === 'ready' ? '팀장 고르기' : '이름 찾기'} n=${s.phase === 'ready' ? all.length : free.size} close=${close}>
    <div class="dr-find"><input value=${q} placeholder="찾기" aria-label="이름 찾기" onInput=${e => set(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter' && !e.isComposing) { const p = list.find(x => free.has(x.id)); if (q.trim() && p) tap(p) } }} /></div>
    <div class="dr-all">${list.slice(0, 400).map(p => html`<button type="button" key=${p.id} disabled=${s.phase !== 'ready' && !free.has(p.id)} class=${s.phase === 'ready' && !free.has(p.id) ? 'cap' : ''} onClick=${() => tap(p)}>${p.t}</button>`)}</div><//>`
}

/** 한 명을 지금 차례 팀에 넣고 다음 차례로. 다 뽑았으면 끝 */
function put(s, p, room) {
  const all = need(s, room)
  const picks = [...s.picks, { id: p.id, t: p.t, team: turnOf(s.picks.length, s.n, s.snake) }]
  const done = picks.length >= all
  return { ...s, picks, phase: done ? 'done' : 'play', left: null, endsAt: done || !s.secs ? 0 : Date.now() + s.secs * 1000 }
}
