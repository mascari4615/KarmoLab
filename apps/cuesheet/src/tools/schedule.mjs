// 주간 일정표. 월에서 일까지 일곱 줄. 가로, 세로, 정사각 그림으로 저장하거나 복사해 공지로 올림
import { html, Stage, Frame, Edit, Text, Pic, useStage, useRef, savePic, fit, u, px } from '../kit/ui.mjs'
import { DAYS, addDays, dayKey, dow, monday, md, span, blank, isBlank, real, readClock, readLine, spread, useDrop } from '../lib/schedule.mjs'
import { putPic, choosePics } from '../lib/pics.mjs'

export const SIZE = { wide: [1920, 1080], tall: [1080, 1350], square: [1080, 1080] }
const NAME = { wide: '가로', tall: '세로', square: '정사각' }
const TITLE = '이번 주 방송'
const KEEP = 8
/** 처음 여는 사람에게 흐리게 보일 예시 */
const EG = [['', ''], ['20:00', '저스트 채팅'], ['20:00', '공포 게임'], ['', ''], ['20:00', '시청자 참여'], ['14:00', '신작 게임'], ['', '']].map(([time, t]) => ({ time, t }))

const clean = rows => rows.map(r => { const t = real(r.t); return t ? { time: r.time, t } : { time: '', t: '' } })
/** 지금 주보다 앞선 주 가운데 가장 가까운 일정 */
const before = s => { const k = Object.keys(s.weeks).filter(x => x < s.week && !isBlank(s.weeks[x])).sort().at(-1); return k ? s.weeks[k] : null }
const eg = s => before(s) ?? EG
/** 주 바꾸기. 보던 주는 넣어 두고, 오래된 주는 버림 */
function turn(s, week) {
  if (week === s.week) return s
  const weeks = { ...s.weeks, [s.week]: s.rows }
  const rows = weeks[week] ?? blank()
  delete weeks[week]
  for (const k of Object.keys(weeks)) if (isBlank(weeks[k])) delete weeks[k]
  for (const k of Object.keys(weeks).sort().slice(0, -KEEP)) delete weeks[k]
  return { ...s, week, weeks, rows }
}

const init = () => { const day = dayKey(Date.now()); return { title: '', day, week: monday(day), rows: blank(), weeks: {}, hour: '20:00', ratio: 'wide', pic: null, side: 'left', pos: [50, 50], mark: false, dates: false, said: null } }

const view = s => ({ title: s.title, day: s.day, week: s.week, rows: s.rows, eg: isBlank(s.rows) ? eg(s) : null, ratio: s.ratio, pic: s.pic, side: s.side, pos: s.pos, mark: s.mark, dates: s.dates })

export default {
  id: 'schedule',
  save: ['title', 'rows', 'pic', 'side', 'pos', 'ratio'],
  // day 오늘, week 보고 있는 주의 월요일, rows 그 주의 일곱 줄, weeks 다른 주, said 방금 끝난 일 (저장, 복사)
  init,
  demo: () => ({ ...init(), title: '이번 주 방송', rows: [['', ''], ['20:00', '저스트 채팅'], ['20:00', '공포 게임 엔딩 보기'], ['20:00', '시청자 참여 내전'], ['19:00', '노래 신청곡'], ['14:00', '낮방 신작 게임'], ['', '']].map(([time, t]) => ({ time, t })) }),
  // eg 가 있으면 아직 하나도 안 적은 주. 진행 화면에만 흐리게 보임
  view,
  tick(s, now) {
    const day = dayKey(now)
    // 월요일이 되면 새 주로. 미리 만들어 둔 앞으로의 주는 그대로
    if (day !== s.day) { const w = monday(day); const next = { ...s, day }; return s.week < w ? turn(next, w) : next }
    return s.said && now > s.said.at + 1600 ? { ...s, said: null } : s
  },
  acts: ({ get, set, sfx }) => ({
    text: (i, t) => set({ rows: get().rows.map((r, j) => (j === i ? { time: t.trim() && !r.t.trim() && !r.time ? get().hour : r.time, t } : r)) }),
    time: (i, time) => set({ rows: get().rows.map((r, j) => (j === i ? { ...r, time } : r)) }),
    /** 다 쓴 시각을 20:00 꼴로. 다음에 적는 날의 기본 시각이 됨 */
    timed(i) { const r = get().rows[i]; const time = readClock(r.time); set(s => ({ ...s, hour: /^\d\d:\d\d$/.test(time) ? time : s.hour, rows: s.rows.map((x, j) => (j === i ? { ...x, time } : x)) }), false) },
    pour: (i, texts) => set(s => ({ ...s, rows: spread(s.rows, i, texts, s.hour) })),
    go: n => set(s => turn(s, addDays(s.week, n * 7))),
    last: () => set(s => ({ ...s, rows: (before(s) ?? s.rows).map(r => ({ ...r })) })),
    wipe: () => set({ rows: blank() }),
    ratio: ratio => set({ ratio }),
    side: side => set({ side }),
    pos: (pos, first) => set(s => ({ ...s, pos }), first),
    async pics(files) { for (const f of files) { const pic = await putPic(f, 2000); if (pic) return set({ pic, pos: [50, 50] }) } },
    drop: () => set({ pic: null }),
    async out(copy) {
      // 하나도 안 적었으면 흐리게 보이던 것이 그대로 들어감
      if (isBlank(get().rows)) set(s => ({ ...s, rows: eg(s).map(r => ({ ...r })) }))
      const s = get()
      const [w, h] = SIZE[s.ratio]
      const v = { ...view(s), rows: clean(s.rows) }
      const done = await savePic(Poster, v, { w, h, copy, name: `${s.title.trim() || TITLE} ${span(s.week).replace(' ~ ', '-')} ${NAME[s.ratio]}` }).catch(() => null)
      if (done) { sfx.pop(); set({ said: { k: copy ? 'copy' : 'save', at: Date.now() } }, false) }
    },
  }),
  bar(s, a) {
    const ok = k => s.said?.k === k
    return {
      main: { label: ok('save') ? '저장됨' : '저장', on: () => a.out(false) },
      left: [
        { icon: 'left', tip: '앞 주', on: () => a.go(-1) }, { icon: 'right', tip: '다음 주', on: () => a.go(1) },
        { icon: 'repeat', tip: '지난주 불러오기', on: a.last, off: !before(s) },
        ...(s.pic ? [{ icon: 'swap', tip: '그림을 반대쪽으로', on: () => a.side(s.side === 'left' ? 'right' : 'left') }, { icon: 'trash', tip: '그림 빼기', on: a.drop }] : [{ icon: 'image', tip: '그림 넣기', on: async () => a.pics(await choosePics(false)) }]),
      ],
      right: [
        { icon: ok('copy') ? 'check' : 'copy', tip: '그림으로 복사', on: () => a.out(true), hot: ok('copy') },
        ...Object.keys(SIZE).map(k => ({ word: NAME[k], tip: SIZE[k].join(' x '), on: () => a.ratio(k), hot: s.ratio === k })),
      ],
      opts: [
        { label: '날짜 보이기', v: s.dates, on: dates => a.set({ dates }) },
        { label: '오늘 표시', v: s.mark, on: mark => a.set({ mark }) },
        { btn: '이 주 비우기', icon: 'trash', on: a.wipe, off: isBlank(s.rows) },
      ],
    }
  },

  Stage({ v, act }) {
    const S = useStage()
    const over = useDrop(act?.pics)
    if (S.mini) return html`<${Mini} v=${v} />`
    if (!S.edit) return html`<${Poster} v=${v} />`
    // 진행 화면은 저장될 비율 그대로의 종이 한 장
    const [w, h] = SIZE[v.ratio]
    const k = Math.min(S.w / w, S.h / h)
    return html`<div class="sch-desk"><div style=${`width:${u(w * k)};height:${u(h * k)}`}><${Stage} edit><${Poster} v=${v} act=${act} /><//></div></div>${over && html`<div class="sch-drop inv">여기에 놓기</div>`}`
  },
  /** 오늘과 다음 방송 둘 */
  line(v) {
    if (v.eg) return [{ t: v.title || TITLE }]
    const now = monday(v.day) === v.week ? dow(v.day) : v.day < v.week ? 0 : 7
    const on = v.rows.map((r, i) => ({ i, time: r.time, t: real(r.t) })).filter(r => r.i >= now)
    const today = on[0]?.i === dow(v.day) && monday(v.day) === v.week ? on.shift() : null
    return [today && { t: DAYS[today.i], v: today.t ? `${today.time} ${today.t}`.trim() : '휴방', on: true }, ...on.filter(r => r.t).slice(0, 2).map(r => ({ t: DAYS[r.i], v: `${r.time} ${r.t}`.trim() })), !today && !on.some(r => r.t) && { t: v.title || TITLE }]
  },
  css: px(`
.sch-desk { position: absolute; inset: 0; display: grid; place-items: center; background: var(--w1); }
.sch-desk > div { position: relative; }
.sch-drop { position: absolute; inset: 0; z-index: 4; display: grid; align-content: center; padding: 0 var(--pad); font-size: 220u; letter-spacing: -.045em; }
.sch { position: absolute; inset: 0; }
.sch > * { position: absolute; }
.sch .pc { overflow: hidden; background: var(--w2); }
.sch .pc .pic { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.sch .pc.tap { cursor: grab; touch-action: none; }
.sch .pc.tap:active { cursor: grabbing; }
.sch .rg { white-space: nowrap; letter-spacing: -.04em; line-height: 1; color: var(--fg2); }
.sch .hd { display: flex; flex-direction: column; justify-content: space-between; align-items: flex-start; }
.sch .hd.row { flex-direction: row; align-items: center; }
.sch .tt { text-wrap: wrap; }
.schl { list-style: none; padding: 0; margin: 0; display: grid; grid-auto-rows: minmax(0, 1fr); line-height: 1.2; }
.schl > li { display: flex; align-items: center; min-width: 0; position: relative; }
.schl > li + li:not(.inv)::before { content: ""; position: absolute; top: 0; left: var(--in); right: var(--in2); height: var(--hair); background: var(--line); }
.schl > .inv + li::before { display: none; }
.schl > .inv { z-index: 1; }
.schl .dy { flex: none; white-space: nowrap; }
.schl .dy i { font-style: normal; color: var(--fg2); margin-left: .28em; }
.schl .tm { flex: none; white-space: nowrap; }
.schl .tx { flex: 1; min-width: 0; display: flex; align-items: center; height: 100%; }
.schl .off { color: var(--fg3); }
.schl .off .dy i { color: inherit; }
.schl .off .tm { opacity: 0; }
.schl .off:hover .tm, .schl .off .tm:focus-within { opacity: 1; }
.schl .ed::placeholder { color: var(--fg3); }
`),
}
/** 오늘 줄을 뒤집을지. 저장 그림과 그 미리보기에서는 고른 대로 */
const marked = (S, v) => (S.still || S.edit ? v.mark : true)

/** 공지로 올리는 그림 한 장. 가로는 제목과 줄을 좌우로, 세로와 정사각은 위아래로
 *  뒤집힌 곳은 하나. 오늘 줄을 표시하면 그 줄, 아니면 제목 칸 */
export function Poster({ v, act }) {
  const S = useStage()
  const [W, H] = [S.w, S.h]
  const m = Math.min(W, H) / 1080
  const P = { v, act, m }
  const flip = v.side === 'right'
  const plate = marked(S, v) ? '' : ' inv'
  const at = (x, y, w, h) => `left:${u(x)};top:${u(y)};width:${u(w)};height:${u(h)}`
  /** 제목과 날짜. row 면 한 줄에, 아니면 위아래로. pad 는 위 오른쪽 아래 왼쪽 */
  const head = (x, y, w, h, [t, r, b, l], { row, max, day }) => {
    const [iw, ih] = [w - l - r, h - t - b]
    const ds = fit(span(v.week), iw * (row ? .38 : 1), day, 48)
    return html`<div class=${'hd' + (row ? ' row' : '') + plate} style=${`${at(x, y, w, h)};padding:${[t, r, b, l].map(u).join(' ')}`}>
      <${Text} value=${v.title || (S.edit && act ? '' : TITLE)} on=${act && (title => act.set({ title }))} hint=${TITLE} w=${row ? iw * .59 : iw} h=${row ? ih : ih - ds * 1.4} max=${max} min=${56 * m} lh=${1.08} tight=${-.05} len=${40} cls="tt" />
      <div class="rg" style=${`font-size:${u(ds)}`}>${span(v.week)}</div></div>`
  }
  if (W / H > 1.25) {
    if (!v.pic) {
      const cut = W * .39
      return html`<div class="sch">${head(0, 0, cut, H, [80, 62, 84, 90].map(x => x * m), { max: 220 * m, day: 88 * m })}
        <${List} ...${P} style=${at(cut, 0, W - cut, H)} w=${W - cut} h=${H} l=${60 * m} r=${64 * m} /></div>`
    }
    const cut = W * .4
    const x = flip ? 0 : cut
    const l = (flip ? 90 : 64) * m
    const top = H * .215
    return html`<div class="sch"><${Side} ...${P} style=${at(flip ? W - cut : 0, 0, cut, H)} />
      ${head(x, 0, W - cut, top, [30 * m, 64 * m, 30 * m, l], { row: true, max: 124 * m, day: 64 * m })}
      <${List} ...${P} style=${at(x, top, W - cut, H - top)} w=${W - cut} h=${H - top} l=${l} r=${64 * m} /></div>`
  }
  const pad = 80 * m
  if (!v.pic) {
    const top = H * (H / W > 1.1 ? .3 : .33)
    return html`<div class="sch">${head(0, 0, W, top, [46 * m, pad, 58 * m, pad], { max: 214 * m, day: 58 * m })}
      <${List} ...${P} style=${at(0, top, W, H - top)} w=${W} h=${H - top} l=${pad} r=${pad * .8} /></div>`
  }
  const cut = H * .31
  const top = H * (H / W > 1.1 ? .125 : .14)
  const y = flip ? 0 : cut
  return html`<div class="sch"><${Side} ...${P} style=${at(0, flip ? H - cut : 0, W, cut)} />
    ${head(0, y, W, top, [16 * m, pad, 16 * m, pad], { row: true, max: 116 * m, day: 60 * m })}
    <${List} ...${P} style=${at(0, y + top, W, H - cut - top)} w=${W} h=${H - cut - top} l=${pad} r=${pad * .8} k=${.57} /></div>`
}

/** 그림 칸. 진행 화면에서는 끌어서 보일 자리를 옮김 */
function Side({ v, act, style }) {
  const m = useRef({}).current
  const move = e => {
    if (m.id !== e.pointerId) return
    const b = e.currentTarget.getBoundingClientRect()
    const pos = [m.pos[0] - ((e.clientX - m.x) / b.width) * 100, m.pos[1] - ((e.clientY - m.y) / b.height) * 100].map(x => Math.round(Math.max(0, Math.min(100, x))))
    act.pos(pos, !m.moved)
    m.moved = true
  }
  const down = e => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); Object.assign(m, { id: e.pointerId, x: e.clientX, y: e.clientY, pos: v.pos, moved: false }) }
  const up = () => { m.id = null }
  return html`<div class=${'pc' + (act ? ' tap' : '')} style=${style} onPointerDown=${act && down} onPointerMove=${act && move} onPointerUp=${act && up} onPointerCancel=${act && up}><${Pic} id=${v.pic} style=${`object-position:${v.pos[0]}% ${v.pos[1]}%`} /></div>`
}

/** 요일, 시각, 내용. from 부터 n 줄. l, r 은 글의 왼쪽 오른쪽 안쪽 여백이고 띠는 칸 끝까지 */
function List({ v, act, w, h, l, r, style, from = 0, n = 7, k = .53 }) {
  const S = useStage()
  const ref = useRef()
  const edit = act && S.edit
  const fs = (h / n) * k
  const today = v.week === monday(v.day) && marked(S, v) ? dow(v.day) : -1
  const dy = fs * (v.dates ? 3.2 : 1.6)
  const tm = edit || v.rows.some(x => x.time && real(x.t)) ? fs * 3.45 : 0
  const box = w - l - r - dy - tm
  const to = i => ref.current.querySelectorAll('.tx textarea')[i]?.focus()
  // 줄을 옮기는 글쇠와 여러 줄 붙여넣기. 글 칸보다 먼저 받아 줄바꿈이 안 들어가게
  const keys = i => e => {
    if (e.isComposing || e.keyCode === 229) return
    const time = e.target.tagName === 'INPUT'
    const n = e.key === 'Enter' ? (time ? i : i + 1) : e.key === 'ArrowDown' && !time ? i + 1 : e.key === 'ArrowUp' && !time ? i - 1 : null
    if (n != null) { e.preventDefault(); if (n < v.rows.length) to(n); else e.target.blur() }
  }
  const pasted = (i, x) => e => {
    const t = e.clipboardData?.getData('text') ?? ''
    const all = t.split(/\r?\n/).filter(y => y.trim())
    const one = readLine(t)
    if (all.length > 1 || (!x.t.trim() && (one.d != null || one.time))) { e.preventDefault(); e.stopPropagation(); act.pour(i, all) }
  }
  return html`<ul ref=${ref} class="schl" style=${`${style};font-size:${u(fs)};--in:${u(l)};--in2:${u(r)}`}>${v.rows.slice(from, from + n).map((x, j) => {
    const i = from + j
    const eg = edit && v.eg?.[i]
    const rest = !real(x.t)
    const off = rest && !v.eg
    const shown = rest ? (eg ? eg.t || '휴방' : v.eg ? '' : '휴방') : x.t.trim()
    // 조금 줄여 한 줄에 들어가면 한 줄로, 아니면 두 줄로
    const one = fit(x.t.trim() || shown, box, fs, 0, 600, -.035)
    return html`<li key=${i} class=${(i === today ? 'inv ' : '') + (off ? 'off' : '')} style=${`padding:0 ${u(r)} 0 ${u(l)}`} onKeyDownCapture=${edit && keys(i)} onPasteCapture=${edit && pasted(i, x)} onClick=${edit && (e => { if (!/INPUT|TEXTAREA/.test(e.target.tagName)) to(i) })}>
      <span class="dy" style=${`width:${u(dy)}`}>${DAYS[i]}${v.dates && html`<i>${md(addDays(v.week, i)).split('.')[1]}</i>`}</span>
      ${tm > 0 && html`<span class="tm d2" style=${`width:${u(tm)}`}><${Edit} value=${edit || !rest ? x.time : ''} on=${edit && (time => act.time(i, time))} hint=${eg ? eg.time : '시각'} label=${DAYS[i] + '요일 시각'} max=${8} onBlur=${() => act.timed(i)} onKey=${() => {}} /></span>`}
      <span class="tx"><${Text} value=${edit ? x.t : shown} on=${edit && (y => act.text(i, y.replace(/\n/g, ' ')))} hint=${shown || '휴방'} w=${box} h=${(h / n) * .87} max=${one > fs * .76 ? one : fs} min=${fs * .5} lh=${1.06} tight=${-.035} len=${60} /></span></li>`
  })}</ul>`
}

/** 작은 판은 오늘부터 다섯 줄 */
function Mini({ v }) {
  const S = useStage()
  const h = S.h - 112
  const now = v.week === monday(v.day) ? dow(v.day) : 0
  return html`<${Frame} title=${html`<span class="cut">${v.title || TITLE}</span>`} side=${html`<span class="d2">${span(v.week)}</span>`}><${List} v=${v} from=${Math.min(2, now)} n=${5} w=${S.w} h=${h} l=${S.pad} r=${S.pad} k=${.54} style=${`position:absolute;left:${u(-S.pad)};top:${u(26)};width:${u(S.w)};height:${u(h)}`} /><//>`
}
