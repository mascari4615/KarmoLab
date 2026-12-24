// 룰렛. 바늘은 바퀴 왼쪽 (세로 화면은 꼭대기). 걸린 이름은 바퀴 밖에 크게
import { html, Frame, Field, Icon, Win, Rows, Panel, u, fit, useStage, useList, useFrame, useRef, useState, useMemo, item, items, px, ease } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'
import { pickWeighted, rand01, shuffle } from '../lib/rand.mjs'
import { paid, addPaid, takePaid, waiting, priceOpt, sayPaid } from '../lib/paid.mjs'
import { effect, sink } from '../lib/effect.mjs'
import { fill } from '../lib/eg.mjs'

const TAU = 360
const HINT = ['치킨', '마라탕', '굶기']
/** 도는 칸 */
const own = list => fill(list, HINT)
const alive = s => own(s.items).filter(x => x.t.trim() && !x.out)
/** 다음에 돌 칸. 뽑힌 칸을 빼는 중이면 방금 걸린 것도 뺌 */
const next = s => alive(s).filter(x => !(s.take && s.phase === 'done' && x.id === s.spin?.id))
/** 칸마다 { x, a0, a1 }. 각도는 바늘에서 시계 방향 */
export function slices(list) {
  const total = list.reduce((a, x) => a + (x.w || 1), 0) || 1
  let a = 0
  return list.map(x => { const s = { x, a0: a, a1: (a += ((x.w || 1) / total) * TAU) }; return s })
}
/** 돌리기 전 각도. 첫 칸 한가운데가 바늘 앞. 경계에서 시작하면 칸이 서넛일 때 보이는 자리에 이름이 하나도 없음 */
const face = sl => -(sl[0]?.a1 ?? 0) / 2
const at = (sl, rot) => { const a = (((-rot) % TAU) + TAU) % TAU; return sl.findIndex(s => a >= s.a0 && a < s.a1) }
const angle = (spin, now) => spin.from + (spin.to - spin.from) * ease.out4(Math.min(1, Math.max(0, (now - spin.at) / spin.ms)))
/** 남은 후원 횟수. 지금 도는 것은 뺌 */
const left = s => waiting(s) - (s.phase === 'spin' && s.spin.paid ? 1 : 0)

/** 멈춘 뒤 걸린 칸을 보여 주는 시간. 그다음 화면이 뒤집힘 */
const HOLD = 700

export default {
  id: 'wheel',
  save: ['title', 'items', 'take', 'secs', 'price', 'auto'],
  // spin { id, t 걸린 칸, paid 후원으로 돈 것, from, to 각도, at, ms }, by 후원한 사람. 후원 줄 (wait) 의 맨 앞은 다 돈 뒤에 뺌. 도는 중에 되돌리거나 다른 표를 꺼내도 안 사라짐
  init: () => ({ title: '', items: items('', '', ''), spin: null, phase: 'edit', take: false, secs: 7, log: [], by: '', auto: true, ...paid }),
  demo() { return { ...this.init(), title: '야식 뭐 먹지', items: items('치킨', '마라탕', '피자', '굶기', '초밥', '족발', '떡볶이', '한 번 더', '햄버거', '국밥') } },
  demoPress: [900],
  demoMs: 10800,
  // 걸린 칸은 멈춘 뒤에만 보냄
  view: s => ({ title: s.title, items: s.items, phase: s.phase, by: s.by, spin: s.spin && { from: s.spin.from, to: s.spin.to, at: s.spin.at, ms: s.spin.ms }, won: s.phase === 'done' ? s.spin.t : '', left: left(s) }),
  stay: ['wait', 'log'],
  /** 되돌려도 그 뒤에 후원으로 돈 것과 이미 멈춘 결과는 지금 것. 도는 중에는 칸도 그대로 (바퀴와 결과가 어긋나지 않게) */
  undo(was, now) {
    const same = was.spin?.at === now.spin?.at
    if (!same && !now.spin?.paid) return was
    const out = new Map(now.items.map(x => [x.id, x.out]))
    const list = now.phase === 'spin' ? now.items : same ? was.items : was.items.map(x => ({ ...x, out: out.get(x.id) ?? x.out }))
    return { ...was, spin: now.spin, by: now.by, phase: same && was.phase !== 'spin' ? was.phase : now.phase, items: list }
  },

  open: s => s.price > 0,
  sig: false,
  chat: (s, m) => addPaid(s, m),
  say: sayPaid,
  tick(s, now, room, act) {
    if (s.phase === 'spin' && now >= s.spin.at + s.spin.ms + HOLD) return { ...s, phase: 'done', wait: s.spin.paid ? takePaid(s).wait : s.wait, log: [...s.log, { id: s.spin.at, who: s.by, t: s.spin.t }].slice(-500) }
    // 후원으로 쌓인 횟수는 결과를 2.4초 보인 뒤 이어서 돌림
    if (s.phase === 'done' && s.auto && s.wait.length && now >= s.spin.at + s.spin.ms + HOLD + 2400) queueMicrotask(() => act?.start(false))
    return s
  },

  acts: ({ get, set, sfx, owe }) => ({
    items(list) { this.set({ items: list }) },
    start(keep = true) {
      const s = get()
      if (s.phase === 'spin') return
      // 다 뽑았으면 모든 칸으로 처음부터
      const rest = next(s)
      const list = rest.length ? rest : own(s.items).filter(x => x.t.trim())
      if (!list.length) return
      const live = new Set(list.map(x => x.id))
      const all = own(s.items).map(x => ({ ...x, out: x.t.trim() ? !live.has(x.id) : x.out }))
      const who = s.wait[0]?.who ?? ''
      const paid = s.wait.length > 0
      // 후원으로 돈 것은 되돌리기에 안 남김
      keep &&= !paid
      const i = pickWeighted(list.map(x => x.w || 1))
      const one = { id: list[i].id, t: list[i].t.trim(), paid }
      // 한 칸만 남았으면 돌릴 것 없이 그 칸
      if (list.length < 2) {
        const at = Date.now()
        set({ by: who, items: all, wait: takePaid(s).wait, spin: { ...one, from: 0, to: 0, at: at - HOLD, ms: 0 }, phase: 'done', log: [...s.log, { id: at, who, t: one.t }].slice(-500) }, keep)
        return sfx.hit()
      }
      const sl = slices(list)
      const { a0, a1 } = sl[i]
      const from = s.spin ? angle(s.spin, Infinity) % TAU : face(sl)
      // 칸 안 어디에 멈출지도 무작위. 가장자리 4% 는 애매해 보여 뺌
      const stop = -(a0 + (a1 - a0) * (.04 + .92 * rand01()))
      const to = stop + TAU * Math.ceil((from - stop) / TAU + s.secs * .9)
      set({ by: who, items: all, spin: { ...one, from, to, at: Date.now() + 60, ms: s.secs * 1000 }, phase: 'spin' }, keep)
    },
    edit: () => set(s => ({ ...s, phase: 'edit', items: s.items.map(x => ({ ...x, out: false })) })),
    mix: () => set(s => ({ ...s, items: shuffle(s.items) })),
    bill: list => owe(list.map(x => ({ who: x.who, t: x.t, n: 1 }))),
  }),
  bar(s, a, room) {
    const opts = [
      { label: '도는 시간', v: s.secs, seg: [[4, '4초'], [7, '7초'], [12, '12초']], on: secs => a.set({ secs }) },
      { label: '뽑힌 칸 빼고 다시', v: s.take, on: take => a.set({ take }) },
      priceOpt(s, a),
      s.price > 0 && { label: '밀린 후원 이어서 돌리기', v: s.auto, on: auto => a.set({ auto }) },
      { btn: '명단으로 채우기', icon: 'people', off: room.people.length < 2, on: () => a.set({ items: room.people.map(p => item(p.t)), phase: 'edit', spin: null }) },
    ].filter(Boolean)
    const done = s.phase === 'done'
    const to = done && sink(effect(s.spin.t), a.of, room.tools)
    const n = left(s)
    const rest = next(s).length
    return {
      main: { label: (!done ? '돌리기' : rest > 1 ? '한 번 더' : rest ? '마지막 칸' : '처음부터') + (n ? ' ' + n : ''), on: () => a.start(), off: s.phase === 'spin' },
      left: done ? [{ icon: 'edit', tip: '칸 고치기', on: a.edit }] : s.phase === 'edit' ? [{ icon: 'shuffle', tip: '칸 섞기', on: a.mix, off: alive(s).length < 2 }] : [],
      right: done ? [to && { word: to.label, tip: s.spin.t, on: to.run }, { word: '장부에', tip: '나중에 할 일로', on: () => a.bill([s.log.at(-1)]) }].filter(Boolean) : [], opts,
    }
  },
  line: v => [{ t: v.title.trim() || '룰렛', v: v.phase === 'done' ? v.won : v.phase === 'spin' ? '도는 중' : alive(v).length + '칸', on: v.phase === 'done' }, v.left > 0 && { t: '남은 횟수', v: v.left }],

  side: { icon: 'book', tip: '나온 기록', auto: false },
  Side({ s, act, close }) {
    const count = useMemo(() => { const m = new Map(); for (const x of s.log) m.set(x.t, (m.get(x.t) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]) }, [s.log])
    const text = () => count.map(([t, n]) => `${t} ${n}`).join('\n')
    return html`<${Panel} title="나온 기록" n=${s.log.length} close=${close} acts=${[
      { icon: 'copy', tip: '복사', off: !s.log.length, on: () => copyText(text()) },
      { icon: 'edit', tip: '모두 장부에', off: !s.log.length, on: () => act.bill(s.log) },
      { icon: 'trash', tip: '모두 지우기', off: !s.log.length, on: () => act.set({ log: [] }) }]}>
      ${s.wait.length > 0 && html`<ul>${s.wait.map(x => html`<li key=${x.id}><span class="cut">${x.who}</span><b>${x.n}번</b></li>`)}</ul>`}
      <ul>${count.map(([t, n]) => html`<li key=${t}><span class="cut">${t}</span><b>${n}</b></li>`)}</ul><//>`
  },

  Stage({ v, act }) {
    const S = useStage()
    const list = useMemo(() => { const a = alive(v); return a.length > 1 ? a : v.items }, [v.items])
    const sl = useMemo(() => slices(list), [list])
    const disc = useRef()
    const run = v.phase === 'spin'
    const [now, setNow] = useState(-1)
    const last = useRef(-1)
    // 바늘이 왼쪽이면 0도, 꼭대기면 90도
    const turn = S.tall ? 90 : 0
    useFrame(v.phase !== 'done', () => {
      const t = Date.now()
      const rot = v.spin ? angle(v.spin, t) : face(sl)
      if (disc.current) disc.current.style.transform = `rotate(${rot + turn}deg)`
      if (!run) return false
      const i = at(sl, rot)
      if (i !== last.current) { last.current = i; setNow(i); act?.sfx.tick() }
      if (t >= v.spin.at + v.spin.ms) { act?.sfx.hit(); return false }
    }, [v.spin?.at, v.phase, sl, turn])
    const title = style => html`<${Field} v=${v} act=${act} k=title def="룰렛" max=${24} cls="cut" style=${style} />`
    const more = v.left > 0 && html`${v.left}번 남음`
    if (v.phase === 'done') return html`<${Win} t=${v.won} title=${title()} side=${v.by} right=${more} />`
    // 바퀴는 화면 밖까지 이어지는 큰 원. 바늘이 닿는 자리 (x0, y0) 는 몸 기준
    const hand = S.mini ? 26 : 44
    const gap = hand + (S.mini ? 26 : 44)      // 글과 바퀴 사이. 바늘이 그 안에 섬
    const wide = S.mini ? .48 : .42
    // 캠 자리를 비우면 바퀴가 그 앞에서 끝나게 작아짐
    const R = S.tall ? S.w * .66 : Math.min(S.h * .8, S.cam ? (S.w * (1 - wide) - 24) / 2 : 1e9)
    const x0 = S.tall ? S.bw / 2 : S.w * wide - S.pad
    const y0 = S.tall ? Math.max(S.bh * .42, S.bh - R * 1.5) : S.bh * .54
    const box = S.tall ? S.bw : x0 - gap
    const high = S.tall ? y0 - gap : S.bh
    // 제목은 그 높이에서 바퀴가 시작하는 데까지
    const head = S.tall ? S.bw : x0 + R - Math.sqrt(Math.max(0, R * R - y0 ** 2)) - gap / 2
    const name = S.tall ? Math.min(S.w * .3, high * .6) : S.h * .3
    return html`<${Frame} cls=${'t-wheel ' + v.phase} title=${title(`max-width:${u(head)}`)}>
      ${run ? html`<div class="pick" style=${`top:${u(S.tall ? high * (v.by ? .44 : .54) : y0)}`}><${Name} t=${sl[now]?.x.t ?? ''} box=${box} max=${name} />${v.by && html`<p class="cut" style=${`max-width:${u(box)}`}>${v.by}</p>`}</div>`
        : !S.mini && html`<${Items} v=${v} act=${act} w=${box} h=${high - 40} />`}
      <div class="disc" data-over style=${`left:${u(S.tall ? x0 - R : x0)};top:${u(S.tall ? y0 : y0 - R)};width:${u(R * 2)};height:${u(R * 2)}`}>
        <svg ref=${disc} viewBox=${`${-R} ${-R} ${R * 2} ${R * 2}`}>${sl.length < 2 && html`<circle r=${R} fill="var(--w1)" />`}${sl.map((s, i) => html`<${Slice} key=${s.x.id} s=${s} R=${R} i=${i} n=${sl.length} on=${run && i === now} />`)}<circle r=${R * .14} class="hub" /></svg>
      </div>
      <i class=${'hand' + (S.tall ? ' down' : '')} style=${`left:${u(x0)};top:${u(y0)};--s:${u(hand)}`} />
    <//>`
  },
  css: px(`
/* 바퀴는 무대 끝에서 잘림. 위아래 조작 줄의 아이콘 밑으로 지나가지 않게 */
.t-wheel { clip-path: inset(0); }
.t-wheel .disc { position: absolute; }
.t-wheel .disc svg { width: 100%; height: 100%; will-change: transform; }
.t-wheel .hub { fill: var(--bg); }
/* 바늘은 원 밖에 섬. 걸린 칸이 뒤집혀도 묻히지 않게 */
.t-wheel .hand { position: absolute; width: var(--s); height: calc(var(--s) * 1.2); background: var(--fg); clip-path: polygon(0 0, 100% 50%, 0 100%); transform: translate(calc(-100% - 8u), -50%); }
.t-wheel .hand.down { width: calc(var(--s) * 1.2); height: var(--s); clip-path: polygon(0 0, 100% 0, 50% 100%); transform: translate(-50%, calc(-100% - 8u)); }
.t-wheel path { stroke: var(--bg); stroke-width: 4; }
.t-wheel .disc text { fill: var(--fg); }
.t-wheel .pick { position: absolute; left: 0; transform: translateY(-50%); }
.t-wheel .pick p { position: absolute; top: 100%; margin-top: 20u; font-size: 84u; color: var(--fg2); line-height: 1.2; }
.mini .t-wheel .pick p { font-size: 56u; margin-top: 8u; }
.t-wheel .its { position: absolute; left: 0; top: 40u; }
.t-wheel .its b { color: var(--fg2); font-weight: 600; }
`),
}

function Name({ t, box, max }) {
  const size = fit(t, box, max)
  // 긴 이름은 두 줄까지
  const cut = size < max * .4 && / /.test(t) ? half(t) : null
  const fs = cut ? Math.min(...cut.map(c => fit(c, box, max * .66))) : size
  return html`<span class="big" style=${`font-size:${u(Math.max(48, fs))}`}>${cut ? html`${cut[0]}<br />${cut[1]}` : t}</span>`
}
export function half(t) {
  const w = t.split(' ')
  let best = 1
  for (let i = 1; i < w.length; i++) if (Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length) < Math.abs(w.slice(0, best).join(' ').length - w.slice(best).join(' ').length)) best = i
  return [w.slice(0, best).join(' '), w.slice(best).join(' ')]
}

function Slice({ s, R, i, n, on }) {
  const p = a => { const r = ((180 + a) * Math.PI) / 180; return `${(Math.cos(r) * R).toFixed(1)} ${(Math.sin(r) * R).toFixed(1)}` }
  const mid = (s.a0 + s.a1) / 2
  const span = s.a1 - s.a0
  const arc = 2 * Math.PI * R * .78 * Math.min(span, 90) / TAU
  const fs = Math.min(R * .095, arc * .62, fit(s.x.t, R * .72, R * .095, 0, 600, -.03))
  const tone = n % 2 && i === n - 1 ? 3 : (i % 2) + 1
  return html`<g>${n > 1 && html`<path d=${`M0 0L${p(s.a0)}A${R} ${R} 0 ${span > 180 ? 1 : 0} 1 ${p(s.a1)}Z`} fill=${on ? 'var(--key)' : `var(--w${tone})`} />`}
    ${fs > 13 && s.x.t && html`<text transform=${`rotate(${mid})`} x=${-R * .93} dy=".35em" font-size=${fs} style=${on ? 'fill:var(--on)' : ''}>${s.x.t}</text>`}</g>`
}

function Items({ v, act, w, h }) {
  const S = useStage()
  const L = useList(v.items, act?.items, { max: 200 })
  const total = alive(v).reduce((a, x) => a + (x.w || 1), 0) || 1
  const even = v.items.every(x => (x.w || 1) === 1)
  const bump = (x, i, d) => L.put(i, { w: Math.max(1, Math.min(99, (x.w || 1) + d)) })
  const pct = x => (x.t.trim() && !x.out ? (((x.w || 1) / total) * 100).toFixed(total > 50 ? 1 : 0) + '%' : '')
  // 방송 화면은 굴릴 수 없음. 넘치면 온 줄까지만 보이고 남은 수
  const all = act ? v.items : own(v.items).filter(x => x.t.trim())
  const cols = S.tall && all.length > 5 ? 2 : 1
  const most = Math.max(2, Math.floor(h / (48 * 1.35))) * cols
  const list = act || all.length <= most ? all : all.slice(0, most - 1)
  return html`<div class="its"><${Rows} w=${w} h=${h} cols=${cols} gap=${60} max=${64} min=${48} hint="칸" add=${act && L.add} rows=${[...list.map((x, i) => ({
    id: x.id, t: x.t, bind: act && { ...L.bind(x, i), max: 30 }, hint: HINT[i], dim: x.out,
    r: even ? null : pct(x),
    end: act && html`${even && x.t.trim() && html`<span>${pct(x)}</span>`}<button type="button" aria-label="확률 낮추기" onClick=${() => bump(x, i, -1)} disabled=${(x.w || 1) < 2}><${Icon} n="minus" /></button><button type="button" aria-label="확률 높이기" onClick=${() => bump(x, i, 1)}><${Icon} n="plus" /></button>`,
  })), ...(list.length < all.length ? [{ id: 'more', t: `외 ${all.length - list.length}칸`, dim: true }] : [])]} /></div>`
}
