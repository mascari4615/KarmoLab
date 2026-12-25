// 빙고. 칸을 누르면 채워지고, 줄이 되면 그 줄만 강조
import { html, Frame, Field, Text, Win, u, fit, fitPara, paste, useStage, useNow, px } from '../kit/ui.mjs'
import { shuffle } from '../lib/rand.mjs'

const HINT = ['죽고 나서 렉 탓', '마이크 끄고 말하기', '갑자기 노래', '같은 말 세 번', '배달 시킴', '채팅이랑 말싸움', '재채기', '길 잃음', '진짜 마지막 판', '물 쏟음', '이름 잘못 읽음', '화장실 다녀옴', '혼잣말 들킴', '하품', '보스 앞에서 저장 안 함', '고양이 난입', '게임 멈춤', '욕 참기 실패', '의자에서 소리 남', '전화 옴', '책상 내려침', '약속한 시간 넘김', '사투리 나옴', '박수 치며 웃음', '운 탓']
const HOLD = 1300   // 줄이 채워진 판을 보여 주고 결과로

/** n x n 판의 모든 줄. 가로, 세로, 대각선 둘 */
export function linesOf(n) {
  const k = Array.from({ length: n }, (_, i) => i)
  return [...k.map(r => k.map(c => r * n + c)), ...k.map(c => k.map(r => r * n + c)), k.map(i => i * n + i), k.map(i => i * n + n - 1 - i)]
}
export const made = (n, on) => { const has = new Set(on); return linesOf(n).filter(l => l.every(i => has.has(i))) }
const fill = (cells, n) => Array.from({ length: n * n }, (_, i) => cells[i] ?? '')
/** 비운 칸은 그 자리의 예시로. 이미 쓴 말이면 남은 예시에서 */
function full(cells) {
  const used = new Set(cells.map(t => t.trim()).filter(Boolean))
  const own = i => !cells[i]?.trim() && !used.has(HINT[i])
  const left = HINT.filter((t, i) => !used.has(t) && !(i < cells.length && own(i)))
  return cells.map((t, i) => (t.trim() ? t : own(i) ? HINT[i] : left.shift() ?? ''))
}
const empty = s => s.cells.every(t => !t.trim())

export default {
  id: 'bingo',
  save: ['title', 'n', 'goal', 'cells'],
  // cells 칸 글, on 채운 칸 번호, wonAt 목표를 채운 시각 (0 이면 아직), see 끝난 뒤 판으로 돌아온 상태
  init: () => ({ title: '', n: 5, goal: 3, cells: fill([], 5), on: [], phase: 'edit', wonAt: 0, see: false }),
  demo: () => ({ title: '방송 빙고', n: 5, goal: 3, cells: HINT.slice(0, 25), on: [0, 2, 5, 6, 7, 8, 9, 12, 14, 17, 18, 22], phase: 'play', wonAt: 0, see: false }),

  acts: ({ get, set, sfx }) => ({
    size: n => set(s => ({ ...s, n, cells: fill(s.cells, n), on: [], wonAt: 0, see: false, goal: Math.min(s.goal, 2 * n + 2) })),
    cell: (i, t) => set({ cells: get().cells.with(i, t) }),
    /** 여러 줄을 붙이면 그 칸부터 차례로 */
    pour: (i, ts) => set(s => ({ ...s, cells: s.cells.map((t, j) => ts[j - i] ?? t) })),
    mix: () => set(s => { const at = shuffle(s.cells.map((_, i) => i)); const src = full(s.cells); return { ...s, cells: at.map(i => src[i]), on: s.on.map(i => at.indexOf(i)), wonAt: 0, see: false } }),
    start: () => set(s => ({ ...s, phase: 'play', cells: full(s.cells) })),
    edit: () => set({ phase: 'edit', see: true }),
    hit(i) {
      const s = get()
      if (s.phase !== 'play' || !(i >= 0 && i < s.n * s.n)) return
      const on = s.on.includes(i) ? s.on.filter(x => x !== i) : [...s.on, i]
      const [was, now] = [made(s.n, s.on).length, made(s.n, on).length]
      const won = now >= s.goal
      set({ on, wonAt: won ? s.wonAt || Date.now() : 0, see: won ? s.see : false })
      if (now > was) sfx.hit()
      else if (on.length > s.on.length) sfx.pop()
    },
    see: () => set({ see: true }),
    again: () => set({ on: [], wonAt: 0, see: false, phase: 'play' }),
  }),
  bar(s, a) {
    const goal = Array.from({ length: Math.min(5, 2 * s.n + 2) }, (_, i) => [i + 1, String(i + 1)])
    const opts = [
      { label: '칸', v: s.n, seg: [[3, '3x3'], [4, '4x4'], [5, '5x5']], on: a.size },
      { label: '몇 줄이면 끝', v: s.goal, seg: goal, on: goal => a.set(x => ({ ...x, goal, wonAt: made(x.n, x.on).length >= goal ? x.wonAt || Date.now() : 0 })) },
    ]
    if (s.phase === 'edit') return { left: [{ icon: 'shuffle', tip: '섞기', on: a.mix }, { icon: 'trash', tip: '모두 지우기', on: () => a.set({ cells: fill([], s.n), on: [], wonAt: 0 }), off: empty(s) }], main: { label: s.on.length ? '이어서' : '시작', on: a.start }, opts }
    if (s.wonAt && !s.see) return { left: [{ icon: 'grid', tip: '판 보기', on: a.see }], main: { label: '새 판', on: a.again }, opts }
    return { left: [{ icon: 'reset', tip: '처음으로', on: a.again, off: !s.on.length }, { icon: 'edit', tip: '칸 고치기', on: a.edit }], opts }
  },
  line(v) { const k = made(v.n, v.on).length; return [{ t: v.title.trim() || '빙고', v: `${k}줄`, p: Math.min(1, k / v.goal), on: k >= v.goal || undefined }] },

  Stage({ v, act }) {
    const S = useStage()
    const done = v.phase === 'play' && v.wonAt > 0 && !v.see
    const now = useNow(done && Date.now() - v.wonAt < HOLD, 80)
    const lines = made(v.n, v.on)
    const k = lines.length
    if (done && now - v.wonAt >= HOLD) return html`<${Win} title=${html`<span class="cut">${v.title.trim() || '빙고'}</span>`} t=${k + '줄 빙고'} left=${v.cells[v.on.at(-1)]?.trim() && `마지막 ${v.cells[v.on.at(-1)]}`} />`
    const title = html`<${Field} v=${v} act=${act} k=title def="빙고" max=${30} cls="cut" />`
    const side = (v.phase === 'play' || v.on.length > 0) && html`${k}<span class="d2"> / ${v.goal}줄</span>`
    if (S.mini) {
      const last = v.cells[v.on.at(-1)]
      return html`<${Frame} area cls="t-bingo" title=${title}><div class="mn"><${Board} v=${v} lines=${lines} w=${S.ah} h=${S.ah} bare /><div><b>${k}줄</b><${Text} value=${v.phase === 'play' ? last : ''} w=${S.bw - S.ah - 60} h=${150} max=${64} lh=${1.15} /></div></div><//>`
    }
    return html`<${Frame} area cls="t-bingo" title=${title} side=${side}><${Board} v=${v} act=${act} lines=${lines} w=${S.bw} h=${S.ah + (S.tall ? 0 : 80)} /><//>`
  },
  css: px(`
.t-bingo .bd { display: grid; }
.t-bingo .cl { min-width: 0; min-height: 0; display: grid; place-content: center; text-align: center; background: var(--w1); transition: background-color .3s, color .3s; }
.t-bingo .m1 { background: color-mix(in srgb, var(--fg) 30%, var(--bg)); }
.t-bingo .m2 { background: var(--key); color: var(--on); }
.t-bingo button.cl { cursor: pointer; font-weight: 600; letter-spacing: inherit; line-height: inherit; }
.t-bingo button.cl:hover { box-shadow: inset 0 0 0 4u var(--fg3); }
.t-bingo .cl .txt { text-align: center; }
/* 고치는 중. 칸마다 밑줄이 있어 누르는 판과 구별됨 */
.t-bingo .wr { box-shadow: inset 0 -6u 0 var(--fg3); cursor: text; }
.t-bingo .wr:focus-within { box-shadow: inset 0 -6u 0 var(--key); }
.t-bingo .wr .ed { background: none; }
.t-bingo .wr .ed::placeholder { color: var(--fg2); }
.t-bingo .mn { position: absolute; inset: 0; display: flex; gap: 60u; align-items: center; }
.t-bingo .mn b { font-weight: 600; font-size: 190u; letter-spacing: -.045em; white-space: nowrap; display: block; margin: 0 0 30u -.05em; font-variant-numeric: proportional-nums; }
`),
}

/** 판. bare 면 글 없이 칸만 (작은 판) */
function Board({ v, act, lines, w, h, bare }) {
  const S = useStage()
  const gap = bare ? 8 : S.tall ? 6 : 10
  const [cw, ch] = [(w - gap * (v.n - 1)) / v.n, (h - gap * (v.n - 1)) / v.n]
  const hot = new Set(lines.flat())
  const show = full(v.cells)
  const [tw, th] = [cw - (S.tall ? 16 : 56), ch - 28]
  const lo = S.tall ? 43 : 44
  // 글자 크기는 칸끼리 같게. 유난히 긴 칸 하나 때문에 다 작아지지는 않게
  // 단어가 가운데서 갈리지 않게 가장 긴 단어부터 맞춤
  const word = t => Math.min(104, ...t.split(/\s+/).map(x => fit(x, tw, 104)).filter(k => k >= lo))
  const size = t => fitPara(t, tw, th, { max: Math.min(S.tall ? 48 : 104, word(t)), min: lo, lh: 1.12 })
  const all = bare ? [] : show.filter(Boolean).map(size).sort((a, b) => a - b)
  const max = Math.max(lo, Math.min(all[0] * 1.25, all[Math.floor(all.length / 4)]) || 72)
  const cell = (t, i) => {
    const edit = act && v.phase === 'edit'
    const cls = 'cl' + (edit ? ' wr' : '') + (hot.has(i) ? ' m2' : v.on.includes(i) ? ' m1' : '')
    if (bare) return html`<i key=${i} class=${cls} />`
    const text = html`<${Text} value=${edit ? t : show[i]} on=${edit && (x => act.cell(i, x.replace(/\n/g, ' ')))} hint=${show[i]} w=${tw} h=${th} max=${Math.min(max, word(show[i]))} min=${lo} lh=${1.12} len=${20} />`
    return edit ? html`<div key=${i} class=${cls} onPaste=${e => paste(e, ts => act.pour(i, ts))} onClick=${e => e.currentTarget.querySelector('textarea')?.focus()}>${text}</div>`
      : act ? html`<button key=${i} type="button" class=${cls} aria-pressed=${v.on.includes(i)} onClick=${() => act.hit(i)}>${text}</button>`
      : html`<div key=${i} class=${cls}>${text}</div>`
  }
  return html`<div class="bd" style=${`width:${u(w)};height:${u(h)};gap:${u(gap)};grid-template:repeat(${v.n},minmax(0,1fr)) / repeat(${v.n},minmax(0,1fr))`}>${v.cells.map(cell)}</div>`
}
