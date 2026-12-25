// 같이보기. 영상은 내보내지 않고 재생 시각만 맞춤
import { html, Frame, Field, u, fit, useStage, useNow, clock, px } from '../kit/ui.mjs'
import { BigTime, bigCss } from '../kit/big-time.mjs'

const NAME = '같이보기'
const at = (s, now) => (s.phase === 'run' ? s.at + now - s.from : s.at)

export default {
  id: 'together',
  // at 멈춘 자리 (ms), from 그 자리에서 다시 튼 때, goAt 셋을 세고 틀 때
  init: () => ({ title: '', phase: 'idle', at: 0, from: 0, goAt: 0, count: true }),
  demo: () => ({ title: '토요 영화', phase: 'run', at: 0, from: Date.now() - 4995e3, goAt: 0, count: true }),
  tick(s, now, room, act) {
    if (s.phase !== 'count') return s
    if (now >= s.goAt) { act.sfx.hit(); return { ...s, phase: 'run', from: s.goAt } }
    return s
  },
  acts: ({ get, set }) => ({
    start() { const s = get(); const now = Date.now(); set(s.count ? { phase: 'count', goAt: now + 3000 } : { phase: 'run', from: now }) },
    pause: () => set(s => ({ ...s, phase: 'pause', at: at(s, Date.now()) })),
    stop: () => set(s => ({ ...s, phase: s.at ? 'pause' : 'idle' })),
    move: sec => set(s => { const t = Math.max(0, at(s, Date.now()) + sec * 1000); return { ...s, at: t, from: Date.now() } }),
    to: secs => set({ at: secs * 1000 }),
    reset: () => set({ phase: 'idle', at: 0 }),
  }),
  key(e, a) { if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); a.move((e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 5 : 1)) } },
  bar: (s, a) => ({
    main: s.phase === 'run' ? { label: '멈춤', on: a.pause } : s.phase === 'count' ? { label: '취소', on: a.stop } : { label: s.phase === 'pause' ? '이어서' : '시작', on: a.start },
    left: [{ icon: 'reset', tip: '처음으로', on: a.reset, off: s.phase === 'idle' && !s.at }, { word: '-5초', tip: '5초 뒤로', on: () => a.move(-5) }, { word: '-1초', tip: '1초 뒤로 (왼쪽 화살표)', on: () => a.move(-1) }],
    right: [{ word: '+1초', tip: '1초 앞으로 (오른쪽 화살표)', on: () => a.move(1) }, { word: '+5초', tip: '5초 앞으로', on: () => a.move(5) }],
    opts: [{ label: '셋 세고 시작', v: s.count, on: count => a.set({ count }) }],
  }),
  line(v) { const now = Date.now(); return [{ t: v.title.trim() || NAME, v: v.phase === 'count' ? Math.max(1, Math.ceil((v.goAt - now) / 1000)) : clock(at(v, now), { up: true }), on: v.phase === 'count' }] },
  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.phase === 'run' || v.phase === 'count', 100)
    const title = html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${40} cls="cut" />`
    if (v.phase === 'count') {
      const n = Math.max(1, Math.ceil((v.goAt - now) / 1000))
      return html`<${Frame} title=${title}><div class="t-together"><b key=${n} class="pin" style=${`font-size:${u(fit('0', S.bw, S.bh * .98))}`}>${n}</b></div><//>`
    }
    const secs = Math.floor(at(v, now) / 1000)
    return html`<${Frame} title=${title} side=${v.phase === 'pause' && html`<span class="d2">멈춤</span>`}>
      <${BigTime} t=${clock(secs * 1000)} cls=${v.phase === 'pause' ? 'd2' : ''} secs=${secs} on=${v.phase !== 'run' && act?.to} tall=${1.06} />
    <//>`
  },
  css: bigCss + px(`
.t-together { position: absolute; inset: 0; display: grid; place-items: center start; }
.t-together b { margin-left: -.05em; line-height: .8; letter-spacing: -.045em; font-weight: 600; }
`),
}
