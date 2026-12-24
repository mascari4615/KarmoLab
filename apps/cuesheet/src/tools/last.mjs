// 마지막 한마디. 채팅이 칠 때마다 시간이 처음으로 돌아가고, 시간이 다 됐을 때 마지막으로 친 사람이 이김. 한 줄마다 시간이 조금씩 짧아짐
import { html, Frame, Field, Fill, Win, useStage, useNow, u, fit, px } from '../kit/ui.mjs'
import { plain } from '../lib/words.mjs'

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
  tick(s, now, room, act) { if (s.phase !== 'run' || !s.endsAt || now < s.endsAt) return s; act.sfx.win?.(); return { ...s, phase: 'done' } },
  acts: ({ set }) => ({
    start: () => set({ phase: 'run', uid: '', who: '', text: '', n: 0, endsAt: 0 }),
    reset: () => set({ phase: 'idle', uid: '', who: '', text: '', n: 0, endsAt: 0 }),
  }),
  bar: (s, a) => ({
    main: s.phase === 'run' ? { label: '그만', on: a.reset } : { label: s.phase === 'done' ? '다시' : '시작', on: a.start },
    opts: [{ label: '처음 시간', v: s.secs, step: { min: 3, max: 120, unit: '초' }, on: secs => a.set({ secs }) }],
  }),
  line: v => [{ t: v.phase === 'done' ? '마지막' : v.text || '마지막 한마디', v: v.who || v.secs + '초', p: v.phase === 'run' && v.endsAt ? Math.max(0, (v.endsAt - Date.now()) / span(v.secs, v.n)) : v.phase === 'done' ? 1 : 0, on: !!v.who }],
  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.phase === 'run' && v.endsAt > 0, 60)
    const title = html`<${Field} v=${v} act=${act} k=title hint="마지막 한마디" max=${30} cls="cut" />`
    if (v.phase === 'done') return html`<${Win} title=${html`<span class="cut">${v.title || '마지막 한마디'}</span>`} t=${v.who} sub=${v.text} side=${v.n + '줄 만에'} />`
    if (!v.who) return html`<${Frame} area cls="t-last" title=${title}><div class="w"><p>${v.word.trim() || act ? '이 말을 마지막으로 친 사람이 이김' : '마지막으로 친 사람이 이김'}</p><${Field} v=${v} act=${act} k=word hint="아무 말" max=${12} style=${`font-size:${u(fit(v.word || '아무 말', S.bw, S.h * .34))}`} /></div><//>`
    const left = Math.max(0, v.endsAt - now)
    return html`<div class="t-last all"><${Fill} p=${left / span(v.secs, v.n)} on><${Frame} area title=${html`<span class="cut">${v.title || '마지막 한마디'}</span>`} side=${(left / 1000).toFixed(1)}>
      <div class="n"><p class="big" key=${v.n} style=${`font-size:${u(fit(v.who, S.bw, S.h * .36))}`}>${v.who}</p><p class="s cut">${v.text}</p></div><//><//></div>`
  },
  css: px(`
.t-last.all { position: absolute; inset: 0; }
.t-last.all > .fl { position: absolute; inset: 0; }
.t-last .f1 { transition: none; }
.t-last .f0 { isolation: isolate; }
.t-last .n, .t-last .w { position: absolute; left: 0; right: 0; bottom: 0; }
.t-last p { margin: 0; }
.t-last .n .s { font-size: 84u; letter-spacing: -.03em; margin-top: 24u; }
.mini .t-last .n .s { font-size: 52u; margin-top: 10u; }
.t-last .w p { font-size: 72u; color: var(--fg2); letter-spacing: -.03em; }
.mini .t-last .w p { font-size: 40u; }
.tall .t-last .w p { font-size: 56u; }
.t-last .w .ed, .t-last .w span { letter-spacing: -.045em; line-height: 1.1; }
`),
}
