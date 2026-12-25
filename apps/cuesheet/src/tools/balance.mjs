// 밸런스 게임. 둘 중 하나를 채팅 1, 2 로 고름
import { html, Frame, Versus, Num, Remain, useStage } from '../kit/ui.mjs'
import { castVote, countVotes, leaders, percents, readChoice } from '../lib/tally.mjs'
import { shuffle } from '../lib/rand.mjs'
import PAIRS from '../data/balance.mjs'
import { LATE, retime } from '../lib/late.mjs'

const deck = () => shuffle(PAIRS.map((_, i) => i))
/** 다음 문제. k 는 준비된 문제의 번호. 한쪽을 지우면 그 자리에 원래 글이 흐리게 남고, 그대로 시작하면 다시 들어감 */
const deal = left => ({ left: left.slice(1), k: left[0], a: PAIRS[left[0]][0], b: PAIRS[left[0]][1] })

export default {
  id: 'balance',
  digits: true,
  init: () => ({ ...deal(deck()), no: 1, votes: {}, phase: 'ask', secs: 20, endsAt: 0 }),
  demo: () => ({ left: deck(), k: 0, a: '여름에 히터', b: '겨울에 에어컨', no: 3, votes: {}, phase: 'open', secs: 20, endsAt: Date.now() + 20e3 }),
  // 고르는 동안에는 몇 명인지만
  view: s => ({ a: s.a, b: s.b, eg: PAIRS[s.k ?? 0], phase: s.phase, endsAt: s.endsAt, n: Object.keys(s.votes).length, counts: s.phase === 'done' ? countVotes(s.votes, 2) : [0, 0] }),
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
    start() { const s = get(); const eg = PAIRS[s.k ?? 0]; set({ a: s.a.trim() || eg[0], b: s.b.trim() || eg[1], votes: {}, phase: 'open', endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 }) },
    close() { set({ phase: 'done' }); sfx.hit() },
    next() { const s = get(); set({ ...deal(s.left.length ? s.left : deck()), no: s.no + 1, votes: {}, phase: 'ask' }) },
  }),
  bar: (s, a) => ({
    main: s.phase === 'ask' ? { label: '시작', on: a.start } : s.phase === 'open' ? { label: '마감', on: a.close } : { label: '다음 문제', on: a.next },
    left: s.phase === 'ask' ? [{ icon: 'shuffle', tip: '다른 문제', on: a.next }] : [],
    opts: [{ label: '제한 시간', v: s.secs, seg: [[10, '10초'], [20, '20초'], [60, '1분'], [0, '없음']], on: secs => a.set(retime(s.phase === 'open', secs)) }],
  }),
  line(v) { const pct = percents(v.counts); const top = v.phase === 'done' ? leaders(v.counts) : []; return [v.a, v.b].map((t, i) => ({ t: v.phase === 'done' ? t : `${i + 1} ${t}`, v: v.phase === 'done' ? pct[i] + '%' : null, p: v.phase === 'done' ? pct[i] / 100 : null, on: top.includes(i) })) },

  Stage({ v, act }) {
    const S = useStage()
    const pct = percents(v.counts)
    const top = v.phase === 'done' ? leaders(v.counts) : []
    const edit = act && v.phase === 'ask'
    return html`<${Frame} area title="밸런스 게임" say="채팅에 1이나 2" side=${top.length > 1 ? '동점' : v.phase === 'open' && v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`}
      right=${v.n > 0 ? html`<${Num} v=${v.n} />명` : ''}>
      <${Versus} h=${S.ah * .93} sides=${[v.a, v.b].map((t, i) => ({
        t, on: top.includes(i), hint: v.eg[i],
        r: v.phase === 'done' ? html`<${Num} v=${pct[i]} ms=${700} />%` : html`<span class="d2" style="font-variant-numeric:proportional-nums">${i + 1}</span>`,
        edit: edit && (x => act.set({ [i ? 'b' : 'a']: x })),
      }))} />
    <//>`
  },
}
