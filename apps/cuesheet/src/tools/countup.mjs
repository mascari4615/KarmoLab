// 숫자 이어 세기. 채팅이 1부터 하나씩 이어 침. 건너뛴 숫자가 나오면 처음부터
import { html, Frame, Field, Call, useStage, u, fit, px } from '../kit/ui.mjs'
import { norm } from '../lib/tally.mjs'

const comma = n => n.toLocaleString('ko-KR')
const name = v => (v.goal ? `${comma(v.goal)}까지 이어 세기` : '숫자 이어 세기')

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
    const t = norm(m.text).replace(/,/g, '')
    if (s.phase !== 'run' || !/^\d{1,6}$/.test(t)) return s
    const k = +t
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
    opts: [{ label: '어디까지', v: s.goal, step: { min: 0, max: 100000, by: s.goal >= 100 ? 50 : 10, none: '끝없이' }, on: goal => a.set({ goal }) }, { btn: '최고 기록 지우기', icon: 'trash', on: a.clear, off: !s.best }],
  }),
  line: v => [{ t: v.phase === 'run' ? `채팅에 ${comma(v.n + 1)}` : v.title.trim() || name(v), v: v.phase === 'idle' ? '1부터' : comma(v.n), p: v.goal ? v.n / v.goal : 0, on: v.phase === 'done' }, v.best > 0 && { t: '최고', v: comma(v.best) }],
  Stage({ v, act }) {
    const S = useStage()
    const title = html`<${Field} v=${v} act=${act} k=title def=${name(v)} max=${30} cls="cut" />`
    const best = v.best > 0 && !(S.mini && v.phase === 'run') && `최고 ${comma(v.best)}`
    if (v.phase === 'idle' || (!v.n && !v.broke)) return html`<${Frame} cls="t-countup" title=${title} side=${best}><${Call} v=${{ word: '1' }} pre=${v.phase === 'run' ? '채팅에' : '시작하면 채팅에'} /><//>`
    const t = comma(v.n)
    // 쉼표 꼬리가 이름에 닿지 않게
    const tail = v.n > 999 ? .15 : 0
    const size = fit(t.replace(/\d/g, '0'), S.bw, (S.ah - (S.mini ? 60 : 110)) / (.84 + tail))
    const low = v.phase === 'done' ? `마지막 ${v.who}` : v.n ? v.who : `${comma(v.broke.at)}에서 끊은 ${v.broke.who}`
    return html`<${Frame} area flip=${v.phase === 'done'} cls="t-countup" title=${title} say=${`채팅에 ${comma(v.n + 1)}`} side=${best}>
      <div class="n"><p class="v pin" key=${t} style=${`font-size:${u(size)};margin-bottom:${tail}em`}>${t}</p><p class="w cut">${low}</p></div><//>`
  },
  css: px(`
.t-countup .n { position: absolute; left: 0; right: 0; bottom: 0; }
.t-countup .call > :last-child { font-variant-numeric: proportional-nums; }
.t-countup .v { line-height: .84; letter-spacing: -.045em; margin-left: -.03em; font-variant-numeric: proportional-nums; }
.t-countup .w { font-size: 72u; line-height: 1.2; margin-top: 24u; color: var(--fg2); letter-spacing: -.03em; }
.mini .t-countup .w { font-size: 44u; margin-top: 8u; }
`),
}
