// 사목. 스트리머와 채팅이 번갈아 한 알씩, 넷을 먼저 이으면 이김. 채팅은 줄 번호로 뜻을 모음
import { html, Frame, Remain, Num, useStage, u, fit, px } from '../kit/ui.mjs'
import { castVote, countVotes, leaders, readChoice } from '../lib/tally.mjs'
import { randInt } from '../lib/rand.mjs'
import { COLS, ROWS, empty, slot, put, line } from '../lib/four.mjs'
import { LATE } from '../lib/late.mjs'

const NONE = Array(COLS).fill('')
const NAMES = ['스트리머', '채팅']
/** 채팅 차례가 끝나는 시각. 제한 시간이 없으면 0, 지금 두기를 눌러야 둠 */
const until = s => (s.secs ? Date.now() + s.secs * 1000 : 0)
const drop = (s, c, me) => {
  const at = slot(s.b, c)
  if (at < 0) return s
  const b = put(s.b, at, me)
  const four = line(b)
  const over = four.length > 0 || !b.includes('.')
  return { ...s, b, at, four, votes: {}, turn: me === '0' ? '1' : '0', phase: over ? 'done' : 'run', endsAt: !over && me === '0' ? until(s) : 0, wins: four.length ? { ...s.wins, [me]: s.wins[me] + 1 } : s.wins }
}

export default {
  id: 'four',
  digits: true,
  // turn '0' 스트리머 '1' 채팅, at 마지막에 떨어진 칸, four 이어진 넷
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
    if (s.phase !== 'run' || s.turn !== '1' || !s.endsAt || now < s.endsAt + LATE) return s
    const l = leaders(countVotes(s.votes, COLS))
    if (!l.length) return { ...s, endsAt: s.secs ? now + s.secs * 1000 : 0 }
    const t = drop(s, l[randInt(l.length)], '1')
    act.sfx[t.four.length ? 'hit' : 'pop']()
    return t
  },
  acts: ({ get, set, sfx }) => ({
    start: () => set(s => ({ ...s, b: empty, at: -1, four: [], votes: {}, phase: 'run', turn: s.first, first: s.first === '1' ? '0' : '1', endsAt: s.first === '1' ? until(s) : 0 })),
    put(c) { const s = get(); if (s.phase !== 'run' || s.turn !== '0') return; const t = drop(s, c, '0'); if (t !== s) { set(t); sfx[t.four.length ? 'hit' : 'pop']() } },
    now: () => set({ endsAt: Date.now() - LATE }),
    time: secs => set(s => ({ ...s, secs, endsAt: s.phase === 'run' && s.turn === '1' ? until({ secs }) : 0 })),
    reset: () => set({ b: empty, phase: 'idle', four: [], at: -1, votes: {}, endsAt: 0 }),
    clear: () => set({ wins: { 0: 0, 1: 0 } }),
  }),
  key(e, a) { const m = /^(?:Digit|Numpad)([1-7])$/.exec(e.code); if (m) a.put(m[1] - 1) },
  bar: (s, a) => ({
    main: s.phase === 'run' ? (s.turn === '1' ? { label: '지금 두기', on: a.now, off: !Object.keys(s.votes).length } : { label: '줄을 눌러 두기', off: true }) : { label: s.phase === 'done' ? '한 판 더' : '시작', on: a.start },
    left: s.phase === 'idle' ? [] : [{ icon: 'reset', tip: '처음으로', on: a.reset }],
    opts: [{ label: '제한 시간', v: s.secs, seg: [[10, '10초'], [15, '15초'], [30, '30초'], [0, '없음']], on: a.time }, { btn: '전적 지우기', icon: 'trash', off: !s.wins[0] && !s.wins[1], on: a.clear }],
  }),
  line: v => [{ t: '스트리머', v: v.wins[0], on: v.phase === 'run' ? v.turn === '0' : v.four.length > 0 && v.turn === '1' }, { t: '채팅', v: v.wins[1], on: v.phase === 'run' ? v.turn === '1' : v.four.length > 0 && v.turn === '0' }],
  Stage({ v, act }) {
    const S = useStage()
    const [k, w] = [ROWS + .72, COLS]
    // 바닥 줄이 없으므로 몸 높이를 다 씀
    const c = S.tall ? S.bw / w : Math.min((S.bh - (S.mini ? 16 : 36)) / k, (S.bw * .62) / w)
    const chat = v.phase === 'run' && v.turn === '1'
    const mine = v.phase === 'run' && v.turn === '0' && act
    const top = chat ? leaders(v.votes) : []
    const won = v.four.length > 0
    // 이긴 돌을 놓은 뒤에는 차례가 상대로 넘어가 있음
    const who = NAMES[won ? 1 - v.turn : +v.turn]
    const say = v.phase === 'idle' ? '채팅과 한 판' : v.phase === 'done' ? (won ? who + ' 승' : '무승부') : who + ' 차례'
    const box = S.tall ? S.bw : S.bw - c * w - (S.mini ? 36 : 110)
    const fs = fit(say, box - (v.phase === 'idle' ? 0 : S.mini ? 16 : 40), S.mini ? 120 : S.tall ? 200 : 260)
    return html`<${Frame} cls="t-four" title="사목" say="채팅에 번호" side=${chat && v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`}>
      <div class="sayw" style=${`width:${u(box)}`}><p class="big pin" key=${say} style=${`font-size:${u(fs)}`}><span class=${v.phase === 'idle' ? '' : 'hit'}>${say}</span></p>
        <div class="wn" style=${`margin-top:${u(fs * .2 + (S.mini ? 20 : 56))}`}>${NAMES.map((t, i) => html`<p key=${i}><i class=${'ab'[i]} /><span>${t}</span><b><${Num} v=${v.wins[i]} /></b></p>`)}</div></div>
      <div class="bd" style=${`--c:${u(c)}`}><div class=${chat ? 'no on' : 'no'}>${NONE.map((_, i) => html`<button type="button" key=${i} disabled=${!mine} aria-label=${`${i + 1}번 줄에 두기`} onClick=${() => act.put(i)}><span class=${top.includes(i) ? 'hit' : ''}>${i + 1}</span></button>`)}</div>
        <div class="gr">${[...v.b].map((x, i) => html`<button type="button" key=${i} disabled=${!mine} tabindex="-1" aria-hidden="true" onClick=${() => act.put(i % COLS)}><i class=${(x === '0' ? 'a' : x === '1' ? 'b' : '') + (won ? (v.four.includes(i) ? ' w' : ' o') : i === v.at ? ' n' : '')} /></button>`)}</div></div><//>`
  },
  css: px(`
.t-four .sayw { position: absolute; left: 0; bottom: 0; }
.tall .t-four .sayw { bottom: auto; top: 84u; }
.t-four p { margin: 0; }
.t-four .wn { font-size: 72u; color: var(--fg2); white-space: nowrap; letter-spacing: -.03em; line-height: 1.35; }
.mini .t-four .wn { font-size: 44u; }
.t-four .wn p { display: flex; align-items: center; gap: .4em; }
.t-four .wn span { min-width: 3.7em; }
.t-four .wn b { font-weight: 600; color: var(--fg); }
/* 판에 놓인 돌과 같은 모양 */
.t-four .wn i { width: .72em; height: .72em; border-radius: 50%; }
.t-four .wn .a { background: var(--fg); }
.t-four .wn .b { box-shadow: inset 0 0 0 .13em var(--fg); }
.t-four .bd { position: absolute; right: 0; bottom: 0; }
.t-four .no, .t-four .gr { display: grid; grid-template-columns: repeat(${COLS}, var(--c)); }
.t-four button:disabled { opacity: 1; }
.t-four .no button { height: calc(var(--c) * .72); font-size: calc(var(--c) * .46); color: var(--fg2); display: grid; place-items: center; }
.t-four .no.on button { color: var(--fg); }
.mini .t-four .no button { font-size: calc(var(--c) * .6); }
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
