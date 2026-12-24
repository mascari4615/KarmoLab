// 주사위. 여섯 면은 눈으로, 나머지는 숫자로
import { html, Frame, Field, Split, u, fit, useStage, useFrame, useRef, ease, px } from '../kit/ui.mjs'
import { randInt, seeded, newSeed } from '../lib/rand.mjs'
import { grid } from './number.mjs'

const MS = 1200
const LAG = 220
const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
// 그 눈이 앞으로 오는 각도
const FACE = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] }
const Pips = ({ n }) => html`<svg viewBox="0 0 100 100">${PIPS[n].map(i => html`<circle key=${i} cx=${26 + (i % 3) * 24} cy=${26 + Math.floor(i / 3) * 24} r="9.5" />`)}</svg>`
// 면 수마다 다른 모양 (꼭짓점 수, 돌린 각도)
const SHAPE = { 4: [3, -90], 8: [4, -90], 10: [5, -90], 12: [5, 90], 20: [6, -90], 100: [10, -90] }
const poly = f => { const [n, a] = SHAPE[f]; return Array.from({ length: n }, (_, i) => { const t = ((a + (360 / n) * i) * Math.PI) / 180; return `${50 + 44 * Math.cos(t)},${50 + 44 * Math.sin(t)}` }).join(' ') }

function Die({ v, i, size }) {
  const ref = useRef()
  const num = useRef()
  const n = v.vals[i]
  const ms = MS + i * LAG
  const cube = v.faces === 6
  const [fx, fy] = FACE[cube ? n : 1]
  useFrame(v.phase === 'roll', () => {
    const p = Math.min(1, (Date.now() - v.at) / ms)
    const e = ease.out(p)
    const r = seeded(v.seed + i)
    const [a, b, c] = [r() * 360 + 540, (r() < .5 ? -1 : 1) * (r() * 360 + 540), (r() - .5) * 120]
    const y = -Math.abs(Math.cos(p * Math.PI * 2.5)) * (1 - p) ** 2 * .16
    ref.current.style.transform = `translateY(${y * 100}%) translateZ(${u(-size / 2)}) rotateZ(${(1 - e) * c}deg) rotateX(${fx + (1 - e) * a}deg) rotateY(${fy + (1 - e) * b}deg)`
    if (!cube) {
      ref.current.style.transform = `translateY(${y * 100}%) rotate(${(1 - e) * b}deg)`
      num.current.textContent = p < 1 ? 1 + Math.floor(seeded(v.seed + i * 131 + Math.floor(e * 14) * 17)() * v.faces) : n
    }
    return p < 1
  }, [v.at, size])
  if (cube) return html`<div class="die" style=${`width:${u(size)};height:${u(size)};--h:${u(size / 2)}`}><div ref=${ref} class="cube" style=${v.phase === 'roll' ? '' : `transform:translateZ(${u(-size / 2)}) rotateX(${fx}deg) rotateY(${fy}deg)`}>${[1, 2, 3, 4, 5, 6].map(f => html`<div key=${f} class=${'f' + f}><${Pips} n=${f} /></div>`)}</div></div>`
  return html`<div class="die flat" style=${`width:${u(size)};height:${u(size)}`}><div ref=${ref} class="cube"><svg viewBox="0 0 100 100"><polygon points=${poly(v.faces)} /></svg><b ref=${num} style=${`font-size:${u(size * (v.faces === 100 ? .34 : v.faces === 4 ? .32 : .4))}${v.faces === 4 ? ';padding-top:.5em' : ''}`}>${n}</b></div></div>`
}

export default {
  id: 'dice',
  init: () => ({ title: '', n: 2, faces: 6, vals: [3, 4], at: 0, seed: 1, phase: 'idle' }),
  demo: () => ({ title: '벌칙 주사위', n: 2, faces: 6, vals: [5, 3], at: 0, seed: 3, phase: 'done' }),
  demoPress: [900], demoMs: 5000,
  tick: (s, now, room, act) => { if (s.phase !== 'roll' || now < s.at + MS + (s.n - 1) * LAG) return s; act.sfx.hit(); return { ...s, phase: 'done' } },
  acts: ({ get, set, sfx }) => ({
    roll() { const s = get(); sfx.count(); set({ vals: Array.from({ length: s.n }, () => 1 + randInt(s.faces)), at: Date.now(), seed: newSeed(), phase: 'roll' }) },
    // 개수나 면을 바꾸면 굴리기 전 모습으로. 눈은 1부터 차례대로
    shape: p => set(s => { const t = { ...s, ...p }; return { ...t, phase: 'idle', vals: Array.from({ length: t.n }, (_, i) => (i % t.faces) + 1) } }),
  }),
  bar: (s, a) => ({
    main: { label: '굴리기', on: a.roll, off: s.phase === 'roll' },
    opts: [{ label: '몇 개', v: s.n, step: { min: 1, max: 6 }, on: n => a.shape({ n }) }, { label: '면', v: s.faces, el: html`<div class="seg">${[4, 6, 8, 10, 12, 20, 100].map(f => html`<button type="button" key=${f} aria-pressed=${s.faces === f} onClick=${() => a.shape({ faces: f })}>${f}</button>`)}</div>` }],
  }),
  line: v => [{ t: v.title.trim() || '주사위', v: v.phase === 'roll' ? '굴리는 중' : v.vals.length > 1 ? `${v.vals.join(' + ')} = ${v.vals.reduce((a, b) => a + b, 0)}` : v.vals[0], on: v.phase === 'done' }],
  Stage({ v, act }) {
    const S = useStage()
    const sum = v.vals.reduce((a, b) => a + b, 0)
    const dice = (w, h) => {
      const gap = S.mini ? 36 : 72
      const g = v.vals.length === 1 ? { cols: 1, rows: 1, fs: Math.min(w, h) } : grid(v.vals.length, w, h, 1, gap)
      const size = Math.min(w, h, (w - (g.cols - 1) * gap) / g.cols, (h - (g.rows - 1) * gap) / g.rows)
      return html`<div class="dice" style=${`grid-template-columns:repeat(${g.cols},auto);gap:${u(gap)}`}>${v.vals.map((_, i) => html`<${Die} key=${i + '-' + v.faces} v=${v} i=${i} size=${size} />`)}</div>`
    }
    return html`<${Frame} area cls="t-dice" title=${html`<${Field} v=${v} act=${act} k=title hint="주사위" max=${30} cls="cut" />`}>
      <${Split} at=${.7} a=${dice} b=${v.vals.length > 1 && ((w, h) => html`<div class="sum">${v.phase === 'done' && html`<b key=${v.at} class="pin" style=${`font-size:${u(fit('0'.repeat(Math.max(2, String(sum).length)), w, h / .84))}`}>${sum}</b>`}</div>`)} /><//>`
  },
  css: px(`
.t-dice .dice { position: absolute; inset: 0; display: grid; place-content: center start; }
.t-dice .die { perspective: 2400u; }
.t-dice .cube { position: relative; width: 100%; height: 100%; transform-style: preserve-3d; }
.t-dice .cube > div { position: absolute; inset: 0; background: var(--key); border-radius: 6%; backface-visibility: hidden; }
.t-dice .f1 { transform: translateZ(var(--h)); }
.t-dice .f6 { transform: rotateY(180deg) translateZ(var(--h)); }
.t-dice .f2 { transform: rotateX(90deg) translateZ(var(--h)); }
.t-dice .f5 { transform: rotateX(-90deg) translateZ(var(--h)); }
.t-dice .f3 { transform: rotateY(90deg) translateZ(var(--h)); }
.t-dice .f4 { transform: rotateY(-90deg) translateZ(var(--h)); }
.t-dice circle { fill: var(--on); }
.t-dice polygon { fill: var(--key); stroke: var(--key); stroke-width: 8; stroke-linejoin: round; }
.t-dice .flat .cube { display: grid; place-items: center; }
.t-dice .flat svg { position: absolute; inset: 0; }
.t-dice .flat b { position: relative; letter-spacing: -.045em; color: var(--on); font-weight: 600; }
.t-dice .sum { position: absolute; inset: 0; display: grid; align-items: center; justify-content: end; }
.t-dice .sum b { line-height: .84; letter-spacing: -.045em; font-weight: 600; }
`),
}
