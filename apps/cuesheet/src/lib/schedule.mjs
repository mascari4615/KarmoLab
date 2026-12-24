// 주간 일정표: 주 계산, 한 줄로 적은 일정 읽기, 창에 놓은 그림 받기
import { useState, useRef, useEffect } from '../kit/ui.mjs'
import { picFiles } from './pics.mjs'

export const DAYS = '월화수목금토일'
const DAY = 864e5
const p2 = n => String(n).padStart(2, '0')
const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
/** 낮 열두 시 기준이라 서머타임에도 날짜가 안 밀림 */
const noon = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12) }
export const addDays = (k, n) => { const d = noon(k); d.setDate(d.getDate() + n); return iso(d) }
/** 방송의 하루는 새벽 여섯 시에 바뀜. 자정을 넘긴 방송은 전날 것 */
export const dayKey = ms => iso(new Date(ms - 6 * 36e5))
/** 월요일이 0 */
export const dow = k => (noon(k).getDay() + 6) % 7
export const monday = k => addDays(k, -dow(k))
export const weeksApart = (a, b) => Math.round((noon(b) - noon(a)) / DAY / 7)
export const md = k => { const [, m, d] = k.split('-').map(Number); return `${m}.${d}` }
export const span = k => `${md(k)} ~ ${md(addDays(k, 6))}`

export const blank = () => Array.from({ length: 7 }, () => ({ time: '', t: '' }))
export const isBlank = rows => !rows?.some(r => r.t.trim())
const REST = /^(휴방|휴식|휴무|쉼|쉬는 ?날|쉽니다|off|x|-+)$/i
/** 휴방이라고 적으면 빈 줄과 같음 */
export const real = t => (REST.test(t.trim()) ? '' : t.trim())

const AFTER = /오후|저녁|밤|pm/i
const BEFORE = /오전|아침|새벽|am/i
/** "20", "2030", "8시 반", "오후 8시" 를 "20:00" 꼴로. 모르는 말은 그대로 여섯 글자까지 */
export function readClock(text) {
  const t = String(text ?? '').trim()
  if (!t) return ''
  const m = /^(오전|오후|아침|저녁|밤|새벽|낮|am|pm)?\s*(\d{1,2})\s*(?:[:.]\s*(\d{2})|시\s*(?:(\d{1,2})\s*분|(반))?)?\s*(am|pm)?$/i.exec(t) ?? /^()(\d{1,2})(\d{2})$/.exec(t)
  if (!m) return [...t].slice(0, 6).join('')
  let h = +m[2]
  const min = m[5] ? 30 : +(m[3] ?? m[4] ?? 0)
  const word = (m[1] || '') + (m[6] || '')
  if (min > 59 || h > 29) return [...t].slice(0, 6).join('')
  if ((AFTER.test(word) && h < 12) || (/낮/.test(word) && h < 6)) h += 12
  else if ((BEFORE.test(word) || /밤/.test(word)) && h === 12) h = 0
  return `${p2(h)}:${p2(min)}`
}

/** "화 20:00 저스트 채팅", "금요일 오후 7시 노래" 를 { d 요일 (없으면 null), time, t } 로 */
export function readLine(text) {
  let t = String(text ?? '').trim().replace(/^[-*]\s+/, '')
  let d = null
  let m = /^(?:\d{1,2}\s*[./월]\s*\d{1,2}\s*일?\s*)?[([]?([월화수목금토일])(?:요일)?[)\]]?(?=$|[\s:,|\t])\s*[:,|]?\s*/.exec(t)
  if (m) { d = DAYS.indexOf(m[1]); t = t.slice(m[0].length) }
  let time = ''
  m = /^((?:오전|오후|아침|저녁|밤|새벽|낮|am|pm)?\s*\d{1,2}\s*(?::\s*\d{2}|시(?:\s*\d{1,2}\s*분|\s*반)?)\s*(?:am|pm)?)(?=$|[\s,|~\t])\s*[,|~]?\s*/i.exec(t)
  if (m) { time = readClock(m[1]); t = t.slice(m[0].length) }
  t = real(t.replace(/\s+/g, ' '))
  return { d, time: t ? time : '', t: t.slice(0, 60) }
}
/** 여러 줄을 at 요일부터 차례로. 요일이 적힌 줄은 그 자리로 */
export function spread(rows, at, texts, hour) {
  const next = rows.map(r => ({ ...r }))
  let i = at
  for (const x of texts) {
    const r = readLine(x)
    if (r.d != null) i = r.d
    if (i > 6) break
    next[i++] = { time: r.t ? r.time || hour : '', t: r.t }
  }
  return next
}

/** 창 어디에 끌어 놓거나 붙여넣은 그림을 받음. 끌고 있는 동안 true. 가려진 그림도 씀 */
export function useDrop(on) {
  const [over, set] = useState(false)
  const f = useRef()
  f.current = on
  useEffect(() => {
    if (!f.current) return
    const has = e => [...(e.dataTransfer?.types ?? [])].includes('Files')
    const all = {
      dragover: e => { if (has(e)) { e.preventDefault(); set(true) } },
      dragleave: e => { if (!e.relatedTarget) set(false) },
      drop: e => { if (!has(e)) return; e.preventDefault(); set(false); const fs = picFiles(e.dataTransfer); if (fs.length) f.current(fs) },
      // 글 칸에 글을 붙이는 중이면 딸려 온 그림은 넘김
      paste: e => { const fs = picFiles(e.clipboardData); if (!fs.length || (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.clipboardData.getData('text'))) return; e.preventDefault(); f.current(fs) },
    }
    for (const k in all) addEventListener(k, all[k])
    return () => { for (const k in all) removeEventListener(k, all[k]) }
  }, [!!on])
  return over
}
