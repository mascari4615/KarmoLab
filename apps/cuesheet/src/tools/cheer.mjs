// 응원 채우기. 채팅이 칠 때마다 화면이 아래부터 차오르고, 다 차면 뒤집히며 하나 셈. 채팅이 많든 적든 스무 줄에서 몇백 줄까지 저절로 맞춤
import { html, Fill, Frame, Field, Num, useStage, u, fit, px } from '../kit/ui.mjs'
import { plain } from '../lib/words.mjs'

const FULL = 2200
const AIM = 25e3   // 한 번 채우는 데 걸리게 할 시간

export default {
  id: 'cheer',
  save: ['title', 'word'],
  // word 정한 말만 셈 (비면 아무 말), need 다 차는 줄 수, from 이번에 차기 시작한 때, full 다 찬 때, times 채운 횟수
  init: () => ({ title: '', word: '', phase: 'idle', n: 0, need: 20, from: 0, full: 0, times: 0 }),
  demo: () => ({ title: '', word: '화이팅', phase: 'run', n: 19, need: 40, from: Date.now() - 12e3, full: 0, times: 3 }),
  view: ({ from, ...v }) => v,
  open: s => s.phase === 'run',
  chat(s, m) {
    if (s.phase !== 'run' || s.full) return s
    const w = plain(s.word)
    if (!m.pay && (w ? !plain(m.text).includes(w) : !m.text.trim())) return s
    const n = Math.min(s.need, s.n + (m.pay ? Math.max(1, Math.ceil(s.need / 5)) : 1))
    return { ...s, n, from: s.from || m.at, ...(n >= s.need && { full: m.at, times: s.times + 1 }) }
  },
  say: (s, rnd) => (rnd() < .75 ? (s.word.trim() || 'ㅋㅋㅋㅋ') + '!'.repeat(Math.floor(rnd() * 3)) : null),
  rate: 6,
  tick(s, now, room, act) {
    if (!s.full || now < s.full + FULL) return s
    const need = Math.max(5, Math.min(5000, Math.round((s.need * AIM) / Math.max(3000, s.full - s.from))))
    return { ...s, n: 0, full: 0, from: 0, need: Math.round(Math.min(s.need * 4, Math.max(s.need / 4, need))) }
  },
  acts: ({ set }) => ({
    start: () => set(s => ({ ...s, phase: 'run', n: 0, full: 0, from: 0 })),
    stop: () => set(s => ({ ...s, phase: 'idle', n: 0, full: 0, from: 0 })),
    zero: () => set({ times: 0, n: 0, full: 0, from: 0 }),
  }),
  bar: (s, a) => ({
    main: s.phase === 'run' ? { label: '그만', on: a.stop } : { label: '시작', on: a.start },
    right: [{ icon: 'reset', tip: '횟수를 0으로', on: a.zero, off: !s.times }],
  }),
  line: v => [{ t: v.word.trim() || v.title.trim() || '응원', v: v.times + '번', p: v.n / v.need, on: true }],
  Stage({ v, act }) {
    const S = useStage()
    const word = v.word.trim() || '아무 말'
    const body = html`<${Frame} area title=${html`<${Field} v=${v} act=${act} k=title hint="응원 채우기" max=${30} cls="cut" />`} side=${v.times > 0 && html`<${Num} v=${v.times} />번 채움`}>
      <div class="w"><p>${v.phase === 'run' || v.word.trim() ? '채팅에' : '이 말을 치면 차오름'}</p><${Field} v=${v} act=${act} k=word hint="아무 말" max=${12} style=${`font-size:${u(fit(word, S.bw, S.h * .4))}`} />${!act && !v.word.trim() && html`<span style=${`font-size:${u(fit(word, S.bw, S.h * .4))}`}>${word}</span>`}</div><//>`
    return html`<div class="t-cheer"><${Fill} by="y" p=${v.phase === 'run' ? v.n / v.need : 0} on=${v.phase === 'run'}>${body}<//></div>`
  },
  css: px(`
.t-cheer, .t-cheer > .fl { position: absolute; inset: 0; }
.t-cheer .f0 { isolation: isolate; }
.t-cheer .w { position: absolute; left: 0; right: 0; bottom: 0; }
.t-cheer .w p { margin: 0; font-size: 72u; color: var(--fg2); letter-spacing: -.03em; }
.mini .t-cheer .w p { font-size: 40u; }
.tall .t-cheer .w p { font-size: 56u; }
.t-cheer .w .ed, .t-cheer .w span { letter-spacing: -.045em; line-height: 1.12; }
`),
}
