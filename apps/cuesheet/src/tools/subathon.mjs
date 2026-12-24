// 노방종. 후원과 구독이 들어올 때마다 남은 시간이 늘고, 정한 금액이면 줄어듦
import { html, Frame, Field, useStage, useNow, clock, px } from '../kit/ui.mjs'
import { BigTime, bigCss } from '../kit/big-time.mjs'
import { spell } from '../lib/time.mjs'
import { LATE } from '../lib/late.mjs'

const H = 3600e3
const NAME = '노방종'
const SET = ['title', 'secs', 'won', 'per', 'sub', 'cap', 'cut']
/** 시간 더하기와 빼기. hand 는 버튼으로 한 것. 최대 시간에 안 걸리고, 끝난 뒤에도 그만큼 이어서 돎 */
const add = (s, ms, t, now, hand) => {
  if (!ms || s.phase === 'idle' || (s.phase === 'done' && !(hand && ms > 0))) return s
  const run = s.phase === 'run'
  // 0 이 된 뒤 LATE 안에 온 것은 0 에서부터
  const left = run ? Math.max(0, s.endsAt - now) : s.phase === 'pause' ? s.left : 0
  // 최대 시간은 시작한 때부터 끝날 때까지. 이미 지난 시간도 셈
  const room = s.cap && !hand ? Math.max(0, s.cap * H - s.ran - (run ? now - s.from : 0) - left) : Infinity
  const got = Math.max(Math.min(0, 1000 - left), Math.min(ms, room))
  if (!got) return s
  const time = s.phase === 'pause' ? { left: left + got } : { phase: 'run', left: 0, endsAt: (run ? Math.max(now, s.endsAt) : now) + got, ...(run ? {} : { from: now }) }
  return { ...s, ...time, more: s.more + got, ...(hand ? { did: s.did + 1 } : { fed: s.fed + got }), log: [{ id: s.no, t, ms: got, at: now, hand }, ...s.log].slice(0, 60), no: s.no + 1 }
}
export const won = (s, pay) => Math.floor(pay / s.won) * s.per * 1000
const comma = n => n.toLocaleString('ko-KR')
/** 무엇을 하면 늘어나는지. "1,000원 1분, 구독 5분" */
export const rule = s => [s.per > 0 && `${comma(s.won)}원 ${spell(s.per * 1000)}`, s.sub > 0 && `구독 ${spell(s.sub * 1000)}`].filter(Boolean).join(', ')
const leftOf = (v, now) => (v.phase === 'run' ? Math.max(0, v.endsAt - now) : v.phase === 'idle' ? v.secs * 1000 : v.left)
const plus = x => `${x.ms < 0 ? '-' : '+'}${clock(Math.abs(x.ms))}${x.t && ' ' + x.t}`
const FRESH = 6e3

export default {
  id: 'subathon',
  save: SET,
  // won 원마다 per 초, 구독 하나에 sub 초. 후원이 딱 cut 원이면 per 초 빼기 (0 은 안 씀). ran 지금까지 한 시간, from 이어서 시작한 때, more 더해진 시간
  // fed 시청자가 더한 시간의 합, did 버튼을 누른 수. 둘 다 처음으로 돌려도 안 줄어듦 (되돌리기가 견줌)
  init: () => ({ title: '', secs: 10800, won: 1000, per: 60, sub: 300, cap: 0, cut: 0, phase: 'idle', endsAt: 0, left: 0, from: 0, ran: 0, more: 0, fed: 0, did: 0, log: [], no: 1 }),
  demo: () => { const now = Date.now(); return { title: '', secs: 10800, won: 1000, per: 60, sub: 300, cap: 0, phase: 'run', endsAt: now + 17048e3, left: 0, from: now - 9e6, ran: 0, more: 14e6, fed: 14e6, did: 1, log: [{ id: 1, t: '새벽고래', ms: 3e5, at: now }], no: 2 } },
  view: s => ({ ...s, log: s.log.slice(0, 1) }),
  open: s => s.phase === 'run',
  chat(s, m) { return m.sub ? add(s, s.sub * 1000, m.name, m.at) : m.pay ? add(s, s.cut && m.pay === s.cut ? -s.per * 1000 : won(s, m.pay), m.name, m.at) : s },
  say: (s, rnd) => (rnd() < .3 ? (rnd() < .4 ? { sub: 1 } : { pay: [1000, 2000, 5000, 10000][Math.floor(rnd() * 4)] }) : null),
  rate: 1.5,
  // 시청자는 아직 시간이 남은 화면을 보고 있으므로 0 이 된 뒤에도 LATE 만큼 더 기다림
  tick: (s, now) => (s.phase === 'run' && now >= s.endsAt + LATE ? { ...s, phase: 'done', left: 0, ran: s.ran + s.endsAt - s.from } : s),
  /** 버튼으로 한 몫만 되돌리고 그 뒤에 시청자가 더한 시간은 남김 */
  undo(was, cur) {
    // 제목과 설정만 고친 것이면 시간은 그대로
    if (was.did === cur.did) return { ...cur, ...Object.fromEntries(SET.map(k => [k, was[k]])) }
    const got = cur.fed - was.fed
    const back = { ...was, fed: cur.fed, no: cur.no, more: was.more + got, log: [...cur.log.filter(x => !x.hand && x.id >= was.no), ...was.log].slice(0, 60) }
    if (!got) return back
    if (was.phase === 'run') return { ...back, endsAt: back.endsAt + got }
    if (was.phase === 'pause') return { ...back, left: back.left + got }
    // 시작을 되돌린 것인데 그새 후원이 왔으면 그 시간을 안은 채 멈춤
    if (was.phase === 'idle') return { ...back, phase: 'pause', left: Math.max(1000, was.secs * 1000 + got), more: got, ran: 0 }
    return { ...back, phase: 'run', endsAt: Date.now() + Math.max(1000, got), from: Date.now() }
  },
  acts: ({ get, set }) => ({
    start() {
      const s = get()
      const now = Date.now()
      const go = { phase: 'run', from: now, left: 0, did: s.did + 1 }
      if (s.phase === 'pause') set({ ...go, endsAt: now + s.left })
      else if (s.secs) set({ ...go, endsAt: now + s.secs * 1000, ran: 0, more: 0, log: [] })
    },
    pause() { const s = get(); const now = Date.now(); set({ phase: 'pause', left: Math.max(1000, s.endsAt - now), ran: s.ran + now - s.from, did: s.did + 1 }) },
    reset: () => set(s => ({ ...s, phase: 'idle', left: 0, ran: 0, more: 0, log: [], did: s.did + 1 })),
    add: min => set(s => add(s, min * 60e3, '', Date.now(), true)),
    plus: (sec, who = '') => set(s => add(s, sec * 1000, who, Date.now(), true)),
  }),
  bar: (s, a) => ({
    main: s.phase === 'run' ? { label: '멈춤', on: a.pause } : { label: s.phase === 'pause' ? '이어서' : s.phase === 'done' ? '새로 시작' : '시작', on: a.start, off: !s.secs },
    left: s.phase === 'idle' ? [] : [{ icon: 'reset', tip: '처음으로', on: a.reset }],
    right: s.phase === 'idle' ? [] : [{ word: '-1분', tip: '빼기', on: () => a.add(-1), off: s.phase === 'done' }, { word: '+1분', tip: '더하기', on: () => a.add(1) }, { word: '+10분', tip: '더하기', on: () => a.add(10) }],
    opts: [
      { label: '늘어나는 후원 금액', v: s.won, step: { min: 100, max: 1e6, by: 1000, unit: '원' }, on: n => a.set({ won: n }) },
      { label: '그 금액마다', v: s.per, step: { min: 0, max: 36000, by: 10, unit: '초' }, on: per => a.set({ per }) },
      { label: '구독 하나에', v: s.sub, step: { min: 0, max: 36000, by: 30, unit: '초' }, on: sub => a.set({ sub }) },
      { label: '줄어드는 후원 금액', v: s.cut, step: { min: 0, max: 1e6, by: 100, unit: '원', none: '없음' }, on: cut => a.set({ cut }) },
      { label: '최대 방송 시간', v: s.cap, step: { min: 0, max: 720, unit: '시간', none: '없음' }, on: cap => a.set({ cap }) },
    ],
  }),
  line(v) { const now = Date.now(); const last = v.log[0]; const fresh = last && now - last.at < FRESH; return [{ t: fresh ? plus(last) : v.title.trim() || NAME, v: clock(leftOf(v, now)), on: fresh || v.phase === 'done' }, v.phase === 'run' && !fresh && { t: rule(v) }] },
  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.phase === 'run', 100)
    const ran = v.ran + (v.phase === 'run' ? Math.min(now, v.endsAt) - v.from : 0)
    const last = v.log[0]
    // 방금 늘어난 시간은 6초 동안 크게, 그 뒤로는 바닥 줄에
    const fresh = last && /^(run|pause)$/.test(v.phase) && now - last.at < FRESH
    // 세로 화면은 바닥 줄이 좁아 그동안 지금까지를 비켜 둠
    const room = !(S.tall && fresh)
    return html`<${Frame} cls="t-sub" flip=${v.phase === 'done'} title=${html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${30} cls="cut" />`}
      say=${rule(v)} side=${v.phase === 'pause' ? html`<span class="d2">멈춤</span>` : v.phase === 'idle' && html`<span class="d2">${rule(v)}</span>`}
      left=${!fresh && last && html`<div class="cut">${plus(last)}</div>`} right=${v.phase !== 'idle' && room && html`지금까지 ${clock(ran, { up: true })}`}>
      <${BigTime} t=${clock(leftOf(v, now))} cls=${v.phase === 'done' ? 'pin' : v.phase === 'pause' ? 'd2' : ''} secs=${v.secs} on=${v.phase === 'idle' && act && (secs => act.set({ secs: Math.min(secs, 359999) }))} tall=${S.mini ? .8 : 1} />
      ${fresh && html`<div key=${last.id} class="got"><span class="hit pin cut">${plus(last)}</span></div>`}
    <//>`
  },
  css: bigCss + px(`
.t-sub .got { position: absolute; left: 0; bottom: -64u; max-width: 66%; display: flex; font-size: 64u; line-height: 1.2; }
.t-sub .got .hit { padding-block: 0; margin-block: 0; margin-left: .16em; }
.tall .t-sub .got { max-width: 100%; }
.mini .t-sub .got { bottom: -14u; font-size: 48u; max-width: 100%; }
`),
}
