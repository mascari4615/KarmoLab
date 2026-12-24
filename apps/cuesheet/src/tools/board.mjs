// 벌칙 말판. 주사위를 굴려 둘레를 돌고 멈춘 칸을 함. 칸 글은 옆 판에서 고침
import { html, Edit, Field, Panel, Listing, Text, u, fit, fitPara, useStage, useNow, item, px } from '../kit/ui.mjs'
import { randInt } from '../lib/rand.mjs'
import { SIZES, cell, hop, land } from '../lib/lap.mjs'
import { paid, addPaid, takePaid, waiting, priceOpt, sayPaid } from '../lib/paid.mjs'
import { effect, sink } from '../lib/effect.mjs'
import { blank } from '../lib/owe.mjs'

const ROLL = 1000
const STEP = 210
/** 밀린 후원을 이어 굴리기 전에 칸을 읽을 시간 */
const REST = 3500
const PACK = ['출발', '노래 한 소절', '물 한 컵', '반말 5분', '3칸 뒤로', '스쿼트 10개', '성대모사', '+10분', '꽝', '시청자 소원', '2칸 앞으로', '삼행시', '매운 과자', '1분 침묵', '한 번 더', '춤 10초', '출발로', '칭찬 세 번', '셀카 한 장', '한 판 더', '존댓말 5분', '노래 한 곡', '플랭크 30초', '4칸 앞으로', '시 낭송', '+30분', '모르는 게임', '눈 감고 한 판']
const NAME = '벌칙 말판'
const pack = n => PACK.slice(0, n).map(t => item(t))
/** 비운 칸은 안 쓴 예시로. 멈췄는데 할 것이 없는 칸이 없게 */
const full = (list, n) => { const left = pack(n).filter(x => !list.some(y => y.t.trim() === x.t)); return Array.from({ length: Math.max(n, list.length) }, (_, i) => (i >= n || list[i]?.t.trim() ? list[i] : left.shift())) }
const man = t => item(t, { at: 0, laps: 0 })
/** 주사위를 멈춘 뒤 한 칸씩 걸어 다 갈 때까지 */
const long = s => (s.val ? ROLL : 0) + Math.abs(s.step) * STEP + 120

export default {
  id: 'board',
  save: ['title', 'n', 'list'],
  // men 말들 / turn 지금 말 / val 주사위 눈 (칸이 시킨 이동이면 0) / step 이번에 갈 칸 / from 떠난 칸
  init: () => ({ title: '', n: 22, list: pack(22), men: [man('')], turn: 0, val: 0, step: 0, from: 0, at: 0, phase: 'ready', who: '', ...paid }),
  demo: () => ({ title: '', n: 22, list: pack(22), men: [{ ...man(''), at: 6, laps: 1 }], turn: 0, val: 4, step: 4, from: 2, at: 0, phase: 'done', who: '', ...paid }),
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
    next() { const s = get(); if (s.phase === 'go') return; sfx.tick(); set(go(s.phase === 'ready' ? { ...s, list: full(s.list, s.n) } : s, Date.now())) },
    size: n => set(s => ({ ...s, n, list: s.list.length >= n ? s.list : [...s.list, ...pack(n).slice(s.list.length)], ...zero(s.men) })),
    crew: k => set(s => ({ ...s, ...zero(Array.from({ length: k }, (_, i) => s.men[i] ?? man(''))) })),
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
      left: [{ icon: 'reset', tip: '처음으로', on: a.again, off: s.phase === 'ready' }],
      main: { label: more ? here : '굴리기', on: a.next, off: s.phase === 'go' },
      right: [to && { word: to.label, tip: here, on: to.run }, done && !more && !to && !blank(here) && { icon: 'edit', tip: '장부에 적기', on: () => a.bill({ who: s.who || me.t, t: here, n: 1 }) }],
      opts: [
        { label: '칸', v: s.n, seg: Object.keys(SIZES).map(k => [+k, k]), on: a.size },
        { label: '말', v: s.men.length, step: { min: 1, max: 4 }, on: a.crew },
        priceOpt(s, a),
      ],
    }
  },
  line: v => [v.phase !== 'ready' && v.men.length > 1 && { t: v.men[v.turn].t || `${v.turn + 1}번`, v: v.men[v.turn].laps + '바퀴' }, { v: v.phase === 'done' ? v.list[v.men[v.turn].at]?.t : v.phase === 'go' ? '굴리는 중' : v.title.trim() || NAME, on: v.phase === 'done' }],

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
    const ready = v.phase === 'ready'
    const title = fs => html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${20} cls="cut" style=${fs && `font-size:${u(fs)}`} />`
    // 칸 글. 말이 선 칸은 이름표 자리를 빼고 맞춤. "한 번 더" 처럼 짧은 말은 한 글자만 떨어지지 않게 한 줄로
    const tag = S.mini ? 46 : 64
    // 칸이 낮아 이름표와 글이 함께 못 서면 이름표만. 그 칸 글은 가운데에 큼
    const low = h - tag < (S.mini ? 60 : 96)
    const side = S.mini ? 8 : w < 200 ? w * .13 : 50
    const write = (t, H) => (/\s/.test(t.trim()) && t.replace(/\s/g, '').length < 4
      ? html`<span style=${`font-size:${u(fit(t, w - side, S.mini ? 36 : 60))};white-space:nowrap`}>${t}</span>`
      : html`<span style=${`font-size:${u(fitPara(t, w - side, H - (S.mini ? 8 : 24), { max: Math.min(S.mini ? 36 : 60, ...t.split(/\s+/).map(x => fit(x, w - side, 60)).filter(k => k >= (S.mini ? 22 : 40))), min: S.mini ? 22 : 40, lh: 1.16 }))};max-width:${u(w - side * .6)}`}>${t}</span>`)
    // 말이 셋부터는 두 줄로. 한 줄이면 이름이 옆 칸 밑으로 들어감
    const two = v.men.length > 2 && !S.tall
    const dice = v.val > 0 && !ready && !rolling && html`<span class="d2">주사위 ${v.val}</span>`
    const foot = (v.men.length > 1 ? v.men.map((x, i) => [x.t || `${i + 1}번`, x.laps, i]) : [[null, m.laps, 0]])
    return html`<div class="t-board" style=${`gap:${u(gap)};grid-template:repeat(${rows},minmax(0,1fr)) / repeat(${cols},minmax(0,1fr))`}>
      ${Array.from({ length: v.n }, (_, i) => {
        const [x, y] = place(i)
        const label = v.list[i]?.t ?? ''
        const on = i === at && !ready && !rolling
        const others = v.men.flatMap((q, j) => (v.men.length > 1 && q.at === i && !(j === v.turn && v.phase === 'go') ? [j] : []))
        return html`<div key=${i} class=${'c' + (on ? ' inv' : '')} style=${`grid-area:${y + 1} / ${x + 1}${others.length ? `;padding-bottom:${u(tag)}` : ''}`} data-bleed>
          ${!(low && others.length) && write(label, h - (others.length ? tag : 0))}
          ${others.length > 0 && html`<em>${others.map(j => html`<i key=${j}>${[...(v.men[j].t || String(j + 1))][0]}</i>`)}</em>`}</div>`
      })}
      <div class="mid" style=${`grid-area:2 / 2 / ${rows} / ${cols}`}>
        <div class="hd">${ready ? html`<span />` : title()}${v.left > 0 || v.who || !two ? html`<span class="d2">${v.left > 0 ? `${v.left}번 남음` : v.who}</span>` : dice}</div>
        <div class="now">${ready ? html`<p>${title(fit(v.title || NAME, iw, S.mini ? 110 : 230))}</p>`
          : rolling ? html`<b style=${`font-size:${u(ih * .7)}`}>${face}</b>`
          : html`<${Text} value=${text} w=${iw} h=${ih * (two ? .38 : .58)} max=${S.mini ? 120 : 230} />`}</div>
        <div class=${'ft' + (two ? ' two' : '')}>${foot.map(([t0, laps, i]) => html`<span key=${i} class=${v.men.length > 1 && i === v.turn ? 'hit' : ''}>${v.men.length > 1 && html`<${Edit} value=${act ? v.men[i].t : t0} on=${act && (x => act.name(i, x))} def=${`${i + 1}번`} max=${8} cls="cut" />`}${laps > 0 && laps + '바퀴'}</span>`)}${!two && dice}</div>
      </div></div>`
  },
  side: { icon: 'list', tip: '칸', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="칸" n=${s.n} close=${close} acts=${[{ icon: 'refresh', tip: '예시로 채우기', on: () => act.set({ list: pack(s.n) }) }]}>
    <${Listing} list=${s.list} on=${list => act.set({ list })} hint="칸에 적을 것" max=${28} cur=${s.list[s.men[s.turn].at]?.id} done=${x => s.list.indexOf(x) >= s.n} /><//>`,
  css: px(`
.t-board { position: absolute; inset: 0; display: grid; background: var(--bg); }
.stage[data-plate=clear] .t-board { background: none; }
.t-board .c { position: relative; min-width: 0; min-height: 0; background: var(--w1); display: grid; place-content: center; text-align: center; line-height: 1.16; letter-spacing: -.04em; word-break: keep-all; overflow-wrap: anywhere; text-wrap: balance; overflow: hidden; }
.t-board .c.inv { background: var(--bg); }
.t-board em { position: absolute; left: 0; bottom: 0; display: flex; font-style: normal; font-size: 48u; }
.t-board em i { font-style: normal; width: 1.34em; line-height: 1.34; background: var(--fg3); color: var(--bg); }
.t-board .inv em i { background: var(--fg); }
.mini .t-board em { font-size: 34u; }
.t-board .mid { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; padding: 36u 50u; min-width: 0; min-height: 0; }
.mini .t-board .mid { padding: 14u 20u; }
.t-board .hd, .t-board .ft { display: flex; justify-content: space-between; gap: 40u; font-size: 60u; line-height: 1.2; white-space: nowrap; min-width: 0; }
.t-board .ft > span { display: flex; gap: .25em; min-width: 0; max-width: 100%; }
.t-board .ft .d2 { flex: none; }
.tall .t-board .ft { flex-wrap: wrap; gap: 12u 60u; justify-content: flex-start; }
.mini .t-board .hd, .mini .t-board .ft { font-size: 38u; gap: 20u; }
.t-board .ft.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); justify-items: start; gap: .3em .7em; }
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
  // "한 번 더" 칸이면 같은 말이 다시 굴림
  const turn = s.phase === 'done' && !/^한\s*번\s*더/.test(s.list[m.at]?.t.trim()) ? (s.turn + 1) % s.men.length : s.turn
  const val = 1 + randInt(6)
  return { ...s, phase: 'go', at: now, val, step: val, turn, from: s.men[turn].at, ...takePaid(s) }
}
