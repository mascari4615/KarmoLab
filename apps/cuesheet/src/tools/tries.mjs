// 도전 횟수. 판마다 버틴 시간이 막대로 쌓임
import { html, Frame, Field, Win, Tall, useStage, useNow, clock } from '../kit/ui.mjs'
import { spell } from '../lib/time.mjs'

const cur = (v, now) => v.cur + (v.phase === 'run' ? now - v.at : 0)
const total = (v, now) => v.ran + (v.phase === 'run' ? now - v.from : 0)
const comma = n => n.toLocaleString('ko-KR')
const NAME = '도전'

export default {
  id: 'tries',
  save: ['title', 'best'],
  // cur 이번 판, ran 모두 (멈추기 전까지). at 이번 판, from 모두가 다시 흐르기 시작한 때. log 지난 판마다 버틴 시간
  init: () => ({ title: '', best: '', n: 1, phase: 'idle', cur: 0, ran: 0, at: 0, from: 0, log: [] }),
  demo: () => { const now = Date.now(); return { title: '마지막 보스', best: '2페이즈', n: 37, phase: 'run', cur: 84e3, ran: 11528e3, at: now, from: now, log: [12, 20, 9, 31, 44, 25, 60, 38, 71, 52, 28, 90, 64, 33, 101, 77, 58, 84, 120, 45, 66, 131, 92, 70, 108, 55, 142, 88, 119, 73, 156, 97, 134, 61, 171, 126].map(x => x * 1000) } },
  demoPress: [3000, 5500],
  view: s => ({ ...s, log: s.log.slice(-60) }),
  acts: ({ get, set, sfx }) => {
    const stop = s => { const now = Date.now(); return { cur: cur(s, now), ran: total(s, now) } }
    return {
      start: () => set(s => ({ ...s, phase: 'run', at: Date.now(), from: Date.now() })),
      pause: () => set(s => ({ ...s, ...stop(s), phase: 'pause' })),
      next() {
        // 방금 넘긴 것을 두 번 누른 것은 한 번으로
        if (cur(get(), Date.now()) < 400) return
        set(s => { const x = stop(s); return { ...s, n: s.n + 1, log: [...s.log, x.cur].slice(-500), cur: 0, ran: x.ran, phase: 'run', at: Date.now(), from: Date.now() } })
        sfx.pop()
      },
      win() { set(s => { const x = stop(s); return { ...s, ran: x.ran, cur: x.cur, log: [...s.log, x.cur], phase: 'done' } }); sfx.hit() },
      reset: () => set({ n: 1, phase: 'idle', cur: 0, ran: 0, log: [] }),
    }
  },
  bar(s, a) {
    const win = { label: '성공', on: a.win }
    return {
      main: s.phase === 'idle' ? { label: '시작', on: a.start } : s.phase === 'done' ? { label: '새 도전', on: a.reset } : [s.phase === 'pause' ? { label: '이어서', on: a.start } : { label: '다음 도전', on: a.next }, win],
      left: [s.phase === 'run' && { icon: 'pause', tip: '멈춤', on: a.pause }, s.phase !== 'idle' && s.phase !== 'done' && { icon: 'reset', tip: '처음으로', on: a.reset }],
      opts: [{ label: '몇 번째', v: s.n, step: { min: 1, max: 9999 }, on: n => a.set({ n }) }],
    }
  },
  line(v) { const now = Date.now(); return [{ t: v.title.trim() || NAME, v: v.phase === 'done' ? `${comma(v.n)}번 만에` : comma(v.n) + '번째', on: v.phase === 'done' }, v.phase !== 'idle' && { t: '총', v: clock(total(v, now), { up: true }) }] },

  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.phase === 'run', 200)
    const title = html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${30} cls="cut" />`
    if (v.phase === 'done') return html`<${Win} title=${title} t=${`${comma(v.n)}번 만에`} sub=${spell(v.ran)} />`
    const live = cur(v, now)
    const on = v.phase !== 'idle'
    const log = on ? [...v.log.map((ms, i) => ({ id: v.n - v.log.length + i, ms })), { id: v.n, ms: live, on: true }] : []
    const top = Math.max(30e3, ...log.slice(-50).map(x => x.ms))
    return html`<${Frame} title=${title} side=${(v.best || act) && html`<span class="d2">${v.best && '최고 '}<${Field} v=${v} act=${act} k=best hint=${on ? '기록' : '최고 기록'} max=${12} /></span>`}>
      <${Tall} t=${comma(v.n)} unit="번째" room=${v.n < 1000 ? 1 : S.mini ? .56 : .75} list=${log.map(x => ({ id: x.id, on: x.on, p: x.ms / top }))} side=${[on && !S.mini && [clock(live, { up: true }), '지금'], on && [clock(total(v, now), { up: true }), '총', true]]} />
    <//>`
  },
}
