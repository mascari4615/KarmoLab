// 순위표. 이름과 기록을 넣으면 제자리로 미끄러져 감
import { html, Frame, Field, Edit, Icon, u, fit, useStage, useState, useRef, useEffect, useFlip, item, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'

const HINT = ['새벽고래', '구름감자', '민트수달', '우주만두', '반숙호두']
const MAX = 200
const SHOW = 40
const round = n => Math.round(n * 1000) / 1000

/** 기록 읽기. 12.5 / 1,200점 / 1:23.45 / 1분 23초. 빈 글은 null, 못 읽으면 undefined */
export function readRecord(t) {
  t = String(t ?? '').trim().replace(/,/g, '')
  if (!t) return null
  let m = /^(?:(\d+):)?(\d+):(\d+(?:\.\d*)?)$/.exec(t)
  if (m) return round((+m[1] || 0) * 3600 + +m[2] * 60 + +m[3])
  m = /^(\d+)\s*분\s*(?:(\d+(?:\.\d+)?)\s*초?)?$/.exec(t)
  if (m) return round(+m[1] * 60 + (+m[2] || 0))
  m = /^([-+]?(?:\d+\.?\d*|\.\d+))\s*[^\d\s.:]*$/.exec(t)
  const n = m ? round(+m[1]) : undefined
  return Math.abs(n) < 1e12 ? n : undefined
}
/** 여러 기록을 같은 모양으로. 소수 자리는 가장 긴 것에 맞추고, 1분 넘는 초가 하나라도 있으면 모두 1:23.45 */
export function writer(list, unit) {
  const vs = list.filter(v => v != null)
  const cut = Math.max(0, ...vs.map(v => (String(v).split('.')[1] ?? '').length))
  if (unit.trim() !== '초' || !vs.some(v => v >= 60)) return v => v.toLocaleString('ko-KR', { minimumFractionDigits: cut, maximumFractionDigits: cut })
  const two = n => (n < 10 ? '0' : '') + n
  return v => {
    const [h, m, s] = [Math.floor(v / 3600), Math.floor(v / 60) % 60, (round(v % 60)).toFixed(cut)]
    return (h ? h + ':' + two(m) : m) + ':' + (s < 10 ? '0' : '') + s
  }
}
/** 순위대로. 기록이 없는 줄은 아래에 적은 차례대로, 같은 기록은 같은 순위 */
export function ranked({ rows, low, unit }) {
  rows = rows.map((x, i) => ({ ...x, eg: HINT[i % HINT.length] }))
  const has = rows.filter(x => x.v != null).sort((a, b) => (low ? a.v - b.v : b.v - a.v))
  const show = writer(has.map(x => x.v), unit)
  let at = 0
  return [...has.map((x, i) => { if (!i || has[i - 1].v !== x.v) at = i + 1; return { ...x, at, r: show(x.v) } }), ...rows.filter(x => x.v == null)]
}
/** 붙여넣은 글에서 이름과 기록. "이름 12.5", "1. 이름 | 1:23" 을 모두 받음 */
export const readLines = t => t.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, MAX).map(x => {
  x = x.replace(/^\d+[.)위]\s+/, '')
  const m = /^(.+?)\s*[\t|,:\s]\s*([-+]?[\d.,]+(?::[\d.]+)*\S{0,3})$/.exec(x)
  const v = m && readRecord(m[2])
  return m && v != null ? { t: m[1].trim(), v } : { t: x, v: null }
})
/** 화면 없이 어림한 글자 폭 (em) */
const rough = t => [...t].reduce((n, c) => n + (c < '\x7f' ? .6 : .9), 0)
const empty = x => !x.t.trim() && x.v == null

export default {
  id: 'rank',
  save: ['title', 'rows', 'low', 'unit'],
  // rows { id, t 이름, v 기록 }. 적은 차례대로 두고 보일 때 줄을 세움. at 지금 막 더한 줄, 이름 칸에 초점이 감
  init: () => ({ title: '', rows: HINT.map(() => item('', { v: null })), low: false, unit: '점', at: null }),
  demo: () => ({
    title: '100m 달리기', low: true, unit: '초', at: null,
    rows: [['구름감자', 12.84], ['새벽고래', 11.92], ['겨울딸기', 14.07], ['라면참새', 12.31], ['졸린너구리', 15.6], ['민트수달', 13.45], ['노을젤리', null]].map(([t, v], i) => ({ id: 'r' + i, t, v })),
  }),
  demoPress: [],

  view(s) {
    const all = ranked({ ...s, rows: s.rows.filter(x => x.t.trim() || x.v != null) })
    return { title: s.title, unit: s.unit, all: all.length, rows: all.slice(0, SHOW).map(({ id, t, at, r }) => ({ id, t, at, r })) }
  },

  acts: ({ get, set, room, sfx }) => {
    const put = (id, p) => set({ rows: get().rows.map(x => (x.id === id ? { ...x, ...p } : x)) })
    return {
      name: (id, t) => put(id, { t }),
      /** 새 기록. 이름이 비어 있으면 흐리게 보이던 예시가 이름이 됨. 1등으로 올라서면 다른 소리 */
      record(id, v) {
        const x = get().rows.find(y => y.id === id)
        if (!x || v === undefined || x.v === v) return
        set(s => ({ ...s, rows: s.rows.map((y, i) => (y.id === id ? { ...y, v, t: v == null || y.t.trim() ? y.t : HINT[i % HINT.length] } : y)) }))
        if (v != null) ranked(get()).find(y => y.id === id).at === 1 ? sfx.hit() : sfx.pop()
      },
      /** 새 줄. 비어 있는 줄이 있으면 그 줄로 */
      add() {
        const s = get()
        const free = s.rows.find(empty)
        const n = (s.at?.n ?? 0) + 1
        if (free) return set({ at: { id: free.id, n } }, false)
        if (s.rows.length >= MAX) return
        const x = item('', { v: null })
        set(p => ({ ...p, rows: [...p.rows, x], at: { id: x.id, n } }))
      },
      drop: id => set(s => ({ ...s, rows: s.rows.filter(x => x.id !== id) })),
      /** 여러 줄을 한 번에. 비어 있던 줄은 채워지며 없어짐 */
      paste: list => set(s => ({ ...s, rows: [...s.rows.filter(x => !empty(x)), ...list.map(x => item(x.t, { v: x.v }))].slice(0, MAX) })),
      fill: () => set(s => {
        const has = new Set(s.rows.map(x => x.t.trim()))
        return { ...s, rows: [...s.rows.filter(x => !empty(x)), ...room.get().people.map(p => p.t.trim()).filter(t => t && !has.has(t) && has.add(t)).map(t => item(t, { v: null }))].slice(0, MAX) }
      }),
      /** 단위. 초는 빠른 쪽이 위 */
      unit: unit => set({ unit, low: unit === '초' }),
      zero: () => set(s => ({ ...s, rows: s.rows.map(x => ({ ...x, v: null })) })),
      clear: () => set(s => ({ ...s, rows: HINT.map(() => item('', { v: null })) })),
    }
  },
  bar: (s, a, room) => ({
    main: { label: '기록 더하기', on: a.add },
    left: [{ icon: 'reset', tip: '처음으로', on: a.zero, off: s.rows.every(x => x.v == null) }],
    opts: [
      { label: '순서', v: s.low, seg: [[false, '높은 순'], [true, '낮은 순']], on: low => a.set({ low }) },
      { label: '단위', v: s.unit, seg: [['점', '점'], ['초', '초'], ['kg', 'kg'], ['', '없음']], on: a.unit },
      { btn: '명단으로 채우기', icon: 'people', off: !room.people.length, on: a.fill },
      { btn: '모두 지우기', icon: 'trash', off: s.rows.every(empty), on: a.clear },
    ],
  }),
  // 폭 960 에 이름이 다 보이는 만큼만
  line(v) {
    const top = v.rows.filter(x => x.at).slice(0, 3)
    while (top.length > 1 && top.reduce((n, x) => n + 88 + rough(x.t) * 46 + rough(x.r) * 58, 0) > 960) top.pop()
    return top.map(x => ({ t: x.t, v: x.r, on: x.at === 1 }))
  },

  Stage({ v, act, s }) {
    const S = useStage()
    // 1:23.45 처럼 적힌 기록에는 단위가 이미 보임
    const clock = v.rows.some(x => x.r?.includes(':'))
    return html`<${Frame} area cls="t-rank" title=${html`<${Field} v=${v} act=${act} k=title def="순위표" max=${30} cls="cut" />`} side=${!clock && html`<${Edit} value=${v.unit} on=${act && (unit => act.set({ unit }))} hint=${v.rows.some(x => x.at) ? '' : '단위'} max=${6} />`}>
      <${List} rows=${act ? ranked(s) : v.rows} all=${v.all} act=${act} at=${s?.at} time=${v.unit.trim() === '초'} w=${S.bw} h=${S.ah} /><//>`
  },
  css: px(`
.t-rank ul { list-style: none; margin: 0 calc(var(--bl) * -1); padding: 0; display: grid; align-content: start; letter-spacing: -.03em; scrollbar-width: none; }
.t-rank ul.long { overflow-y: auto; mask: linear-gradient(#000 calc(100% - 1.6em), transparent); }
.t-rank li { position: relative; display: flex; align-items: center; min-width: 0; padding: 0 var(--bl); line-height: 1.2; }
.t-rank li:not(.inv)::after { content: ""; position: absolute; left: var(--bl); right: var(--bl); bottom: 0; height: var(--hair); background: var(--line); }
.t-rank em { font-style: normal; color: var(--fg2); flex: none; }
.t-rank .nm { flex: 1; min-width: 0; }
.t-rank b { font-weight: 600; white-space: nowrap; padding-left: .5em; flex: none; }
.t-rank b .ed { text-align: right; min-width: 1.6em; max-width: none; margin-right: -.06em; text-overflow: clip; }
.t-rank .end { position: absolute; right: calc(var(--bl) * .5); transform: translateX(50%); font-size: .5em; color: var(--fg2); opacity: 0; width: 1.6em; height: 1.6em; display: grid; place-items: center; }
.t-rank li:hover .end, .t-rank .end:focus-visible { opacity: 1; }
.t-rank .end:hover { color: var(--fg); }
`),
}

const wide = t => width100(String(t).replace(/\d/g, '0'), 600, -.03) / 100

function List({ rows, all, act, at, time, w, h }) {
  const S = useStage()
  const ref = useRef()
  const [aim, setAim] = useState(null)
  useFlip(ref, rows.map(x => x.id).join())

  const lo = S.mini ? 34 : 48
  // 읽을 수 있는 크기로 한 단에 다 들어가면 한 단, 아니면 둘이나 셋
  const least = lo * 1.3
  const fits = Math.min(S.mini ? 6 : 99, Math.max(1, Math.floor(h / least)))
  const cols = S.tall || S.mini ? 1 : rows.length <= Math.min(10, fits) ? 1 : rows.length <= fits * 2 ? 2 : 3
  // 방송 화면은 굴릴 수 없으므로 들어가는 줄까지만. 마지막 자리는 남은 사람 수
  const most = cols * fits
  const more = !act && all > most ? all - most + 1 : 0
  if (!act) rows = rows.slice(0, more ? most - 1 : most)
  const n = Math.ceil((rows.length + (more ? 1 : 0)) / cols)
  // 굴리는 목록도 온 줄만 보이게
  const rowH = n > fits ? h / fits : Math.max(least, Math.min(S.mini ? 84 : 190, h / Math.max(1, n)))
  const gap = cols > 1 ? 72 : 0
  const cw = (w - gap * (cols - 1)) / cols
  const rec = Math.max(1.6, ...rows.map(x => wide(x.r ?? '')))
  const num = rows.some(x => x.at > 9) ? 1.7 : 1.1
  const fs = Math.max(lo, Math.min(S.mini ? 46 : 110, rowH * .58, cw / (num + rec + 5)))
  const long = n * rowH > h + 2
  const bleed = cols > 1 ? 28 : S.pad

  const jump = (id, k) => setAim({ id, k, n: (aim?.n ?? 0) + 1 })
  const first = useRef(true)
  useEffect(() => { if (!first.current && at) jump(at.id, 't'); first.current = false }, [at?.n])
  useEffect(() => { const el = aim && ref.current.querySelector(`[data-f="${aim.id}${aim.k}"] input`); el?.focus({ preventScroll: !long }) }, [aim])
  /** 다음 줄. 이름이 있으면 기록 칸, 없으면 이름 칸. 마지막 줄이면 새 줄 */
  const next = i => { const x = rows[i + 1]; if (x) jump(x.id, x.t.trim() ? 'v' : 't'); else act.add() }
  const step = (i, k) => e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d && rows[i + d]) { e.preventDefault(); jump(rows[i + d].id, k) } }
  const names = (x, i) => e => {
    if (e.key === 'Enter') { e.preventDefault(); jump(x.id, 'v') }
    else if (e.key === 'Backspace' && empty(x) && rows.length > 1) { e.preventDefault(); act.drop(x.id); if (rows[i - 1]) jump(rows[i - 1].id, 'v') }
    else step(i, 't')(e)
  }
  const paste = e => { const t = e.clipboardData?.getData('text') ?? ''; if (/\n/.test(t.trim())) { e.preventDefault(); act.paste(readLines(t)) } }

  return html`<ul ref=${ref} class=${long ? 'long' : ''} style=${`--bl:${u(bleed)};height:${u(h)};font-size:${u(fs)};column-gap:${u(gap - (cols > 1 ? bleed * 2 : 0))};grid-template-columns:repeat(${cols},minmax(0,1fr));${long && cols > 1 ? `grid-auto-rows:${u(rowH)}` : `grid-auto-flow:column;grid-template-rows:repeat(${n},${u(rowH)})`}`}>${rows.map((x, i) => html`<li key=${x.id} data-k=${x.id} class=${x.at === 1 ? 'inv' : x.at || !rows[0].at ? '' : 'd3'}>
      <em style=${`width:${u(num * fs)}`}>${x.at}</em>
      <span class="nm" data-f=${x.id + 't'}><${Edit} value=${x.t} on=${act && (t => act.name(x.id, t))} hint=${x.eg} label="이름" max=${20} cls="cut" onKey=${names(x, i)} onPaste=${paste} style=${`font-size:${u(fit(x.t, cw - (num + .9 + Math.max(1.6, wide(x.r ?? ''))) * fs - 12, fs, lo, 600, -.03))};max-width:100%`} /></span>
      <b data-f=${x.id + 'v'}>${act ? html`<${Record} x=${x} time=${time} act=${act} done=${() => next(i)} step=${step(i, 'v')} />` : x.r}</b>
      ${act && html`<button type="button" class="end" aria-label="빼기" onClick=${() => act.drop(x.id)}><${Icon} n="close" /></button>`}</li>`)}${more > 0 && html`<li key="more" class="d2">외 ${more}명</li>`}</ul>`
}

/** 처음 누르거나 초점이 오면 전부 고름. 바로 치면 새 값이 됨. 누를 때는 손을 뗀 뒤에 골라야 풀리지 않음 */
const whole = { onfocusin: e => { e.target.fresh = true; e.target.select?.() }, onClick: e => { if (e.target.fresh) { e.target.fresh = false; e.target.select() } } }

/** 기록 칸. 치는 동안은 그대로 두고 Enter 나 나갈 때 넣음 */
function Record({ x, time, act, done, step }) {
  const [t, set] = useState(null)
  const put = () => { if (t != null) act.record(x.id, readRecord(t)); set(null) }
  const text = t ?? x.r ?? ''
  const hint = time ? '0.00' : '0'
  return html`<span ...${whole}><${Edit} value=${text} on=${set} hint=${hint} style=${`width:${(wide(text || hint) + .3).toFixed(2)}em`} label="기록" max=${14} onBlur=${put} onKey=${e => { if (e.key === 'Enter') { e.preventDefault(); put(); done() } else step(e) }} /></span>`
}
