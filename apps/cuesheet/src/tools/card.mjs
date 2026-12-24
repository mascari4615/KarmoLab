// 뽑기판. 번호만 보이는 칸을 하나씩 뒤집음. 채팅이 번호를 고르거나 후원만큼 뒤집어도 됨
import { html, Frame, Field, Panel, Listing, goodsNote, Remain, u, fitPara, useStage, item, px } from '../kit/ui.mjs'
import { shuffle, randInt } from '../lib/rand.mjs'
import { readChoice, leaders, norm } from '../lib/tally.mjs'
import { paid, addPaid, takePaid, waiting, priceOpt, sayPaid } from '../lib/paid.mjs'
import { blank } from '../lib/owe.mjs'

/** "꽝*8" 은 여덟 장 */
export function cardsOf(list) {
  return list.flatMap(x => { const m = /^(.*?)\s*[*xX]\s*(\d{1,3})\s*$/.exec(x.t); const t = (m ? m[1] : x.t).trim(); return t ? Array(m ? Math.max(1, +m[2]) : 1).fill(t) : [] }).slice(0, 100)
}
const ASK = 12e3
/** 후원으로 뒤집은 칸을 읽을 시간 */
const REST = 2200
/** 칸이 가장 네모에 가까워지는 줄 수 */
const cols = (n, w, h) => { let best = [1, 0]; for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c); const k = Math.min(w / c, (h / r) * 1.5) * (1 - (c * r - n) / (c * r) * .5); if (k > best[1]) best = [c, k] } return best[0] }

export default {
  id: 'card',
  digits: true,
  save: ['title', 'list'],
  // deck 섞인 칸, open 뒤집은 칸 번호 (순서대로), at 마지막에 뒤집은 때, who 뒤집게 한 사람. ask 는 채팅이 고르는 중
  // want 후원 글에 적힌 번호들
  init: () => ({ title: '', list: [item('꽝*8'), item('벌칙*3'), item('면제')], deck: null, open: [], ask: 0, votes: {}, at: 0, who: '', want: [], ...paid }),
  demo: () => ({ title: '벌칙 뽑기', list: [item('꽝*8'), item('애교*2'), item('노래'), item('면제')], deck: ['꽝', '꽝', '애교', '꽝', '꽝', '노래', '꽝', '꽝', '면제', '꽝', '애교', '꽝'], open: [3, 7, 0, 5], ask: 0, votes: {}, at: 0, who: '', want: [], ...paid }),
  // 아직 안 뒤집은 칸의 내용은 방송 화면에 보내지 않음
  view: s => {
    const deck = s.deck ?? cardsOf(s.list)
    const n = deck.length
    const count = Array(n).fill(0)
    if (s.ask) for (const id in s.votes) count[s.votes[id]]++
    const left = {}
    deck.forEach((t, i) => { if (!s.open.includes(i)) left[t] = (left[t] ?? 0) + 1 })
    return { title: s.title, who: s.who, wait: waiting(s), n, on: !!s.deck, open: s.open.map(i => [i, deck[i]]), ask: s.ask, lead: s.ask ? leaders(count) : [], left: Object.entries(left).sort((a, b) => a[1] - b[1]).slice(0, 4) }
  },
  open: s => s.ask > 0 || (s.price > 0 && !!s.deck),
  sig: s => s.ask > 0,
  chat(s, m) {
    if (s.deck && s.price && m.pay) {
      const t = addPaid(s, m, 100)
      return t === s ? s : { ...t, want: [...s.want, ...(norm(m.text).match(/\d+/g) ?? []).map(x => x - 1).filter(i => i < s.deck.length)].slice(0, 200) }
    }
    if (!s.ask) return s
    const i = readChoice(m.text, s.deck.map(() => ''))
    return i < 0 || s.open.includes(i) ? s : { ...s, votes: { ...s.votes, [m.id]: i } }
  },
  say: (s, rnd) => sayPaid(s, rnd) ?? (s.ask && rnd() < .7 ? String(1 + Math.floor(rnd() ** 1.5 * s.deck.length)) : null),
  rate: 8,
  tick(s, now, room, act) {
    const shut = (s.deck ?? []).map((_, i) => i).filter(i => !s.open.includes(i))
    if (!s.ask) {
      if (!s.wait.length || !shut.length || now < s.at + REST) return s
      const i = s.want.find(x => shut.includes(x)) ?? shut[randInt(shut.length)]
      act.sfx[blank(s.deck[i]) ? 'pop' : 'hit']()
      return { ...s, ...takePaid(s), want: s.want.filter(x => x !== i), open: [...s.open, i], at: now }
    }
    if (now < s.ask) return s
    const count = s.deck.map(() => 0)
    for (const id in s.votes) count[s.votes[id]]++
    const top = leaders(count)
    const i = top.length ? top[randInt(top.length)] : shut[randInt(shut.length)]
    act.sfx.hit()
    return { ...s, ask: 0, votes: {}, open: [...s.open, i], at: now, who: '' }
  },
  acts: ({ get, set, sfx, owe }) => ({
    list: list => set({ list, deck: null, open: [], ask: 0, who: '', want: [] }),
    mix() { set({ deck: shuffle(cardsOf(get().list)), open: [], ask: 0, votes: {}, who: '', want: [] }); sfx.count() },
    flip(i) { const s = get(); const deck = s.deck ?? shuffle(cardsOf(s.list)); if (s.open.includes(i)) return; set({ deck, open: [...s.open, i], ask: 0, at: Date.now(), who: '' }); sfx[blank(deck[i]) ? 'pop' : 'hit']() },
    ask: () => set({ ask: Date.now() + ASK, votes: {} }),
    stop: () => set({ ask: 0 }),
    bill: x => owe([x]),
    all: () => set(s => ({ ...s, ask: 0, open: [...s.open, ...s.deck.map((_, i) => i).filter(i => !s.open.includes(i))] })),
  }),
  side: { icon: 'list', tip: '칸 내용' },
  Side: ({ s, act, close }) => html`<${Panel} title="칸 내용" n=${cardsOf(s.list).length} close=${close} foot=${s.price > 0 && goodsNote(s.list.map(x => x.t))}><${Listing} list=${s.list} on=${act.list} hint="꽝*8" max=${100} /><//>`,
  bar(s, a) {
    const n = cardsOf(s.list).length
    const opts = [priceOpt(s, a)]
    if (!s.deck) return { main: { label: '섞기', on: a.mix, off: n < 2 }, opts }
    const done = s.open.length >= s.deck.length
    return {
      left: [{ icon: 'shuffle', tip: '다시 섞기', on: a.mix, off: done }],
      main: done ? { label: '다시 섞기', on: a.mix } : s.ask ? { label: '그만 받기', on: a.stop } : { label: '채팅이 고르기', on: a.ask },
      right: [!done && { icon: 'show', tip: '모두 뒤집기', on: a.all }, s.open.length > 0 && !blank(s.deck[s.open.at(-1)]) && { icon: 'edit', tip: '장부에 적기', on: () => a.bill({ who: s.who, t: s.deck[s.open.at(-1)], n: 1 }) }],
      opts,
    }
  },
  line: v => [v.open.length > 0 && { t: v.who || '방금', v: v.open.at(-1)[1], on: true }, { t: '남은 칸', v: v.n - v.open.length }],
  Stage({ v, act }) {
    const S = useStage()
    const W = S.bw
    const H = S.ah + (S.mini ? 0 : 30)
    const c = Math.max(1, cols(v.n, W, H))
    const r = Math.max(1, Math.ceil(v.n / c))
    const gap = S.mini ? 6 : 8
    const [w, h] = [(W - gap * (c - 1)) / c, (H - gap * (r - 1)) / r]
    const num = Math.min(h * .5, w * .42, 190)
    const text = new Map(v.open)
    const last = v.open.at(-1)?.[0]
    return html`<${Frame} area cls="t-card" title=${html`<${Field} v=${v} act=${act} k=title hint="뽑기판" max=${30} cls="cut" />`} left=${v.who && `${v.who}${v.wait ? `, 밀린 것 ${v.wait}` : ''}`} side=${v.ask ? html`<${Remain} at=${v.ask} />` : v.on && html`<span class="d2">${v.left.slice(0, S.tall ? 2 : 4).map(([t, n]) => html`<span key=${t} class="lf">${t} ${n}</span>`)}</span>`}>
      <div class="g" style=${`grid-template-columns:repeat(${c},minmax(0,1fr));grid-auto-rows:${u(h)};gap:${u(gap)}`}>${Array.from({ length: v.n }, (_, i) => {
        const t = text.get(i)
        const cls = v.lead.includes(i) ? ' lead' : ''
        return t == null
          ? html`<button type="button" key=${i} class=${cls} disabled=${!act} aria-label=${i + 1 + '번 뒤집기'} onClick=${() => act?.flip(i)}><span style=${`font-size:${u(num)}`}>${i + 1}</span></button>`
          : html`<div key=${'o' + i} class=${'o' + (i === last ? ' inv' : '')}><span style=${`font-size:${u(fitPara(t, w * .82, h * .8, { max: 190, min: 30, lh: 1.08 }))}`}>${t}</span></div>`
      })}</div><//>`
  },
  css: px(`
.t-card .g { position: absolute; inset: 0; display: grid; align-content: start; }
.t-card .g > * { background: var(--w1); display: grid; place-items: center; text-align: center; opacity: 1; letter-spacing: -.045em; min-width: 0; }
.t-card .g button { color: var(--fg2); }
.t-card .g button:hover:not(:disabled), .t-card .g .lead { background: var(--w2); color: var(--fg); }
.t-card .g > .o { background: none; }
.t-card .g > .inv { background: var(--bg); animation: turn .45s var(--ease); }
.t-card .o span { line-height: 1.08; word-break: keep-all; overflow-wrap: anywhere; }
@keyframes turn { from { transform: rotateY(90deg); } }
.t-card .lf { margin-left: .6em; }
`),
}
