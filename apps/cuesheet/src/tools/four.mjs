// 사목. 진행자와 채팅이 번갈아 한 알씩, 넷을 먼저 이으면 이김. 채팅은 줄 번호로 뜻을 모음
import { html, Frame, Remain, Num, useStage, u, fit, px } from '../kit/ui.mjs'
import { castVote, countVotes, leaders, readChoice } from '../lib/tally.mjs'
import { randInt } from '../lib/rand.mjs'
import { COLS, ROWS, empty, slot, put, line } from '../lib/four.mjs'

const NONE = Array(COLS).fill('')
const drop = (s, c, me) => {
  const at = slot(s.b, c)
  if (at < 0) return s
  const b = put(s.b, at, me)
  const four = line(b)
  const over = four.length > 0 || !b.includes('.')
  const now = Date.now()
  return { ...s, b, at, four, votes: {}, turn: me === '0' ? '1' : '0', phase: over ? 'done' : 'run', endsAt: !over && me === '0' ? now + s.secs * 1000 : 0, wins: four.length ? { ...s.wins, [me]: s.wins[me] + 1 } : s.wins }
}

export default {
  id: 'four',
  digits: true,
  // turn '0' 진행자 '1' 채팅, at 마지막에 떨어진 칸, four 이어진 넷
  init: () => ({ b: empty, turn: '1', phase: 'idle', at: -1, four: [], votes: {}, secs: 15, endsAt: 0, wins: { 0: 0, 1: 0 }, first: '1' }),
  demo: () => ({ b: '.'.repeat(14) + '..1....' + '..010..' + '..1001.' + '.011010', turn: '1', phase: 'run', at: 25, four: [], votes: { a: 4, b: 4, c: 2 }, secs: 15, endsAt: Date.now() + 9e3, wins: { 0: 1, 1: 2 }, first: '1' }),
  view: s => ({ b: s.b, turn: s.turn, phase: s.phase, at: s.at, four: s.four, endsAt: s.endsAt, wins: s.wins, votes: countVotes(s.votes, COLS) }),
  open: s => s.phase === 'run' && s.turn === '1',
  chat(s, m) {
    if (s.phase !== 'run' || s.turn !== '1') return s
    const c = readChoice(m.text, NONE)
    if (c < 0 || slot(s.b, c) < 0) return s
    const votes = castVote(s.votes, m.id, c)
    return votes === s.votes ? s : { ...s, votes }
  },
  say: (s, rnd) => (rnd() < .8 ? String(1 + Math.floor((rnd() + rnd()) / 2 * COLS)) : null),
  rate: 7,
  tick(s, now, room, act) {
    if (s.phase !== 'run' || s.turn !== '1' || !s.endsAt || now < s.endsAt) return s
    const l = leaders(countVotes(s.votes, COLS))
    if (!l.length) return { ...s, endsAt: now + s.secs * 1000 }
    const t = drop(s, l[randInt(l.length)], '1')
    act.sfx[t.four.length ? 'hit' : 'pop']()
    return t
  },
  acts: ({ get, set, sfx }) => ({
    start: () => set(s => ({ ...s, b: empty, at: -1, four: [], votes: {}, phase: 'run', turn: s.first, first: s.first === '1' ? '0' : '1', endsAt: s.first === '1' ? Date.now() + s.secs * 1000 : 0 })),
    put(c) { const s = get(); if (s.phase !== 'run' || s.turn !== '0') return; const t = drop(s, c, '0'); if (t !== s) { set(t); sfx[t.four.length ? 'hit' : 'pop']() } },
    now: () => set({ endsAt: Date.now() }),
    clear: () => set({ wins: { 0: 0, 1: 0 }, b: empty, phase: 'idle', four: [], at: -1, votes: {} }),
  }),
  key(e, a) { const m = /^(?:Digit|Numpad)([1-7])$/.exec(e.code); if (m) a.put(m[1] - 1) },
  bar: (s, a) => ({
    main: s.phase === 'run' ? (s.turn === '1' ? { label: '지금 두기', on: a.now, off: !Object.keys(s.votes).length } : { label: '줄을 눌러 두기', off: true }) : { label: s.phase === 'done' ? '한 판 더' : '시작', on: a.start },
    left: s.phase === 'run' ? [{ icon: 'reset', tip: '새 판', on: a.start }] : [],
    opts: [{ label: '채팅이 고르는 시간', v: s.secs, step: { min: 5, max: 120, by: 5, unit: '초' }, on: secs => a.set({ secs }) }, { btn: '전적 비우기', icon: 'trash', on: a.clear }],
  }),
  line: v => [{ t: '진행자', v: v.wins[0], on: v.phase === 'run' ? v.turn === '0' : v.four.length > 0 && v.turn === '1' }, { t: '채팅', v: v.wins[1], on: v.phase === 'run' ? v.turn === '1' : v.four.length > 0 && v.turn === '0' }],
  Stage({ v, act }) {
    const S = useStage()
    const [k, w] = [ROWS + .72, COLS]
    const c = S.tall ? S.bw / w : Math.min(S.ah / k, (S.bw * .62) / w)
    const chat = v.phase === 'run' && v.turn === '1'
    const mine = v.phase === 'run' && v.turn === '0' && act
    const top = chat ? leaders(v.votes) : []
    const won = v.four.length > 0
    const say = v.phase === 'idle' ? '사목' : v.phase === 'done' ? (won ? (v.turn === '1' ? '진행자' : '채팅') : '무승부') : chat ? '채팅' : '진행자'
    const box = S.tall ? S.bw : S.bw - c * w - (S.mini ? 36 : 110)
    return html`<${Frame} area cls="t-four" title=${v.phase === 'done' && won ? '이긴 쪽' : v.phase === 'run' ? '둘 차례' : '채팅과 한 판'} side=${chat && v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`}>
      <div class="sayw" style=${`width:${u(box)}`}><p class="big pin" key=${say + v.phase} style=${`font-size:${u(fit(say, box, S.mini ? 120 : 260))}`}><span class=${v.phase === 'idle' ? '' : 'hit'}>${say}</span></p>
        <p class="wn">진행자 <${Num} v=${v.wins[0]} /> <i>:</i> <${Num} v=${v.wins[1]} /> 채팅</p></div>
      <div class="bd" style=${`--c:${u(c)}`}><div class="no">${NONE.map((_, i) => html`<button type="button" key=${i} disabled=${!mine} aria-label=${`${i + 1}번 줄에 두기`} onClick=${() => act.put(i)}><span class=${top.includes(i) ? 'hit' : ''}>${i + 1}</span></button>`)}</div>
        <div class="gr">${[...v.b].map((x, i) => html`<button type="button" key=${i} disabled=${!mine} tabindex="-1" aria-hidden="true" onClick=${() => act.put(i % COLS)}><i class=${(x === '0' ? 'a' : x === '1' ? 'b' : '') + (won ? (v.four.includes(i) ? ' w' : ' o') : i === v.at ? ' n' : '')} /></button>`)}</div></div><//>`
  },
  css: px(`
.t-four .sayw { position: absolute; left: 0; bottom: 0; }
.tall .t-four .sayw { bottom: auto; top: 56u; }
.mini .t-four .no button { font-size: calc(var(--c) * .54); }
.t-four p { margin: 0; }
.t-four .wn { font-size: 72u; margin-top: 76u; color: var(--fg2); white-space: nowrap; letter-spacing: -.03em; }
.mini .t-four .wn { font-size: 40u; margin-top: 36u; }
.t-four .wn i { font-style: normal; color: var(--fg3); }
.t-four .bd { position: absolute; right: 0; bottom: 0; }
.t-four .no, .t-four .gr { display: grid; grid-template-columns: repeat(${COLS}, var(--c)); }
.t-four button:disabled { opacity: 1; }
.t-four .no button { height: calc(var(--c) * .72); font-size: calc(var(--c) * .46); color: var(--fg2); display: grid; place-items: center; }
.t-four .no .hit { padding: 0 .35em; }
.t-four .gr { background: var(--w1); }
.t-four .gr button { width: var(--c); height: var(--c); padding: calc(var(--c) * .09); }
.t-four .gr i { display: block; width: 100%; height: 100%; border-radius: 50%; background: var(--bg); }
.t-four .gr .a { background: var(--fg); }
.t-four .gr .b { background: transparent; box-shadow: inset 0 0 0 calc(var(--c) * .15) var(--fg); }
.t-four .gr .o { opacity: .28; }
.t-four .gr .n { animation: fall .35s cubic-bezier(.5, 0, .8, .6); }
@keyframes fall { from { transform: translateY(calc(var(--c) * -3)); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .t-four .gr .n { animation: none; } }
`),
}
