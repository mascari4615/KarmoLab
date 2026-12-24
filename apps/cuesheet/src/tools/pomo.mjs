// 뽀모도로. 집중과 휴식을 번갈아
import { html, Frame, Field, Segs, useNow, clock } from '../kit/ui.mjs'
import { BigTime, bigCss } from '../kit/big-time.mjs'

const TITLE = '뽀모도로'
const NAME = { work: '집중', rest: '휴식', long: '긴 휴식' }
const MOST = { work: 180, rest: 60, long: 90 }
const secs = (s, mode = s.mode) => s[mode] * 60
/** 다음 단계. 집중이 끝나면 한 칸이 차고, every 번마다 긴 휴식 */
export function next(s, now, go) {
  const done = s.mode === 'work' ? s.done + 1 : s.mode === 'long' ? 0 : s.done
  const mode = s.mode === 'work' ? (done >= s.every ? 'long' : 'rest') : 'work'
  return { ...s, mode, done, left: null, ...(go ? { phase: 'run', endsAt: now + secs(s, mode) * 1000 } : { phase: 'idle', endsAt: 0 }) }
}

export default {
  id: 'pomo',
  save: ['title', 'work', 'rest', 'long', 'every', 'auto'],
  init: () => ({ title: '', work: 25, rest: 5, long: 15, every: 4, auto: true, mode: 'work', done: 0, phase: 'idle', endsAt: 0, left: null }),
  demo: () => ({ title: '자격증 공부', work: 25, rest: 5, long: 15, every: 4, auto: true, mode: 'work', done: 2, phase: 'run', endsAt: Date.now() + 1092e3, left: null }),
  tick: (s, now, room, act) => { if (s.phase !== 'run' || now < s.endsAt) return s; act.sfx.end(); return next(s, now, s.auto) },
  acts: ({ get, set }) => ({
    start: () => set(s => ({ ...s, phase: 'run', endsAt: Date.now() + (s.left ?? secs(s) * 1000) })),
    pause: () => set(s => ({ ...s, phase: 'pause', left: s.endsAt - Date.now() })),
    skip: () => set(s => next(s, Date.now(), s.phase === 'run')),
    reset: () => set({ mode: 'work', done: 0, phase: 'idle', left: null }),
  }),
  bar: (s, a) => ({
    main: s.phase === 'run' ? { label: '멈춤', on: a.pause } : { label: s.phase === 'pause' ? '이어서' : '시작', on: a.start },
    left: [{ icon: 'reset', tip: '처음으로', on: a.reset, off: s.phase === 'idle' && !s.done && s.mode === 'work' }],
    right: [{ icon: 'skip', tip: '건너뛰기', on: a.skip }],
    opts: [
      { label: '집중 시간', v: s.work, step: { min: 1, max: MOST.work, by: 5, unit: '분' }, on: work => a.set({ work }) },
      { label: '휴식 시간', v: s.rest, step: { min: 1, max: MOST.rest, unit: '분' }, on: rest => a.set({ rest }) },
      { label: '긴 휴식 시간', v: s.long, step: { min: 1, max: MOST.long, by: 5, unit: '분' }, on: long => a.set({ long }) },
      { label: '몇 번 뒤 긴 휴식', v: s.every, step: { min: 1, max: 12, unit: '번' }, on: every => a.set({ every }) },
      { label: '자동으로 넘기기', v: s.auto, on: auto => a.set({ auto }) },
    ],
  }),
  line(v) { const all = secs(v) * 1000; const left = v.phase === 'run' ? Math.max(0, v.endsAt - Date.now()) : v.left ?? all; return [{ t: v.mode === 'work' ? v.title.trim() || NAME.work : NAME[v.mode], v: clock(left), p: v.mode === 'work' ? Math.max(0, 1 - left / all) : null }] },
  Stage({ v, act }) {
    const now = useNow(v.phase === 'run', 100)
    const all = secs(v) * 1000
    const left = v.phase === 'run' ? Math.max(0, v.endsAt - now) : v.left ?? all
    const work = v.mode === 'work'
    // 회색은 멈췄을 때만. 휴식 중에도 시간은 가므로 밝게
    const still = v.phase === 'pause'
    return html`<${Frame} title=${html`<${Field} v=${v} act=${act} k=title def=${TITLE} max=${40} cls="cut" />`} side=${html`<span class=${still ? 'd2' : ''}>${still ? '멈춤' : NAME[v.mode]}</span>`}>
      <${BigTime} t=${clock(left)} min cls=${still ? 'd2' : ''} secs=${secs(v)} on=${v.phase === 'idle' && act && (n => act.set({ [v.mode]: Math.max(1, Math.min(MOST[v.mode], Math.round(n / 60))) }))}
        foot=${html`<${Segs} n=${v.every} at=${Math.min(v.done, v.every)} p=${work ? Math.max(0, 1 - left / all) : 0} />`} />
    <//>`
  },
  css: bigCss,
}
