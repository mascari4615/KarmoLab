// 업다운. 채팅이 부른 숫자마다 남은 범위가 좁아짐
import { html, Frame, Edit, Secret, Num, Win, fit, u, useStage, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { norm } from '../lib/tally.mjs'
import { randInt } from '../lib/rand.mjs'

const TOP = 999999999
const WAIT = 3000
/** "50", "50번", "50!" 만 숫자로 봄. 아니면 null */
export function readNumber(text) {
  const m = /^!?\s*(\d{1,3}(?:,\d{3})+|\d{1,9})\s*(?:번|이요|요)?\s*[.?!~]*$/.exec(norm(text))
  return m ? +m[1].replace(/,/g, '') : null
}
const ko = n => n.toLocaleString('ko-KR')
const num = t => Math.min(TOP, +String(t).replace(/\D/g, '') || 0)
const own = s => (s.own === '' ? null : num(s.own))
/** 시작할 수 없는 까닭. 없으면 '' */
const stuck = s => (s.hi <= s.lo ? '범위가 너무 좁음' : own(s) != null && (own(s) < s.lo || own(s) > s.hi) ? '정답이 범위 밖' : '')

export default {
  id: 'updown',
  digits: true,
  save: ['lo', 'hi', 'rule'],
  // lo, hi 처음 범위 / a, b 남은 범위 / ans 정답, own 직접 넣은 정답 / seen 사람마다 마지막에 부른 때
  init: () => ({ lo: 1, hi: 100, a: 1, b: 100, ans: null, own: '', phase: 'ready', rule: 'free', last: null, seen: {}, n: 0, who: '', rang: false }),
  demo: () => ({ lo: 1, hi: 100, a: 37, b: 62, ans: 44, own: '', phase: 'open', rule: 'free', last: { t: '포도우체통', n: 63, up: false }, seen: {}, n: 5, who: '', rang: false }),
  // 정답은 끝난 뒤에만
  view: s => ({ lo: s.lo, hi: s.hi, a: s.a, b: s.b, phase: s.phase, rule: s.rule, last: s.last, n: s.n, who: s.who, ans: s.phase === 'done' ? s.ans : null }),
  demoPress: [],
  demoMs: 9000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const n = readNumber(m.text)
    // 이미 지나간 숫자는 기회로도 치지 않음
    if (n == null || n < s.a || n > s.b) return s
    const was = s.seen[m.id]
    if (was && (s.rule === 'once' || (s.rule === 'wait' && m.at - was < WAIT))) return s
    const t = m.name?.trim() || '익명'
    const seen = s.rule === 'free' ? s.seen : { ...s.seen, [m.id]: m.at || 1 }
    if (n === s.ans) return { ...s, phase: 'done', who: t, a: n, b: n, last: { t, n }, seen, n: s.n + 1 }
    const up = n < s.ans
    return { ...s, a: up ? n + 1 : s.a, b: up ? s.b : n - 1, last: { t, n, up }, seen, n: s.n + 1 }
  },
  // 연습 채팅: 가운데 언저리. 다 좁아지기 전에는 정답을 덜 부름
  say(s, rnd) {
    if (s.phase !== 'open' || rnd() < .55) return null
    const k = s.a + Math.floor((s.b - s.a + 1) * (.2 + rnd() * .6))
    return String(k === s.ans && s.b - s.a > 3 ? k + 1 : k)
  },
  rate: 1.6,

  acts: ({ get, set, sfx }) => ({
    lo: t => set({ lo: num(t) }),
    hi: t => set({ hi: num(t) }),
    own: t => set({ own: t.replace(/\D/g, '').slice(0, 9) }),
    // 거꾸로 적은 범위는 칸을 떠날 때 바로 세움
    sort() { const s = get(); if (s.lo > s.hi) set({ lo: s.hi, hi: s.lo }, false) },
    start() { const s = get(); set({ phase: 'open', a: s.lo, b: s.hi, ans: own(s) ?? s.lo + randInt(s.hi - s.lo + 1), last: null, seen: {}, n: 0, who: '', rang: false }); sfx.pop() },
    close() { set({ phase: 'done', who: '' }); sfx.end() },
    again: () => set({ phase: 'ready', ans: null, own: '', last: null, seen: {}, n: 0, who: '' }),
  }),
  // 맞힌 순간의 소리. 채팅이 상태를 바꾼 바로 뒤 한 번
  tick(s, now, room, act) { if (s.phase !== 'done' || !s.who || s.rang) return s; act.sfx.hit(); return { ...s, rang: true } },
  bar: (s, a) => ({
    main: s.phase === 'ready' ? stuck(s) ? { label: stuck(s), on: a.start, off: true } : { label: '시작', on: a.start } : s.phase === 'open' ? { label: '정답 공개', on: a.close } : { label: '새 게임', on: a.again },
    left: s.phase === 'open' ? [{ icon: 'reset', tip: '처음으로', on: a.again }] : [],
    opts: [{ label: '한 사람', v: s.rule, seg: [['once', '한 번'], ['wait', '3초마다'], ['free', '계속']], on: rule => a.set({ rule }) }],
  }),
  line: v => (v.phase === 'done' ? [{ t: v.who || '정답', v: ko(v.ans), on: true }] : [v.phase === 'open' && v.last && { t: v.last.t, v: ko(v.last.n) + (v.last.up ? ' 업' : ' 다운') }, { v: v.phase !== 'open' ? `${ko(v.lo)} ~ ${ko(v.hi)}` : v.a === v.b ? ko(v.a) : `${ko(v.a)} ~ ${ko(v.b)}`, on: true }]),

  Stage({ v, act, s }) {
    const S = useStage()
    if (v.phase === 'done' && v.who) return html`<${Win} title="업다운" t=${v.who} sub=${ko(v.ans)} />`
    if (v.phase === 'done') return html`<${Win} title="업다운" t=${ko(v.ans)} />`
    const ready = v.phase === 'ready'
    const [a, b] = ready ? [v.lo, v.hi] : [v.a, v.b]
    const one = !ready && a === b
    // 수, 전체 범위 띠, 방금 부른 사람을 한 덩이로. 세로 화면은 띠 위아래로 수를 하나씩
    const two = S.tall && !one
    const [band, gap, row] = S.mini ? [54, 30, 60] : S.tall ? [130, 76, 110] : [104, 52, 100]
    const w = n => width100(ko(n).replace(/\d/g, '0'), 600, -.045) / 100
    // 쉼표 꼬리가 띠에 닿지 않게
    const tail = Math.max(a, b) > 999 ? .13 : 0
    const fs = Math.min(S.bw * .98 / (one ? w(a) : two ? Math.max(w(a), w(b)) : w(a) + w(b) + .74), (S.ah - band - gap * (two ? 3 : 2) - row) / ((.74 + tail) * (two ? 2 : 1)), S.tall ? S.h * .3 : S.h)
    const dip = tail * fs
    // 적는 칸의 폭. 1 은 다른 숫자보다 좁음
    const box = n => (w(n) + .1 - .24 * (String(n).split('1').length - 1)) * fs
    const span = Math.max(1, v.hi - v.lo + 1)
    const wide = Math.max(.006, Math.min(1, (b - a + 1) / span))
    // 이름이 길면 이름만 작게
    const said = v.last && width100(ko(v.last.n) + (v.last.up ? '업' : '다운'), 600, -.03) / 100 + .7
    const name = v.last && fit(v.last.t, S.bw - said * row * .9, row * .9, row * .56, 600, -.03)
    const cell = (n, k, label) => (ready && act ? html`<${Edit} value=${ko(n)} on=${act[k]} label=${label} max=${11} onBlur=${act.sort} style=${`width:${u(box(n))}`} />` : html`<span><${Num} v=${n} /></span>`)
    const row1 = x => html`<div class="n" style=${`font-size:${u(fs)}`}>${x}</div>`
    return html`<${Frame} area cls="t-updown" title="업다운" say="채팅에 숫자" side=${ready && act && html`<${Secret} value=${s?.own ?? ''} on=${act.own} hint="무작위" max=${9} />`}>
      <div class="all">
        ${row1(html`${cell(a, 'lo', '가장 작은 수')}${!one && !two && html`<i>~</i>${cell(b, 'hi', '가장 큰 수')}`}`)}
        <i class="rng" style=${`height:${u(band)};margin-block:${u(gap + dip)} ${u(gap)}`}><s style=${`left:${Math.max(0, Math.min(1 - wide, (a - v.lo) / span)) * 100}%;width:${wide * 100}%`} /></i>
        ${two && row1(cell(b, 'hi', '가장 큰 수'))}
        <p style=${`font-size:${u(row * .9)};height:${u(row)};${two ? `margin-top:${u(gap + dip)}` : ''}`}>${ready ? '시작하면 채팅에 숫자' : v.last && html`<span class="cut" style=${`font-size:${u(name)}`}>${v.last.t}</span><b>${ko(v.last.n)}</b><b class="w">${v.last.up ? '업' : '다운'}</b>`}</p>
      </div>
    <//>`
  },
  css: px(`
.t-updown .all { position: absolute; inset: 0; display: grid; align-content: center; }
.t-updown .n { font-variant-numeric: proportional-nums; white-space: nowrap; letter-spacing: -.045em; line-height: .74; margin-left: -.035em; transition: font-size .35s var(--ease); }
.t-updown .n i { font-style: normal; color: var(--fg3); font-size: .72em; margin: 0 .16em; position: relative; top: -.06em; }
.t-updown .n .ed { field-sizing: fixed; padding: 0; margin: -.15em -.1em -.15em 0; height: 1.04em; line-height: 1.04em; vertical-align: baseline; }
.t-updown .rng { position: relative; display: block; margin-inline: calc(var(--pad) * -1); background: var(--fill); }
.t-updown .rng s { position: absolute; top: 0; bottom: 0; background: var(--key); transition: left .5s var(--ease), width .5s var(--ease); }
.t-updown p { display: flex; align-items: center; gap: .32em; line-height: 1; letter-spacing: -.03em; color: var(--fg2); min-width: 0; white-space: nowrap; }
.t-updown p b { font-weight: 600; flex: none; }
.t-updown p .w { color: var(--fg); }
`),
}
