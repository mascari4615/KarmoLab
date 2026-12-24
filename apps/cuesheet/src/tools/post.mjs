// 공지 이미지. 방송, 휴방, 지각을 한 장으로 만들어 이미지와 글로 내보냄
import { html, Frame, Edit, Text, u, fit, useStage, px } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'
import { first, said, fade, put, saveBtn, copyBtn, textBtn, ratios, Desk, CSS } from '../kit/paper.mjs'
import { readDate, daysTo, dateText } from '../lib/date.mjs'

const KIND = { on: '오늘 방송', off: '오늘 휴방', late: '조금 늦어요', end: '방송 끝' }
const HINT = { on: '무엇을 하는지', off: '왜 쉬는지', late: '왜 늦는지', end: '다음에 할 것' }
/** 날짜 글을 화면에 적을 모습으로. 비었으면 오늘 */
export function when(day, now) {
  const x = readDate(day.replace(/\s*\([일월화수목금토]\)$/, ''))
  if (!x && day.trim()) return { t: day.trim(), n: null }
  const d = new Date(now)
  const at = x ?? { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }
  return { t: dateText(at, now), n: daysTo(at, now) }
}
/** "20시", "8:30", "저녁 8시" 를 "오후 8시" 처럼. 못 읽으면 적은 그대로 */
export function hour(t) {
  const m = /^(오전|오후|새벽|아침|낮|저녁|밤)?\s*(\d{1,2})\s*(?::\s*(\d{2})|시(?:\s*(\d{1,2})\s*분|\s*(반))?)?$/.exec(t.trim())
  if (!m || +m[2] > 24) return t.trim()
  let h = +m[2] % 24
  const min = m[5] ? 30 : +(m[3] ?? m[4] ?? 0)
  const w = m[1] ?? ''
  if (/밤|새벽|오전/.test(w) && h === 12) h = 0
  else if ((/오후|저녁/.test(w) || (w === '낮' && h < 6) || (w === '밤' && h > 5)) && h < 12) h += 12
  // 열두 시는 오전, 오후로 적으면 낮인지 밤인지 헷갈림
  return `${h ? (h === 12 ? '낮' : h < 12 ? '오전' : '오후') : '밤'} ${h % 12 || 12}시${min ? ` ${min}분` : ''}`
}
/** 한마디로. 다른 날 것이면 오늘이라고 적지 않음 */
export const head = (v, day) => (day.n === 0 || !/on|off/.test(v.kind) ? KIND[v.kind] : `${day.t} ${KIND[v.kind].slice(3)}`)
/** 공지에 붙일 글 */
export function words(s, now) {
  const d = when(s.day, now).t
  const t = s.kind === 'on' || s.kind === 'late' ? hour(s.time) : ''
  return [`${s.kind === 'end' ? '방송이 끝났어요' : `${d} ${s.kind === 'off' ? '휴방' : s.kind === 'late' ? '늦게 켜요' : '방송'}`}`, [t, s.what.trim()].filter(Boolean).join(' '), s.note.trim()].filter(Boolean).join('\n')
}

const init = () => ({ kind: 'on', day: '', time: '오후 8시', what: '', note: '', ratio: first(), said: null })
const view = ({ said, ...s }) => s

export default {
  id: 'post',
  save: ['kind', 'day', 'time', 'what', 'note', 'ratio'],
  // ratio 종이 비율, said 방금 끝난 일 (저장, 복사)
  init,
  demo: () => ({ ...init(), what: '시청자 내전 5 대 5', note: '참가는 채팅에 !시참' }),
  view,
  tick: fade,
  acts: ({ get, set, sfx }) => ({
    async out(copy) { const s = get(); if (await put(Pic1, view(s), s.ratio, { copy, name: '공지 ' + when(s.day, Date.now()).t })) { sfx.pop(); said(copy ? 'copy' : 'save', set) } },
    async copy() { if (await copyText(words(get(), Date.now()))) { sfx.pop(); said('text', set) } },
  }),
  bar: (s, a) => ({
    main: saveBtn(s, () => a.out(false)),
    right: [copyBtn(s, () => a.out(true)), textBtn(s, a.copy), ratios(s, ratio => a.set({ ratio }))],
    opts: [{ label: '종류', v: s.kind, seg: [['on', '방송'], ['off', '휴방'], ['late', '지각'], ['end', '끝']], on: kind => a.set({ kind }) }],
  }),
  line: v => [{ t: head(v, when(v.day, Date.now())), v: v.kind === 'on' || v.kind === 'late' ? hour(v.time) : v.what, on: true }],
  Stage({ v, act }) { return useStage().edit ? html`<${Desk} ratio=${v.ratio}><${Pic1} v=${v} act=${act} /><//>` : html`<${Pic1} v=${v} />` },
  css: CSS + px(`
/* 판은 화면 끝에서 끝까지라 제목 줄 아래 칸이 아니라 화면에 맞춤 */
.t-post .fr-b { position: static; }
.t-post .top { position: absolute; left: 0; right: 0; top: 0; padding: 0 var(--pad); display: flex; align-items: center; }
.t-post .top span, .t-post .top .ed { line-height: 1; letter-spacing: -.045em; }
.t-post .low { position: absolute; left: var(--pad); right: var(--pad); display: grid; }
.t-post .low p, .t-post .low textarea { letter-spacing: -.04em; }
.t-post .note { color: var(--fg2); line-height: 1.2; }
`),
}

/** 위 절반은 뒤집힌 판에 시각이나 휴방, 아래는 날짜와 할 것 */
function Pic1({ v, act }) {
  const S = useStage()
  const now = Date.now()
  const time = v.kind === 'on' || v.kind === 'late'
  const day = when(v.day, now)
  const big = time ? hour(v.time) || (v.kind === 'on' && day.n !== 0 ? '방송' : KIND[v.kind]) : { off: '휴방', end: '방송 끝' }[v.kind]
  const H = S.h * (S.tall ? .4 : .46)
  // 정사각은 폭이 좁아 가로와 같은 크기면 글자가 작음
  const m = !S.tall && S.h > S.w * .8 ? 1.5 : 1
  const pad = S.mini ? 34 : S.tall ? 90 : 72 * m
  const [ds, ns, gap] = S.mini ? [52, 40, 10] : [80 * m, 64 * m, 24 * m]
  const low = S.h - H - pad * 2 - ds * 1.3 - (v.note || act ? ns * 1.2 + gap : 0) - gap
  const set = k => act && (t => act.set({ [k]: t }))
  /** 다 쓰면 나갈 모습 그대로 */
  const tidy = (k, t) => act && (() => v[k].trim() && v[k] !== t && act.set({ [k]: t }))
  return html`<${Frame} cls="t-post">
    <div class="top inv" style=${`height:${u(H)}`}><${Edit} value=${time ? (act ? v.time : big) : big} on=${time && set('time')} onBlur=${time && tidy('time', hour(v.time))} def=${time ? big : ''} max=${16} label="시각" style=${`font-size:${u(fit((time && act && v.time) || big, S.bw * .92, H * .72))}`} /></div>
    <div class="low" style=${`bottom:${u(pad)};row-gap:${u(gap)};font-size:${u(ds)}`}>
      <span class="d2"><${Edit} value=${act ? v.day || '' : day.t} on=${set('day')} onBlur=${tidy('day', day.t)} def=${day.t} max=${16} label="날짜" cls="cut" />${v.kind === 'late' && ' 늦게 켜요'}</span>
      <${Text} value=${v.what} on=${set('what')} hint=${HINT[v.kind]} w=${S.bw} h=${low} max=${Math.min(S.h * .16, S.w * .14)} len=${60} />
      ${(v.note || act) && html`<${Edit} value=${v.note} on=${set('note')} hint="덧붙일 말" max=${50} cls="note cut" style=${`font-size:${u(ns)}`} />`}
    </div><//>`
}
