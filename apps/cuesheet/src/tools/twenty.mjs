// 스무고개. 채팅이 물음표를 붙여 묻고 진행자는 예, 아니오로만 답함
import { html, Frame, Field, Secret, Split, Text, Rows, Win, u, fit, useStage, px } from '../kit/ui.mjs'
import { norm } from '../lib/tally.mjs'
import { plain } from '../lib/words.mjs'
import { sample } from '../lib/rand.mjs'

const SAY = { y: '예', n: '아니오', m: '애매' }
/** 묻는 글이면 물음만, 아니면 null. "먹는 건가요?", "!질문 먹는 건가요" */
export function ask(text) {
  const t = norm(text)
  const m = /^!\s*질문\s+(.+)$/.exec(t)
  const q = (m ? m[1] : /[?？]\s*$/.test(t) ? t : '').replace(/[?？!~.\s]+$/, '')
  return [...q].length > 1 && q.length <= 40 ? q + '?' : null
}
/** 정답을 말했는지. "고양이", "정답 고양이", "고양이?" */
export const right = (text, ans) => !!plain(ans) && plain(norm(text).replace(/^!?\s*정답\s*/, '')) === plain(ans)

const TRY = ['살아 있나요?', '먹을 수 있나요?', '집에 있나요?', '손에 들어가나요?', '비싼가요?', '물에 뜨나요?', '소리가 나나요?', '혼자 움직이나요?', '겨울에 쓰나요?', '전기가 필요한가요?', '동그란가요?', '방송에 나온 적 있나요?']
const fresh = { cur: null, wait: [], log: [], phase: 'ready', who: '', rang: false }

export default {
  id: 'twenty',
  save: ['topic', 'max'],
  // wait 채팅이 보낸 물음 (한 사람 하나) / cur 지금 답할 물음 / log 답한 것
  init: () => ({ topic: '', ans: '', max: 20, ...fresh }),
  demo: () => ({
    ...fresh, topic: '물건', ans: '우산', max: 20, phase: 'open', cur: { id: 'q9', who: '겨울딸기', q: '접을 수 있나요?' },
    log: [['살아 있나요?', 'n'], ['집에 있나요?', 'y'], ['먹을 수 있나요?', 'n'], ['손에 들어가나요?', 'm'], ['전기가 필요한가요?', 'n'], ['여름에 쓰나요?', 'y'], ['천으로 만드나요?', 'y']].map(([q, a], i) => ({ id: 'l' + i, who: '구름감자', q, a })),
  }),
  view: s => ({ topic: s.topic, max: s.max, phase: s.phase, cur: s.cur, log: s.log, n: s.wait.length, who: s.who, ans: s.phase === 'done' ? s.ans : null }),
  demoPress: [2600, 3600], demoMs: 7000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    if (right(m.text, s.ans)) return { ...s, phase: 'done', who: m.name, cur: null }
    const q = ask(m.text)
    if (!q || s.wait.length >= 500) return s
    return { ...s, wait: [...s.wait.filter(x => x.id !== m.id), { id: m.id, who: m.name, q }] }
  },
  say: (s, rnd) => (rnd() < .5 ? TRY[Math.floor(rnd() * TRY.length)] : null),
  rate: 3,
  tick(s, now, room, act) { if (s.phase !== 'done' || s.rang) return s; if (s.who) act.sfx.hit(); return { ...s, rang: true } },

  acts: ({ get, set, sfx }) => ({
    start: () => { set({ ...fresh, phase: 'open' }); sfx.pop() },
    /** 물음 하나를 화면에. x 가 없으면 아무거나 */
    pick(x) {
      const s = get()
      const cur = x ?? sample(s.wait, 1)[0]
      if (cur) { set({ cur, wait: s.wait.filter(y => y !== cur) }); sfx.pop() }
    },
    answer(a) {
      const s = get()
      if (!s.cur) return
      const log = [...s.log, { ...s.cur, id: 'l' + s.log.length, a }]
      set({ log, cur: null, ...(log.length >= s.max ? { phase: 'done', who: '', rang: true } : {}) })
      sfx.count()
    },
    skip: () => set({ cur: null }),
    close: () => { set({ phase: 'done', who: '', cur: null, rang: true }); sfx.end() },
    again: () => set({ ...fresh, ans: '' }),
  }),
  bar(s, a) {
    const opts = [{ label: '물음 수', v: s.max, step: { min: 5, max: 50, by: 5 }, on: max => a.set({ max }) }]
    if (s.phase === 'ready') return { main: { label: '시작', on: a.start, off: !s.ans.trim() }, opts }
    if (s.phase === 'done') return { main: { label: '새 문제', on: a.again }, opts }
    if (s.cur) return { left: [{ icon: 'skip', tip: '넘기기', on: a.skip }], main: [{ label: '예', on: () => a.answer('y') }, { label: '아니오', on: () => a.answer('n') }], right: [{ word: '애매', tip: '애매하다고 답하기', on: () => a.answer('m') }], opts }
    return { left: [{ icon: 'flag', tip: '정답 공개', on: a.close }], main: { label: '물음 뽑기', on: () => a.pick(), off: !s.wait.length }, opts }
  },
  line: v => (v.phase === 'done' ? [{ t: v.who || '정답', v: v.ans, on: true }] : [{ t: v.topic || '스무고개', v: `${v.log.length} / ${v.max}` }, v.cur ? { v: v.cur.q, on: true } : v.log.length > 0 && { t: v.log.at(-1).q, v: SAY[v.log.at(-1).a] }]),

  Stage({ v, act, s }) {
    const S = useStage()
    const title = html`<${Field} v=${v} act=${act} k=topic hint="무엇에 관한 것" max=${20} cls="cut" />`
    if (v.phase === 'done') return html`<${Win} title=${title} t=${v.who || v.ans} sub=${v.who ? `${v.ans}, 물음 ${v.log.length}개` : null} />`
    if (v.phase === 'ready') return html`<${Frame} title=${title} side=${v.max + '고개'}><div class="call"><p>정답</p>${act && html`<${Secret} value=${s.ans} on=${ans => act.set({ ans })} max=${20} style=${`font-size:${u(fit(s.ans || '정답', S.bw * .8, S.bh * .5))};letter-spacing:-.045em`} />`}</div><//>`
    const list = [...v.log].reverse()
    const left = v.max - v.log.length
    const now = (w, h) => (v.cur
      ? html`<div class="t-twenty"><${Text} value=${v.cur.q} w=${w} h=${h - (S.mini ? 60 : 110)} max=${S.h * .2} min=${S.mini ? 38 : 60} /><p class="cut">${v.cur.who}</p></div>`
      : html`<div class="t-twenty idle"><b style=${`font-size:${u(Math.min(h * .8, w * .7))}`}>${left}</b><p>${v.n ? `기다리는 물음 ${v.n}개` : '물음표를 붙여 채팅에'}</p></div>`)
    return html`<${Frame} area title=${title} side=${v.cur ? left + '개 남음' : null} left=${v.cur && v.n > 0 ? `기다리는 물음 ${v.n}개` : null}>
      <${Split} flip=${!!v.cur} at=${.52} a=${now} b=${list.length > 0 && ((w, h) => html`<${Rows} rows=${list.map(x => ({ id: x.id, t: x.q, r: SAY[x.a], dim: x.a !== 'y' }))} w=${w} h=${h} max=${S.mini ? 46 : 72} />`)} /><//>`
  },
  css: px(`
.t-twenty { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; }
.t-twenty > p:last-child { font-size: 56u; color: var(--fg2); line-height: 1.2; padding-bottom: 20u; }
.t-twenty b { font-weight: 600; line-height: .84; letter-spacing: -.045em; margin-left: -.03em; }
.t-twenty.idle { justify-content: center; gap: 48u; }
.mini .t-twenty > p:last-child { font-size: 40u; }
.mini .t-twenty.idle { gap: 24u; }
`),
}
