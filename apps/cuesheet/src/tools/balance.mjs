// 밸런스 게임. 둘 중 하나를 채팅 1, 2 로 고름
import { html, Frame, Versus, Num, Remain, useStage } from '../kit/ui.mjs'
import { castVote, countVotes, leaders, percents, readChoice } from '../lib/tally.mjs'
import { shuffle } from '../lib/rand.mjs'
import PAIRS from '../data/balance.mjs'
import { LATE } from '../lib/late.mjs'

const deck = () => shuffle(PAIRS.map((_, i) => i))

export default {
  id: 'balance',
  init: () => { const left = deck(); return { left: left.slice(1), a: PAIRS[left[0]][0], b: PAIRS[left[0]][1], no: 1, votes: {}, phase: 'ask', secs: 20, endsAt: 0 } },
  demo: () => ({ left: deck(), a: '여름에 히터', b: '겨울에 에어컨', no: 3, votes: {}, phase: 'open', secs: 20, endsAt: Date.now() + 20e3 }),
  view: s => ({ a: s.a, b: s.b, no: s.no, phase: s.phase, endsAt: s.endsAt, counts: countVotes(s.votes, 2) }),
  demoPress: [5200],
  demoMs: 8000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const votes = castVote(s.votes, m.id, readChoice(m.text, [s.a, s.b]))
    return votes === s.votes ? s : { ...s, votes }
  },
  say: (s, rnd, uid) => (rnd() < .8 ? String(1 + ((uid * 7 + s.no) % 10 < 4 ? 1 : 0)) : null),
  rate: 14,
  tick: (s, now) => (s.phase === 'open' && s.endsAt && now >= s.endsAt + LATE ? { ...s, phase: 'done' } : s),

  acts: ({ get, set, sfx }) => ({
    start() { const s = get(); set({ votes: {}, phase: 'open', endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 }) },
    close() { set({ phase: 'done' }); sfx.hit() },
    next() {
      const s = get()
      const left = s.left.length ? s.left : deck()
      set({ left: left.slice(1), a: PAIRS[left[0]][0], b: PAIRS[left[0]][1], no: s.no + 1, votes: {}, phase: 'ask' })
    },
  }),
  bar: (s, a) => ({
    main: s.phase === 'ask' ? { label: '시작', on: a.start, off: !s.a.trim() || !s.b.trim() } : s.phase === 'open' ? { label: '마감', on: a.close } : { label: '다음 문제', on: a.next },
    left: s.phase === 'ask' ? [{ icon: 'shuffle', tip: '다른 문제', on: a.next }] : [],
    opts: [{ label: '시간', v: s.secs, seg: [[10, '10초'], [20, '20초'], [60, '1분'], [0, '없음']], on: secs => a.set({ secs }) }],
  }),
  line(v) { const pct = percents(v.counts); const top = v.phase === 'done' ? leaders(v.counts) : []; return [v.a, v.b].map((t, i) => ({ t: v.phase === 'done' ? t : `${i + 1} ${t}`, v: v.phase === 'done' ? pct[i] + '%' : null, p: v.phase === 'done' ? pct[i] / 100 : null, on: top.includes(i) })) },

  Stage({ v, act }) {
    const S = useStage()
    const pct = percents(v.counts)
    const top = v.phase === 'done' ? leaders(v.counts) : []
    const total = v.counts[0] + v.counts[1]
    const edit = act && v.phase === 'ask'
    return html`<${Frame} area title="밸런스 게임" side=${v.phase === 'open' && v.endsAt > 0 ? html`<${Remain} at=${v.endsAt} />` : html`<span class="d2">${v.no}</span>`}
      left=${v.phase !== 'done' && '채팅에 1 이나 2'} right=${total > 0 && html`<${Num} v=${total} />명`}>
      <${Versus} h=${S.ah} sides=${[v.a, v.b].map((t, i) => ({
        t, p: v.phase === 'ask' ? 0 : v.phase === 'done' ? pct[i] / 100 : total ? .5 : 0, on: top.includes(i), hint: i ? '오른쪽' : '왼쪽',
        r: v.phase === 'done' ? html`<${Num} v=${pct[i]} ms=${700} />%` : html`<span class="d2">${i + 1}</span>`,
        edit: edit && (x => act.set({ [i ? 'b' : 'a']: x })),
      }))} />
    <//>`
  },
}
