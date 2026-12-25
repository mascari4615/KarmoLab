// 후원 룰렛. 금액마다 다른 표를 두고, 그 금액이 들어오면 자동으로 돌아 결과를 장부나 타이머로 보냄
// 칸이 서른 개를 넘기도 해서 원판 대신 이름 줄이 가운데 띠를 지나감. 여러 번이면 한 번만 돌고 모아 보임
import { html, Frame, Field, Win, Rows, Panel, goodsNote, IcBtn, useStage, useFrame, useRef, useState, u, fit, item, newId, ease, px, readCount } from '../kit/ui.mjs'
import { pickWeighted, seeded, newSeed } from '../lib/rand.mjs'
import { effect, sink } from '../lib/effect.mjs'

const LEN = 34
const row = (t, w = 1) => item(t, { w })
const pack = (t, price, times, rows) => ({ id: newId(), t, price, times, rows })
const won = n => n.toLocaleString('ko-KR') + '원'
const live = p => p.rows.filter(x => x.t.trim() && x.w > 0)
const sum = p => live(p).reduce((a, x) => a + x.w, 0) || 1
const blank = t => /^(꽝|통과|다음 기회에?)$/.test(t.trim())

/** 확률 표기. 작은 확률은 자리수를 늘려 0% 로 안 보이게 */
export const pct = k => { const p = k * 100; return (p >= 10 ? p.toFixed(p % 1 < .05 ? 0 : 1) : p >= 1 ? p.toFixed(1) : p.toPrecision(2)).replace(/\.0$/, '') + '%' }
/** "용돈 50", "용돈*3", 표에서 옮긴 "용돈 13.19%" 를 이름과 무게로 */
export function readRow(t) {
  const m = /^(.+?)(?:\s*[*|\t]\s*|\s+)(\d+(?:\.\d+)?)\s*%?$/.exec(t.trim())
  return m ? row(m[1].trim(), +m[2]) : row(t.trim())
}
/** 후원 금액이 돌릴 표와 횟수. 금액이 딱 맞는 표가 먼저, more 면 나누어떨어지는 가장 비싼 표를 몇 배로 */
export function match(packs, pay, more) {
  const ok = packs.filter(p => p.price > 0 && live(p).length)
  const same = ok.find(p => p.price === pay)
  if (same) return { p: same, n: same.times }
  const big = more && ok.filter(p => pay > p.price && pay % p.price === 0).sort((a, b) => b.price - a.price)[0]
  return big ? { p: big, n: Math.min(1000, big.times * (pay / big.price)) } : null
}
/** n 번 뽑아 [[글, 몇 번, 확률]]. 드문 것부터 */
export function spin(p, n) {
  const list = live(p)
  const w = list.map(x => x.w)
  const all = sum(p)
  const got = new Map()
  for (let i = 0; i < n; i++) { const k = pickWeighted(w); got.set(k, (got.get(k) ?? 0) + 1) }
  return [...got].map(([k, c]) => [list[k].t.trim(), c, w[k] / all]).sort((a, b) => a[2] - b[2])
}
/** "한 번 더", "두 번 더" 칸이 더 돌릴 횟수 */
export const again = t => { const m = /^(한|두|세|\d+)\s*번\s*더/.exec(t.trim()); return m ? { '한': 1, '두': 2, '세': 3 }[m[1]] ?? +m[1] : 0 }

const strip = (p, last, seed) => {
  const [r, list, out] = [seeded(seed), live(p).map(x => x.t.trim()), []]
  // 멈출 자리에서 양쪽으로 채움. 이웃한 이름은 서로 다르게. 이름이 둘뿐이어도 막히지 않음
  const other = t => { const l = list.filter(x => x !== t); return l.length ? l[Math.floor(r() * l.length)] : t }
  out[LEN - 1] = last
  for (let i = LEN - 2; i >= 0; i--) out[i] = other(out[i + 1])
  for (let i = LEN; i < LEN + 2; i++) out[i] = other(out[i - 1])
  return out
}

export default {
  id: 'spins',
  save: ['title', 'packs', 'more', 'bill', 'link', 'secs'],
  // cur 고치는 표 / q { id, who, pack, n, pay } 줄 선 후원 / go 지금 도는 것 { k 번호, id 표, res 결과, hand 손으로 돌린 것 } / last 결과를 이미 보낸 k / hand 손으로 돌린 수
  init: () => ({ title: '', packs: [pack('룰렛', 1000, 1, [row('노래 한 곡', 20), row('+10분', 20), row('존댓말 5분', 20), row('한 번 더', 10), row('꽝', 30)]), pack('11연차', 10000, 11, [row('노래 한 곡', 20), row('+10분', 25), row('존댓말 5분', 25), row('꽝', 30)])], cur: 0, q: [], phase: 'idle', go: null, last: '', hand: 0, hold: false, more: true, bill: true, link: true, secs: 4 }),
  demo() {
    const rows = [row('용돈', 30), row('노래 한 소절', 15), row('+10분', 15), row('-10분', 8), row('성대모사', 10), row('한 번 더', 6), row('존댓말 5분', 10), row('다음 의상 고르기', 4), row('공포게임', 1.5), row('노방종', .5)]
    const s = { ...this.init(), packs: [pack('일반', 1000, 1, rows), pack('11연차', 10000, 11, rows), pack('벌칙만', 5000, 1, rows.slice(2, 8))] }
    return { ...s, q: [{ id: 'a', who: '새벽고래', pack: s.packs[0].id, n: 1 }, { id: 'b', who: '구름감자', pack: s.packs[1].id, n: 11 }] }
  },
  demoMs: 16500,
  open: s => !s.hold,
  sig: false,
  // 결과는 다 돈 뒤에만 보냄
  view: s => ({ title: s.title, phase: s.phase, go: s.phase === 'spin' ? { ...s.go, res: [] } : s.go, packs: s.packs.filter(p => p.price > 0).map(p => ({ id: p.id, t: p.t, price: p.price, times: p.times })), left: s.q.length }),
  // 되돌리기와 보관함은 줄 선 후원과 도는 중인 것을 안 건드림
  stay: ['q', 'phase', 'go', 'last'],
  /** 손으로 돌린 것을 되돌리면 멈춤. 후원으로 도는 것은 그대로 */
  undo: (was, now) => (was.hand !== now.hand && now.go?.hand ? { ...was, phase: 'idle', go: null, q: now.q.filter(x => !x.hand) } : was),
  chat(s, m) {
    const hit = m.pay > 0 && match(s.packs, m.pay, s.more)
    return hit ? { ...s, q: [...s.q, { id: newId(), who: m.name, pack: hit.p.id, n: hit.n, pay: m.pay }].slice(-500) } : s
  },
  say: (s, rnd) => (rnd() < .06 && s.packs.length ? { pay: s.packs[Math.floor(rnd() ** 2 * s.packs.length)].price } : null),
  tick(s, now, room, act) {
    if (s.phase === 'spin' && now >= s.go.at + s.go.ms + 600) queueMicrotask(() => act?.settle())
    const rest = s.phase === 'show' && now >= s.go.end + (s.go.res.length > 1 ? 6000 : 3200)
    if ((s.phase === 'idle' || rest) && s.q.length && !s.hold) queueMicrotask(() => act?.next())
    else if (rest) return { ...s, phase: 'idle', go: null }
    return s
  },
  acts: ({ get, set, room, of, owe, sfx }) => {
    // 자동으로 돈 것은 되돌리기에 안 남김
    const begin = (x, p, q, patch, keep = false) => {
      const res = spin(p, x.n)
      set({ ...patch, q, phase: 'spin', go: { k: newId(), id: p.id, who: x.who, n: x.n, pay: x.pay, hand: x.hand, t: p.t.trim(), res, names: strip(p, res[0][0], newSeed()), at: Date.now() + 60, ms: get().secs * 1000, end: 0 } }, keep)
    }
    return {
      next() {
        const s = get()
        if (s.phase === 'spin' || !s.q.length) return
        const [x, ...q] = s.q
        // 그새 표가 지워졌거나 바뀌었으면 같은 금액의 표로. 그것도 없으면 장부에 남김
        const old = s.packs.find(p => p.id === x.pack && live(p).length)
        const to = old ? { p: old, n: x.n } : match(s.packs, x.pay, s.more)
        if (to) return begin({ ...x, n: to.n }, to.p, q)
        set({ q }, false)
        if (x.who) owe([{ who: x.who, t: '후원 룰렛', n: x.n }])
      },
      /** 후원 없이 지금 보는 표를 한 번. 시험이나 대신 돌리기 */
      hand() { const s = get(); const p = s.packs[s.cur]; if (s.phase !== 'spin' && p && live(p).length) begin({ who: '', n: p.times, hand: true }, p, s.q, { hand: s.hand + 1 }, true) },
      settle() {
        const s = get()
        if (s.phase !== 'spin') return
        // 한 번 보낸 결과는 다시 안 보냄
        if (s.go.k === s.last) return set({ phase: 'show', go: { ...s.go, end: Date.now() } }, false)
        const more = s.go.res.reduce((a, [t, n]) => a + again(t) * n, 0)
        const { who, id, pay, hand } = s.go
        set({ phase: 'show', last: s.go.k, go: { ...s.go, end: Date.now() }, q: more ? [{ id: newId(), who, pack: id, n: more, pay, hand }, ...s.q] : s.q }, false)
        sfx.hit()
        const debt = []
        for (const [t, n] of s.go.res) {
          if (blank(t) || again(t)) continue
          const to = s.link && sink(effect(t), of, room.get().tools)
          if (to) for (let i = 0; i < n; i++) to.run()
          else debt.push({ who: s.go.who, t, n })
        }
        if (s.bill && debt.length) owe(debt)
      },
      put: (i, p) => set({ packs: get().packs.map((x, k) => (k === i ? { ...x, ...p } : x)) }),
      copy(i) { const { packs } = get(); const p = packs[i]; set({ packs: [...packs, { ...p, id: newId(), price: p.price * 10, rows: p.rows.map(x => ({ ...x, id: newId() })) }], cur: packs.length }) },
      cut(i) { const packs = get().packs.filter((_, k) => k !== i); set({ packs, cur: Math.min(i, packs.length - 1) }) },
    }
  },
  bar: (s, a) => ({
    left: [{ icon: s.hold ? 'play' : 'pause', tip: s.hold ? '이어서 돌리기' : '잠시 멈춤', on: () => a.set({ hold: !s.hold }), hot: s.hold }],
    main: s.phase === 'spin' ? { label: '바로 보기', on: a.settle } : s.q.length ? { label: `다음 ${s.q.length}`, on: a.next } : { label: '돌리기', on: a.hand, off: !s.packs[s.cur] || !live(s.packs[s.cur]).length },
    opts: [
      { label: '도는 시간', v: s.secs, seg: [[2, '2초'], [4, '4초'], [7, '7초']], on: secs => a.set({ secs }) },
      { label: '2배 후원이면 2번 돌리기', v: s.more, on: more => a.set({ more }) },
      { label: '타이머와 카운터에 바로 반영', v: s.link, on: link => a.set({ link }) },
      { label: '나머지 결과는 장부에 적기', v: s.bill, on: bill => a.set({ bill }) },
    ],
  }),
  line(v) {
    if (v.phase === 'idle') return v.packs.slice(0, 4).map(p => ({ t: p.t, v: won(p.price) }))
    const { who, res, n } = v.go
    return [{ t: who || v.go.t, v: v.phase === 'spin' ? '도는 중' : res[0][0], on: v.phase === 'show' }, n > 1 && { t: '모두', v: n + '번' }]
  },
  side: { icon: 'list', tip: '금액과 칸' },
  Side: ({ s, act, close }) => html`<${Packs} s=${s} act=${act} close=${close} />`,

  Stage({ v, act }) {
    const S = useStage()
    const g = v.go
    if (v.phase === 'show' && g.res.length === 1 && g.res[0][1] === 1) return html`<${Win} t=${g.res[0][0]} title=${g.who || g.t} side=${pct(g.res[0][2])} />`
    if (v.phase === 'show') {
      const most = S.mini ? 4 : S.tall ? 9 : 6
      const cut = g.res.length > most ? most - 1 : most
      const rest = g.res.slice(cut).reduce((a, x) => a + x[1], 0)
      return html`<${Frame} area title=${g.who || g.t} side=${g.n + '번'}><${Rows} w=${S.bw} h=${S.ah} rows=${[...g.res.slice(0, cut).map(([t, n], i) => ({ id: t, t, r: n, on: i === 0 })), ...(rest ? [{ id: ' ', t: '나머지', r: rest, dim: true }] : [])]} /><//>`
    }
    if (v.phase === 'spin') return html`<${Frame} area cls="t-spins" title=${g.who || g.t} side=${g.n > 1 ? g.n + '번' : null}><${Reel} key=${g.at} g=${g} act=${act} /><//>`
    // 넘치면 싼 것부터 온 줄까지만. 이름에 횟수가 있으면 (11연차) 옆에 또 안 적음
    const most = S.mini ? 4 : 7
    const cut = v.packs.length > most ? most - 1 : most
    return html`<${Frame} area cls="t-spins idle" title=${html`<${Field} v=${v} act=${act} k=title def="후원 룰렛" max=${24} cls="cut" />`}><${Rows} w=${S.bw} h=${S.ah} rows=${[...v.packs.slice(0, cut).map(p => ({ id: p.id, t: p.t || '룰렛', sub: p.times > 1 && !p.t.includes(p.times) ? p.times + '번' : '', r: won(p.price) })), ...(v.packs.length > cut ? [{ id: ' ', t: `외 ${v.packs.length - cut}개`, r: '', dim: true }] : [])]} /><//>`
  },
  css: px(`
.stage[data-plate=clear] .t-spins.idle { display: none; }
.t-spins .reel { position: absolute; left: calc(var(--pad) * -1); right: calc(var(--pad) * -1); top: 0; bottom: 0; overflow: hidden; }
.t-spins .reel b { display: flex; align-items: center; height: var(--rh); padding: 0 var(--pad); font-weight: 600; letter-spacing: -.045em; white-space: nowrap; line-height: 1; }
.t-spins .reel > .off { color: var(--fg3); will-change: transform; }
.t-spins .reel > .inv { position: absolute; left: 0; right: 0; top: var(--rh); height: var(--rh); overflow: hidden; }
.t-spins .reel > .inv > div { will-change: transform; }
.pk { min-height: 0; display: grid; grid-template-rows: auto auto minmax(0, 1fr); font-size: 17px; font-weight: 600; }
.pk .tabs { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 24px 14px; }
.pk .tabs button { height: 36px; padding: 0 12px; background: var(--fill); font-weight: 600; }
.pk .tabs button[aria-pressed=true] { background: var(--key); color: var(--on); }
.pk .hd { display: grid; grid-template-columns: minmax(0, 1fr) 96px 62px 32px 32px; align-items: center; gap: 6px; padding: 8px 12px 14px 24px; }
.pk .hd label { display: grid; color: var(--fg2); font-size: 13px; }
.pk .hd input { min-width: 0; width: 100%; height: 34px; color: var(--fg); font-size: 18px; }
.pk .w { width: 58px; text-align: right; color: var(--fg2); }
.pk li > small { width: 58px; text-align: right; color: var(--fg3); font-size: 14px; font-weight: 600; }
.pk li > div { grid-template-columns: minmax(0, 1fr) 58px; }
.pk li.zero input:first-child { color: var(--fg3); }
`),
}

/** 가운데 띠를 지나가는 이름 줄. 같은 줄을 두 벌 그려 띠 안에서만 뒤집힘 */
function Reel({ g, act }) {
  const S = useStage()
  const [back, band, seen] = [useRef(), useRef(), useRef(-1)]
  const rh = S.ah / 3
  useFrame(true, () => {
    const p = Math.min(1, Math.max(0, (Date.now() - g.at) / g.ms))
    const y = ease.out4(p) * (LEN - 1)
    if (back.current) back.current.style.transform = `translateY(calc(${(1 - y) * rh} * var(--u)))`
    if (band.current) band.current.style.transform = `translateY(calc(${-y * rh} * var(--u)))`
    if (Math.round(y) !== seen.current) { seen.current = Math.round(y); act?.sfx.tick() }
    return p < 1
  }, [g.at, rh])
  const list = g.names.map((t, i) => html`<b key=${i} style=${`font-size:${u(fit(t, S.bw, rh * .66))}`}>${t}</b>`)
  return html`<div class="reel" style=${`--rh:${u(rh)}`} data-bleed data-over><div class="off" ref=${back}>${list}</div><div class="inv"><div ref=${band}>${list}</div></div></div>`
}

/** 옆 판. 위에 금액 단추, 아래에 그 표의 칸. 무게는 합이 100 이 아니어도 비율로 셈 */
function Packs({ s, act, close }) {
  const [t, set] = useState('')
  const i = Math.min(s.cur, s.packs.length - 1)
  const p = s.packs[i]
  const rows = list => act.put(i, { rows: list })
  const push = ts => { rows([...p.rows, ...ts.map(readRow)].slice(0, 100)); set('') }
  const num = (k, max) => e => act.put(i, { [k]: Math.min(max, +e.target.value.replace(/\D/g, '') || 0) })
  return html`<${Panel} title="금액과 칸" close=${close} foot=${goodsNote(p?.rows.map(x => x.t) ?? [])} acts=${[{ icon: 'plus', tip: '새 표', on: () => act.set({ packs: [...s.packs, pack('', 1000, 1, [])], cur: s.packs.length }) }]}>
    ${p && html`<div class="pk">
      <div class="tabs">${s.packs.map((x, k) => html`<button type="button" key=${x.id} aria-pressed=${k === i} onClick=${() => act.set({ cur: k })}>${x.price.toLocaleString('ko-KR')}</button>`)}</div>
      <div class="hd"><label>이름<input value=${p.t} maxlength="12" placeholder="룰렛" onInput=${e => act.put(i, { t: e.target.value })} /></label><label>금액<input inputmode="numeric" value=${p.price} onChange=${e => act.put(i, { price: readCount(e.target.value, 1e8) })} /></label><label>횟수<input inputmode="numeric" value=${p.times} onInput=${num('times', 1000)} onBlur=${() => p.times || act.put(i, { times: 1 })} /></label><${IcBtn} n="copy" tip="이 표 복사" on=${() => act.copy(i)} /><${IcBtn} n="trash" tip="이 표 지우기" off=${s.packs.length < 2} on=${() => act.cut(i)} /></div>
      <ul class="lst"><li><input value=${t} placeholder="노래 한 곡 20" aria-label="칸 더하기" onInput=${e => set(e.target.value)} onKeyDown=${e => e.key === 'Enter' && !e.isComposing && t.trim() && push([t])} onPaste=${e => { const ts = e.clipboardData.getData('text').split(/\r?\n/).filter(x => x.trim()); if (ts.length > 1) { e.preventDefault(); push(ts) } }} /></li>
        ${p.rows.map(x => { const put = q => rows(p.rows.map(y => (y.id === x.id ? { ...y, ...q } : y))); return html`<li key=${x.id} class=${x.w > 0 ? '' : 'zero'}><div><input value=${x.t} aria-label="칸" onInput=${e => put({ t: e.target.value })} /><input class="w" inputmode="decimal" value=${x.w} aria-label=${x.t + ' 비율'} onChange=${e => put({ w: Math.max(0, Math.min(1e6, parseFloat(e.target.value) || 0)) })} /></div><small>${x.w > 0 && x.t.trim() ? pct(x.w / sum(p)) : '끔'}</small><${IcBtn} n="close" aria-label="빼기" on=${() => rows(p.rows.filter(y => y.id !== x.id))} /></li>` })}</ul></div>`}<//>`
}
