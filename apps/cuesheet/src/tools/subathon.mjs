// 노방종. 후원과 구독이 들어올 때마다 남은 시간이 늘고, 정한 금액이면 줄어듦
import { html, Frame, Field, Huge, useNow, clock } from '../kit/ui.mjs'

const H = 3600e3
const add = (s, ms, t, now) => {
  if (!ms || (s.phase !== 'run' && s.phase !== 'pause')) return s
  const left = s.phase === 'run' ? s.endsAt - now : s.left
  // 최대 시간은 시작한 때부터 끝날 때까지. 이미 지난 시간도 셈
  const room = s.cap ? Math.max(0, s.cap * H - s.ran - (s.phase === 'run' ? now - s.from : 0) - left) : Infinity
  const got = Math.max(-left + 1000, Math.min(ms, room))
  if (!got) return s
  return { ...s, ...(s.phase === 'run' ? { endsAt: s.endsAt + got } : { left: s.left + got }), more: s.more + got, log: [{ id: s.no, t, ms: got, at: now }, ...s.log].slice(0, 60), no: s.no + 1 }
}
export const won = (s, pay) => Math.floor(pay / s.won) * s.per * 1000

export default {
  id: 'subathon',
  save: ['title', 'secs', 'won', 'per', 'sub', 'cap', 'cut'],
  // won 원마다 per 초, 구독 하나에 sub 초. 후원이 딱 cut 원이면 per 초 빼기 (0 은 안 씀). ran 지금까지 한 시간, from 이어서 시작한 때, more 더해진 시간
  init: () => ({ title: '', secs: 10800, won: 1000, per: 60, sub: 300, cap: 0, cut: 0, phase: 'idle', endsAt: 0, left: 0, from: 0, ran: 0, more: 0, log: [], no: 1 }),
  demo: () => { const now = Date.now(); return { title: '노방종', secs: 10800, won: 1000, per: 60, sub: 300, cap: 0, phase: 'run', endsAt: now + 17048e3, left: 0, from: now - 9e6, ran: 0, more: 14e6, log: [{ id: 1, t: '새벽고래', ms: 3e5, at: now }], no: 2 } },
  view: s => ({ ...s, log: s.log.slice(0, 1) }),
  open: s => s.phase === 'run',
  chat(s, m) { return m.sub ? add(s, s.sub * 1000, m.name, m.at) : m.pay ? add(s, s.cut && m.pay === s.cut ? -s.per * 1000 : won(s, m.pay), m.name, m.at) : s },
  say: (s, rnd) => (rnd() < .3 ? (rnd() < .4 ? { sub: 1 } : { pay: [1000, 2000, 5000, 10000][Math.floor(rnd() * 4)] }) : null),
  rate: 1.5,
  tick: (s, now) => (s.phase === 'run' && now >= s.endsAt ? { ...s, phase: 'done', left: 0, ran: s.ran + s.endsAt - s.from } : s),
  acts: ({ get, set }) => ({
    start() { const s = get(); const now = Date.now(); const left = s.phase === 'pause' ? s.left : s.secs * 1000; if (left > 0) set({ phase: 'run', endsAt: now + left, from: now, ...(s.phase === 'pause' ? {} : { ran: 0, more: 0, log: [] }) }) },
    pause() { const s = get(); const now = Date.now(); set({ phase: 'pause', left: s.endsAt - now, ran: s.ran + now - s.from }) },
    reset: () => set({ phase: 'idle', left: 0, ran: 0, more: 0, log: [] }),
    add: min => set(s => add(s, min * 60e3, '', Date.now())),
    plus: (sec, who = '') => set(s => add(s, sec * 1000, who, Date.now())),
  }),
  bar: (s, a) => ({
    main: s.phase === 'run' ? { label: '멈춤', on: a.pause } : { label: s.phase === 'pause' ? '이어서' : s.phase === 'done' ? '다시' : '시작', on: a.start, off: !s.secs },
    left: s.phase === 'idle' ? [] : [{ icon: 'reset', tip: '처음으로', on: a.reset }],
    right: s.phase === 'run' || s.phase === 'pause' ? [{ word: '-1분', tip: '빼기', on: () => a.add(-1) }, { word: '+1분', tip: '더하기', on: () => a.add(1) }, { word: '+10분', tip: '더하기', on: () => a.add(10) }] : [],
    opts: [
      { label: '후원 (원)', v: s.won, step: { min: 100, max: 1e6, by: 1000 }, on: n => a.set({ won: n }) },
      { label: '그때마다 (초)', v: s.per, step: { min: 0, max: 36000, by: 10 }, on: per => a.set({ per }) },
      { label: '구독마다 (초)', v: s.sub, step: { min: 0, max: 36000, by: 30 }, on: sub => a.set({ sub }) },
      { label: '줄이는 금액 (원, 0은 없음)', v: s.cut, step: { min: 0, max: 1e6, by: 100 }, on: cut => a.set({ cut }) },
      { label: '최대 (시간, 0은 없음)', v: s.cap, step: { min: 0, max: 720 }, on: cap => a.set({ cap }) },
    ],
  }),
  line(v) { const now = Date.now(); const last = v.log[0]; const fresh = last && now - last.at < 6e3; return [{ t: fresh ? `${last.ms < 0 ? '-' : '+'}${clock(Math.abs(last.ms))} ${last.t}` : v.title.trim() || '노방종', v: clock(v.phase === 'run' ? Math.max(0, v.endsAt - now) : v.phase === 'idle' ? v.secs * 1000 : v.left), on: fresh }] },
  Stage({ v, act }) {
    const now = useNow(v.phase === 'run', 100)
    const left = v.phase === 'run' ? Math.max(0, v.endsAt - now) : v.phase === 'idle' ? v.secs * 1000 : v.left
    const ran = v.ran + (v.phase === 'run' ? now - v.from : 0)
    const last = v.log[0]
    // 방금 늘어난 시간은 6초 동안 크게, 그 뒤로는 바닥 줄에
    const fresh = last && now - last.at < 6e3
    const plus = last && html`${last.ms < 0 ? '-' : '+'}${clock(Math.abs(last.ms))} ${last.t}`
    return html`<${Frame} flip=${v.phase === 'done'} title=${html`<${Field} v=${v} act=${act} k=title hint="노방종" max=${30} cls="cut" />`}
      side=${fresh && html`<span key=${last.id} class="hit pin">${plus}</span>`} left=${!fresh && plus} right=${v.phase !== 'idle' && html`지금까지 ${clock(ran, { up: true })}`}>
      <${Huge} t=${clock(left)} cls=${v.phase === 'done' ? 'pin' : v.phase === 'pause' ? 'd2' : ''} secs=${v.secs} on=${v.phase === 'idle' && act && (secs => act.set({ secs: Math.min(secs, 359999) }))} tall=${1.06} />
    <//>`
  },
}
