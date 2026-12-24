// 1등 답 맞히기. 채팅에 물어 많이 나온 답을 가려 두고, 진행자나 손님이 무엇이 있을지 맞힘
import { html, Frame, Text, Edit, Remain, Rows, Num, Panel, useStage, useState, px } from '../kit/ui.mjs'
import { word } from '../lib/cloud.mjs'
import { plain } from '../lib/words.mjs'
import { randInt } from '../lib/rand.mjs'
import ASK from '../data/feud.mjs'
import { LATE } from '../lib/late.mjs'

const pick = old => { const l = ASK.map(x => x[0]).filter(q => q !== old); return l[randInt(l.length)] }
/** 많이 나온 답. said { 사람: { k, t } } */
export function top(said, n) {
  const c = new Map()
  for (const id in said) { const { k, t } = said[id]; const x = c.get(k) ?? { k, t, n: 0 }; x.n++; c.set(k, x) }
  return [...c.values()].sort((a, b) => b.n - a.n).slice(0, n)
}
/** 부른 답이 판의 몇 번째인지. 앞이나 뒤에 말이 더 붙어도 맞음 */
export function find(board, guess) {
  const g = plain(guess)
  if (!g) return -1
  const same = board.findIndex(x => x.k === g)
  return same >= 0 ? same : board.findIndex(x => x.k.length > 1 && g.length > 1 && (g.includes(x.k) || x.k.includes(g)))
}

export default {
  id: 'feud',
  // board [{ k, t, n, open }], miss 틀린 수, life 틀려도 되는 수
  init: () => ({ title: ASK[0][0], phase: 'idle', secs: 60, endsAt: 0, said: {}, board: [], size: 6, life: 3, miss: 0, last: '' }),
  demo: () => ({ title: ASK[0][0], phase: 'play', secs: 60, endsAt: 0, said: {}, size: 6, life: 3, miss: 1, last: '', board: ASK[0][1].split(' / ').slice(0, 6).map((t, i) => ({ k: plain(t), t, n: [41, 27, 15, 9, 6, 3][i], open: i === 1 || i === 3 })) }),
  demoPress: [4200],
  view(s) {
    const { title, phase, secs, endsAt, miss, life, last } = s
    return { title, phase, secs, endsAt, miss, life, last, n: Object.keys(s.said).length, sum: s.board.reduce((a, x) => a + x.n, 0), board: s.board.map(x => (x.open ? { t: x.t, n: x.n, open: x.open } : { open: false })) }
  },
  open: s => s.phase === 'ask',
  chat(s, m) {
    if (s.phase !== 'ask') return s
    const w = word(m.text)
    return w && s.said[m.id]?.k !== w.k ? { ...s, said: { ...s.said, [m.id]: w } } : s
  },
  say(s, rnd) { const a = ASK.find(x => x[0] === s.title)?.[1].split(' / ') ?? ['집', '잠', '게임', '치킨', '돈', '고양이']; return rnd() < .8 ? a[Math.floor(rnd() ** 1.9 * a.length)] : null },
  rate: 12,
  tick(s, now, room, act) { return s.phase === 'ask' && s.endsAt && now >= s.endsAt + LATE ? close(s) : s },
  acts: ({ get, set, sfx }) => ({
    start: () => set(s => ({ ...s, title: s.title.trim() || pick(), phase: 'ask', said: {}, board: [], miss: 0, last: '', endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 })),
    close: () => set(close(get())),
    open(i) { const s = get(); if (!s.board[i] || s.board[i].open) return; const board = s.board.map((x, j) => (j === i ? { ...x, open: true } : x)); set({ board, last: '', phase: board.every(x => x.open) ? 'done' : 'play' }); sfx[i ? 'pop' : 'hit']() },
    guess(t) {
      const s = get()
      if (s.phase !== 'play' || !t.trim()) return
      const i = find(s.board, t)
      if (i >= 0) return this.open(i)
      const miss = s.miss + 1
      set({ miss, last: t.trim(), ...(miss >= s.life && { phase: 'done' }) })
      sfx.tick?.()
    },
    all: () => set(s => ({ ...s, phase: 'done', board: s.board.map(x => ({ ...x, open: x.open || 'late' })) })),
    next: () => set(s => ({ ...s, title: pick(s.title), phase: 'idle', said: {}, board: [], miss: 0, last: '' })),
    mix: () => set(s => ({ ...s, title: pick(s.title) })),
  }),
  key(e, a, s) { const m = /^(?:Digit|Numpad)([1-8])$/.exec(e.code); if (m && s.phase !== 'ask') a.open(m[1] - 1) },
  bar(s, a) {
    const opts = [
      { label: '받는 시간', v: s.secs, seg: [[30, '30초'], [60, '1분'], [120, '2분'], [0, '손으로']], on: secs => a.set({ secs }) },
      { label: '답 몇 개', v: s.size, step: { min: 3, max: 8 }, on: size => a.set({ size }) },
      { label: '틀려도 되는 수', v: s.life, step: { min: 1, max: 9 }, on: life => a.set({ life }) },
    ]
    if (s.phase === 'ask') return { main: { label: '그만 받기', on: a.close, off: !Object.keys(s.said).length }, opts }
    if (s.phase === 'play') return { main: { label: '모두 열기', on: a.all }, opts }
    if (s.phase === 'done') return { main: s.board.every(x => x.open) ? { label: '다음 물음', on: a.next } : { label: '모두 열기', on: a.all }, opts }
    return { main: { label: '채팅에 묻기', on: a.start }, right: [{ icon: 'shuffle', tip: '다른 물음', on: a.mix }], opts }
  },
  line(v) { return v.phase === 'play' || v.phase === 'done' ? [{ t: v.title }, ...v.board.slice(0, 4).map((x, i) => ({ t: String(i + 1), v: x.open ? x.t : '', on: i === 0 && !!x.open }))] : [{ v: v.title }, v.phase === 'ask' && { t: '답', v: v.n + '명' }] },
  side: { icon: 'show', tip: '답 미리 보기', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="답" n=${s.board.length} close=${close}><ul class="lst">${s.board.map((x, i) => html`<li key=${x.k} class=${x.open ? 'done' : ''}><button type="button" class="txtb" onClick=${() => act.open(i)}>${i + 1}. ${x.t}<small>${x.n}명</small></button></li>`)}</ul><//>`,

  Stage({ v, act }) {
    const S = useStage()
    if (v.phase === 'idle' || v.phase === 'ask') return html`<${Frame} area cls="t-feud" title="1등 답 맞히기" side=${v.phase === 'ask' && v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`} left=${v.phase === 'ask' && !S.mini && '떠오르는 답을 채팅에'} right=${v.phase === 'ask' && html`<${Num} v=${v.n} />명`}>
      <div class="q"><${Text} value=${v.title} on=${act && v.phase === 'idle' && (title => act.set({ title }))} hint="무엇을 물을까" w=${S.bw} h=${S.ah} max=${S.mini ? 120 : 260} lh=${1.12} len=${40} /></div><//>`
    const list = v.board
    const most = Math.max(1, ...list.map(x => x.n || 0))
    const two = list.length > 4 && !S.tall
    return html`<${Frame} area cls="t-feud" title=${html`<span class="cut">${v.title}</span>`} side=${v.phase === 'play' && html`<span class="lf" aria-label="남은 기회">${Array.from({ length: v.life }, (_, i) => html`<i class=${i < v.life - v.miss ? '' : 'x'} />`)}</span>`}
      left=${v.phase === 'play' && (act ? html`<${Guess} on=${act.guess} />` : v.last && html`<s>${v.last}</s>`)}>
      <${Rows} w=${S.bw} h=${S.ah - (S.mini ? 0 : 24)} cols=${two ? 2 : 1} gap=${S.mini ? 40 : 72} max=${S.mini ? 60 : 124} rows=${list.map((x, i) => ({ id: i, n: i + 1, t: x.t ?? '', p: x.open ? (i ? .2 + .7 * (x.n / most) : 1) : 1, on: i === 0 && x.open === true, r: x.open ? x.n : '', dim: x.open === 'late', click: act && !x.open ? () => act.open(i) : null }))} /><//>`
  },
  css: px(`
.t-feud .q { position: absolute; left: 0; bottom: 0; }
.t-feud .lf { display: inline-flex; gap: 14u; }
.t-feud .lf i { width: 34u; height: 34u; background: var(--fg); }
.t-feud .lf i.x { background: var(--fill); }
.mini .t-feud .lf { gap: 8u; }
.mini .t-feud .lf i { width: 22u; height: 22u; }
.t-feud s { color: var(--fg2); }
`),
}
function close(s) { const board = top(s.said, s.size).map(x => ({ ...x, open: false })); return { ...s, phase: board.length ? 'play' : 'idle', endsAt: 0, board } }
function Guess({ on }) {
  const [t, set] = useState('')
  return html`<${Edit} value=${t} on=${set} hint="부른 답 치고 Enter" max=${20} onKey=${e => { if (e.key === 'Enter') { on(t); set('') } }} />`
}
