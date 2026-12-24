// 그림 맞히기. 제시어를 그리면 채팅에서 먼저 맞힌 사람이 점수
import { html, Frame, Call, Win, Rows, Remain, Panel, Listing, Icon, useStage, useState, useRef, useMemo, useEffect, useLayoutEffect, useFrame, clock, fit, u, px } from '../kit/ui.mjs'
import { BOARD, ERASE, wide, place, holder, pack, unpack, bytes, pause, grows, soft, even, span, cut, trace } from '../lib/catch.mjs'
import { WORDS, TALK, GUESS, CAT } from '../data/catch.mjs'
import { plain, choseong } from '../lib/words.mjs'
import { addScore, ranking } from '../lib/score.mjs'
import { randInt } from '../lib/rand.mjs'
import { LATE, retime } from '../lib/late.mjs'

const deck = () => WORDS.map((t, i) => ({ id: 'w' + i, t }))
/** "포클레인, 굴착기" 는 둘 다 맞는 말. 화면에는 앞의 것 */
export const names = t => t.split(',').map(x => x.trim()).filter(Boolean)
const real = list => list.filter(x => names(x.t).some(plain))
/** 끝에 붙은 ㅋㅋ, ㅠㅠ 는 떼고 비교 */
export const right = (word, text) => { const t = plain(text).replace(/[ㄱ-ㅎㅏ-ㅣ]+$/, ''); return !!t && names(word).some(x => plain(x) === t) }
/** 글자 수와 초성 힌트. 가린 글자는 * */
export function masked(word, hint, count = true) {
  let n = hint
  const t = [...names(word)[0]].map(c => (c === ' ' ? c : n-- > 0 ? choseong(c) : '*')).join('')
  return count ? t : t.replace(/[* ]/g, '')
}
const letters = t => [...names(t)[0]].filter(c => c !== ' ').length
const COLORS = ['', '빨강', '노랑', '초록', '파랑', '갈색']
const NIBS = [5, 9, 17]

export const strap = px(`
.strap { position: absolute; left: 0; right: 0; padding: 0 var(--pad); display: flex; align-items: center; justify-content: space-between; gap: 60u; z-index: 2; }
.strap b { font-weight: 600; letter-spacing: -.045em; line-height: 1.2; flex: none; }
.strap p { letter-spacing: -.04em; line-height: 1.2; min-width: 0; display: flex; gap: .4em; margin-left: auto; }
.strap i { font-style: normal; flex: none; color: var(--fg2); }
.tall .strap { flex-direction: column; align-items: flex-start; justify-content: center; gap: 16u; }
.tall .strap p { margin: 0; max-width: 100%; }
.strap.in2 { animation: strap .6s cubic-bezier(.2, .8, .3, 1); }
@keyframes strap { from { clip-path: inset(0 100% 0 0); } }
@media (prefers-reduced-motion: reduce) { .strap.in2 { animation: none; } }
.sec .clue { display: inline-flex; }
.clue i { font-style: normal; width: .96em; text-align: center; }
.clue .s { width: .4em; }
.clue .o:first-child { margin-left: -.2em; }
.clue .o::before { content: ""; display: inline-block; width: .56em; height: .56em; border-radius: 50%; background: currentColor; vertical-align: .06em; }
`)

export default {
  id: 'catch',
  save: ['words', 'secs'],
  // phase idle | draw | done. cur 지금 제시어, ink 그은 선, pen { c 색, w 굵기, e 지우개 }, hint 연 초성 수
  // rest 는 첫 화면 미리보기에서 이어 그릴 선, ring 은 맞힌 순간의 소리
  init: () => ({ words: deck(), used: [], cur: null, phase: 'idle', ink: [], pen: { c: 0, w: 1, e: false }, hint: 0, count: true, secs: 120, endsAt: 0, win: null, ring: false, scores: {}, board: false, rest: [], restAt: 0 }),
  demo() {
    const ink = CAT.map((t, i) => ({ id: 'd' + i, ...unpack(t) }))
    const now = Date.now()
    return { ...this.init(), cur: { id: 'w0', t: '고양이' }, used: ['w0'], phase: 'draw', endsAt: now + 74e3, ink: ink.slice(0, 23), rest: ink.slice(23), restAt: now + 700, scores: { a: { t: '새벽고래', n: 3 }, b: { t: '구름감자', n: 2 }, c: { t: '겨울딸기', n: 2 }, d: { t: '라면참새', n: 1 } } }
  },
  demoMs: 11000,
  // 제시어와 목록은 맞히기 전까지 안 보냄
  view: s => ({
    phase: s.phase, board: s.board && s.phase !== 'draw', ink: s.phase === 'idle' ? [] : s.ink.map(pack), endsAt: s.endsAt,
    mask: s.phase === 'draw' ? masked(s.cur.t, s.hint, s.count) : '',
    word: s.phase === 'done' ? names(s.cur.t)[0] : '', win: s.phase === 'done' ? s.win : null,
    ranks: s.board ? ranking(s.scores) : [],
  }),
  open: s => s.phase === 'draw',
  chat(s, m) {
    if (s.phase !== 'draw' || (s.endsAt && m.at > s.endsAt + LATE) || !right(s.cur.t, m.text)) return s
    const who = { id: m.id, name: m.name?.trim() || '익명' }
    return { ...s, phase: 'done', endsAt: 0, win: { id: m.id, t: who.name }, scores: addScore(s.scores, who), ring: true }
  },
  say(s, rnd) {
    if (s.phase !== 'draw') return null
    const any = l => l[Math.floor(rnd() * l.length)]
    // 그림이 얼마쯤 그려진 뒤에야 맞힘
    if (!s.rest.length && s.ink.length > 3 && rnd() < .035) return names(s.cur.t)[0]
    const t = rnd() < .5 ? any(s.cur.t === '고양이' ? GUESS : names(any(real(s.words))?.t ?? '몰라')) : rnd() < .5 ? any(TALK) : null
    return t && right(s.cur.t, t) ? null : t
  },
  rate: 5,
  tick(s, now, room, act) {
    if (s.ring) { act.sfx.hit(); return { ...s, ring: false } }
    if (s.phase !== 'draw') return s
    if (s.endsAt && now >= s.endsAt + LATE) { act.sfx.end(); return { ...s, phase: 'done', endsAt: 0, win: null } }
    return s.rest.length && now >= s.restAt ? { ...s, ink: [...s.ink, s.rest[0]], rest: s.rest.slice(1), restAt: now + 420 } : s
  },
  acts: ({ get, set, sfx }) => ({
    words: words => set({ words }),
    reset: () => set({ words: deck(), used: [] }),
    /** 새 그림. x 를 안 주면 아직 안 나온 것 가운데 무작위 */
    play(x) {
      const s = get()
      const words = real(s.words).length ? s.words : deck()
      const all = real(words)
      const left = all.filter(y => !s.used.includes(y.id))
      const pool = left.length ? left : all.length > 1 ? all.filter(y => y.id !== s.cur?.id) : all
      const y = x ?? pool[randInt(pool.length)]
      set({ words, used: [...(left.length || x ? s.used.filter(k => k !== y.id) : []), y.id], cur: { id: y.id, t: y.t }, phase: 'draw', ink: [], rest: [], hint: 0, win: null, board: false, endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 })
      sfx.pop()
    },
    give: () => { set({ phase: 'done', endsAt: 0, win: null }); sfx.end() },
    home: () => set({ phase: 'idle', ink: [], board: false }),
    hint: () => { set(s => ({ ...s, hint: s.hint + 1 })); sfx.tick() },
    board: board => set({ board }),
    clear: () => set({ scores: {}, board: false }),
    // 도구를 바꾸는 것은 되돌리기에 안 남김. 되돌리기는 선 하나씩
    pen: p => set(s => ({ ...s, pen: { ...s.pen, e: false, ...p } }), false),
    ink: () => get().ink,
    put: (l, first) => set(s => (s.phase === 'idle' ? s : { ...s, ink: [...s.ink.filter(x => x.id !== l.id), l] }), first),
    wipe: () => set({ ink: [], rest: [] }),
  }),

  // 옆 판이 처음부터 열리면 다음 제시어들이 방송에 보임
  side: { icon: 'list', tip: '제시어', auto: false },
  Side({ s, act, close }) {
    // 선을 그을 때마다 긴 목록을 다시 만들지 않게 묶어 둠. 지금 제시어는 표시하지 않음 (창째로 내보내는 방송)
    const list = useMemo(() => html`<${Listing} list=${s.words} on=${act.words} hint="제시어" done=${x => s.used.includes(x.id)} pick=${act.play} tip="이 제시어로" />`, [s.words, s.used])
    return html`<${Panel} title="제시어" n=${real(s.words).length} close=${close} acts=${[{ icon: 'reset', tip: '처음으로', on: act.reset }, { icon: 'trash', tip: '모두 지우기', on: () => act.words([]), off: !s.words.length }]}>${list}<//>`
  },
  bar(s, a, room) {
    const opts = [
      { label: '제한 시간', v: s.secs, seg: [[60, '1분'], [120, '2분'], [180, '3분'], [0, '없음']], on: secs => a.set(retime(s.phase === 'draw', secs)) },
      { label: '글자 수 보이기', v: s.count, on: count => a.set({ count }) },
    ]
    if (s.phase === 'draw') {
      const { c, w, e } = s.pen
      return {
        left: [
          { icon: 'shuffle', tip: '다른 제시어', on: () => a.play() }, { icon: 'trash', tip: '그림 지우기', on: a.wipe, off: !s.ink.length },
          { icon: 'eraser', tip: '지우개 (E)', on: () => a.pen({ e: !e }), hot: e },
          { word: html`<i class="nib" style=${`--d:${NIBS[w]}px`} />`, tip: '굵기 ([ ])', on: () => a.pen({ w: (w + 1) % NIBS.length, e }) },
        ],
        main: { label: '정답 공개', on: a.give },
        right: [
          ...COLORS.map((t, i) => ({ word: html`<i class="hue" style=${`--c:var(--pen${i})`} />`, tip: `${t || (room?.look.theme === 'light' ? '검정' : '하양')} (${i + 1})`, on: () => a.pen({ c: i }), hot: !e && c === i })),
          { icon: 'bulb', tip: '초성 힌트', on: a.hint, off: s.hint >= letters(s.cur.t) },
        ],
        opts,
      }
    }
    return {
      left: s.board ? [{ icon: 'reset', tip: '점수 지우기', on: a.clear }] : s.phase === 'done' ? [{ icon: 'back', tip: '처음으로', on: a.home }] : [],
      main: { label: s.phase === 'idle' ? '시작' : '다음 제시어', on: () => a.play() },
      right: [{ icon: 'trophy', tip: '순위', on: () => a.board(!s.board), hot: s.board, off: !Object.keys(s.scores).length }], opts,
    }
  },
  key(e, a, s) {
    if (s.phase !== 'draw') return
    const n = /^Digit([1-6])$/.exec(e.code)?.[1]
    if (n) a.pen({ c: n - 1 })
    if (e.code === 'KeyE') a.pen({ e: !s.pen.e })
    if (e.code === 'BracketLeft' || e.code === 'BracketRight') a.pen({ e: s.pen.e, w: Math.max(0, Math.min(2, s.pen.w + (e.code === 'BracketLeft' ? -1 : 1))) })
  },

  Stage({ v, act, s }) {
    const S = useStage()
    if (v.board) return html`<${Frame} area title="순위"><${Rows} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 120} rows=${v.ranks.slice(0, S.mini ? 5 : 10).map(r => ({ id: r.id, n: r.at, t: r.t, r: r.n + '점', on: r.at === 1 }))} /><//>`
    if (v.phase === 'idle') return html`<${Frame} title="그림 맞히기"><${Call} v=${{ word: '정답' }} pre="시작하면 채팅에" /><//>`
    return html`<${Board} v=${v} act=${act} pen=${s?.pen} />${v.phase === 'done'
      ? v.ink.length ? html`<${Strap} t=${v.word} by=${v.win?.t} h=${strapH(S)} top=${0} />` : html`<${Win} title="그림 맞히기" t=${v.word} sub=${v.win?.t} />`
      : html`<${Frame} cls="t-catch" title=${html`<${Clue} t=${v.mask} word=${s && names(s.cur.t)[0]} name="그림 맞히기" room=${S.tall ? 0 : v.endsAt ? 560 : 360} />`} say="채팅에 정답" side=${v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`} />`}`
  },
  line: v => (v.phase === 'draw' ? [{ t: '채팅에', v: v.mask.replace(/\*/g, '●') || '정답', on: true }, v.endsAt > 0 && { v: clock(Math.max(0, v.endsAt - Date.now())) }] : v.phase === 'done' ? [{ t: v.word, v: v.win?.t, on: !!v.win }] : [{ t: '그림 맞히기' }]),
  css: px(`
.stage, :root { --pen0: var(--fg); }
:root, .stage[data-plate=clear] { --pen1: #ff5a4f; --pen2: #ffcc1f; --pen3: #3ecf7a; --pen4: #4a93ff; --pen5: #b9794d; }
:root[data-theme=light] { --pen1: #e2352a; --pen2: #eba900; --pen3: #15994e; --pen4: #1f6feb; --pen5: #8c5530; }
.t-paper { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; }
.stage[data-plate=clear] .t-paper { filter: drop-shadow(0 2u 5u rgb(0 0 0 / .45)); }
.t-catch { pointer-events: none; }
.t-catch .sec { pointer-events: auto; }
.ic:has(> .nib), .ic:has(> .hue) { padding: 0; }
.nib { width: var(--d); height: var(--d); border-radius: 50%; background: currentColor; }
.hue { width: 24px; height: 24px; border-radius: 50%; background: var(--c); position: relative; }
.ic:has(> .hue), .ic:has(> .hue):hover, .ic:has(> .hue)[aria-pressed=true] { background: none; min-width: 40px; }
.ic[aria-pressed=true] > .hue::after { content: ""; position: absolute; inset: -5px; border: 2px solid var(--fg); border-radius: 50%; }
/* 폰에서는 색, 큰 단추, 나머지를 세 줄로. 색이 그림 바로 아래 */
@media (max-width: 720px) {
  footer.bar:has(.hue) { grid-template: auto auto auto / 100%; }
  footer.bar:has(.hue) > div:not(.gos) { flex-wrap: nowrap; justify-content: space-between; gap: 0; }
  footer.bar:has(.hue) > div:last-child { grid-area: 1 / 1; }
  footer.bar:has(.hue) > .gos { grid-area: 2 / 1; }
  footer.bar:has(.hue) > div:first-child { grid-area: 3 / 1; }
}
`) + strap,
}

/** 제목 자리의 글자 칸. 글자 수를 안 보이면 name. 진행 화면에서는 눈 단추를 누르는 동안만 답이 보임. room 은 같은 줄의 다른 글이 쓰는 폭 */
export function Clue({ t, word, name, room }) {
  const S = useStage()
  const [see, set] = useState(false)
  const cells = see ? word : t
  // 글자가 많은 답은 칠 말, 시간과 겹치지 않게 줄임
  const size = Math.min(S.mini ? 52 : 72, (S.bw - room * (S.mini ? .7 : 1) - (word ? 90 : 0)) / Math.max(1, (t || (see && word) || name).length * .96))
  return html`<span class="sec" style=${`font-size:${u(size)}`}>${cells ? html`<span class="clue">${[...cells].map((c, i) => html`<i key=${i} class=${c === '*' ? 'o' : c === ' ' ? 's' : ''}>${c === '*' ? '' : c}</i>`)}</span>` : name}${word && html`<button type="button" aria-label="누르는 동안 보기" onPointerDown=${() => set(true)} onPointerUp=${() => set(false)} onPointerLeave=${() => set(false)}><${Icon} n=${see ? 'show' : 'hide'} /></button>`}</span>`
}

/** 정답 띠의 높이. 글자 칸이 있던 자리에 들어와 그림을 가리지도 밀지도 않음 */
const strapH = S => S.h * (S.mini ? .23 : S.tall ? .19 : .21)
/** 결과 띠. 답과 맞힌 사람. n 은 맞힌 점수 */
export function Strap({ t, by, n, h: H, top }) {
  const S = useStage()
  const w = by && !S.tall ? S.bw * .6 : S.bw
  const big = fit(t, w, Math.min(H * (S.tall ? .5 : .68), S.w * .2))
  const more = n ? 170 * (S.mini ? .7 : 1) : 0
  return html`<div class=${'strap inv' + (S.still ? '' : ' in2')} style=${`height:${u(H)};top:${u(top)}`}>${t && html`<b class="cut" style=${`font-size:${u(big)};max-width:${u(w)}`}>${t}</b>`}${by && html`<p style=${`font-size:${u(Math.min(H * (S.tall ? .25 : .38), fit(by, (S.tall ? S.bw : S.bw * .36) - more, S.mini ? 60 : 104, S.mini ? 34 : 48, 600, -.04)))}`}><span class="cut">${by}</span>${n > 0 && html`<i>${n}점</i>`}</p>`}</div>`
}

/** 그림판의 종이. 다 그은 선은 dry 에 말려 두고 긋는 중인 선만 매번 다시 그림 */
function sheet(el) {
  const dry = document.createElement('canvas')
  const [g, d] = [el, dry].map(c => c.getContext('2d'))
  let had = []
  let was = ''
  let color = []
  const draw = (t, l) => { t.globalCompositeOperation = l.c === ERASE ? 'destination-out' : 'source-over'; t.strokeStyle = color[l.c] ?? '#000'; t.lineWidth = wide(l); trace(t, l.q ?? even(l)) }
  return (W, H, at, done, wet) => {
    const css = getComputedStyle(el)
    color = COLORS.map((_, i) => css.getPropertyValue('--pen' + i).trim())
    const r = Math.min(2, globalThis.devicePixelRatio || 1)
    const key = [W, H, r, at.k.toFixed(4), at.x.toFixed(1), at.y.toFixed(1), ...color].join()
    const [w, h] = [Math.round(W * r), Math.round(H * r)]
    if (el.width !== w || el.height !== h) for (const c of [el, dry]) { c.width = w; c.height = h }
    if (key !== was || had.length > done.length || had.some((l, i) => l !== done[i])) {
      d.setTransform(1, 0, 0, 1, 0, 0)
      d.clearRect(0, 0, w, h)
      had = []
      was = key
    }
    for (const t of [d, g]) { t.lineCap = t.lineJoin = 'round'; t.setTransform(at.k * r, 0, 0, at.k * r, at.x * r, at.y * r) }
    for (const l of done.slice(had.length)) draw(d, l)
    had = done
    g.save()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalCompositeOperation = 'copy'
    g.drawImage(dry, 0, 0)
    g.restore()
    for (const l of wet) draw(g, l)
  }
}

/** 그림판. 진행 화면은 손을 바로 따라가고, 방송 화면은 받은 만큼을 다음 것이 올 때까지 이어서 그림 */
function Board({ v, act, pen }) {
  const S = useStage()
  const ref = useRef()
  const m = useRef({}).current
  const [W, H] = [S.w * S.u, S.H]
  const live = v.phase === 'draw'
  m.hand ??= act && holder({ put: act.put, size: () => bytes(act.ink().map(pack)) })
  const hand = m.hand
  m.v = v

  const paint = now => {
    const goal = m.v.ink
    let done
    let wet
    if (act) {
      const open = new Set(hand.wet.map(l => l.id))
      done = act.ink().filter(l => !open.has(l.id))
      wet = hand.wet.map(l => ({ c: l.c, w: l.w, q: soft(l) }))
    } else {
      const all = goal.map(unpack)
      if (m.goal !== goal) {
        const on = m.goal && !S.still && grows(m.goal, goal)
        if (!on) { m.i = Math.max(0, all.length - 1); m.n = all.length ? span(even(all.at(-1))) : 0 }
        m.goal = goal
        m.end = now + (on ? pause(bytes(goal)) + 60 : 0)
      }
      // 남은 길이를 다음 것이 올 때까지 고르게 나눠 그림
      const len = all.slice(m.i).map(l => span(even(l)))
      const left = len.reduce((a, b) => a + b, 0) - m.n
      m.n += left * Math.min(1, (now - (m.at ?? now)) / Math.max(1, m.end - (m.at ?? now)))
      while (m.i < all.length - 1 && m.n >= len[0]) { m.n -= len.shift(); m.i++ }
      done = all.slice(0, m.i)
      wet = all[m.i] ? [m.n >= len[0] ? all[m.i] : { ...all[m.i], q: cut(even(all[m.i]), m.n) }] : []
    }
    // 자리가 바뀌면 미끄러져 감
    const to = place(act ? done : goal.map(unpack), W, H)
    const p = 1 - Math.exp(-(now - (m.at ?? now)) / 95)
    const at = m.cam
    m.cam = !at || S.still || !done.length || (Math.abs(at.k / to.k - 1) < .002 && Math.hypot(at.x - to.x, at.y - to.y) < .5) ? to : { k: at.k * (to.k / at.k) ** p, x: at.x + (to.x - at.x) * p, y: at.y + (to.y - at.y) * p }
    m.at = now
    const key = [W, H, m.cam.k, m.cam.x, m.cam.y, done.length, act ? '' : m.n].join()
    if (!wet.length && key === m.key && done.every((l, i) => l === m.done[i]) && !m.fresh) return
    Object.assign(m, { key, done, fresh: wet.length > 0 })
    ;(m.draw ??= sheet(ref.current))(W, H, m.cam, done, wet)
  }
  useLayoutEffect(() => { m.fresh = true; paint(performance.now()) })
  useFrame(!S.still, () => { hand?.beat(performance.now()); m.paint(performance.now()) }, [])
  m.paint = paint

  // 판 밖을 누르거나 글쇠를 치면 쥐고 있던 선부터 넣음. 되돌리기와 다음 제시어가 어긋나지 않게
  useEffect(() => {
    if (!hand) return
    const all = () => { hand.up(); hand.flush() }
    const out = e => e.target !== ref.current && all()
    const key = e => (e.ctrlKey || e.metaKey ? all() : hand.flush())
    addEventListener('pointerdown', out, true)
    addEventListener('keydown', key, true)
    document.addEventListener('visibilitychange', all)
    return () => { all(); removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true); document.removeEventListener('visibilitychange', all) }
  }, [])
  useEffect(() => { if (hand && !live) { hand.up(); hand.flush() } }, [live])

  if (!act || !live) return html`<canvas ref=${ref} class="t-paper" />`
  const c = pen.e ? ERASE : pen.c
  const spot = e => { const b = m.box; return [(e.clientX - b.left - m.cam.x) / m.cam.k, (e.clientY - b.top - m.cam.y) / m.cam.k] }
  const end = e => { if (e.pointerId === m.id) { m.id = null; hand.up() } }
  return html`<canvas ref=${ref} class="t-paper" style=${`cursor:${nib(pen.e ? null : `var`, wide({ c, w: pen.w }) * (H / BOARD[1]), ref.current, pen.c)}`}
    onPointerDown=${e => {
      // 펜을 쓰는 동안은 손바닥이 닿아도 안 그어짐
      if (e.pointerType === 'pen') m.pen = e.timeStamp
      if (e.button || !e.isPrimary || (e.pointerType === 'touch' && e.timeStamp - (m.pen ?? -1e9) < 4000)) return
      e.preventDefault()
      m.box = ref.current.getBoundingClientRect()
      m.id = e.pointerId
      try { ref.current.setPointerCapture(e.pointerId) } catch { /* 이미 뗀 손 */ }
      hand.down({ id: Date.now().toString(36) + randInt(1296).toString(36), c: e.buttons === 32 ? ERASE : c, w: pen.w }, ...spot(e))
    }}
    onPointerMove=${e => { if (e.pointerId !== m.id) return; const all = e.getCoalescedEvents?.(); for (const q of all?.length ? all : [e]) hand.move(...spot(q)) }}
    onPointerUp=${end} onPointerCancel=${end} onLostPointerCapture=${end} />`
}
/** 붓끝 크기와 색을 그대로 보이는 커서 */
function nib(on, size, el, i) {
  const d = Math.max(6, Math.min(116, size))
  const n = Math.ceil(d) + 6
  const color = el ? getComputedStyle(el).getPropertyValue('--pen' + i).trim() : '#fff'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}"><circle cx="${n / 2}" cy="${n / 2}" r="${d / 2}" fill="${on ? color : 'none'}" stroke="#000" stroke-opacity=".5" stroke-width="3"/><circle cx="${n / 2}" cy="${n / 2}" r="${d / 2}" fill="none" stroke="#fff" stroke-width="1.4"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.round(n / 2)} ${Math.round(n / 2)}, crosshair`
}
