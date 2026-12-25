// 단어 맞히기. 자모로 푼 칸을 여섯 번 안에 맞힘. 채팅이 가장 많이 친 단어가 들어가거나, 혼자 침
import { html, Frame, Rows, Win, Remain, Num, u, fit, useStage, useNow, useFrame, useRef, useEffect, useState, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { cells, mark, known, wordIn, fits } from '../lib/wordle.mjs'
import { shuffle } from '../lib/rand.mjs'
import WORDS from '../data/wordle.mjs'
import { LATE } from '../lib/late.mjs'

const MAX = 6
const EX = { 5: '딸기', 6: '공룡', 7: '고양이' }
// 두벌식 자판 그대로. 맨 윗줄은 Shift 와 함께 치는 것
const KEYS = ['ㅃㅉㄸㄲㅆ   ㅒㅖ', 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ', 'ㅋㅌㅊㅍㅠㅜㅡ']
const STEP = 150
/** 한 줄이 다 뒤집히는 시간 */
const flip = n => n * STEP + 350
const REST = 1300   // 마지막 줄을 보여 주고 결과로

/** 많이 친 순서. 같으면 먼저 나온 것 */
export function tops(votes) {
  const n = new Map()
  for (const id in votes) n.set(votes[id], (n.get(votes[id]) ?? 0) + 1)
  return [...n].map(([w, n]) => ({ w, n })).sort((a, b) => b.n - a.n)
}
const good = (s, w) => !!w && /^[가-힣]+$/.test(w) && cells(w).length === s.n && !s.tries.some(t => t.w === w)
const until = (s, now, wait = 0) => (s.chat && s.secs ? now + wait + s.secs * 1000 : 0)
function put(s, w, now) {
  const tries = [...s.tries, { w, at: now }]
  const ok = mark(w, s.word).every(x => x === 2)
  const end = ok || tries.length >= MAX
  return { ...s, tries, votes: {}, draft: '', ok, ...(end ? { phase: 'done', doneAt: now, endsAt: 0 } : { endsAt: until(s, now, flip(s.n)) }) }
}

export default {
  id: 'wordle',
  // n 지금 판의 칸 수, len 다음 판의 칸 수. word 는 정답이라 끝날 때까지 view 에 없음. see 끝난 뒤 판 다시 보기
  init: () => ({ phase: 'idle', chat: true, len: 6, n: 6, secs: 15, word: '', used: [], tries: [], votes: {}, draft: '', endsAt: 0, ok: false, doneAt: 0, see: false }),
  demo: () => ({ phase: 'play', chat: true, len: 6, n: 6, secs: 15, word: '선물', used: ['선물'], tries: ['방송', '얼음', '설명'].map(w => ({ w, at: 0 })), votes: {}, draft: '', endsAt: Date.now() + 5600, ok: false, doneAt: 0, see: false }),
  view(s) {
    const top = s.chat && s.phase === 'play' ? tops(s.votes) : []
    const n = s.phase === 'idle' ? s.len : s.n
    return {
      phase: s.phase, chat: s.chat, n, secs: s.secs, endsAt: s.endsAt, ok: s.ok, doneAt: s.doneAt, see: s.see,
      rows: s.tries.map(t => ({ w: t.w, c: cells(t.w), m: mark(t.w, s.word), at: t.at })),
      now: s.phase === 'play' ? (s.chat ? top[0]?.w ?? '' : s.draft) : '',
      top: top.slice(0, 5), count: Object.keys(s.votes).length,
      word: s.phase === 'done' ? s.word : null,
    }
  },
  demoMs: 9800,

  open: s => s.phase === 'play' && s.chat,
  chat(s, m) {
    if (s.phase !== 'play' || !s.chat) return s
    const w = wordIn(m.text)
    return !good(s, w) || s.votes[m.id] === w ? s : { ...s, votes: { ...s.votes, [m.id]: w } }
  },
  // 연습 채팅: 지금까지의 표시에 맞는 단어로 몰리고, 몇은 엉뚱한 것을 침
  say(s, rnd) {
    const near = fits(WORDS[s.n], s.tries.map(t => t.w), s.word)
    const k = s.tries.length * 31 + s.used.length * 17
    const x = rnd()
    return x < .55 ? near[(k + Math.floor(rnd() ** 2 * 5)) % near.length] : x < .8 ? WORDS[s.n][Math.floor(rnd() * WORDS[s.n].length)] : null
  },
  rate: 8,
  tick(s, now) {
    if (s.phase !== 'play' || !s.endsAt || now < s.endsAt + LATE) return s
    const top = tops(s.votes)[0]
    // 아무도 안 쳤으면 한 번을 날리지 않고 다시 기다림
    return top ? put(s, top.w, now) : { ...s, endsAt: until(s, now) }
  },

  acts: ({ get, set }) => ({
    start() {
      const s = get()
      const left = WORDS[s.len].filter(w => !s.used.includes(w))
      const word = shuffle(left.length ? left : WORDS[s.len])[0]
      set({ phase: 'play', n: s.len, word, used: [...(left.length ? s.used : []), word], tries: [], votes: {}, draft: '', ok: false, doneAt: 0, see: false, endsAt: until(s, Date.now()) })
    },
    type: draft => set({ draft }, false),
    enter() { const s = get(); const w = s.chat ? tops(s.votes)[0]?.w : s.draft.trim(); if (s.phase === 'play' && good(s, w)) set(put(s, w, Date.now())) },
    quit: () => set({ phase: 'done', ok: false, doneAt: 0, endsAt: 0 }),
    see: () => set({ see: !get().see }),
    mode: chat => set(s => ({ ...s, chat, votes: {}, draft: '', endsAt: s.phase === 'play' ? until({ ...s, chat }, Date.now()) : 0 })),
    secs: secs => set(s => ({ ...s, secs, endsAt: s.phase === 'play' ? until({ ...s, secs }, Date.now()) : 0 })),
  }),
  bar(s, a) {
    const opts = [
      { label: '맞히는 사람', v: s.chat, seg: [[true, '채팅'], [false, '스트리머']], on: a.mode },
      { label: '칸', v: s.len, seg: [[5, '5'], [6, '6'], [7, '7']], on: len => a.set({ len }) },
      s.chat && { label: '제한 시간', v: s.secs, seg: [[10, '10초'], [15, '15초'], [30, '30초'], [0, '없음']], on: a.secs },
    ].filter(Boolean)
    if (s.phase === 'play') return { left: [{ icon: 'flag', tip: '그만', on: a.quit }], main: { label: '넣기', on: a.enter, off: !good(s, s.chat ? tops(s.votes)[0]?.w : s.draft.trim()) }, opts }
    if (s.phase === 'done') return { left: s.tries.length ? [{ icon: 'grid', tip: s.see ? '단어 보기' : '판 보기', hot: s.see, on: a.see }] : [], main: { label: '다음 단어', on: a.start }, opts }
    return { main: { label: '시작', on: a.start }, opts }
  },
  line: v => (v.phase === 'done' ? [{ v: v.word, on: true }, v.ok && { v: `${v.rows.length}번째` }] : [{ t: v.chat ? `채팅에 ${v.n}칸 단어` : '단어 맞히기', v: v.now || `${v.rows.length} / ${MAX}` }]),

  Stage({ v, act }) {
    const S = useStage()
    const last = v.rows.at(-1)
    const now = Date.now()
    const turning = !!last && now < last.at + flip(v.n)
    const hold = v.phase === 'done' && now < v.doneAt + flip(v.n) + REST
    useNow(turning || hold, 60)
    const said = useRef(0)
    useFrame(!!act && turning, () => {
      const i = Math.floor((Date.now() - last.at) / STEP)
      if (i !== said.current && i < v.n) { said.current = i; act.sfx.tick() }
      if (Date.now() < last.at + flip(v.n)) return
      if (v.phase !== 'done') act.sfx.pop()
      else v.ok ? act.sfx.hit() : act.sfx.end()
      return false
    }, [last?.at])
    if (v.phase === 'done' && !hold && !v.see) return html`<${Win} title="단어 맞히기" side=${v.ok ? `${v.rows.length}번째` : '못 맞힘'} t=${v.word} />`

    const gap = S.mini ? 6 : 12
    const far = S.mini ? 50 : S.tall ? 64 : 120
    const c = S.tall ? Math.min((S.bw - gap * (v.n - 1)) / v.n, S.ah * .085) : Math.min((S.ah - gap * (MAX - 1)) / MAX, (S.bw * .5 - gap * (v.n - 1)) / v.n)
    const [bw, bh] = [c * v.n + gap * (v.n - 1), c * MAX + gap * (MAX - 1)]
    const W = S.tall ? S.bw : S.bw - bw - far
    const H = S.tall ? S.ah - bh - far : S.ah
    const board = !S.mini || !v.chat
    const kw = board ? Math.min(W / 10, H * .15) : 0
    const kh = kw * 3.6
    const first = !v.rows.length && !v.now && v.phase !== 'done'
    const ex = EX[v.n]
    const pre = cells(first ? ex : turning && v.chat ? '' : v.now)
    const k = known(turning ? v.rows.slice(0, -1) : v.rows)
    // 오른쪽 큰 단어: 막 넣은 것, 치는 중인 것, 끝나면 정답
    const big = first ? ex : turning && (v.chat || !v.now) ? last.w : v.phase === 'done' ? v.word : v.now || last?.w || ' '
    // 한 표짜리 띠도 단어 뒤에서 끝나게
    const least = v.top.length ? Math.min(.6, (Math.max(...v.top.map(x => width100(x.w, 600, -.03))) / 100 * (S.mini ? 44 : 64) + 64) / (W * .84)) : 0
    const top = { w: W, h: H - kh - (board ? far * .5 : 0) }
    return html`<${Frame} area cls="t-wordle" title="단어 맞히기" say=${`채팅에 ${v.n}칸 단어`} side=${v.phase === 'play' ? v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />` : v.phase === 'done' && !turning && (v.ok ? `${v.rows.length}번째` : '못 맞힘')}
      right=${v.count > 0 && html`<${Num} v=${v.count} />명`}>
      <div class="bd" style=${`width:${u(bw)};height:${u(bh)};gap:${u(gap)};grid-template:repeat(${MAX},minmax(0,1fr)) / repeat(${v.n},minmax(0,1fr));font-size:${u(c * .8)}`}>
        ${Array.from({ length: MAX * v.n }, (_, i) => {
          const r = Math.floor(i / v.n)
          const x = i % v.n
          const row = v.rows[r]
          if (row) return html`<span key=${i} class=${'c' + row.m[x] + (turning && r === v.rows.length - 1 ? ' turn' : '')} style=${`--d:${(x * STEP) / 1000}s`}>${row.c[x]}</span>`
          const cur = r === v.rows.length && v.phase !== 'done'
          return html`<span key=${i} class=${cur && v.phase === 'play' ? 'cur' : ''}>${cur && html`<i class=${first ? 'd3' : ''}>${pre[x]}</i>`}</span>`
        })}
        ${act && v.phase === 'play' && !v.chat && html`<${Type} v=${v} act=${act} top=${v.rows.length * (c + gap)} h=${c} />`}
      </div>
      <div class="rt" style=${S.tall ? `top:${u(bh + far)};left:0` : `left:${u(bw + far)}`}>
        ${v.top.length && !turning ? html`<${Rows} w=${top.w} h=${top.h} max=${S.mini ? 44 : 64} short rows=${v.top.slice(0, Math.max(1, Math.min(4, Math.floor(top.h / (S.mini ? 62 : 88))))).map(x => ({ id: x.w, t: x.w, r: x.n, p: least + (1 - least) * (x.n / v.top[0].n) }))} />`
        : html`<b class=${first || (v.phase === 'play' && !turning && !v.now) ? 'd3' : ''} style=${`font-size:${u(fit(big, top.w, Math.min(top.h * .8, 260)))}`}>${big}</b>`}
        ${board && html`<div class="kb" style=${`font-size:${u(kw * .68)};grid-auto-rows:${u(kw * .9)};width:${u(kw * 10)}`}>${KEYS.flatMap((l, r) => [...l].map((j, x) => j !== ' ' && html`<span key=${j} class=${j in k ? 'c' + k[j] : ''} style=${`grid-area:${r + 1}/${x + 1}`}>${j}</span>`))}</div>`}
      </div>
    <//>`
  },
  css: px(`
.t-wordle .bd { position: absolute; left: 0; top: 0; display: grid; }
.t-wordle .bd > span { display: grid; place-items: center; box-shadow: inset 0 0 0 var(--hair) var(--line); min-width: 0; }
.t-wordle i { font-style: normal; }
.t-wordle .bd > .cur { box-shadow: inset 0 0 0 max(2px, 4u) var(--fg3); }
.t-wordle .bd > .c0 { box-shadow: none; background: var(--fill); color: var(--fg3); }
.t-wordle .bd > .c1 { box-shadow: inset 0 0 0 max(3px, 8u) var(--key); }
.t-wordle .bd > .c2 { box-shadow: none; background: var(--key); color: var(--on); }
[data-plate=clear] .t-wordle .c2 { text-shadow: none; }
.t-wordle .turn { animation: t-turn .5s var(--ease) var(--d) backwards; }
@keyframes t-turn { 0% { background: none; color: var(--fg); box-shadow: inset 0 0 0 max(2px, 4u) var(--fg3); } 49.9% { background: none; color: var(--fg); box-shadow: inset 0 0 0 max(2px, 4u) var(--fg3); transform: rotateX(90deg); } 50% { transform: rotateX(90deg); } }
.t-wordle .rt { position: absolute; top: 0; right: 0; bottom: 0; }
.t-wordle .rt > b { display: block; letter-spacing: -.06em; line-height: 1; white-space: nowrap; }
.t-wordle .kb { position: absolute; left: 0; bottom: 0; display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); color: var(--fg2); }
.t-wordle .kb span { display: grid; place-items: center; margin: 4u; }
.t-wordle .kb .c0 { color: var(--line); }
.t-wordle .kb .c1 { box-shadow: inset 0 0 0 max(2px, 5u) var(--key); color: var(--fg); }
.t-wordle .kb .c2 { background: var(--key); color: var(--on); }
.t-wordle input { position: absolute; left: 0; width: 100%; color: transparent; caret-color: transparent; opacity: 0; cursor: text; }
`),
}

/** 혼자 칠 때의 입력 칸. 글자는 안 보이고 자모가 칸에 나타남 */
function Type({ v, act, top, h }) {
  const ref = useRef()
  // 칸이 뒤집히는 동안 무대가 옛 값으로 다시 그려져도 치던 글자가 남게 따로 들고 있음
  const [t, set] = useState(v.now)
  useEffect(() => { set(v.now); ref.current?.focus({ preventScroll: true }) }, [v.rows.length])
  return html`<input ref=${ref} value=${t} maxlength="6" aria-label="단어" autocomplete="off" autocapitalize="off" spellcheck=${false} style=${`top:${u(top)};height:${u(h)}`}
    onInput=${e => { set(e.target.value); act.type(e.target.value) }} onKeyDown=${e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') { e.preventDefault(); act.enter() } if (e.key === 'Escape') e.target.blur() }} />`
}
