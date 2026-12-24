// 룰렛. 바늘이 왼쪽에 있어 걸린 이름이 늘 바로 읽힘
import { html, Frame, Field, Icon, Win, Rows, Panel, u, fit, useStage, useList, useFrame, useRef, useState, useMemo, item, items, px, ease } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'
import { pickWeighted, rand01, shuffle } from '../lib/rand.mjs'
import { paid, addPaid, takePaid, waiting, priceOpt, sayPaid } from '../lib/paid.mjs'
import { effect, sink } from '../lib/effect.mjs'

const TAU = 360
const HINT = ['치킨', '마라탕', '굶기']
/** 도는 칸. 하나도 안 쓰고 돌리면 흐리게 보이던 예시가 그대로 들어감 */
const own = list => (list.some(x => x.t.trim()) ? list : list.map((x, i) => ({ ...x, t: HINT[i] ?? '' })))
const alive = s => own(s.items).filter(x => x.t.trim() && !x.out)
/** 칸마다 { x, a0, a1 }. 각도는 바늘에서 시계 방향 */
export function slices(list) {
  const total = list.reduce((a, x) => a + (x.w || 1), 0) || 1
  let a = 0
  return list.map(x => { const s = { x, a0: a, a1: (a += ((x.w || 1) / total) * TAU) }; return s })
}
const at = (sl, rot) => { const a = (((-rot) % TAU) + TAU) % TAU; return sl.findIndex(s => a >= s.a0 && a < s.a1) }
const angle = (spin, now) => (spin ? spin.from + (spin.to - spin.from) * ease.out4(Math.min(1, Math.max(0, (now - spin.at) / spin.ms))) : 0)

/** 멈춘 뒤 걸린 칸을 보여 주는 시간. 그다음 화면이 뒤집힘 */
const HOLD = 700
const lastOf = v => v.items.find(x => x.id === v.spin?.id)?.t ?? ''

export default {
  id: 'wheel',
  save: ['title', 'items', 'take', 'secs', 'price', 'auto'],
  init: () => ({ title: '', items: items('', '', ''), spin: null, phase: 'edit', take: false, secs: 7, log: [], by: '', auto: true, ...paid }),
  demo() { return { ...this.init(), title: '야식 뭐 먹지', items: items('치킨', '마라탕', '피자', '굶기', '초밥', '족발', '떡볶이', '한 번 더', '햄버거', '국밥') } },
  demoPress: [900],
  demoMs: 10800,
  view: s => ({ title: s.title, items: s.items, spin: s.spin, phase: s.phase, by: s.by, left: waiting(s) }),

  open: s => s.price > 0,
  sig: false,
  chat: (s, m) => addPaid(s, m),
  say: sayPaid,
  tick(s, now, room, act) {
    if (s.phase === 'spin' && now >= s.spin.at + s.spin.ms + HOLD) return { ...s, phase: 'done', log: [...s.log, { id: s.spin.at, who: s.by, t: lastOf(s) }].slice(-500) }
    // 후원으로 쌓인 횟수는 결과를 2.4초 보인 뒤 이어서 돌림
    if (s.phase === 'done' && s.auto && s.wait.length && now >= s.spin.at + s.spin.ms + HOLD + 2400) queueMicrotask(() => act?.start(false))
    return s
  },

  acts: ({ get, set, sfx, owe }) => ({
    items: list => set({ items: list }),
    start(keep = true) {
      const s = get()
      if (s.phase === 'spin') return
      const list = alive(s.take && s.phase === 'done' ? { items: s.items.map(x => (x.id === s.spin?.id ? { ...x, out: true } : x)) } : s)
      if (list.length < 2) return
      const i = pickWeighted(list.map(x => x.w || 1))
      const { a0, a1 } = slices(list)[i]
      const from = angle(s.spin, Infinity) % TAU
      // 칸 안 어디에 멈출지도 무작위. 가장자리 4% 는 애매해 보여 뺌
      const stop = -(a0 + (a1 - a0) * (.04 + .92 * rand01()))
      const to = stop + TAU * Math.ceil((from - stop) / TAU + s.secs * .9)
      const live = new Set(list.map(x => x.id))
      const { who, wait } = takePaid(s)
      set({ by: who, wait, items: own(s.items).map(x => ({ ...x, out: x.t.trim() ? !live.has(x.id) : x.out })), spin: { id: list[i].id, from, to, at: Date.now() + 60, ms: s.secs * 1000 }, phase: 'spin' }, keep)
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
      s.price > 0 && { label: '밀린 횟수 이어서', v: s.auto, on: auto => a.set({ auto }) },
      { btn: '명단으로 채우기', icon: 'people', off: room.people.length < 2, on: () => a.set({ items: room.people.map(p => item(p.t)), phase: 'edit', spin: null }) },
    ].filter(Boolean)
    const done = s.phase === 'done'
    const to = done && sink(effect(lastOf(s)), a.of, room.tools)
    const n = waiting(s)
    return {
      main: { label: (done ? '한 번 더' : '돌리기') + (n ? ' ' + n : ''), on: () => a.start(), off: s.phase === 'spin' || alive(s).length < 2 },
      left: done ? [{ icon: 'edit', tip: '칸 고치기', on: a.edit }] : s.phase === 'edit' ? [{ icon: 'shuffle', tip: '칸 섞기', on: a.mix, off: alive(s).length < 2 }] : [],
      right: done ? [to && { word: to.label, tip: lastOf(s), on: to.run }, { word: '장부에', tip: '나중에 할 일로', on: () => a.bill([s.log.at(-1)]) }].filter(Boolean) : [], opts,
    }
  },
  line: v => [{ t: v.title.trim() || '룰렛', v: v.phase === 'done' ? lastOf(v) : v.phase === 'spin' ? '도는 중' : alive(v).length + '칸', on: v.phase === 'done' }, v.left > 0 && { t: '남은 횟수', v: v.left }],

  side: { icon: 'book', tip: '나온 기록', auto: false },
  Side({ s, act, close }) {
    const count = useMemo(() => { const m = new Map(); for (const x of s.log) m.set(x.t, (m.get(x.t) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]) }, [s.log])
    const text = () => count.map(([t, n]) => `${t} ${n}`).join('\n')
    return html`<${Panel} title="나온 기록" n=${s.log.length} close=${close} acts=${[
      { icon: 'copy', tip: '복사', off: !s.log.length, on: () => copyText(text()) },
      { icon: 'edit', tip: '모두 장부에', off: !s.log.length, on: () => act.bill(s.log) },
      { icon: 'trash', tip: '비우기', off: !s.log.length, on: () => act.set({ log: [] }) }]}>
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
    useFrame(v.phase !== 'done', () => {
      const t = Date.now()
      const rot = angle(v.spin, t)
      if (disc.current) disc.current.style.transform = `rotate(${rot}deg)`
      if (!run) return false
      const i = at(sl, rot)
      if (i !== last.current) { last.current = i; setNow(i); act?.sfx.tick() }
      if (t >= v.spin.at + v.spin.ms) { act?.sfx.hit(); return false }
    }, [v.spin, v.phase, sl])
    const title = html`<${Field} v=${v} act=${act} k=title hint="무엇을 정할까" max=${24} cls="cut" />`
    const more = v.left > 0 && html`${v.left}번 남음`
    if (v.phase === 'done') return html`<${Win} t=${lastOf(v)} title=${title} side=${v.by} right=${more} />`
    // 바퀴는 화면 밖까지 이어지는 큰 원. 바늘 자리 (x0, cy) 는 몸 기준
    const wide = S.mini ? .48 : .42
    // 캠 자리를 비우면 바퀴가 그 앞에서 끝나게 작아짐
    const R = S.tall ? S.w * .66 : Math.min(S.h * .8, S.cam ? (S.w * (1 - wide) - 24) / 2 : 1e9)
    const x0 = S.tall ? S.w / 2 - R - S.pad : S.w * wide - S.pad
    const cy = S.tall ? S.bh - R * .5 : S.bh * .54
    const box = S.tall ? S.bw : x0 - (S.mini ? 24 : 70)
    const name = run ? sl[now]?.x.t : ''
    return html`<${Frame} cls=${'t-wheel ' + v.phase} title=${title} right=${null} side=${run && v.by}>
      ${run ? html`<div class="pick" style=${`top:${u(S.tall ? S.bh * .12 : cy)}`}><${Name} t=${name || ''} box=${box} /></div>`
        : !S.mini && html`<${Items} v=${v} act=${act} w=${box} h=${S.tall ? cy - R - 90 : S.bh - 20} />`}
      <div class="disc" style=${`left:${u(x0)};top:${u(cy - R)};width:${u(R * 2)};height:${u(R * 2)}`}>
        <svg ref=${disc} viewBox=${`${-R} ${-R} ${R * 2} ${R * 2}`}>${sl.length < 2 && html`<circle r=${R} fill="var(--w1)" />`}${sl.map((s, i) => html`<${Slice} key=${s.x.id} s=${s} R=${R} i=${i} n=${sl.length} on=${run && i === now} />`)}<circle r=${R * .14} class="hub" /></svg>
      </div>
      <i class="hand" style=${`left:${u(x0)};top:${u(cy)};--s:${u(S.mini ? 26 : 44)}`} />
    <//>`
  },
  css: px(`
.t-wheel .disc { position: absolute; }
.t-wheel .disc svg { width: 100%; height: 100%; will-change: transform; }
.t-wheel .hub { fill: var(--bg); }
.t-wheel .hand { position: absolute; width: 0; height: 0; margin: calc(var(--s) * -.62) 0 0 calc(var(--s) * -.3); border: calc(var(--s) * .62) solid transparent; border-left: var(--s) solid var(--fg); border-right: 0; }
.t-wheel path { stroke: var(--bg); stroke-width: 4; }
.t-wheel .disc text { fill: var(--fg); }
.t-wheel .pick { position: absolute; left: 0; transform: translateY(-50%); }
.t-wheel .its { position: absolute; left: 0; top: 40u; }
.t-wheel .its b { color: var(--fg2); font-weight: 600; }
`),
}

function Name({ t, box }) {
  const S = useStage()
  const size = fit(t, box, S.h * .3)
  // 긴 이름은 두 줄까지
  const cut = size < S.h * .12 && / /.test(t) ? half(t) : null
  const fs = cut ? Math.min(...cut.map(c => fit(c, box, S.h * .2))) : size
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
  const L = useList(v.items, act?.items, { max: 200 })
  const total = alive(v).reduce((a, x) => a + (x.w || 1), 0) || 1
  const even = v.items.every(x => (x.w || 1) === 1)
  const bump = (x, i, d) => L.put(i, { w: Math.max(1, Math.min(99, (x.w || 1) + d)) })
  const pct = x => (x.t.trim() && !x.out ? (((x.w || 1) / total) * 100).toFixed(total > 50 ? 1 : 0) + '%' : '')
  return html`<div class="its"><${Rows} w=${w} h=${h} max=${64} min=${48} hint="칸" add=${act && L.add} rows=${v.items.map((x, i) => ({
    id: x.id, t: x.t, bind: act && { ...L.bind(x, i), max: 30 }, hint: HINT[i], dim: x.out,
    r: even ? null : pct(x),
    end: act && html`${even && x.t.trim() && html`<span>${pct(x)}</span>`}<button type="button" aria-label="확률 낮추기" onClick=${() => bump(x, i, -1)} disabled=${(x.w || 1) < 2}><${Icon} n="minus" /></button><button type="button" aria-label="확률 높이기" onClick=${() => bump(x, i, 1)}><${Icon} n="plus" /></button>`,
  }))} /></div>`
}
