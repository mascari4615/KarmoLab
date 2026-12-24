// 한마디 모으기. 채팅의 짧은 답을 같은 말끼리 묶어 많이 나온 말일수록 크게
import { html, Frame, Field, Text, Win, useStage, useState, useEffect, useLayoutEffect, useRef, fit, u, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { word, layout } from '../lib/cloud.mjs'
import WORDS from '../data/cloud.mjs'

const ASK = '오늘 기분을 한마디로'
const EACH = 5       // 여러 개일 때 한 사람이 낼 수 있는 말
const KINDS = 1500
const SHOW = 60      // 방송 화면에 보내는 말. 이보다 많으면 어차피 안 보임
const CALM = 1500    // 자리를 다시 잡는 간격. 읽을 틈

const ranked = s => Object.entries(s.words).filter(([k]) => !s.ban[k]).map(([k, x]) => ({ k, ...x })).sort((a, b) => b.n - a.n || a.no - b.no)
/** 끝에 크게 보일 말. 1등이 셋 넘게 겹치거나 두 번 나온 말이 없으면 없음 */
function winner(l) {
  const top = l.filter(x => x.n === l[0].n)
  return l[0]?.n > 1 && top.length <= 3 ? { t: top.map(x => x.t).join(', '), n: l[0].n, tie: top.length > 1 } : null
}

export default {
  id: 'cloud',
  // words 비교용 글마다 { t 보일 글, n 몇 명, no 나온 차례 }, says 사람마다 낸 말, ban 뺀 말, no 받은 답 수, q 몇 번째 질문
  init: () => ({ title: '', phase: 'edit', many: false, all: false, words: {}, says: {}, ban: {}, no: 0, q: 1 }),
  save: ['title', 'many'],
  demo() {
    const n = [14, 9, 8, 7, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1, 1]
    return { title: ASK, phase: 'open', many: false, all: false, words: Object.fromEntries(n.map((x, i) => { const w = word(WORDS[i]); return [w.k, { t: w.t, n: x, no: i + 1 }] })), says: Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['c' + i, ['x']])), ban: {}, no: 60, q: 1 }
  },
  demoPress: [8200],
  demoMs: 12500,
  // 뺀 말은 안 보냄
  view(s) {
    const l = ranked(s)
    return { title: s.title, phase: s.phase, count: Object.keys(s.says).length, out: Object.keys(s.ban).length, words: l.slice(0, SHOW).map(({ k, t, n, no }) => ({ k, t, n, no })), win: s.phase === 'done' && !s.all && l.length ? winner(l) : null }
  },

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const w = word(m.text)
    const mine = s.says[m.id] ?? []
    if (!w || mine.includes(w.k) || mine.length >= (s.many ? EACH : 1)) return s
    const had = s.words[w.k]
    if (!had && Object.keys(s.words).length >= KINDS) return s
    return { ...s, no: s.no + 1, says: { ...s.says, [m.id]: [...mine, w.k] }, words: { ...s.words, [w.k]: had ? { ...had, n: had.n + 1 } : { t: w.t, n: 1, no: s.no + 1 } } }
  },
  say: (s, rnd) => (rnd() < .7 ? WORDS[Math.floor(rnd() ** 2.4 * WORDS.length)] + (rnd() < .2 ? 'ㅋㅋ' : '') : null),
  rate: 4,
  // 되돌려도 그 사이에 온 답은 남김
  undo: (s, now) => (now.q === s.q && now.no > s.no ? { ...s, no: now.no, says: now.says, words: now.words } : s),

  acts: ({ set }) => ({
    take: () => set(s => ({ ...s, phase: 'open', title: s.title.trim() || ASK, all: false })),
    close: () => set(s => ({ ...s, phase: ranked(s).length ? 'done' : 'edit', all: false })),
    fresh: () => set(s => ({ ...s, title: '', phase: 'edit', all: false, words: {}, says: {}, ban: {}, no: 0, q: s.q + 1 })),
    ban: k => set(s => ({ ...s, ban: { ...s.ban, [k]: 1 } })),
    see: all => set({ all }, false),
  }),
  bar(s, a) {
    const done = s.phase === 'done'
    const won = done && winner(ranked(s))
    return {
      main: s.phase === 'edit' ? { label: '받기 시작', on: a.take } : done ? { label: '새 질문', on: a.fresh } : { label: '마감', on: a.close },
      left: [done && { icon: 'inbox', tip: '더 받기', on: a.take }],
      right: [won && { word: '모두 보기', tip: '모은 말', hot: s.all, on: () => a.see(!s.all) }],
      opts: [{ label: '한 사람', v: s.many, seg: [[false, '하나'], [true, '여러 개']], on: many => a.set({ many }) }],
    }
  },
  line: v => [{ t: v.title.trim() || '채팅에 한마디', v: v.words[0]?.n > 1 ? v.words[0].t : v.count ? `${v.count}명` : null, on: v.phase === 'done' }],

  Stage({ v, act }) {
    const S = useStage()
    const count = `${v.count.toLocaleString('ko-KR')}명`
    if (v.phase === 'edit' || !v.words.length) return html`<${Frame} cls="t-cloud" title=${html`<span class=${v.phase === 'open' ? '' : 'd2'}>채팅에 한마디</span>`}>
      <div class="ask"><${Text} value=${v.title} on=${act && (title => act.set({ title: title.replace(/\\n/g, ' ') }))} hint=${ASK} w=${S.bw} h=${S.bh * .9} max=${S.h * .24} lh=${1.12} len=${60} /></div><//>`
    const wide = S.bw - (width100(count, 600, -.03) / 100) * (S.mini ? 52 : 72) - (S.mini ? 90 : 160)
    const title = html`<${Field} v=${v} act=${act} k="title" cls="cut" hint=${ASK} max=${60} style=${`font-size:${u(fit(v.title || ASK, wide, S.mini ? 52 : 72, S.mini ? 34 : 48, 600, -.03))}`} />`
    if (v.win) return html`<${Win} title=${title} t=${v.win.t} sub=${`${v.win.n.toLocaleString('ko-KR')}명${v.win.tie ? '씩' : ''}`} />`
    return html`<${Frame} area cls="t-cloud" title=${title} side=${html`<span>${count}</span>`}><${Words} list=${v.words} out=${v.out} act=${act} w=${S.bw} h=${S.ah + (S.mini ? 0 : 16)} /><//>`
  },
  css: px(`
.t-cloud .ask { position: absolute; inset: 0; display: grid; align-content: center; }
.t-cloud .wds { position: relative; top: 24u; }
.mini .t-cloud .wds { top: 14u; }
.t-cloud .wd { position: absolute; left: 0; top: 0; line-height: 1; letter-spacing: -.045em; white-space: nowrap; transform-origin: 0 0; padding: 0; }
.t-cloud .wd > span { display: block; animation: pin .45s var(--ease); }
.t-cloud .wd.lead > span { position: relative; z-index: 0; color: var(--on); text-shadow: none; }
.t-cloud .wd.lead > span::before { content: ""; position: absolute; z-index: -1; inset: -.05em -.1em -.07em; background: var(--key); }
.t-cloud button.wd:hover { text-decoration: line-through; text-decoration-thickness: .08em; }
.t-cloud button.wd:not(.lead):hover { color: var(--fg2); }
`),
}

/** 자리를 너무 자주 바꾸지 않게 뜸을 들임. 진행 화면에서 마우스를 움직이는 동안은 멈춤 */
function useCalm(list, now) {
  const [show, set] = useState(list)
  const at = useRef(0)
  const hold = useRef(0)
  const next = useRef(list)
  next.current = list
  const key = list.map(x => x.k + x.n).join()
  useEffect(() => {
    if (next.current === show) return
    let t
    const go = () => { const wait = Math.max(at.current + CALM, hold.current) - Date.now(); if (wait > 0) t = setTimeout(go, wait); else { at.current = Date.now(); set(next.current) } }
    go()
    return () => clearTimeout(t)
  }, [key])
  // 뺀 말은 바로 사라짐
  useLayoutEffect(() => { hold.current = 0; at.current = Date.now(); set(next.current) }, [now])
  return [show, () => { hold.current = Date.now() + 900 }]
}

function Words({ list, out, act, w, h }) {
  const S = useStage()
  const [show, hold] = useCalm(list, out)
  const at = layout(show, { w, h, max: S.h * .42, min: S.mini ? 34 : 48, lead: S.h * .19, wide: t => width100(t, 600, -.045) / 100 })
  // 1등만 뒤집힘. 셋 넘게 겹치면 1등이 없는 것
  const lead = at[0]?.n > 1 && at.filter(x => x.n === at[0].n).length <= 3
  const box = useRef()
  const was = useRef(new Map())
  useLayoutEffect(() => {
    const now = new Map(at.map(x => [x.k, x]))
    if (!S.still) for (const el of box.current.children) {
      const a = was.current.get(el.dataset.k)
      const b = now.get(el.dataset.k)
      if (!a || !b || (a.x === b.x && a.y === b.y && a.s === b.s)) continue
      // 가까이 옮기면 미끄러지고, 줄을 바꾸거나 멀리 가면 다른 말 위를 지나지 않게 새 자리에서 떠오름
      const near = Math.abs(a.y + a.s * .86 - b.y - b.s * .86) < b.s * .6 && Math.abs(a.x - b.x) < b.s * 1.2
      el.animate(near ? [{ transform: `translate(${(a.x - b.x) * S.u}px,${(a.y - b.y) * S.u}px) scale(${a.s / b.s})` }, { transform: 'none' }] : [{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' })
    }
    was.current = now
  }, [at.map(x => `${x.k},${x.x | 0},${x.y | 0},${x.s | 0}`).join()])
  return html`<div ref=${box} class="wds" onPointerMove=${act && hold}>${at.map((x, i) => {
    const p = { key: x.k, 'data-k': x.k, class: 'wd' + (!lead ? '' : x.n === at[0].n ? ' lead' : x.lv === 3 ? ' d2' : ''), style: `left:${u(x.x)};top:${u(x.y)};font-size:${u(x.s)}` }
    return act ? html`<button type="button" ...${p} title="빼기" onClick=${() => act.ban(x.k)}><span>${x.t}</span></button>` : html`<div ...${p}><span>${x.t}</span></div>`
  })}</div>`
}
