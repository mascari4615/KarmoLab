// 숫자 뽑기. 왼쪽부터 하나씩 멈춤
import { html, Frame, Win, Edit, u, fit, useStage, useNow, useState, px } from '../kit/ui.mjs'
import { randInt, shuffle, seeded, newSeed } from '../lib/rand.mjs'

const FIRST = 900
const GAP = 520
export const span = s => [Math.min(s.lo, s.hi), Math.max(s.lo, s.hi)]
/** lo 에서 hi 까지 n 개. dup 이면 겹쳐도 됨. 남은 수가 모자라면 있는 만큼만 */
export function draw(s) {
  const [lo, hi] = span(s)
  if (s.dup) return Array.from({ length: s.n }, () => lo + randInt(hi - lo + 1))
  const used = new Set(s.skip ? s.used : [])
  const n = Math.min(s.n, hi - lo + 1 - used.size)
  if (n < 1) return []
  // 범위가 아주 넓으면 다 늘어놓지 않고 겹치지 않을 때까지 뽑음
  if (hi - lo > 5000) { const out = new Set(); while (out.size < n) { const x = lo + randInt(hi - lo + 1); if (!used.has(x)) out.add(x) } return [...out] }
  return shuffle(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter(x => !used.has(x))).slice(0, n)
}
/** 칸이 가장 커지는 줄 수 */
export function grid(n, w, h, em, gap) {
  let best = { fs: 0 }
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols)
    const fs = Math.min((w - (cols - 1) * gap) / cols / em, (h - (rows - 1) * gap * .5) / rows / .9)
    if (fs > best.fs * 1.02) best = { fs, cols, rows }
  }
  return best
}

export default {
  id: 'number',
  save: ['lo', 'hi', 'n', 'dup', 'sort', 'skip'],
  // out 나온 수, stop 그 가운데 멈춰서 보인 수
  init: () => ({ lo: 1, hi: 45, n: 6, dup: false, sort: false, skip: false, out: [], stop: 0, used: [], at: 0, seed: 1, phase: 'idle' }),
  demo: () => ({ lo: 1, hi: 45, n: 6, dup: false, sort: false, skip: false, out: [7, 23, 41, 12, 38, 3], stop: 0, used: [], at: Date.now() - 1000, seed: 5, phase: 'run' }),
  // 아직 도는 칸의 수는 보내지 않음
  view: s => ({ ...s, out: s.phase === 'run' ? s.out.map((x, i) => (i < s.stop ? x : null)) : s.out, used: s.used.length - (s.phase === 'run' ? s.out.length : 0) }),
  tick(s, now, room, act) {
    if (s.phase !== 'run') return s
    const stop = Math.min(s.out.length, Math.max(0, Math.floor((now - s.at - FIRST) / GAP) + 1))
    if (stop === s.stop) return s
    const done = stop === s.out.length
    done ? act.sfx.hit() : act.sfx.count()
    return { ...s, stop, phase: done ? 'done' : 'run' }
  },
  acts: ({ get, set }) => ({
    go() { const s = get(); const out = draw(s); if (!out.length) return; set({ out: s.sort ? out.toSorted((a, b) => a - b) : out, used: s.skip ? [...s.used, ...out] : [], stop: 0, at: Date.now(), seed: newSeed(), phase: 'run' }) },
    /** 수가 아니면 그대로. 같은 수면 나온 결과도 그대로 */
    end(k, t) { const n = Math.max(-999999, Math.min(999999, parseInt(t.replace(/[^\d-]/g, ''), 10))); if (Number.isFinite(n) && n !== get()[k]) set({ [k]: n, phase: 'idle', out: [], used: [] }) },
    reset: () => set({ phase: 'idle', out: [], used: [] }),
  }),
  bar(s, a) {
    const [lo, hi] = span(s)
    const left = s.dup ? Infinity : hi - lo + 1 - (s.skip ? s.used.length : 0)
    return {
      left: [{ icon: 'reset', tip: '처음으로', on: a.reset, off: s.phase === 'idle' && !s.used.length }],
      main: left < 1 ? { label: '처음으로', on: a.reset, off: s.phase === 'run' } : { label: s.phase === 'idle' ? '뽑기' : '한 번 더', on: a.go, off: s.phase === 'run' },
      opts: [
        { label: '뽑을 개수', v: s.n, step: { min: 1, max: 30 }, on: n => a.set({ n, ...(s.phase === 'done' ? { phase: 'idle', out: [] } : {}) }) },
        { label: '나온 수 빼기', v: s.skip, on: skip => a.set({ skip, used: skip ? s.out : [], ...(skip ? { dup: false } : {}) }) },
        { label: '같은 수 또 나오기', v: s.dup, on: dup => a.set({ dup, ...(dup ? { skip: false } : {}) }) },
        { label: '작은 수부터', v: s.sort, on: sort => a.set({ sort }) },
      ],
    }
  },
  line: v => [{ t: `${v.lo} ~ ${v.hi}`, v: v.phase === 'done' ? v.out.slice(0, 10).join('  ') + (v.out.length > 10 ? ` 외 ${v.out.length - 10}개` : '') : v.phase === 'run' ? '뽑는 중' : `${v.n}개`, on: v.phase === 'done' }],
  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.phase === 'run', 60)
    const [lo, hi] = span(v)
    const range = html`<${End} v=${v} act=${act} k="lo" label="부터" /><span class="d3"> ~ </span><${End} v=${v} act=${act} k="hi" label="까지" />`
    const left = v.skip && html`남은 수 ${(hi - lo + 1 - v.used).toLocaleString('ko-KR')}`
    if (v.phase === 'idle') return html`<${Frame} cls="t-num" title="숫자 뽑기" side=${v.n > 1 && `${v.n}개`} right=${left}><div class="huge"><div style=${`font-size:${u(fit(`${v.lo} ~ ${v.hi}`, S.bw * .97, S.bh * .9, 0, 600, -.045))}`}>${range}</div></div><//>`
    if (v.phase === 'done' && v.out.length === 1) return html`<${Win} cls="t-num" t=${String(v.out[0])} title="숫자 뽑기" side=${range} right=${left} />`
    const wide = Math.max(String(lo).length, String(hi).length)
    const gap = S.mini ? 40 : 90
    const area = S.ah
    const g = grid(v.out.length, S.bw, area, wide * .6 + .04, gap)
    const fs = Math.min(g.fs, area / .84)
    // 도는 동안 보이는 수. 씨앗이 같아 두 화면이 같음
    const beat = Math.floor((now - v.at) / 90)
    const last = v.phase === 'run' ? v.stop - 1 : -1
    return html`<${Frame} area cls="t-num" flip=${v.phase === 'done'} title="숫자 뽑기" side=${range} right=${left}>
      <div class="cells" style=${`grid-template-columns:repeat(${g.cols},minmax(0,1fr));gap:${u(gap * .5)} ${u(gap)};font-size:${u(fs)};height:${u(area)}`}>${v.out.map((x, i) => (x != null
        ? html`<b key=${'d' + i} class="pin"><span class=${i === last ? 'hit' : ''}>${x}</span></b>`
        : html`<b key=${'r' + i} class="d3">${lo + Math.floor(seeded(v.seed + i * 977 + beat * 31)() * (hi - lo + 1))}</b>`))}</div><//>`
  },
  // 고정폭 숫자는 1 옆이 비어 한쪽으로 치우쳐 보임. 큰 수는 제 폭대로
  css: px(`
.t-num .huge, .t-num .cells, .t-num .winr { font-variant-numeric: proportional-nums; }
.t-num .cells { display: grid; align-content: center; }
.t-num .cells b { line-height: .9; letter-spacing: -.045em; font-weight: 600; margin-left: -.03em; white-space: nowrap; }
.t-num .ed { min-width: .3em; }
.t-num .cells .hit { display: inline-block; margin: 0; box-shadow: 0 0 0 .06em var(--key); }
`),
}

/** 범위의 한쪽 끝. "-" 만 치거나 다 지운 사이에 0 으로 바뀌지 않게 치던 글을 들고 있음. 결과가 떠 있을 때는 다 친 뒤에 한 번에 바꿈 (바로 바꾸면 화면이 넘어가 칸이 사라짐) */
function End({ v, act, k, label }) {
  const [t, set] = useState(null)
  return html`<${Edit} value=${t ?? String(v[k])} on=${act && (x => { set(x); if (v.phase === 'idle') act.end(k, x) })} onBlur=${() => { if (t != null) act.end(k, t); set(null) }} max=${7} label=${label} />`
}
