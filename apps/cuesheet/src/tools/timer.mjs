// 타이머. 숫자를 눌러 바로 고침
import { html, Frame, Field, useNow, clock } from '../kit/ui.mjs'
import { BigTime, bigCss } from '../kit/big-time.mjs'

const NAME = '타이머'
const MOST = 359999
const leftOf = (v, now) => (v.phase === 'run' ? v.endsAt - now : v.phase === 'done' ? 0 : v.left ?? v.secs * 1000)
/** 보일 시간 (ms). 늘어나는 것은 지나온 시간 */
const show = (v, now) => (v.up ? (v.phase === 'run' ? now - v.from : v.left ?? 0) : Math.max(0, leftOf(v, now)))
const text = (v, ms) => clock(ms, { up: v.up })
const part = (v, ms) => Math.min(1, ms / ((v.span || v.secs || 1) * 1000))

export default {
  id: 'timer',
  // secs 정한 시간, span 띠가 꽉 찼을 때의 시간. 도중에 더한 만큼은 span 에만 들어가 처음으로 돌리면 정한 시간
  init: () => ({ title: '', secs: 300, span: 0, left: null, endsAt: 0, phase: 'idle', up: false, from: 0 }),
  demo: () => ({ title: '곧 시작', secs: 900, span: 900, left: null, endsAt: Date.now() + 767e3, phase: 'run', up: false, from: 0 }),
  tick: (s, now) => (s.phase === 'run' && !s.up && now >= s.endsAt ? { ...s, phase: 'done', left: null } : s),
  acts: ({ get, set }) => ({
    secs: secs => set({ secs: Math.min(secs, MOST), left: null, phase: 'idle' }),
    start() {
      const s = get()
      const now = Date.now()
      if (s.up) return set({ phase: 'run', from: now - (s.left ?? 0) })
      if (s.phase === 'pause') return set({ phase: 'run', endsAt: now + s.left })
      if (s.secs) set({ phase: 'run', left: null, endsAt: now + s.secs * 1000, span: s.secs })
    },
    pause() { const s = get(); set({ phase: 'pause', left: s.up ? Date.now() - s.from : s.endsAt - Date.now() }) },
    reset: () => set({ phase: 'idle', left: null, endsAt: 0, span: 0 }),
    /** 뽑힌 글이 시킨 더하기와 빼기. 많이 빼도 1초는 남김 */
    plus(n) { const s = get(); const left = s.phase === 'run' ? s.endsAt - Date.now() : s.left; this.add(Math.max(1 - Math.floor(left / 1000), n)) },
    /** 시작 전에는 정한 시간을, 도는 중에는 남은 시간을 늘림. 끝난 뒤에는 그만큼 바로 이어서 돎 */
    add(n) {
      set(s => {
        const span = Math.max(1, (s.span || s.secs) + n)
        if (s.phase === 'run') return { ...s, endsAt: s.endsAt + n * 1000, span }
        if (s.phase === 'pause') return { ...s, left: s.left + n * 1000, span }
        if (s.phase === 'done') return { ...s, phase: 'run', left: null, endsAt: Date.now() + n * 1000, span: n }
        return { ...s, secs: Math.min(s.secs + n, MOST) }
      })
    },
  }),
  bar: (s, a) => ({
    main: s.phase === 'run' ? { label: '멈춤', on: a.pause } : { label: s.phase === 'pause' ? '이어서' : s.phase === 'done' ? '다시' : '시작', on: a.start, off: !s.up && !s.secs },
    left: s.phase !== 'idle' ? [{ icon: 'reset', tip: '처음으로', on: a.reset }] : [],
    right: s.up ? [] : [{ word: '+1분', tip: '더하기', on: () => a.add(60) }, { word: '+5분', tip: '더하기', on: () => a.add(300) }],
    opts: [{ label: '방향', v: s.up, seg: [[false, '줄어듦'], [true, '늘어남']], on: up => a.set({ up, phase: 'idle', left: null }) }],
  }),
  line(v) { const ms = show(v, Date.now()); return [{ t: v.title.trim() || NAME, v: text(v, ms), p: v.up ? null : part(v, ms), on: v.phase === 'done' || (!v.up && v.phase === 'run' && ms < 10e3) || undefined }] },
  Stage({ v, act }) {
    const now = useNow(v.phase === 'run', 100)
    const ms = show(v, now)
    const hot = v.phase === 'done'
    return html`<${Frame} flip=${hot} title=${html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${40} cls="cut" />`} side=${v.phase === 'pause' && html`<span class="d2">멈춤</span>`}>
      <${BigTime} t=${text(v, ms)} cls=${hot ? 'pin' : v.phase === 'pause' ? 'd2' : ''} secs=${v.secs} on=${v.phase === 'idle' && !v.up && act?.secs} foot=${!v.up && html`<i class="ln on now" style=${`--p:${part(v, ms)}`} />`} />
    <//>`
  },
  css: bigCss,
}
