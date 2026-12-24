// 공지 그림. 방송, 휴방, 지각을 한 장으로 만들어 그림과 글로 내보냄
import { html, Frame, Edit, Text, savePic, u, fit, useStage, px } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'
import { readDate, daysTo, dateText } from '../lib/date.mjs'

const KIND = { on: '오늘 방송', off: '오늘 휴방', late: '조금 늦어요', end: '방송 끝' }
const HINT = { on: '무엇을 하는지', off: '왜 쉬는지', late: '왜 늦는지', end: '다음에 할 것' }
/** 날짜 글을 화면에 적을 모습으로. 비었으면 오늘 */
export function when(day, now) {
  const x = readDate(day)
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
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${min ? ` ${min}분` : ''}`
}
/** 공지에 붙일 글 */
export function words(s, now) {
  const d = when(s.day, now).t
  const t = s.kind === 'on' || s.kind === 'late' ? hour(s.time) : ''
  return [`${s.kind === 'end' ? '방송이 끝났어요' : `${d} ${s.kind === 'off' ? '휴방' : s.kind === 'late' ? '늦게 켜요' : '방송'}`}`, [t, s.what.trim()].filter(Boolean).join(' '), s.note.trim()].filter(Boolean).join('\n')
}

export default {
  id: 'post',
  save: ['kind', 'day', 'time', 'what', 'note'],
  init: () => ({ kind: 'on', day: '', time: '오후 8시', what: '', note: '' }),
  demo: () => ({ kind: 'on', day: '', time: '오후 8시', what: '시청자 내전 5 대 5', note: '참가는 채팅에 !시참' }),
  acts: ({ get, room }) => ({
    save: () => savePic(Pic1, room.view('post'), { name: '공지' }),
    tall: () => savePic(Pic1, room.view('post'), { w: 1080, h: 1080, name: '공지' }),
    pic: () => savePic(Pic1, room.view('post'), { copy: true }),
    copy: () => copyText(words(get(), Date.now())),
  }),
  bar: (s, a) => ({
    left: [{ icon: 'copy', tip: '그림 복사', on: a.pic }],
    main: { label: '그림 저장', on: a.save },
    right: [{ word: '글 복사', tip: '붙여 넣을 글', on: a.copy }],
    opts: [{ label: '종류', v: s.kind, seg: [['on', '방송'], ['off', '휴방'], ['late', '지각'], ['end', '끝']], on: kind => a.set({ kind }) }, { btn: '네모 그림으로 저장', icon: 'download', on: a.tall }],
  }),
  line: v => [{ t: KIND[v.kind], v: v.kind === 'on' || v.kind === 'late' ? hour(v.time) : v.what, on: true }],
  Stage: p => html`<${Pic1} ...${p} />`,
  css: px(`
.t-post .top { position: absolute; left: -96u; right: -96u; top: -148u; padding: 0 96u; display: flex; align-items: center; }
.t-post .top span, .t-post .top .ed { line-height: 1; letter-spacing: -.045em; }
.t-post .low { position: absolute; left: 0; right: 0; bottom: -20u; display: grid; }
.t-post .low p, .t-post .low textarea { letter-spacing: -.04em; }
.t-post .note { font-size: 64u; color: var(--fg2); margin-top: 32u; line-height: 1.2; }
.mini .t-post .top { left: -44u; right: -44u; top: -86u; padding: 0 44u; }
.mini .t-post .note { font-size: 40u; margin-top: 16u; }
`),
}

/** 위 절반은 뒤집힌 판에 시각이나 휴방, 아래는 날짜와 할 것 */
function Pic1({ v, act }) {
  const S = useStage()
  const now = Date.now()
  const time = v.kind === 'on' || v.kind === 'late'
  const day = when(v.day, now)
  const big = time ? hour(v.time) || KIND[v.kind] : { off: '휴방', end: '방송 끝' }[v.kind]
  const H = S.h * (S.tall ? .4 : .46)
  const low = S.h - H - (S.mini ? 120 : 250)
  const set = k => act && (t => act.set({ [k]: t }))
  const fs = fit(big, S.bw * .92, H * .72)
  return html`<${Frame} cls="t-post">
    <div class="top inv" style=${`height:${u(H)}`}><${Edit} value=${time ? (act ? v.time : big) : big} on=${time && set('time')} hint="오후 8시" max=${16} label="시각" style=${`font-size:${u(time && act ? fit(v.time || '오후 8시', S.bw * .92, H * .72) : fs)}`} /></div>
    <div class="low" style=${`font-size:${u(S.mini ? 52 : 80)}`}>
      <span class="d2"><${Edit} value=${act ? v.day || '' : day.t} on=${set('day')} hint=${day.t} max=${16} label="날짜" cls="cut" />${v.kind === 'late' && ' 늦게 켜요'}</span>
      <${Text} value=${v.what} on=${set('what')} hint=${HINT[v.kind]} w=${S.bw} h=${low - (S.mini ? 90 : 190)} max=${Math.min(S.h * .16, S.w * .14)} len=${60} />
      ${(v.note || act) && html`<${Edit} value=${v.note} on=${set('note')} hint="덧붙일 말" max=${50} cls="note cut" />`}
    </div><//>`
}
