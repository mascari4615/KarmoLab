// 어느 쪽이 더. 둘 중 먼저 나온 것, 더 높은 것을 채팅과 진행자가 따로 고르고 함께 확인
import { html, Frame, Versus, Num, Remain, Field, Panel, Listing, useStage } from '../kit/ui.mjs'
import { castVote, countVotes, percents, readChoice, norm } from '../lib/tally.mjs'
import { randInt } from '../lib/rand.mjs'
import DATA from '../data/which.mjs'
import { LATE } from '../lib/late.mjs'

const DECK = {
  year: { q: '먼저 나온 것', low: true, f: n => n + '년', ok: (a, b) => Math.abs(a - b) >= 3 },
  high: { q: '더 높은 것', f: n => n.toLocaleString('ko-KR') + 'm', ok: (a, b) => Math.max(a, b) / Math.min(a, b) >= 1.1 },
  wide: { q: '더 넓은 나라', f: n => n.toLocaleString('ko-KR') + '만 ㎢', ok: (a, b) => Math.max(a, b) / Math.min(a, b) >= 1.2 },
  own: { q: '더 큰 것', f: n => n.toLocaleString('ko-KR'), ok: (a, b) => a !== b },
}
/** 붙여 넣은 문제 "이름 | 1,234" 를 [이름, 수] 로. 수가 없으면 뺌 */
export const readOwn = list => list.flatMap(x => { const n = parseFloat(norm(x.n).replace(/,/g, '')); return x.t.trim() && Number.isFinite(n) ? [[x.t.trim(), n]] : [] })
/** 견줄 둘. 최근에 나온 이름은 피하고 차이가 너무 작은 짝도 피함. 못 고르면 null */
export function pair(list, ok, seen = [], rnd = randInt) {
  let pool = list.filter(x => !seen.includes(x[0]))
  for (const from of [pool, list]) {
    for (let k = 0; k < 60 && from.length > 1; k++) {
      const a = from[rnd(from.length)]
      const b = from[rnd(from.length)]
      if (a[0] !== b[0] && ok(a[1], b[1])) return [a, b]
    }
  }
  return null
}
const listOf = s => (s.deck === 'own' ? readOwn(s.own) : DATA[s.deck])
const deal = s => {
  const p = pair(listOf(s), DECK[s.deck].ok, s.seen)
  return p ? { ...s, two: p, seen: [p[0][0], p[1][0], ...s.seen].slice(0, Math.min(40, Math.floor(listOf(s).length * .6))) } : { ...s, two: null }
}
/** 맞는 쪽 번호 */
export const right = s => { const [a, b] = s.two; return (a[1] < b[1]) === !!DECK[s.deck].low ? 0 : 1 }
const fresh = { votes: {}, mine: -1, endsAt: 0 }

export default {
  id: 'which',
  digits: true,
  save: ['own', 'q'],
  // two 견주는 둘 [이름, 수] / mine 진행자가 고른 쪽 / no 푼 문제, me 진행자와 us 채팅이 맞힌 수 / own 내 문제
  init: () => deal({ deck: 'year', q: '', own: [], two: null, seen: [], no: 0, me: 0, us: 0, secs: 15, phase: 'ask', ...fresh }),
  demo: () => ({ deck: 'year', q: '', own: [], two: [['허니버터칩', 2014], ['카카오톡', 2010]], seen: [], no: 6, me: 4, us: 5, secs: 15, phase: 'open', votes: {}, mine: 0, endsAt: Date.now() + 15e3 }),
  demoPress: [5200],
  demoMs: 8500,
  // 답과 진행자가 고른 쪽은 확인할 때까지 안 보냄
  view(s) {
    const done = s.phase === 'done'
    return { q: s.q, hint: DECK[s.deck].q, t: s.two?.map(x => x[0]) ?? null, r: done ? s.two.map(x => DECK[s.deck].f(x[1])) : null, ok: done ? right(s) : -1, mine: done ? s.mine : -1, phase: s.phase, endsAt: s.endsAt, n: Object.keys(s.votes).length, counts: done ? countVotes(s.votes, 2) : [0, 0], no: s.no, me: s.me, us: s.us }
  },
  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const votes = castVote(s.votes, m.id, readChoice(m.text, s.two.map(x => x[0])))
    return votes === s.votes ? s : { ...s, votes }
  },
  say: (s, rnd, uid) => (rnd() < .8 ? String(1 + ((uid * 7 + s.no * 3) % 10 < 6 ? right(s) : 1 - right(s))) : null),
  rate: 14,
  tick: (s, now, room, act) => (s.phase === 'open' && s.endsAt && now >= s.endsAt + LATE ? (act.sfx.hit(), shut(s)) : s),

  acts: ({ get, set, sfx }) => ({
    start: () => set(s => ({ ...s, ...fresh, phase: 'open', endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 })),
    close() { set(shut(get())); sfx.hit() },
    next: () => set(s => { const t = deal(s); return t.two ? { ...t, ...fresh, phase: 'open', endsAt: t.secs ? Date.now() + t.secs * 1000 : 0 } : t }),
    other: () => set(s => ({ ...deal(s), ...fresh, phase: 'ask' })),
    deck: deck => set(s => ({ ...deal({ ...s, deck, seen: [] }), ...fresh, no: 0, me: 0, us: 0, phase: 'ask' })),
    own: own => set(s => ({ ...deal({ ...s, own, deck: 'own', seen: [] }), ...fresh, phase: 'ask' })),
    mine: i => { if (get().phase === 'open') { set({ mine: i }); sfx.pop() } },
    zero: () => set(s => ({ ...deal(s), ...fresh, no: 0, me: 0, us: 0, phase: 'ask' })),
  }),
  bar: (s, a) => ({
    left: [{ icon: 'reset', tip: '처음부터', on: a.zero, off: !s.no }, s.phase === 'ask' && { icon: 'shuffle', tip: '다른 문제', on: a.other, off: !s.two }],
    main: s.phase === 'open' ? { label: '확인', on: a.close } : s.phase === 'done' ? { label: '다음 문제', on: a.next } : { label: '시작', on: a.start, off: !s.two },
    opts: [
      { label: '문제', v: s.deck, seg: [['year', '먼저'], ['high', '높이'], ['wide', '넓이'], ['own', '내 문제']], on: a.deck },
      { label: '시간', v: s.secs, seg: [[10, '10초'], [15, '15초'], [30, '30초'], [0, '없음']], on: secs => a.set({ secs }) },
    ],
  }),
  key(e, a) { if (e.code === 'ArrowLeft') a.mine(0); if (e.code === 'ArrowRight') a.mine(1) },
  line: v => (v.t ? v.t.map((t, i) => ({ t: v.r ? t : `${i + 1} ${t}`, v: v.r?.[i], on: v.ok === i })) : [{ v: v.q || v.hint }]),
  side: { icon: 'list', tip: '내 문제', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="내 문제" n=${readOwn(s.own).length} close=${close}><${Listing} list=${s.own} on=${act.own} hint="이름 | 숫자, 여러 줄 붙여넣기" sub=${{ k: 'n', hint: '숫자', secret: true }} /><//>`,

  Stage({ v, act, s }) {
    const S = useStage()
    const title = act ? html`<${Field} v=${v} act=${act} k=q hint=${v.hint} max=${24} cls="cut" />` : v.q || v.hint
    if (!v.t) return html`<${Frame} title=${title}><div class="call"><p>문제가 둘 이상 있어야 함</p></div><//>`
    const pct = percents(v.counts)
    const done = v.phase === 'done'
    const both = v.me > 0 || v.mine >= 0 || (s && s.mine >= 0)
    const score = v.no > 0 && `${both ? `나 ${v.me}, ` : ''}채팅 ${v.us}`
    return html`<${Frame} area title=${title} side=${v.phase === 'open' && v.endsAt > 0 ? html`<${Remain} at=${v.endsAt} />` : score && html`<span class="d2">${score}</span>`}
      left=${done ? v.n > 0 && `채팅 ${pct[v.ok]}% 정답` : v.phase === 'open' ? '채팅에 1 이나 2' : null} right=${done ? v.mine >= 0 && (v.mine === v.ok ? '나도 정답' : '나는 땡') : v.n > 0 && html`<${Num} v=${v.n} />명`}>
      <${Versus} h=${S.ah} click=${act && v.phase === 'open' && act.mine} sides=${v.t.map((t, i) => ({
        t, p: v.ok === i ? 1 : 0, on: v.ok === i,
        r: done ? v.r[i] : html`<span class="d2">${i + 1}${act && s?.mine === i ? html`<small style="font-size:.4em;margin-left:.5em">내 답</small>` : ''}</span>`,
      }))} />
    <//>`
  },
}
function shut(s) {
  const ok = right(s)
  const c = countVotes(s.votes, 2)
  return { ...s, phase: 'done', endsAt: 0, no: s.no + 1, me: s.me + (s.mine === ok), us: s.us + (c[ok] > c[1 - ok]) }
}
