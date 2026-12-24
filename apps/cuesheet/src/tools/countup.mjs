// 이어 세기. 채팅이 1부터 하나씩 이어 침. 건너뛴 숫자가 나오면 처음부터
import { html, Frame, Field, useStage, u, fit, px } from '../kit/ui.mjs'
import { norm } from '../lib/tally.mjs'

export default {
  id: 'countup',
  digits: true,
  save: ['title', 'goal'],
  // n 지금까지 센 수, best 가장 멀리 간 수, uid 마지막에 친 사람 (이어서 두 번은 못 침), broke 끊은 사람 { who, at }
  init: () => ({ title: '', goal: 100, phase: 'idle', n: 0, best: 0, uid: '', who: '', broke: null }),
  demo: () => ({ title: '', goal: 100, phase: 'run', n: 37, best: 52, uid: 'x', who: '구름감자', broke: { who: '노을젤리', at: 52 } }),
  view: ({ uid, ...v }) => v,
  open: s => s.phase === 'run',
  chat(s, m, room, r) {
    if (s.phase !== 'run' || !/^\d{1,6}$/.test(norm(m.text))) return s
    const k = +norm(m.text)
    // 같은 숫자를 늦게 친 것은 봐줌
    if (k <= s.n || (m.id === s.uid && k === s.n + 1)) return s
    if (k > s.n + 1) return s.n ? { ...s, n: 0, uid: '', who: '', broke: { who: m.name, at: s.n } } : s
    return { ...s, n: k, best: Math.max(s.best, k), uid: m.id, who: m.name, phase: s.goal && k >= s.goal ? 'done' : 'run' }
  },
  say: (s, rnd) => (rnd() < .012 ? String(s.n + 2 + Math.floor(rnd() * 3)) : rnd() < .7 ? String(s.n + 1) : null),
  rate: 2.4,
  acts: ({ set }) => ({
    start: () => set({ phase: 'run', n: 0, uid: '', who: '', broke: null }),
    stop: () => set({ phase: 'idle', n: 0, uid: '', who: '', broke: null }),
    clear: () => set({ best: 0 }),
  }),
  bar: (s, a) => ({
    main: s.phase === 'run' ? { label: '그만', on: a.stop } : { label: s.phase === 'done' ? '다시' : '시작', on: a.start },
    opts: [{ label: '어디까지 (0은 끝없이)', v: s.goal, step: { min: 0, max: 100000, by: s.goal >= 100 ? 50 : 10 }, on: goal => a.set({ goal }) }, { btn: '최고 기록 지우기', icon: 'trash', on: a.clear, off: !s.best }],
  }),
  line: v => [{ t: v.title.trim() || '이어 세기', v: v.n || '1부터', p: v.goal ? v.n / v.goal : 0, on: v.phase === 'done' }, v.best > 0 && { t: '최고', v: v.best }],
  Stage({ v, act }) {
    const S = useStage()
    const t = v.phase === 'run' || v.phase === 'done' ? String(v.n) : '1'
    const size = fit(t.replace(/\d/g, '0'), S.bw, (S.ah - (S.mini ? 60 : 110)) / .84)
    const low = v.phase === 'idle' ? '하나씩 이어서 숫자를 침' : v.n ? v.who : v.broke ? `${v.broke.who} ${v.broke.at}에서 끊음` : '1부터'
    return html`<${Frame} area flip=${v.phase === 'done'} cls="t-countup" title=${html`<${Field} v=${v} act=${act} k=title hint=${v.goal ? `${v.goal}까지 이어 세기` : '이어 세기'} max=${30} cls="cut" />${!act && !v.title && html`<span class="cut">${v.goal ? `${v.goal}까지 이어 세기` : '이어 세기'}</span>`}`} side=${v.best > 0 && `최고 ${v.best}`}>
      <div class="n"><p class="v pin" key=${t} style=${`font-size:${u(size)}`}>${t}</p><p class="w cut">${low}</p></div><//>`
  },
  css: px(`
.t-countup .n { position: absolute; left: 0; right: 0; bottom: 0; }
.t-countup p { margin: 0; }
.t-countup .v { line-height: .84; letter-spacing: -.045em; margin-left: -.03em; }
.t-countup .w { font-size: 72u; line-height: 1.2; margin-top: 24u; color: var(--fg2); letter-spacing: -.03em; }
.mini .t-countup .w { font-size: 44u; margin-top: 8u; }
`),
}
