// 스무고개. 채팅이 묻고 스트리머는 예, 아니요로만 답함
import { html, Frame, Field, Secret, Split, Text, Rows, Num, Win, u, fit, useStage, px } from '../kit/ui.mjs'
import { norm } from '../lib/tally.mjs'
import { plain } from '../lib/words.mjs'
import { sample } from '../lib/rand.mjs'

const SAY = { y: '예', n: '아니요', m: '애매' }
// 물음표 없이도 묻는 글로 보는 끝말. "그러니까", "안녕하세요" 는 아님
const ASK = /(나요|가요|까요|나여|가여|[인는은한던건]가|[^니]까|[습입합]니까|[있없하되쓰맞크작]([나니냐]|음)|거임|거야)$/
/** 묻는 글이면 질문만, 아니면 null. "먹는 건가요?", "먹을 수 있나", "!질문 먹는 것" */
export function ask(text) {
  const t = norm(text)
  const m = /^!\s*질문\s+(.+)$/.exec(t)
  const q = (m ? m[1] : /[?？]\s*$/.test(t) || ASK.test(t.replace(/[\s.~!ㄱ-ㅎㅏ-ㅣ]+$/, '')) ? t : '').replace(/[?？!~.\sㄱ-ㅎㅏ-ㅣ]+$/, '')
  return [...q].length > 1 && q.length <= 40 ? q + '?' : null
}
/** 정답을 말했는지. "고양이", "정답 고양이", "고양이?" */
export const right = (text, ans) => !!plain(ans) && plain(norm(text).replace(/^!?\s*정답\s*/, '')) === plain(ans)

const TRY = ['살아 있나요?', '먹을 수 있나요?', '집에 있나요?', '손에 들어가나요?', '비싼가요?', '물에 뜨나요?', '소리가 나나요?', '혼자 움직이나요?', '겨울에 쓰나요?', '전기가 필요한가요?', '동그란가요?', '방송에 나온 적 있나요?']
// 정답을 안 적고 시작할 때
const EG = ['우산', '냉장고', '칫솔', '자전거', '피아노', '선풍기', '풍선', '거울', '베개', '안경', '열쇠', '비누', '양말', '가위', '주전자', '사다리', '지우개', '달력']
const fresh = { cur: null, wait: [], log: [], phase: 'ready', who: '', rang: false }

export default {
  id: 'twenty',
  save: ['topic', 'max'],
  // wait 채팅이 보낸 질문 (한 사람 하나) / cur 지금 답할 질문 / log 답한 것. 질문을 다 쓰면 정답만 받음
  init: () => ({ topic: '', ans: sample(EG, 1)[0], max: 20, ...fresh }),
  demo: () => ({
    ...fresh, topic: '물건', ans: '우산', max: 20, phase: 'open', cur: { id: 'q9', who: '겨울딸기', q: '접을 수 있나요?' },
    log: [['살아 있나요?', 'n'], ['집에 있나요?', 'y'], ['먹을 수 있나요?', 'n'], ['손에 들어가나요?', 'm'], ['전기가 필요한가요?', 'n'], ['여름에 쓰나요?', 'y'], ['천으로 만드나요?', 'y']].map(([q, a], i) => ({ id: 'l' + i, who: '구름감자', q, a })),
  }),
  view: s => ({ topic: s.topic, max: s.max, phase: s.phase, cur: s.cur, log: s.log, n: s.wait.length, who: s.who, ans: s.phase === 'done' ? s.ans : null }),
  demoPress: [2600, 3600], demoMs: 7000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    if (right(m.text, s.ans)) return { ...s, phase: 'done', who: m.name?.trim() || '익명', cur: null }
    const q = ask(m.text)
    if (!q || s.wait.length >= 500 || s.log.length >= s.max) return s
    return { ...s, wait: [...s.wait.filter(x => x.id !== m.id), { id: m.id, who: m.name?.trim() || '익명', q }] }
  },
  say: (s, rnd) => (rnd() < .5 && s.log.length < s.max ? TRY[Math.floor(rnd() * TRY.length)] : null),
  rate: 3,
  tick(s, now, room, act) { if (s.phase !== 'done' || s.rang) return s; if (s.who) act.sfx.hit(); return { ...s, rang: true } },

  acts: ({ get, set, sfx }) => ({
    start: () => { set({ ...fresh, ans: get().ans.trim() || sample(EG, 1)[0], phase: 'open' }); sfx.pop() },
    /** 질문 하나를 화면에. x 가 없으면 아무거나 */
    pick(x) {
      const s = get()
      const cur = x ?? sample(s.wait, 1)[0]
      if (cur) { set({ cur, wait: s.wait.filter(y => y !== cur) }); sfx.pop() }
    },
    answer(a) {
      const s = get()
      if (!s.cur) return
      const log = [...s.log, { ...s.cur, id: 'l' + s.log.length, a }]
      set({ log, cur: null, ...(log.length >= s.max ? { wait: [] } : {}) })
      sfx.count()
    },
    skip: () => set({ cur: null }),
    close: () => { set({ phase: 'done', who: '', cur: null, rang: true }); sfx.end() },
    again: () => set({ ...fresh, ans: sample(EG.filter(x => x !== get().ans), 1)[0] }),
  }),
  bar(s, a) {
    const opts = [{ label: '질문 수', v: s.max, step: { min: 5, max: 50, by: 5 }, on: max => a.set({ max }) }]
    if (s.phase === 'ready') return { main: { label: '시작', on: a.start }, opts }
    if (s.phase === 'done') return { main: { label: '새 문제', on: a.again }, opts }
    if (s.cur) return { left: [{ icon: 'skip', tip: '넘기기', on: a.skip }], main: [{ label: '예', on: () => a.answer('y') }, { label: '아니요', on: () => a.answer('n') }, { label: '애매', on: () => a.answer('m') }], opts }
    if (s.log.length >= s.max) return { main: { label: '정답 공개', on: a.close }, opts }
    return { left: [{ icon: 'flag', tip: '그만', on: a.close }], main: { label: '질문 뽑기', on: () => a.pick(), off: !s.wait.length }, opts }
  },
  line: v => (v.phase === 'done' ? [{ t: v.who || '정답', v: v.ans, on: true }] : [{ t: v.topic.trim() || '스무고개', v: `${v.log.length} / ${v.max}` }, v.cur ? { v: v.cur.q, on: true } : v.log.length > 0 && { t: v.log.at(-1).q, v: SAY[v.log.at(-1).a] }]),

  Stage({ v, act, s }) {
    const S = useStage()
    const title = html`<${Field} v=${v} act=${act} k=topic def="스무고개" max=${12} cls="cut" />`
    if (v.phase === 'done') return html`<${Win} title=${title} t=${v.who || v.ans} sub=${v.who ? `${v.ans}, 질문 ${v.log.length}개` : null} />`
    if (v.phase === 'ready') return html`<${Frame} cls="t-tw" title=${title}><div class="call">${act ? html`<p>정답</p><${Secret} value=${s.ans} on=${ans => act.set({ ans })} hint="우산" max=${20} style=${`font-size:${u(fit(s.ans || '우산', S.bw * .8, S.bh * .5))};letter-spacing:-.045em`} />`
      : html`<p>질문</p><b style=${`font-size:${u(S.bh * .5)}`}>${v.max}개</b>`}</div><//>`
    const list = [...v.log].reverse()
    const left = v.max - v.log.length
    const now = (w, h) => (v.cur
      ? html`<div class="t-twenty"><${Text} value=${v.cur.q} w=${w} h=${h - (S.mini ? 84 : 110)} max=${S.h * .2} min=${S.mini ? 38 : 60} /><p class="cut" style=${`font-size:${u(fit(v.cur.who, w, S.mini ? 40 : 56, S.mini ? 34 : 48, 600, -.02))}`}>${v.cur.who}</p></div>`
      : left ? html`<div class="t-twenty idle"><b style=${`font-size:${u(fit(String(Math.max(10, v.n)), w, h * .7))}`}><${Num} v=${v.n} /></b><p>기다리는 질문</p></div>`
      : html`<div class="t-twenty idle"><b style=${`font-size:${u(fit('정답은?', w, h * .7))}`}>정답은?</b></div>`)
    return html`<${Frame} area cls="t-tw" title=${title} say=${left ? '채팅에 질문' : '채팅에 정답'} side=${left > 0 && left + '개 남음'} left=${act && html`<${Secret} value=${s.ans} />`} right=${v.cur && v.n > 0 && `기다리는 질문 ${v.n}개`}>
      <${Split} flip=${!!v.cur} at=${.52} a=${now} b=${list.length > 0 && ((w, h) => html`<${Rows} rows=${list.map(x => ({ id: x.id, t: x.q, r: SAY[x.a], dim: x.a !== 'y' }))} w=${w} h=${h} max=${S.mini ? 46 : 72} />`)} /><//>`
  },
  css: px(`
.t-tw { grid-template-columns: minmax(0, 1fr); }
.t-tw .fr-h span.cut { display: block; }
.t-tw .call b { display: block; font-variant-numeric: proportional-nums; font-weight: 600; line-height: 1; letter-spacing: -.045em; margin-left: -.03em; }
.t-tw .call .sec button { font-size: .4em; }
.t-tw .fr-f .sec button { font-size: 1em; }
.t-twenty { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; }
.t-twenty > p:last-child { font-size: 56u; color: var(--fg2); line-height: 1.2; padding-bottom: 20u; }
.t-twenty b { font-variant-numeric: proportional-nums; white-space: nowrap; font-weight: 600; line-height: .84; letter-spacing: -.045em; margin-left: -.03em; }
.t-twenty.idle { justify-content: center; gap: 48u; }
.mini .t-twenty > p:last-child { font-size: 40u; }
.mini .t-twenty.idle { gap: 24u; }
`),
}
