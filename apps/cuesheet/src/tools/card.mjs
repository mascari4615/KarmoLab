// 뽑기판. 번호만 보이는 칸을 하나씩 뒤집음. 채팅이 번호를 고르거나 후원만큼 뒤집어도 됨
import { html, Frame, Field, Panel, Listing, Fill, goodsNote, Remain, u, fitPara, useStage, item, px } from '../kit/ui.mjs'
import { shuffle, randInt } from '../lib/rand.mjs'
import { readChoice, leaders, norm } from '../lib/tally.mjs'
import { paid, addPaid, takePaid, waiting, priceOpt, sayPaid } from '../lib/paid.mjs'
import { width100 } from '../lib/fit.mjs'
import { blank } from '../lib/owe.mjs'
import { LATE } from '../lib/late.mjs'

/** 목록 한 줄. 글과 장 수 (n, 비우면 한 장). 붙여넣은 "꽝*8" 도 나눠 담음 */
const row = (t = '', more) => { const m = /^(.*?)\s*[*xX×]\s*(\d{1,3})\s*장?$/.exec(t.trim()); return item(m ? m[1] : t, m ? { n: `${+m[2]}장` } : { n: '', ...more }) }
const START = () => [row('꽝*8'), row('벌칙*3'), row('면제')]
export function cardsOf(list) {
  return list.flatMap(x => { const { t, n } = x.n ? x : row(x.t); const k = parseInt(norm(n), 10); return t.trim() ? Array(k >= 0 ? Math.max(1, Math.min(100, k)) : 1).fill(t.trim()) : [] }).slice(0, 100)
}
/** 두 칸이 안 되면 처음 목록으로 */
const dealt = list => { const c = cardsOf(list); return c.length > 1 ? c : cardsOf(START()) }
const ASK = 12e3
/** 후원으로 뒤집은 칸을 읽을 시간 */
const REST = 2200
/** 칸이 가장 네모에 가까워지는 열 수. 번호가 작은 글자 아래로 안 내려가는 것부터 */
const cols = (n, w, h, lo) => {
  let best = [1, -1]
  const len = lo * .62 * String(n).length
  for (let c = 1; c <= n; c++) {
    const r = Math.ceil(n / c)
    const k = Math.min(w / c, (h / r) * 1.5) * (1 - (c * r - n) / (c * r) * .5) + (h / r > lo * 1.12 && w / c > len + 10 ? 1e4 : 0)
    if (k > best[1]) best = [c, k]
  }
  return best[0]
}
/** 안 뒤집은 칸 번호 */
const shutOf = s => (s.deck ?? []).map((_, i) => i).filter(i => !s.open.includes(i))
const any = list => list[randInt(list.length)]
/** 표를 닫고 하나 뒤집음. 표가 없으면 아무 칸 */
function close(s, now) {
  const count = s.deck.map(() => 0)
  for (const id in s.votes) if (!s.open.includes(s.votes[id])) count[s.votes[id]]++
  return { ...s, ask: 0, votes: {}, open: [...s.open, any(leaders(count).length ? leaders(count) : shutOf(s))], at: now, who: '' }
}

export default {
  id: 'card',
  digits: true,
  save: ['title', 'list'],
  // deck 섞인 칸, open 뒤집은 칸 번호 (순서대로), at 마지막에 뒤집은 때, who 뒤집게 한 사람. ask 는 채팅이 고르는 중
  // wait 줄마다 want (후원 글에 적힌 칸), gift 후원으로 뒤집은 칸
  init: () => ({ title: '', list: START(), deck: null, open: [], ask: 0, votes: {}, at: 0, who: '', gift: [], ...paid }),
  demo: () => ({ title: '벌칙 뽑기', list: [row('꽝*8'), row('애교*2'), row('노래'), row('면제')], deck: ['꽝', '꽝', '애교', '꽝', '꽝', '노래', '꽝', '꽝', '면제', '꽝', '애교', '꽝'], open: [3, 7, 0, 5], ask: 0, votes: {}, at: 0, who: '', gift: [], ...paid }),
  stay: ['wait'],
  /** 제목과 값은 그것만. 버튼으로 한 일을 되돌려도 후원으로 뒤집은 칸은 그대로 */
  undo(was, now) {
    if (was.title !== now.title || was.price !== now.price) return { ...now, title: was.title, price: was.price }
    if (String(was.deck) !== String(now.deck)) return was
    return { ...was, gift: now.gift, open: [...was.open, ...now.gift.filter(i => !was.open.includes(i))], at: now.at }
  },
  // 아직 안 뒤집은 칸의 내용은 방송 화면에 보내지 않음
  view: s => {
    const deck = s.deck ?? dealt(s.list)
    const votes = Array(deck.length).fill(0)
    if (s.ask) for (const id in s.votes) votes[s.votes[id]]++
    const left = {}
    deck.forEach((t, i) => { if (!s.open.includes(i)) left[t] = (left[t] ?? 0) + 1 })
    return { title: s.title, who: s.who, wait: waiting(s), n: deck.length, on: !!s.deck, open: s.open.map(i => [i, deck[i]]), ask: s.ask, votes: s.ask ? votes : null, lead: s.ask ? leaders(votes) : [], left: Object.entries(left).sort((a, b) => a[1] - b[1]) }
  },
  open: s => s.ask > 0 || (s.price > 0 && !!s.deck),
  sig: s => s.ask > 0,
  chat(s, m) {
    if (s.deck && s.price && m.pay) {
      const t = addPaid(s, m, 100)
      if (t === s) return s
      const last = t.wait.at(-1)
      const n = waiting(t) - waiting(s)
      // 다 뒤집힌 뒤에 온 것은 다시 섞은 판의 번호
      const full = s.open.length >= s.deck.length
      const want = (norm(m.text).match(/\d+/g) ?? []).map(x => x - 1).filter(i => i >= 0 && i < s.deck.length && (full || !s.open.includes(i))).slice(0, n)
      return { ...t, wait: [...t.wait.slice(0, -1), { ...last, want: [...(last.want ?? []), ...want] }] }
    }
    if (!s.ask) return s
    const i = readChoice(m.text, s.deck.map(() => ''))
    return i < 0 || s.open.includes(i) ? s : { ...s, votes: { ...s.votes, [m.id]: i } }
  },
  say: (s, rnd) => sayPaid(s, rnd) ?? (s.ask && rnd() < .7 ? String(1 + Math.floor(rnd() ** 1.5 * s.deck.length)) : null),
  rate: 8,
  tick(s, now, room, act) {
    if (s.ask) {
      if (now < s.ask + LATE) return s
      act.sfx.hit()
      return close(s, now)
    }
    const shut = shutOf(s)
    if (!s.wait.length || !shut.length || now < s.at + REST) return s
    // 칸을 안 고른 사람에게는 뒤 사람이 고른 칸을 되도록 피해 줌
    const booked = s.wait.flatMap(x => x.want ?? [])
    const free = shut.filter(i => !booked.includes(i))
    const i = s.wait[0].want?.find(x => shut.includes(x)) ?? any(free.length ? free : shut)
    act.sfx[blank(s.deck[i]) ? 'pop' : 'hit']()
    const next = takePaid(s)
    return { ...s, who: next.who, wait: next.wait.map(x => ({ ...x, want: x.want?.filter(k => k !== i) })), gift: [...s.gift, i], open: [...s.open, i], at: now }
  },
  acts: ({ get, set, sfx, owe }) => ({
    list(list) { this.set({ list, deck: null, open: [], ask: 0, who: '', gift: [] }) },
    mix() { set({ deck: shuffle(dealt(get().list)), open: [], ask: 0, votes: {}, who: '', gift: [] }); sfx.count() },
    flip(i) { const s = get(); const deck = s.deck ?? shuffle(dealt(s.list)); if (s.open.includes(i)) return; set({ deck, open: [...s.open, i], ask: 0, votes: {}, at: Date.now(), who: '' }); sfx[blank(deck[i]) ? 'pop' : 'hit']() },
    ask: () => set({ ask: Date.now() + ASK, votes: {}, who: '' }),
    // 되돌리면 채팅에 묻기 전으로
    stop() { set(s => close(s, Date.now()), false); sfx.hit() },
    bill: x => owe([x]),
    all: () => set(s => ({ ...s, ask: 0, votes: {}, who: '', open: [...s.open, ...shutOf(s)] })),
  }),
  side: { icon: 'list', tip: '칸 내용' },
  Side: ({ s, act, close }) => html`<${Panel} title="칸 내용" n=${cardsOf(s.list).length} close=${close} foot=${s.price > 0 && goodsNote(s.list.map(x => x.t))}><${Listing} list=${s.list} on=${act.list} make=${row} sub=${{ k: 'n', hint: '1장' }} max=${100} /><//>`,
  bar(s, a) {
    const opts = [priceOpt(s, a)]
    if (!s.deck) return { main: { label: '섞기', on: a.mix }, opts }
    const done = s.open.length >= s.deck.length
    const last = s.deck[s.open.at(-1)]
    return {
      left: [{ icon: 'shuffle', tip: '다시 섞기', on: a.mix, off: done }],
      main: done ? { label: '다시 섞기', on: a.mix } : s.ask ? { label: '마감', on: a.stop } : { label: '채팅이 고르기', on: a.ask },
      right: [!done && { icon: 'show', tip: '모두 뒤집기', on: a.all }, !s.ask && last && !blank(last) && { icon: 'edit', tip: '장부에 적기', on: () => a.bill({ who: s.who, t: last, n: 1 }) }],
      opts,
    }
  },
  line: v => [v.open.length > 0 && { t: v.who || '방금', v: v.open.at(-1)[1], on: true }, { t: '남은 칸', v: v.n - v.open.length }],
  Stage({ v, act }) {
    const S = useStage()
    const W = S.bw
    const H = S.ah + (S.mini ? 0 : 30)
    const lo = S.mini ? 34 : 48
    const c = cols(v.n, W, H, lo)
    const r = Math.ceil(v.n / c)
    const gap = S.mini ? 6 : 8
    const [w, h] = [(W - gap * (c - 1)) / c, (H - gap * (r - 1)) / r]
    const num = Math.max(Math.min(lo, h * .86), Math.min(h * .5, w * .42, 190))
    const text = new Map(v.open)
    const last = v.ask ? null : v.open.at(-1)?.[0]
    const sum = v.votes?.reduce((a, b) => a + b, 0) || 1
    // 칸에 다 안 들어가는 글은 앞만. 방금 나온 것은 오른쪽 위에 온전히
    const em = (t, fs) => (width100(t, 600, -.045) * fs) / 100
    const fs = t => fitPara(t, w * .86, h * .86, { max: 190, min: lo * .9, lh: 1.08 })
    const fits = t => fs(t) >= lo * .95
    const head = t => { let k = t.length; while (k > 1 && em(t.slice(0, k) + '…', num) > w * .94) k--; return t.slice(0, k).trim() + '…' }
    // 남은 칸. 제목 옆에 들어가는 종류까지만, 나머지는 장 수로
    const size = S.mini ? 52 : 72
    const long = t => em(t, size) + size * .6
    let room = (S.tall ? W : Math.max(W * .4, W - em(v.title.trim() || '뽑기판', size) - 60)) - long('남은')
    const words = v.left.map(([t, n]) => `${t} ${n}`)
    const all = words.reduce((a, t) => a + long(t), 0) <= room
    if (!all) room -= long('외 99장')
    const over = words.findIndex(t => (room -= long(t)) < 0)
    const kinds = all ? words : words.slice(0, over < 0 ? undefined : over)
    const rest = v.left.slice(kinds.length).reduce((a, [, n]) => a + n, 0)
    const left = html`<span class="d2 lf"><span>남은</span>${kinds.length ? kinds.map(t => html`<span key=${t}>${t}</span>`) : html`<span>칸 ${rest}</span>`}${kinds.length > 0 && rest > 0 && html`<span>외 ${rest}장</span>`}</span>`
    const by = html`<span class="lf"><span>${v.who}</span>${v.wait > 0 && html`<span class="d2">밀린 후원 ${v.wait}</span>`}</span>`
    const side = v.ask ? html`<${Remain} at=${v.ask} />` : !v.on || v.n === v.open.length ? null : last != null && !fits(text.get(last)) ? text.get(last) : v.who ? by : left
    return html`<${Frame} area cls="t-card" title=${html`<${Field} v=${v} act=${act} k=title def="뽑기판" max=${30} cls="cut" />`} say=${v.ask > 0 && '채팅에 번호'} side=${side}>
      <div class=${'g' + (v.ask ? ' ask' : '')} style=${`grid-template-columns:repeat(${c},minmax(0,1fr));grid-auto-rows:${u(h)};gap:${u(gap)}`}>${Array.from({ length: v.n }, (_, i) => {
        const t = text.get(i)
        const n = html`<span style=${`font-size:${u(num)}`}>${i + 1}</span>`
        return t == null
          ? html`<button type="button" key=${i} disabled=${!act} aria-label=${i + 1 + '번 뒤집기'} onClick=${() => act?.flip(i)}>${v.ask ? html`<${Fill} by="y" p=${v.votes[i] / sum} on=${v.lead.includes(i)}>${n}<//>` : n}</button>`
          : html`<div key=${'o' + i} class=${'o' + (i === last ? ' inv' : '')}><span style=${`font-size:${u(fits(t) ? fs(t) : num)}`}>${fits(t) ? t : head(t)}</span></div>`
      })}</div><//>`
  },
  css: px(`
.t-card .g { position: absolute; inset: 0; display: grid; align-content: start; }
.t-card .g > * { background: var(--w1); display: grid; place-items: center; text-align: center; opacity: 1; letter-spacing: -.045em; min-width: 0; }
.t-card .g button { color: var(--fg2); padding: 0; }
.t-card .g button:hover:not(:disabled) { background: var(--w2); color: var(--fg); }
.t-card .g .fl { width: 100%; color: var(--fg); }
.t-card .g .fl > div { display: grid; place-items: center; }
.t-card .g > .o { background: none; }
.t-card .ask > .o { color: var(--fg3); }
.t-card .g > .inv { background: var(--bg); animation: turn .45s var(--ease); }
.t-card .o span { line-height: 1.08; word-break: keep-all; overflow-wrap: anywhere; max-width: 100%; }
@keyframes turn { from { transform: rotateY(90deg); } }
.t-card .lf { display: inline-flex; gap: .6em; }
`),
}
