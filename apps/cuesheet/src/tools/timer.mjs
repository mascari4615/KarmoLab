// 타이머. 숫자를 눌러 바로 고침
import { html, Frame, Field, Huge, useNow, clock } from '../kit/ui.mjs'

const leftOf = (v, now) => (v.phase === 'run' ? v.endsAt - now : v.phase === 'done' ? 0 : v.left ?? v.secs * 1000)

export default {
  id: 'timer',
  init: () => ({ title: '', secs: 300, left: null, endsAt: 0, phase: 'idle', up: false, from: 0 }),
  demo: () => ({ title: '곧 시작', secs: 900, left: null, endsAt: Date.now() + 767e3, phase: 'run', up: false, from: 0 }),
  tick: (s, now) => (s.phase === 'run' && !s.up && now >= s.endsAt ? { ...s, phase: 'done' } : s),
  acts: ({ get, set, sfx }) => ({
    secs: secs => set({ secs: Math.min(secs, 359999), left: null, phase: 'idle' }),
    start() {
      const s = get()
      const now = Date.now()
      if (s.up) return set({ phase: 'run', from: now - (s.left ?? 0) })
      const left = s.phase === 'pause' ? s.left : s.secs * 1000
      if (left > 0) set({ phase: 'run', endsAt: now + left })
    },
    pause() { const s = get(); set({ phase: 'pause', left: s.up ? Date.now() - s.from : s.endsAt - Date.now() }) },
    reset: () => set({ phase: 'idle', left: null, endsAt: 0 }),
    plus(n) { const s = get(); const left = s.phase === 'run' ? s.endsAt - Date.now() : s.left; this.add(Math.max(1 - Math.floor(left / 1000), n)) },
    add(n) { const s = get(); set(s.phase === 'run' ? { endsAt: s.endsAt + n * 1000, secs: s.secs + n } : { secs: s.secs + n, left: s.left == null ? null : s.left + n * 1000 }) },
  }),
  bar(s, a) {
    const opts = [{ label: '방향', v: s.up, seg: [[false, '줄어듦'], [true, '늘어남']], on: up => a.set({ up, phase: 'idle', left: null }) }]
    const right = s.up ? [] : [{ word: '+1분', tip: '더하기', on: () => a.add(60) }, { word: '+5분', tip: '더하기', on: () => a.add(300) }]
    const left = s.phase !== 'idle' ? [{ icon: 'reset', tip: '처음으로', on: a.reset }] : []
    return { main: s.phase === 'run' ? { label: '멈춤', on: a.pause } : { label: s.phase === 'pause' ? '이어서' : s.phase === 'done' ? '다시' : '시작', on: s.phase === 'done' ? () => { a.reset(); a.start() } : a.start, off: !s.up && !s.secs }, left, right, opts }
  },
  line(v) { const now = Date.now(); const ms = v.up ? (v.phase === 'run' ? now - v.from - 999 : v.left ?? 0) : Math.max(0, leftOf(v, now)); return [{ t: v.title.trim(), v: clock(ms), p: v.up || !v.secs ? null : Math.min(1, ms / (v.secs * 1000)), on: v.phase === 'done' || (!v.up && v.phase === 'run' && ms < 10e3) || undefined }] },
  Stage({ v, act }) {
    const now = useNow(v.phase === 'run', 100)
    const ms = v.up ? (v.phase === 'run' ? now - v.from : v.left ?? 0) : Math.max(0, leftOf(v, now))
    const p = v.up ? 0 : v.secs ? ms / (v.secs * 1000) : 0
    const hot = v.phase === 'done'
    return html`<${Frame} flip=${hot} title=${html`<${Field} v=${v} act=${act} k=title hint="제목" max=${40} cls="cut" />`}>
      <${Huge} t=${clock(v.up ? ms - 999 : ms)} cls=${hot ? 'pin' : v.phase === 'pause' ? 'd2' : ''} secs=${v.secs} on=${v.phase === 'idle' && !v.up && act?.secs} foot=${!v.up && html`<i class="ln on now" style=${`--p:${Math.min(1, p)}`} />`} />
    <//>`
  },
}
