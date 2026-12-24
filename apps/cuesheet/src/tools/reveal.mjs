// 가려진 그림. 조금씩 드러나는 그림을 채팅에서 먼저 맞힌 사람이 점수. 빠를수록 높은 점수
import { html, Frame, Rows, Fill, Panel, Pic, Icon, IcBtn, useStage, useState, useRef, useEffect, useLayoutEffect, useFrame, useNow, ease, u, px } from '../kit/ui.mjs'
import { STEPS, COLS, worth, passed, region, tiles, opened, fitBox, nameOf, urlOf, loadImg, want, shotKey, shotOf, keep } from '../lib/reveal.mjs'
import { ART, TALK, SAMPLE, artUrl } from '../data/reveal.mjs'
import { right, masked, names, Clue, Strap, strap } from './catch.mjs'
import { useDrop } from '../lib/schedule.mjs'
import { putPic, choosePics } from '../lib/pics.mjs'
import { addScore, ranking } from '../lib/score.mjs'
import { randInt, newSeed } from '../lib/rand.mjs'
import { LATE } from '../lib/late.mjs'

const MAX = 200
const LOST = '못 읽는 이미지'
/** 아직 안 나온 것 가운데 하나. 다 나왔으면 처음부터 */
function next(s) {
  const all = s.pics.length ? s.pics : ART
  const left = all.filter(x => !s.used.includes(x.id))
  const pool = left.length ? left : all.length > 1 ? all.filter(x => x.id !== s.cur?.id) : all
  return pool[randInt(pool.length)]
}
const rest = s => s.pics.some(x => !s.used.includes(x.id))
/** 이 그림을 처음부터 */
const from = (s, x) => ({ cur: { id: x.id, t: x.t, pic: x.pic }, step: 0, got: null, seed: newSeed(), held: null, win: null })

export default {
  id: 'reveal',
  save: ['pics', 'mode', 'secs'],
  // phase idle | run | done. at 시작한 때, held 멈췄으면 그때까지 지난 시간, step 지금 단계 (0~9), got 보내도 되는 그림의 열쇠
  init: () => ({ pics: ART, used: [], cur: null, phase: 'idle', mode: 'pixel', secs: 40, count: true, seed: 1, at: 0, held: null, step: 0, got: null, win: null, ring: false, scores: {}, board: false, miss: 0 }),
  demo() {
    const one = { ...this.init(), ...from({}, ART.find(x => x.id === 'bpanda')), seed: 7, step: 2 }
    keep(shotKey(one), SAMPLE)
    return { ...one, got: shotKey(one), used: ['bpanda'], phase: 'run', secs: 16, at: Date.now() - 3400, scores: { a: { t: '새벽고래', n: 17 }, b: { t: '구름감자', n: 12 }, c: { t: '겨울딸기', n: 8 }, d: { t: '라면참새', n: 5 } } }
  },
  demoMs: 12000,
  // 원본과 답은 끝난 뒤에만. 그 전에는 지금 단계만큼 줄인 그림
  view(s) {
    const done = s.phase === 'done'
    const shot = s.got && shotOf(s.got)
    return {
      phase: s.phase, board: s.board, mode: s.mode, id: s.seed, step: s.step, at: s.at, held: s.held, secs: s.secs,
      shot: shot || null, pic: done ? s.cur.pic : '',
      mask: s.phase === 'run' && names(s.cur.t).length ? masked(s.cur.t, 0, s.count) : '',
      word: done ? names(s.cur.t)[0] ?? '' : '', win: done ? s.win : null,
      ranks: s.board ? ranking(s.scores) : [],
    }
  },
  open: s => s.phase === 'run',
  chat(s, m) {
    if (s.phase !== 'run' || (s.held == null && m.at > s.at + s.secs * 1000 + LATE) || !right(s.cur.t, m.text)) return s
    const n = worth(s.step)
    const who = { id: m.id, name: m.name?.trim() || '익명' }
    return { ...s, phase: 'done', held: passed(s, m.at) / STEPS * s.secs * 1000, win: { id: m.id, t: who.name, n }, scores: addScore(s.scores, who, n), ring: true }
  },
  say(s, rnd) {
    if (s.phase !== 'run') return null
    const any = l => l[Math.floor(rnd() * l.length)]
    // 어느 만큼 드러난 뒤에야 맞힘
    if (s.step > 5 && s.cur.t && rnd() < (s.step - 5) * .02) return names(s.cur.t)[0]
    const t = rnd() < .55 ? names(any(s.pics.length ? s.pics : ART).t)[0] : rnd() < .5 ? any(TALK) : null
    return t && right(s.cur.t, t) ? null : t
  },
  rate: 5,
  tick(s, now, room, act) {
    if (s.ring) { act.sfx.hit(); return { ...s, ring: false } }
    if (s.phase === 'idle' && !(s.pics.length ? s.pics : ART).some(x => x.id === s.cur?.id)) return { ...s, ...from(s, next(s)) }
    if (!s.cur || s.phase === 'done') return s
    if (s.phase === 'run') {
      if (s.held == null && now >= s.at + s.secs * 1000 + LATE) { act.sfx.end(); return { ...s, phase: 'done', held: s.secs * 1000, win: null } }
      // 시간이 다 돼도 늦게 오는 채팅을 받는 동안은 마지막 단계 그대로
      const n = Math.min(STEPS - 1, Math.floor(passed(s, now)))
      if (n !== s.step) { act.sfx.tick(); s = { ...s, step: n } }
    }
    const key = shotKey(s)
    if (s.got !== key) { if (shotOf(key)) return { ...s, got: key }; act.need() } else if (s.phase === 'run') act.need(1)
    return s
  },
  acts: ({ get, set, sfx }) => ({
    list: pics => set(s => { const x = pics.find(y => y.id === s.cur?.id); return { ...s, pics, cur: x ? { ...s.cur, t: x.t } : s.cur } }),
    names: (id, t) => set({ pics: get().pics.map(x => (x.id === id ? { ...x, t } : x)), ...(get().cur?.id === id ? { cur: { ...get().cur, t } } : {}) }),
    reset: () => set({ pics: ART, used: [], miss: 0 }),
    /** 새 그림. x 를 안 주면 아직 안 나온 것 가운데 무작위. 첫 화면에 떠 있던 것은 그대로 시작 */
    play(x) {
      const s = get()
      const y = x ?? (s.phase === 'idle' && s.cur ? s.cur : next(s))
      const all = rest(s) || x
      set({ ...from(s, y), ...(s.phase === 'idle' && y === s.cur ? { seed: s.seed, got: s.got } : {}), pics: s.pics.length ? s.pics : ART, used: [...(all ? s.used.filter(k => k !== y.id) : []), y.id], phase: 'run', at: Date.now(), board: false })
      sfx.pop()
    },
    again() { set({ used: [], scores: {} }); this.play() },
    give() { const s = get(); set({ phase: 'done', held: s.secs * 1000, win: null }); sfx.end() },
    hold() { const s = get(); const ms = (passed(s, Date.now()) / STEPS) * s.secs * 1000; set(s.held == null ? { held: ms } : { held: null, at: Date.now() - ms }) },
    skip() { const s = get(); if (s.step >= STEPS - 1) return this.give(); const ms = ((s.step + 1) / STEPS) * s.secs * 1000; set(s.held == null ? { at: Date.now() - ms } : { held: ms }) },
    mode: mode => set({ mode, got: null }),
    secs(secs) { const s = get(); const ms = (passed(s, Date.now()) / STEPS) * secs * 1000; set({ secs, ...(s.phase !== 'run' ? {} : s.held == null ? { at: Date.now() - ms } : { held: ms }) }) },
    board: board => set({ board }),
    clear: () => set({ scores: {}, board: false }),
    /** 지금 단계 (또는 다음 단계) 의 줄인 그림을 미리 만듦 */
    need(more = 0) {
      const s = get()
      const pic = s.cur.pic
      want(s, s.step + more, null, () => { if (!more && get().cur?.pic === pic && get().phase === 'run') set({ phase: 'done', held: 0, win: null }, false) })
    },
    async pics(files) {
      let miss = 0
      const add = []
      for (const f of files.slice(0, MAX)) {
        const pic = await putPic(f, 1600)
        if (pic) add.push({ id: pic, t: nameOf(f.name), pic })
        else miss++
      }
      // 처음 넣으면 기본 그림은 뺌
      const own = get().pics.filter(x => !x.pic.startsWith('art:'))
      set({ miss, ...(add.length ? { pics: [...own, ...add].slice(0, MAX) } : {}) })
    },
  }),

  // 옆 판이 처음부터 열리면 답이 방송에 보임
  side: { icon: 'list', tip: '이미지와 답', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="이미지" n=${s.pics.length} close=${close} acts=${[{ icon: 'reset', tip: '처음으로', on: act.reset }, { icon: 'trash', tip: '모두 지우기', on: () => act.list([]), off: !s.pics.length }]}
    foot=${html`<button type="button" class="wide" onClick=${() => choose(act)}><${Icon} n="image" />이미지 넣기</button>${s.miss > 0 && html`<p class="rv-miss">${LOST} ${s.miss}장</p>`}`}>
    <ul class="lst rv-list">${s.pics.map(x => html`<li key=${x.id} class=${s.used.includes(x.id) ? 'done' : ''}>
      <button type="button" class="th" aria-label=${(x.t || '이 이미지') + ' 내기'} onClick=${() => act.play(x)}><${Thumb} pic=${x.pic} /><${Icon} n="play" /></button>
      <div><input value=${x.t} maxlength="80" placeholder="답" aria-label="답" onInput=${e => act.names(x.id, e.target.value)} /></div>
      <${IcBtn} n="close" on=${() => act.list(s.pics.filter(y => y.id !== x.id))} aria-label="빼기" /></li>`)}</ul><//>`,
  bar(s, a) {
    const opts = [
      { label: '방식', v: s.mode, seg: [['pixel', '모자이크'], ['zoom', '확대'], ['tile', '조각']], on: a.mode },
      { label: '제한 시간', v: s.secs, seg: [[20, '20초'], [40, '40초'], [60, '1분'], [120, '2분']], on: a.secs },
      { label: '글자 수 보이기', v: s.count, on: count => a.set({ count }) },
    ]
    const some = Object.keys(s.scores).length > 0
    const rank = { icon: 'trophy', tip: '순위', on: () => a.board(!s.board), hot: s.board, off: !some }
    const add = { icon: 'image', tip: '이미지 넣기', on: () => choose(a) }
    if (s.phase === 'run' && !s.board) return {
      left: [{ icon: s.held == null ? 'pause' : 'play', tip: s.held == null ? '멈춤' : '이어서', on: a.hold, hot: s.held != null }],
      main: { label: '정답 공개', on: a.give },
      right: [{ icon: 'ff', tip: '한 단계 더', on: a.skip }, rank], opts,
    }
    const end = s.phase === 'done' && !rest(s)
    return {
      left: s.board ? [{ icon: 'reset', tip: '점수 지우기', on: a.clear }] : [add],
      main: s.phase === 'run' ? { label: '그림으로', on: () => a.board(false) } : s.phase === 'idle' ? { label: '시작', on: () => a.play() } : !end ? { label: '다음 그림', on: () => a.play() } : some && !s.board ? { label: '순위', on: () => a.board(true) } : { label: '새 게임', on: () => a.again() },
      right: [rank], opts,
    }
  },
  key(e, act, s) {
    if (s.phase !== 'run' || s.board) return
    if (e.key === 'ArrowRight') { act.skip(); return true }
    if (e.code === 'KeyP') { act.hold(); return true }
  },

  Stage({ v, act, s }) {
    const S = useStage()
    const over = useDrop(act?.pics)
    if (v.board) return html`<${Frame} area title="순위"><${Rows} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 120} rows=${v.ranks.slice(0, S.mini ? 5 : 10).map(r => ({ id: r.id, n: r.at, t: r.t, r: r.n + '점', on: r.at === 1 }))} /><//>`
    return html`<${Show} v=${v} word=${s?.cur?.t} />${over && html`<div class="rv-drop inv">여기에 놓기</div>`}`
  },
  line: v => (v.phase === 'run' ? [{ t: '채팅에', v: v.mask.replace(/\*/g, '●') || '정답', on: true }, { v: worth(v.step) + '점', p: v.held == null ? passed(v, Date.now()) / STEPS : v.held / v.secs / 1000 }] : v.phase === 'done' ? [{ t: v.word || '정답', v: v.win?.t, on: true }] : [{ t: '채팅에', v: '정답', on: true }]),
  css: strap + px(`
.rv { position: absolute; inset: 0; width: 100%; height: 100%; --lid: var(--w2); }
.stage[data-plate=clear] .rv { --lid: #282a2f; }
.rv-bar { position: absolute; left: 0; right: 0; background: var(--bg); }
.rv-bar .f0 { display: flex; align-items: center; justify-content: space-between; padding: 0 var(--pad); font-size: 72u; }
.mini .rv-bar .f0 { font-size: 52u; }
.tall .rv-bar .f0 { flex-direction: column; align-items: flex-start; justify-content: center; line-height: 76u; gap: 4u; }
.stage[data-plate=clear] .rv-bar { --fill: #2b2d32; text-shadow: none; }
.rv-bar .n { white-space: nowrap; }
.rv-bar .sig { margin-right: 22u; }
.mini .rv-bar .sig { margin-right: 16u; }
.rv-bar .say { font-size: .78em; margin-right: .7em; }
.rv-drop { position: absolute; inset: 0; z-index: 4; display: grid; align-content: center; padding: 0 var(--pad); font-size: 220u; letter-spacing: -.045em; }
.rv-list .th { width: 64px; height: 40px; flex: none; overflow: hidden; background: var(--fill); display: grid; place-items: center; position: relative; }
.rv-list .th > * { grid-area: 1 / 1; }
.rv-list .th img { width: 100%; height: 100%; object-fit: cover; }
.rv-list .th svg.i { opacity: 0; color: #fff; fill: currentColor; z-index: 1; filter: drop-shadow(0 0 3px rgb(0 0 0 / .7)); }
.rv-list .th:is(:hover, :focus-visible) svg.i { opacity: 1; }
.rv-list .th:is(:hover, :focus-visible) img { opacity: .6; }
.rv-list .done .th img { opacity: .35; }
.rv-miss { align-self: center; color: var(--fg2); font-size: 15px; white-space: nowrap; }
`),
}

const choose = async act => { const f = await choosePics(); if (f.length) act.pics(f) }
const Thumb = ({ pic }) => (pic.startsWith('art:') ? html`<img src=${artUrl(pic)} alt="" loading="lazy" />` : html`<${Pic} id=${pic} />`)

/** 자리 (u). 그림이 무대를 채우고 그 아래에 띠. 세로 화면에서는 그림과 띠를 한 덩어리로 가운데 */
function lay(S, { ar = 16 / 9, flat, mode, full } = {}, done) {
  // 확대는 어차피 일부라 늘 가득. 양옆을 늘일 수 있는 그림은 안 자름
  const lose = mode === 'zoom' && !full ? 1 : flat ? 0 : .3
  const [bar, big] = S.mini ? [104, 156] : S.tall ? [200, 330] : [150, 214]
  if (!S.tall) { const h = S.h - (done ? big : bar); return { top: 0, h, box: fitBox(ar, S.w, h, lose), foot: done ? big : bar } }
  const b = fitBox(ar, S.w, S.h - big, lose)
  const h = Math.min(b[3], S.h - big)
  const top = (S.h - h - big) / 2
  return { top, h, box: [b[0], b[1] < 0 ? b[1] : 0, b[2], b[3]], foot: done ? big : bar }
}

function Show({ v, word }) {
  const S = useStage()
  const ref = useRef()
  const m = useRef({}).current
  const done = v.phase === 'done'
  const run = v.phase === 'run'
  const at = lay(S, m.b ?? v.shot ?? {}, done)
  const [, again] = useState(0)
  Object.assign(m, { v, S, done })

  // 새로 온 그림. 다 읽은 뒤에 바꿔 빈 화면이 안 생기게
  const src = done ? v.pic : v.shot?.src
  useEffect(() => {
    if (!src) return
    let on = true
    ;(async () => {
      const img = await loadImg(done ? await urlOf(src) : src).catch(() => null)
      if (!on || !img) return
      const old = m.b
      const same = old?.id === v.id && old.mode === v.mode
      m.a = same && v.mode !== 'pixel' ? null : done && same ? null : old
      m.b = { img, id: v.id, mode: v.mode, full: done, n: done ? (same ? old.n : null) : v.shot.n, f: v.shot?.f ?? old?.f, bg: v.shot?.bg ?? 'transparent', flat: v.shot?.flat, ar: done ? img.naturalWidth / img.naturalHeight : v.shot.ar, t0: performance.now(), up: same && !done && old.n < v.shot.n }
      m.b.tiles = v.mode === 'tile' ? tiles(m.b.ar, v.id) : null
      again(x => x + 1)
    })()
    return () => { on = false }
  }, [src, v.mode, done])

  m.paint = now => {
    const { v, S } = m
    const el = ref.current
    if (!el || !m.b) return
    const r = Math.min(2, globalThis.devicePixelRatio || 1) * S.u
    const [w, h] = [Math.round(S.w * r), Math.round(S.h * r)]
    const age = S.still ? 1e9 : now - m.b.t0
    const goal = lay(S, m.b, m.done)
    const k = S.still || !m.lay || m.for !== [S.w, S.h, m.b.id].join() ? 1 : 1 - Math.exp(-(now - m.at) / 90)
    const mix = (a, b) => a + (b - a) * k
    m.lay = k === 1 ? goal : { top: mix(m.lay.top, goal.top), h: mix(m.lay.h, goal.h), box: goal.box.map((x, i) => mix(m.lay.box[i], x)) }
    m.for = [S.w, S.h, m.b.id].join()
    m.at = now
    const move = m.b.mode === 'zoom' && !m.b.full && v.phase === 'run' && v.held == null
    const css = getComputedStyle(el)
    const key = [w, h, m.lay.top, m.lay.h, ...m.lay.box, m.b.t0, css.getPropertyValue('--lid')].map(x => (typeof x === 'number' ? x.toFixed(1) : x)).join()
    if (key === m.key && age > 1100 && m.old > 1100 && !move && v.held === m.heldWas) return
    Object.assign(m, { key, old: age, heldWas: v.held })
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h }
    const g = el.getContext('2d')
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, w, h)
    g.setTransform(r, 0, 0, r, 0, 0)
    g.save()
    g.beginPath()
    g.rect(0, m.lay.top, S.w, m.lay.h)
    g.clip()
    const box = [m.lay.box[0], m.lay.top + m.lay.box[1], m.lay.box[2], m.lay.box[3]]
    const fade = m.a ? Math.min(1, age / 380) : 1
    const lid = css.getPropertyValue('--lid').trim()
    if (fade < 1) film(g, m.a, m.a.id === m.b.id ? box : (b => [b[0], m.lay.top + b[1], b[2], b[3]])(lay(S, m.a, m.done).box), 1e9, S, v, lid, now, m.lay)
    g.globalAlpha = fade
    film(g, m.b, box, age, S, v, lid, now, m.lay)
    g.restore()
  }
  useLayoutEffect(() => { m.key = ''; m.paint(performance.now()) })
  useFrame(!S.still, () => m.paint(performance.now()), [])

  const now = useNow(run, 250)
  const p = run ? passed(v, now) / STEPS : 0
  const y = at.top + at.h
  return html`<canvas ref=${ref} class="rv" role="img" aria-label="가려진 그림" />
    <div class="rv-bar" style=${`top:${u(y)};height:${u(at.foot)}`}>${!done && html`<${Fill} p=${p}><${Clue} t=${v.mask} word=${run && word ? names(word)[0] : ''} name="가려진 그림" room=${S.tall ? 0 : 560} />${run && html`<span class="n">${S.open && html`<i class="sig" /><span class="say">채팅에 정답</span>`}${worth(v.step)}점</span>`}<//>`}</div>
    ${done && (v.word || v.win) && html`<${Strap} t=${v.word} by=${v.win?.t} n=${v.win?.n} h=${at.foot} top=${y} />`}`
}

let small
/** 그림 한 겹. age 는 온 뒤 지난 시간 */
function film(g, b, [x, y, w, h], age, S, v, lid, now, area) {
  const k = b.full && b.n != null ? Math.min(1, age / 750) : 1
  const [W, H] = [b.img.naturalWidth, b.img.naturalHeight]
  if (b.full && b.mode === 'zoom' && b.f && k < 1) {
    // 보이던 부분에서 멈추지 않고 그대로 물러나 제자리로
    const c = lay(S, { ...b, full: false }, true)
    const [l, o, z] = region(b.n + 1, b.f)
    const w0 = c.box[2] / z
    const w1 = w0 * (w / w0) ** ease.inOut(k)
    const q = (w1 - w0) / (w - w0)
    const [x0, y0] = [c.box[0] - l * w0, c.top + c.box[1] - (o * w0) / b.ar]
    ;[x, y, w, h] = [x0 + (x - x0) * q, y0 + (y - y0) * q, w1, w1 / b.ar]
  }
  // 남는 양옆. 끝이 고른 그림은 그 줄의 색을 그대로 늘이고, 아니면 가장자리 색 하나로
  if (x > 1 || x + w < S.w - 1) {
    if (!b.flat) { g.fillStyle = b.bg; g.fillRect(0, area.top, S.w, area.h) } else {
      const c = b.full || b.mode !== 'pixel' ? Math.ceil(W / 400) : 1
      g.imageSmoothingEnabled = b.full || b.mode !== 'pixel'
      if (x > 0) g.drawImage(b.img, 0, 0, c, H, -1, y, x + 2, h)
      if (x + w < S.w) g.drawImage(b.img, W - c, 0, c, H, x + w - 1, y, S.w - x - w + 2, h)
    }
  }
  g.imageSmoothingEnabled = !(b.mode === 'pixel' && !b.full)
  g.imageSmoothingQuality = 'high'
  if (b.full && k < 1 && b.mode === 'pixel') {
    // 칸이 잘게 쪼개지며 원본으로
    const c = COLS[b.n]
    const n = Math.round(c * (240 / c) ** ease.inOut(k))
    small ??= document.createElement('canvas')
    small.width = n
    small.height = Math.max(1, Math.round(n / b.ar))
    const d = small.getContext('2d')
    d.imageSmoothingQuality = 'high'
    d.drawImage(b.img, 0, 0, small.width, small.height)
    g.imageSmoothingEnabled = false
    g.drawImage(small, x, y, w, h)
    return
  }
  if (b.mode === 'zoom' && !b.full) {
    const [l, o, z] = region(v.phase === 'run' ? Math.max(b.n, Math.min(b.n + 1, passed(v, Date.now()))) : b.n, b.f)
    const [bl, bo, bz] = region(b.n + 1, b.f)
    g.drawImage(b.img, ((l - bl) / bz) * W, ((o - bo) / bz) * H, (z / bz) * W, (z / bz) * H, x, y, w, h)
    return
  }
  g.drawImage(b.img, x, y, w, h)
  if (b.mode !== 'tile' || !b.tiles || (b.full && (b.n == null || k === 1))) return
  const { cols, rows, order } = b.tiles
  const from = opened(b.full ? b.n : b.n - 1, order.length)
  const to = b.full ? order.length : opened(b.n, order.length)
  const gap = S.mini ? 2 : 3
  order.forEach((i, j) => {
    if (j < from) return
    // 막 열린 조각은 한쪽으로 걷힘
    const p = j >= to ? 0 : !b.full && !b.up ? 1 : ease.inOut(Math.max(0, Math.min(1, (age - (j - from) * (b.full ? 26 : 110)) / 420)))
    if (p >= 1) return
    const [tw, th] = [w / cols, h / rows]
    const o = y + Math.floor(i / cols) * th
    // 양 끝 조각은 화면 끝까지
    const l = i % cols ? x + (i % cols) * tw : Math.min(0, x)
    const end = i % cols === cols - 1 ? Math.max(S.w, x + w) : x + ((i % cols) + 1) * tw
    const left = l + (end - l) * p
    g.clearRect(left - .5, o - .5, end - left + 1, th + 1)
    g.fillStyle = lid
    g.fillRect(left + gap, o + gap, Math.max(0, end - left - gap * 2), th - gap * 2)
  })
}
