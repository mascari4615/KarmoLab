// 마지막 채팅. 채팅이 칠 때마다 시간이 처음으로 돌아가고, 시간이 다 됐을 때 마지막으로 친 사람이 이김. 한 줄마다 시간이 조금씩 짧아짐
import { html, Frame, Field, Fill, Win, useStage, useNow, u, fit, fitPara, px } from '../kit/ui.mjs'
import { plain } from '../lib/words.mjs'

const NAME = '마지막 채팅'
const ANY = '아무 말'
/** n 줄 뒤에 주는 시간. 사람이 많아도 적어도 언젠가 끝남 */
export const span = (secs, n) => Math.max(700, secs * 1000 * .965 ** n)

export default {
  id: 'last',
  save: ['title', 'word', 'secs'],
  // word 정한 말만 받기 (비면 아무 말), n 지금까지 친 줄
  init: () => ({ title: '', word: '', secs: 10, phase: 'idle', uid: '', who: '', text: '', n: 0, endsAt: 0 }),
  demo: () => ({ title: '', word: '', secs: 10, phase: 'run', uid: 'x', who: '새벽고래', text: '아직 안 끝났음', n: 14, endsAt: Date.now() + 4600 }),
  view: ({ uid, ...v }) => v,
  open: s => s.phase === 'run',
  chat(s, m) {
    if (s.phase !== 'run' || m.id === s.uid || !m.text.trim() || (s.word.trim() && !plain(m.text).includes(plain(s.word)))) return s
    return { ...s, uid: m.id, who: m.name, text: m.text.slice(0, 40), n: s.n + 1, endsAt: m.at + span(s.secs, s.n + 1) }
  },
  say: s => s.word.trim() || null,
  rate: .8,
  // 방송이 늦게 닿는 만큼을 더 기다리지 않음. 시간이 1초 아래로 짧아져야 끝나는 놀이라 덤을 주면 안 끝남
  tick(s, now, room, act) { if (s.phase !== 'run' || !s.endsAt || now < s.endsAt) return s; act.sfx.hit(); return { ...s, phase: 'done' } },
  acts: ({ set }) => ({
    start: () => set({ phase: 'run', uid: '', who: '', text: '', n: 0, endsAt: 0 }),
    reset: () => set({ phase: 'idle', uid: '', who: '', text: '', n: 0, endsAt: 0 }),
  }),
  bar: (s, a) => ({
    left: s.phase === 'done' ? [{ icon: 'reset', tip: '처음으로', on: a.reset }] : [],
    main: s.phase === 'run' ? { label: '그만', on: a.reset } : { label: s.phase === 'done' ? '다시' : '시작', on: a.start },
    opts: [{ label: '제한 시간', v: s.secs, step: { min: 3, max: 120, unit: '초' }, on: secs => a.set({ secs }) }],
  }),
  line: v => [{ t: v.phase === 'done' ? '마지막' : v.phase === 'run' ? '채팅에 ' + (v.word.trim() || ANY) : v.title.trim() || NAME, v: v.who || v.secs + '초', p: v.phase === 'run' && v.endsAt ? Math.max(0, (v.endsAt - Date.now()) / span(v.secs, v.n)) : v.phase === 'done' ? 1 : 0, on: !!v.who }],
  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.phase === 'run' && v.endsAt > 0, 60)
    const title = html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${30} cls="cut" />`
    // 채팅은 마흔 글자까지. 잘리지 않게 두 줄까지 (세로 화면은 세 줄) 쓰고 그래도 길면 글자를 줄임
    const text = max => html`<span class="tx" style=${`font-size:${u(fitPara(v.text, S.bw, max * (S.tall ? 3.7 : 2.5), { max, min: S.mini ? 34 : 48, tight: -.03 }))};max-width:${u(S.bw)}`}>${v.text}</span>`
    if (v.phase === 'done') return html`<${Win} title=${html`<span class="cut">${v.title.trim() || NAME}</span>`} t=${v.who} sub=${text(S.mini ? 60 : 104)} side=${`채팅 ${v.n}개`} cls="t-last" />`
    if (!v.who) return html`<${Frame} cls="t-last" title=${title}><div class="call"><p>${v.phase === 'run' ? '채팅에' : '시작하면 채팅에'}</p><${Field} v=${v} act=${act} k=word cls="k" def=${ANY} max=${12} style=${`font-size:${u(fit(v.word || ANY, S.bw, S.bh * .62))};letter-spacing:-.045em;line-height:1.1`} /></div><//>`
    const left = Math.max(0, v.endsAt - now)
    return html`<div class="t-last all"><${Fill} p=${left / span(v.secs, v.n)} on><${Frame} area title=${html`<span class="cut">${v.title.trim() || NAME}</span>`} say=${'채팅에 ' + (v.word.trim() || ANY)} side=${(left / 1000).toFixed(1)}>
      <div class="n"><p class="big" key=${v.n} style=${`font-size:${u(fit(v.who, S.bw, S.h * .36))}`}>${v.who}</p><p class="s">${text(S.mini ? 52 : 84)}</p></div><//><//></div>`
  },
  css: px(`
.t-last.all { position: absolute; inset: 0; }
.t-last.all > .fl { position: absolute; inset: 0; }
.t-last .f1 { transition: none; }
.t-last .f0 { isolation: isolate; }
.t-last .n { position: absolute; left: 0; right: 0; bottom: 0; }
.t-last .n p { margin: 0; }
.t-last .n .s { margin-top: 24u; }
.mini .t-last .n .s { margin-top: 10u; }
.t-last .tx { display: block; line-height: 1.2; letter-spacing: -.03em; word-break: keep-all; overflow-wrap: anywhere; }
`),
}
