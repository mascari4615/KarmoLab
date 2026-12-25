// 순서표. 지금 순서가 시간만큼 차오르고, 밀리면 뒤 순서의 시각이 함께 밀림
import { html, Only, Frame, Field, Rows, Panel, Listing, Icon, useStage, useNow, clock, item } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { crop } from '../lib/crop.mjs'
import { byId } from './index.mjs'

const MIN = 60e3
const HINT = ['오프닝', '게임 한 판', '사연 읽기', '마무리']
/** 시각과 헷갈리지 않게 분으로. 마지막 1분만 초까지 */
const remain = ms => (ms <= -MIN ? `${Math.floor(-ms / MIN)}분 지남` : ms <= 0 ? '시간 다 됨' : ms < MIN ? clock(ms) : `${Math.ceil(ms / MIN)}분 남음`)
const mins = x => Math.max(0, Math.min(1440, parseInt(x.m, 10) || 0))
const real = s => s.list.filter(x => x.t.trim())
/** 쓴 순서만. 하나도 안 썼으면 흐리게 보이던 예시 */
const own = s => { const l = real(s); return l.length ? l : HINT.map((t, i) => ({ ...(s.list[i] ?? item('', { m: 20 })), t })) }
/** 순서 하나를 시작한 상태. 예시로 시작했으면 예시가 목록에 들어감 */
const run = (s, id) => ({ ...s, list: real(s).length ? s.list : own(s), phase: 'run', cur: id, from: Date.now() })
/** 목록을 고칠 때. 지금 순서를 빼면 그 자리에 온 순서로 */
function keep(s, list) {
  if (s.phase !== 'run' || list.some(x => x.id === s.cur)) return { list }
  const next = real({ list })[real({ list: s.list.slice(0, s.list.findIndex(x => x.id === s.cur)) }).length]
  return next ? { list, cur: next.id, from: Date.now() } : { list, phase: 'done', cur: null }
}
const hm = ms => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` }
/** 순서마다 시작할 시각. 지금 순서가 정한 시간을 넘기면 넘긴 만큼 뒤로 */
export function plan(list, cur, from, now) {
  let t = from
  return list.map((x, i) => { if (i < cur) return null; const at = t; t += i === cur ? Math.max(mins(x) * MIN, now - from) : mins(x) * MIN; return at })
}

export default {
  id: 'sheet',
  save: ['title', 'list'],
  // list { id, t, m 분 }, cur 지금 순서의 번호, from 그 순서를 시작한 때
  init: () => ({ title: '', list: HINT.map(() => item('', { m: 20 })), cur: null, phase: 'idle', from: 0 }),
  demo: () => { const list = [['오프닝', 10], ['시참 내전', 60], ['사연 읽기', 30], ['신청곡', 40], ['마무리', 10]].map(([t, m]) => item(t, { m })); return { title: '오늘 순서', list, cur: list[1].id, phase: 'run', from: Date.now() - 33 * MIN } },
  demoPress: [4000, 7500],
  // 지금 순서의 이름을 지우고 다시 쓰는 동안에도 줄은 남김
  view: s => ({ title: s.title, list: s.list.filter(x => x.t.trim() || x.id === s.cur).map(x => ({ id: x.id, t: x.t, m: x.m })), cur: s.cur, phase: s.phase, from: s.from }),
  acts: ({ get, set, room }) => ({
    step(d) {
      const s = get()
      const l = own(s)
      const i = s.phase === 'run' ? l.findIndex(x => x.id === s.cur) + d : d > 0 ? 0 : l.length - 1
      if (i < 0) set({ phase: 'idle', cur: null })
      else if (i >= l.length) set({ phase: 'done', cur: null })
      else set(x => run(x, l[i].id))
    },
    to: id => set(s => (own(s).some(x => x.id === id) ? run(s, id) : s)),
    more: (id, d) => set(s => ({ ...s, list: s.list.map(x => (x.id === id ? { ...x, m: Math.max(0, mins(x) + d) } : x)) })),
    put: (id, t) => set({ list: get().list.map(x => (x.id === id ? { ...x, t } : x)) }),
    add: () => set(s => ({ ...s, list: [...s.list, item('', { m: 20 })] })),
    drop: id => set(s => ({ ...s, ...keep(s, s.list.filter(x => x.id !== id)) })),
    lift: id => set(s => { const i = s.list.findIndex(x => x.id === id); if (i < 1) return s; const list = [...s.list]; [list[i - 1], list[i]] = [list[i], list[i - 1]]; return { ...s, list } }),
    open: () => set(s => ({ ...s, list: [...s.list.filter(x => x.t.trim()), ...room.get().cues.filter(id => id !== 'sheet' && byId[id]).map(id => item(byId[id].name, { m: 20 }))] })),
    reset: () => set({ phase: 'idle', cur: null }),
  }),
  key(e, a) { if (e.code === 'ArrowDown' || e.code === 'ArrowRight') a.step(1); if (e.code === 'ArrowUp' || e.code === 'ArrowLeft') a.step(-1) },
  bar(s, a, room) {
    const l = real(s)
    const last = s.phase === 'run' && l.at(-1)?.id === s.cur
    return {
      main: s.phase === 'done' ? { label: '처음으로', on: a.reset } : { label: s.phase === 'idle' ? '시작' : last ? '끝' : '다음 순서', on: () => a.step(1) },
      left: [{ icon: 'back', tip: '이전', on: () => a.step(-1), off: s.phase === 'idle' }],
      right: s.phase === 'run' ? [{ word: '+5분', tip: '지금 순서 늘리기', on: () => a.more(s.cur, 5) }] : [],
      opts: [{ btn: '열어 둔 도구로 채우기', icon: 'list', on: a.open, off: !room.cues?.some(id => id !== 'sheet') }],
    }
  },
  line(v) {
    const i = v.list.findIndex(x => x.id === v.cur)
    const x = v.list[i]
    if (!x) return [{ t: v.title.trim() || '오늘 순서', v: v.phase === 'done' ? '끝' : v.list[0]?.t ?? '' }]
    const ms = Date.now() - v.from
    const all = mins(x) * MIN
    return [{ t: all ? remain(all - ms) : '', v: x.t, p: all ? Math.min(1, ms / all) : 1, on: true }, v.list[i + 1] && { t: '다음', v: v.list[i + 1].t }]
  },

  Stage({ v, act, s }) {
    const S = useStage()
    const now = useNow(v.phase === 'run', 250)
    if (!act && !v.list.length) return html`<${Only} t=${v.title.trim() || '오늘 순서'} />`
    // 시각은 쓴 줄로만 셈. 빈 줄은 방송에 없음
    const at = v.list.findIndex(x => x.id === v.cur)
    const times = plan(v.list, at, v.from, now)
    const when = Object.fromEntries(v.list.map((x, i) => [x.id, times[i]]))
    const last = v.list.at(-1)
    const all = v.list.reduce((n, x) => n + mins(x), 0)
    const [max, lo] = S.mini ? [64, 34] : [112, 48]
    const list = act ? s.list : S.mini ? v.list.slice(Math.max(0, at)) : v.list
    const cur = list.findIndex(x => x.id === v.cur)
    const btn = (tip, on, body) => html`<button type="button" aria-label=${tip} title=${tip} onClick=${on}>${body}</button>`
    const cells = list.map((x, i) => {
      const on = i === cur
      const len = mins(x) * MIN
      const left = len - (now - v.from)
      return { id: x.id, t: x.t, on, hint: HINT[i], dim: !x.t.trim() || v.phase === 'done' || (cur >= 0 && i < cur), done: on && len > 0 && left > 0 ? 1 - left / len : 1,
        // 지금 줄은 남은 시간 하나만
        sub: mins(x) > 0 && !on ? mins(x) + '분' : '', r: on ? (len ? remain(left) : '') : when[x.id] != null && cur >= 0 && i > cur ? hm(when[x.id]) : null,
        bind: act && { value: x.t, on: t => act.put(x.id, t) },
        end: act && html`${btn('5분 줄이기', () => act.more(x.id, -5), '-5')}${btn('5분 늘리기', () => act.more(x.id, 5), '+5')}${i > 0 && btn('위로', () => act.lift(x.id), html`<${Icon} n="up" />`)}${btn('지금 이것', () => act.to(x.id), html`<${Icon} n="play" />`)}${btn('빼기', () => act.drop(x.id), html`<${Icon} n="close" />`)}` }
    })
    const add = act && list.length < 24 && act.add
    const seen = act ? cells : crop(cells, S.ah, lo, { at: cur, most: S.mini ? 5 : undefined })
    // 띠는 처음부터 이름을 덮고, 시간이 다 차기 전에는 오른쪽 값 앞에서 멈춤 (short). 다 차면 줄이 통째로 뒤집힘
    const fs = Math.max(lo, Math.min(max, (S.ah / (seen.length + (add ? 1 : 0))) * .56))
    const wide = t => (width100(t || ' ', 600, -.03) * fs) / 100
    const stop = S.bw + S.pad - Math.max(...seen.map(x => (x.r == null ? 0 : wide(x.r) + fs * .5)), 0)
    const rows = seen.map(x => (x.on ? { ...x, p: x.done < 1 ? Math.min(1, Math.max((S.pad + wide(x.t) + fs * .45) / stop, x.done)) : 9 } : x))
    return html`<${Frame} area cls="t-sheet" title=${html`<${Field} v=${v} act=${act} k=title def="오늘 순서" max=${30} cls="cut" />`} side=${v.phase === 'done' ? '끝' : at >= 0 ? `${hm(times.at(-1) + Math.max(mins(last) * MIN, last.id === v.cur ? now - v.from : 0))}에 끝` : all > 0 && `모두 ${all >= 60 ? Math.floor(all / 60) + '시간 ' : ''}${all % 60 ? (all % 60) + '분' : ''}`}>
      <${Rows} w=${S.bw} h=${S.ah} max=${max} hint="순서" add=${add} rows=${rows} at=${cur} short /><//>`
  },
  side: { icon: 'list', tip: '순서', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="순서" n=${s.list.length} close=${close}><${Listing} list=${s.list} on=${list => act.set(keep(s, list))} hint="순서 | 분" sub=${{ k: 'm', hint: '분' }} make=${(t, more) => item(t, { m: 20, ...more })} pick=${x => act.to(x.id)} cur=${s.cur} tip="지금 이것" /><//>`,
}
