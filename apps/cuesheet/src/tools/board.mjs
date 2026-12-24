// 말판. 주사위를 굴려 둘레를 돌고 멈춘 칸을 함. 칸 글은 옆 판에서 고침
import { html, Edit, Field, Panel, Listing, Text, u, fitPara, useStage, useNow, item, px } from '../kit/ui.mjs'
import { randInt } from '../lib/rand.mjs'
import { SIZES, cell, hop, land } from '../lib/lap.mjs'
import { paid, addPaid, takePaid, waiting, priceOpt, sayPaid } from '../lib/paid.mjs'
import { effect, sink } from '../lib/effect.mjs'
import { blank } from '../lib/owe.mjs'

const ROLL = 1000
const STEP = 210
/** 밀린 후원을 이어 굴리기 전에 칸을 읽을 시간 */
const REST = 3500
const PACK = ['출발', '노래 한 소절', '물 한 컵', '반말 5분', '3칸 뒤로', '스쿼트 10개', '성대모사', '+10분', '꽝', '시청자 소원', '2칸 앞으로', '삼행시', '매운 과자', '1분 침묵', '한 번 더', '춤 10초', '출발로', '칭찬 세 번', '셀카 한 장', '한 판 더', '존댓말 5분', '노래 한 곡', '팔굽혀펴기 5개', '4칸 앞으로', '시 낭송', '+30분', '모르는 게임', '눈 감고 한 판']
const pack = n => PACK.slice(0, n).map(t => item(t))
const man = t => item(t, { at: 0, laps: 0 })
/** 주사위를 멈춘 뒤 한 칸씩 걸어 다 갈 때까지 */
const long = s => (s.val ? ROLL : 0) + Math.abs(s.step) * STEP + 120

export default {
  id: 'board',
  save: ['title', 'n', 'list'],
  // men 말들 / turn 지금 말 / val 주사위 눈 (칸이 시킨 이동이면 0) / step 이번에 갈 칸 / from 떠난 칸
  init: () => ({ title: '', n: 22, list: pack(22), men: [man('')], turn: 0, val: 0, step: 0, from: 0, at: 0, phase: 'ready', who: '', ...paid }),
  demo: () => ({ title: '벌칙 말판', n: 22, list: pack(22), men: [{ ...man(''), at: 6, laps: 1 }], turn: 0, val: 4, step: 4, from: 2, at: 0, phase: 'done', who: '', ...paid }),
  view: s => ({ ...s, wait: s.wait.slice(0, 3), left: waiting(s) }),
  demoPress: [1200], demoMs: 6500,

  sig: false,
  open: s => s.price > 0,
  chat: (s, m) => addPaid(s, m, 100),
  say: (s, rnd) => sayPaid(s, rnd),
  tick(s, now, room, act) {
    if (s.phase === 'go' && now >= s.at + long(s)) {
      const m = s.men[s.turn]
      const r = land(s.from, s.step, s.n)
      act.sfx.hit()
      return { ...s, phase: 'done', men: s.men.map((x, i) => (i === s.turn ? { ...m, at: r.at, laps: m.laps + r.laps } : x)) }
    }
    // 밀린 후원은 이어서 굴림. 칸이 시킨 이동이 남았으면 그것부터
    return s.phase === 'done' && s.wait.length && now >= s.at + long(s) + REST ? go(s, now) : s
  },
  acts: ({ get, set, sfx, owe }) => ({
    next() { const s = get(); if (s.phase === 'go') return; sfx.tick(); set(go(s, Date.now())) },
    size: n => set(s => ({ ...s, n, list: s.list.length >= n ? s.list : [...s.list, ...pack(n).slice(s.list.length)], ...zero(s.men) })),
    crew: k => set(s => ({ ...s, men: Array.from({ length: k }, (_, i) => s.men[i] ?? man('')), ...zero([]), turn: 0 })),
    name: (i, t) => set(s => ({ ...s, men: s.men.map((x, j) => (j === i ? { ...x, t } : x)) })),
    again: () => set(s => ({ ...s, ...zero(s.men) })),
    bill: x => owe([x]),
  }),
  bar(s, a, room) {
    const me = s.men[s.turn]
    const here = s.list[me.at]?.t ?? ''
    const done = s.phase === 'done' && me.at > 0
    const more = done ? hop(here) : 0
    const to = done && sink(effect(here), a.of, room.tools)
    return {
      left: [{ icon: 'reset', tip: '처음부터', on: a.again, off: s.phase === 'ready' }],
      main: { label: more ? here : '굴리기', on: a.next, off: s.phase === 'go' },
      right: [to && { word: to.label, tip: here, on: to.run }, done && !more && !to && !blank(here) && { icon: 'edit', tip: '장부에 적기', on: () => a.bill({ who: s.who || me.t, t: here, n: 1 }) }],
      opts: [
        { label: '칸', v: s.n, seg: Object.keys(SIZES).map(k => [+k, k]), on: a.size },
        { label: '말', v: s.men.length, step: { min: 1, max: 4 }, on: a.crew },
        priceOpt(s, a),
      ],
    }
  },
  line: v => [v.men.length > 1 && { t: v.men[v.turn].t || `${v.turn + 1}번`, v: v.men[v.turn].laps + '바퀴' }, { v: v.phase === 'done' ? v.list[v.men[v.turn].at]?.t : '굴리는 중', on: v.phase === 'done' }],

  Stage({ v, act }) {
    const S = useStage()
    const [c, r] = SIZES[v.n]
    const turned = S.tall
    const [cols, rows] = turned ? [r, c] : [c, r]
    const gap = S.mini ? 4 : 8
    const w = (S.w - gap * (cols - 1)) / cols
    const h = (S.h - gap * (rows - 1)) / rows
    const place = i => { const [x, y] = cell(i, v.n); return turned ? [y, x] : [x, y] }
    const m = v.men[v.turn]
    const now = useNow(v.phase === 'go', 70)
    const t = now - v.at - (v.val ? ROLL : 0)
    const k = v.phase === 'go' ? Math.max(0, Math.min(Math.abs(v.step), Math.floor(t / STEP) + (t > 0 ? 1 : 0))) : 0
    const at = v.phase === 'go' ? land(v.from, Math.sign(v.step) * k, v.n).at : m.at
    const rolling = v.phase === 'go' && v.val && t < 0
    const text = v.list[at]?.t ?? ''
    // 가운데 빈 자리
    const [iw, ih] = [(w + gap) * (cols - 2) - gap - (S.mini ? 40 : 100), (h + gap) * (rows - 2) - gap - (S.mini ? 30 : 70)]
    const face = rolling ? 1 + (Math.floor(now / 90) * 5) % 6 : v.val
    const foot = (v.men.length > 1 ? v.men.map((x, i) => [x.t || `${i + 1}번`, x.laps, i]) : [[null, m.laps, 0]])
    return html`<div class="t-board" style=${`gap:${u(gap)};grid-template:repeat(${rows},minmax(0,1fr)) / repeat(${cols},minmax(0,1fr))`}>
      ${Array.from({ length: v.n }, (_, i) => {
        const [x, y] = place(i)
        const label = v.list[i]?.t ?? ''
        const on = i === at && v.phase !== 'ready' && !rolling
        const others = v.men.flatMap((q, j) => (v.men.length > 1 && q.at === i && !(j === v.turn && v.phase === 'go') ? [j] : []))
        return html`<div key=${i} class=${'c' + (on ? ' inv' : '')} style=${`grid-area:${y + 1} / ${x + 1}`} data-bleed>
          <span style=${`font-size:${u(fitPara(label, w - (S.mini ? 14 : 30), h - (S.mini ? 14 : 30), { max: S.mini ? 34 : 60, min: S.mini ? 23 : 34, lh: 1.16 }))}`}>${label}</span>
          ${others.length > 0 && html`<em>${others.map(j => html`<i key=${j}>${[...(v.men[j].t || String(j + 1))][0]}</i>`)}</em>`}</div>`
      })}
      <div class="mid" style=${`grid-area:2 / 2 / ${rows} / ${cols}`}>
        <div class="hd"><${Field} v=${v} act=${act} k=title hint="말판" max=${20} cls="cut" /><span class="d2">${v.left > 0 ? `${v.left}번 남음` : v.who}</span></div>
        <div class="now">${v.phase === 'ready' ? html`<p class="d2" style=${`font-size:${u(S.mini ? 60 : 130)}`}>${v.n}칸</p>`
          : rolling ? html`<b style=${`font-size:${u(ih * .7)}`}>${face}</b>`
          : html`<${Text} value=${text} w=${iw} h=${ih * .58} max=${S.mini ? 120 : 230} />`}</div>
        <div class="ft">${foot.map(([t0, laps, i]) => html`<span key=${i} class=${v.men.length > 1 && i === v.turn ? 'hit' : ''}>${v.men.length > 1 && html`<${Edit} value=${act ? v.men[i].t : t0} on=${act && (x => act.name(i, x))} hint=${`${i + 1}번`} max=${8} /> `}${laps}바퀴</span>`)}${v.val > 0 && v.phase !== 'ready' && !rolling && html`<span class="d2">주사위 ${v.val}</span>`}</div>
      </div></div>`
  },
  side: { icon: 'list', tip: '칸', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="칸" n=${s.n} close=${close} acts=${[{ icon: 'refresh', tip: '보기로 채우기', on: () => act.set({ list: pack(s.n) }) }]}>
    <${Listing} list=${s.list} on=${list => act.set({ list })} hint="칸에 적을 것" max=${28} cur=${s.list[s.men[s.turn].at]?.id} done=${x => s.list.indexOf(x) >= s.n} /><//>`,
  css: px(`
.t-board { position: absolute; inset: 0; display: grid; background: var(--bg); }
.stage[data-plate=clear] .t-board { background: none; }
.t-board .c { position: relative; min-width: 0; min-height: 0; background: var(--w1); display: grid; place-content: center; text-align: center; line-height: 1.16; letter-spacing: -.04em; word-break: keep-all; overflow-wrap: anywhere; overflow: hidden; padding: 0 12u; }
.t-board .c.inv { background: var(--bg); }
.mini .t-board .c { padding: 0 4u; }
.t-board em { position: absolute; left: 0; bottom: 0; display: flex; font-style: normal; font-size: 34u; }
.t-board em i { font-style: normal; width: 1.5em; line-height: 1.5; background: var(--fg3); color: var(--bg); }
.mini .t-board em { font-size: 22u; }
.t-board .mid { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; padding: 36u 50u; min-width: 0; min-height: 0; }
.mini .t-board .mid { padding: 14u 20u; }
.t-board .hd, .t-board .ft { display: flex; justify-content: space-between; gap: 40u; font-size: 60u; line-height: 1.2; white-space: nowrap; min-width: 0; }
.mini .t-board .hd, .mini .t-board .ft { font-size: 38u; gap: 20u; }
.t-board .now { display: grid; align-content: center; }
.t-board .now b, .t-board .now p { font-weight: 600; letter-spacing: -.045em; line-height: 1.1; }
.t-board .now b { line-height: .9; }
`),
}
const zero = men => ({ men: men.map(m => ({ ...m, at: 0, laps: 0 })), turn: 0, val: 0, step: 0, from: 0, phase: 'ready', who: '', wait: [] })
/** 다음 움직임. 칸이 시킨 이동이 남았으면 그대로 하고, 아니면 다음 말이 굴림 */
function go(s, now) {
  const m = s.men[s.turn]
  const more = s.phase === 'done' && m.at ? hop(s.list[m.at]?.t) : 0
  if (more) return { ...s, phase: 'go', at: now, val: 0, from: m.at, step: more === 'home' ? -m.at : more }
  const turn = s.phase === 'done' ? (s.turn + 1) % s.men.length : s.turn
  const val = 1 + randInt(6)
  return { ...s, phase: 'go', at: now, val, step: val, turn, from: s.men[turn].at, ...takePaid(s) }
}
