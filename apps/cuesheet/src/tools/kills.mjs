// 킬내기. 점수 규칙을 단추로 만들어 두고 누르기만. 먼저 목표에 닿거나 시간이 끝날 때 앞선 쪽이 이김
import { html, Frame, Field, Edit, Blocks, Win, Remain, Panel, IcBtn, useState, useStage, u, fit, clock, item, px } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'
import { randInt } from '../lib/rand.mjs'
import { norm } from '../lib/tally.mjs'
import { short } from '../lib/crop.mjs'

const HINT = i => `${i + 1}팀`
const name = (s, i) => s.sides[i].t.trim() || HINT(i)
/** "18~23" 은 그 사이에서 뽑음, "-1" 은 뺌. 숫자가 아니면 0 */
export function roll(p) {
  const m = /^([+-]?\d+)\s*(?:~|-|에서)\s*(\d+)$/.exec(norm(p))
  if (m) { const [a, b] = [+m[1], +m[2]].sort((x, y) => x - y); return a + randInt(b - a + 1) }
  return Math.trunc(Number(norm(p).replace(/점$/, ''))) || 0
}
const signed = n => (n > 0 ? '+' : '') + n
/** 이긴 쪽. 아직이면 -1, 비겼으면 -2 */
export function winner(s) {
  const top = Math.max(...s.sides.map(x => x.n))
  if (!(s.goal > 0 && top >= s.goal) && !s.over) return -1
  const at = s.sides.flatMap((x, i) => (x.n === top ? [i] : []))
  return at.length > 1 ? -2 : at[0]
}
const side = (t = '') => item(t, { n: 0 })

export default {
  id: 'kills',
  save: ['title', 'sides', 'rules', 'goal', 'secs'],
  // rules { id, t 이름, p 점수 글 } / log 누른 차례 { id, side, t, n } / mul 배수 / go 이긴 뒤에도 계속
  init: () => ({ title: '', sides: [side(), side()], rules: [item('킬', { p: '1' }), item('사망', { p: '-1' }), item('치킨', { p: '5' })], goal: 40, mul: 1, secs: 0, endsAt: 0, log: [], over: false, go: false }),
  demo: () => ({ title: '킬내기, 지는 쪽이 저녁', sides: [{ id: 'a', t: '새벽고래', n: 31 }, { id: 'b', t: '구름감자', n: 27 }], rules: [item('킬', { p: '1' }), item('사망', { p: '-1' }), item('치킨', { p: '5' })], goal: 40, mul: 1, secs: 0, endsAt: 0, log: [{ id: 2, side: 0, t: '킬', n: 1 }, { id: 1, side: 1, t: '치킨', n: 5 }], over: false, go: false }),
  demoPress: [900, 1900, 2700, 3700, 4500],
  demoMs: 6500,
  view: s => ({ title: s.title, sides: s.sides, goal: s.goal, mul: s.mul, secs: s.go ? 0 : s.secs, endsAt: s.endsAt, last: s.sides.map((_, i) => s.log.find(x => x.side === i) ?? null), win: s.go ? -1 : winner(s) }),
  tick: (s, now, room, act) => (s.endsAt && now >= s.endsAt ? (act.sfx.end(), { ...s, endsAt: 0, over: true }) : s),

  acts: ({ get, set, sfx }) => ({
    hit(i, rule) {
      const s = get()
      const r = roll(rule.p)
      const n = Math.round(r * (r > 0 ? s.mul : 1))
      if (!n || !s.sides[i]) return
      set({ sides: s.sides.map((x, k) => (k === i ? { ...x, n: x.n + n } : x)), log: [{ id: (s.log[0]?.id ?? 0) + 1, side: i, t: rule.t, n }, ...s.log].slice(0, 400) })
      const w = winner(get())
      w !== -1 && !s.go ? sfx.hit() : n > 0 ? sfx.pop() : sfx.count()
    },
    /** 잘못 누른 줄 하나만 지우기 */
    cut: id => set(s => { const x = s.log.find(l => l.id === id); return x ? { ...s, log: s.log.filter(l => l.id !== id), sides: s.sides.map((y, i) => (i === x.side ? { ...y, n: y.n - x.n } : y)) } : s }),
    name: (i, t) => set({ sides: get().sides.map((x, k) => (k === i ? { ...x, t } : x)) }),
    rules: rules => set({ rules }),
    count: n => set(s => ({ ...s, sides: Array.from({ length: n }, (_, i) => s.sides[i] ?? side()), log: s.log.filter(x => x.side < n) })),
    start: () => set(s => ({ ...s, endsAt: Date.now() + s.secs * 1000, over: false, go: false })),
    stop: () => { set(s => ({ ...s, endsAt: 0, over: true, go: false })); sfx.hit() },
    reset: () => set(s => ({ ...s, sides: s.sides.map(x => ({ ...x, n: 0 })), log: [], endsAt: 0, over: false, go: false })),
    copy() { const s = get(); return copyText([s.title.trim() || '킬내기', ...s.sides.map((x, i) => `${name(s, i)} ${x.n}점 (${s.rules.map(r => [r.t, s.log.filter(l => l.side === i && l.t === r.t).length]).filter(r => r[1]).map(r => r.join(' ')).join(', ') || '없음'})`)].join('\n')) },
  }),
  bar(s, a) {
    const w = s.go ? -1 : winner(s)
    const first = s.rules.find(r => roll(r.p))
    const opts = [
      { label: '사람이나 팀', v: s.sides.length, step: { min: 2, max: 4 }, on: a.count },
      { label: '목표 점수', v: s.goal, step: { min: 0, max: 9999, by: s.goal >= 100 ? 10 : 5 }, on: goal => a.set({ goal }) },
      { label: '제한 시간', v: s.secs / 60, seg: [[0, '없음'], [30, '30분'], [60, '1시간'], [120, '2시간'], [180, '3시간']], on: m => a.set(s.endsAt ? { secs: m * 60, endsAt: m && Date.now() + m * 60e3 } : { secs: m * 60 }) },
      { label: '배수', v: s.mul, seg: [[1, '그대로'], [1.5, '1.5배'], [2, '두 배']], on: mul => a.set({ mul }) },
    ]
    const left = [{ icon: 'reset', tip: '처음으로', on: a.reset, off: !s.log.length && !s.endsAt }]
    const right = [{ icon: 'copy', tip: '기록 복사', on: a.copy, off: !s.log.length }]
    if (w !== -1) return { left, main: { label: '이어서 하기', on: () => a.set({ go: true }) }, right, opts }
    return {
      left: [...left, s.secs > 0 && !s.endsAt && !s.go && { icon: 'timer', tip: '카운트다운 시작', on: a.start }, { icon: 'flag', tip: '그만', on: a.stop, off: !s.log.length && !s.endsAt }],
      main: s.sides.map((_, i) => ({ label: `${short(name(s, i), s.sides.length > 3 ? 6 : 12)} ${first?.t ?? ''}`, on: () => a.hit(i, first), off: !first })),
      right,
      opts,
    }
  },
  key(e, a, s) { const i = 'Digit1 Digit2 Digit3 Digit4'.split(' ').indexOf(e.code); const r = s.rules[e.shiftKey ? 1 : 0]; if (i >= 0 && i < s.sides.length && r) a.hit(i, r) },
  line: v => v.sides.map((x, i) => ({ t: x.t || HINT(i), v: x.n, p: v.goal ? Math.max(0, x.n) / v.goal : 0, on: v.win === i || (v.win === -1 && x.n > 0 && v.sides.every((y, k) => k === i || y.n < x.n)) })),

  side: { icon: 'list', tip: '점수 단추' },
  Side: ({ s, act, close }) => html`<${Keys} s=${s} act=${act} close=${close} />`,
  Stage({ v, act }) {
    const S = useStage()
    const title = html`<${Field} v=${v} act=${act} k=title def="킬내기" max=${30} cls="cut" />`
    if (v.win === -2) return html`<${Win} title=${title} t="무승부" sub=${`${v.sides[0].n}점`} />`
    if (v.win >= 0) return html`<${Win} title=${title} t=${v.sides[v.win].t || HINT(v.win)} sub=${v.sides.length === 2 ? `${v.sides[v.win].n} : ${v.sides[1 - v.win].n}` : `${v.sides[v.win].n}점`} />`
    const top = Math.max(...v.sides.map(x => x.n))
    const lead = v.sides.filter(x => x.n === top).length === 1 && top > 0
    const n = v.sides.length
    const cw = S.w / (S.tall ? 1 : n) - S.pad * 2 - 8
    // 셋이 넘으면 칸이 좁아 방금 얻은 점수를 뺌. 누른 차례는 옆 판에 있음
    const last = S.tall || n < 3
    // 이름은 모두 같은 크기라 그 아래 수도 한 줄에 섬
    const name = Math.min(...v.sides.map((x, i) => fit(x.t || HINT(i), cw * (last ? .62 : 1), S.mini ? 52 : 84, S.mini ? 34 : 48)))
    const side = v.endsAt ? html`<${Remain} at=${v.endsAt} />` : [v.goal > 0 && `목표 ${v.goal}`, v.mul > 1 && `${v.mul}배`, v.secs > 0 && clock(v.secs * 1000)].filter(Boolean).join(', ')
    return html`<${Frame} title=${title} side=${side || null}>
      <${Blocks} cols=${S.tall ? 1 : n} list=${v.sides.map((x, i) => ({
        id: x.id, v: x.n, p: v.goal ? Math.max(0, x.n) / v.goal : 0, on: lead && x.n === top,
        t: html`<${Edit} value=${x.t} on=${act && (t => act.name(i, t))} def=${HINT(i)} max=${12} cls="cut" style=${`font-size:${u(name)}`} />`,
        note: last && v.last[i] && html`<span style=${`font-size:min(1em,${u(Math.max(S.mini ? 34 : 48, name * .8))})`}>${v.last[i].t} ${signed(v.last[i].n)}</span>`,
        label: `${x.t || HINT(i)} 점수`,
      }))} /><//>`
  },
  css: px(`
.kl { min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); }
.kl .g { padding: 0 12px 20px 24px; font-size: 17px; font-weight: 600; }
.kl .g > div { display: grid; grid-template-columns: minmax(60px, 1fr) 46px repeat(var(--n), minmax(38px, 64px)) 32px; align-items: center; gap: 4px; min-height: 56px; }
.kl .g > .hd { min-height: 32px; color: var(--fg2); font-size: 14px; text-align: center; }
.kl .g input { min-width: 0; width: 100%; height: 44px; }
.kl .g input + input { color: var(--fg2); }
.kl .g button.p { height: 52px; background: var(--fill); }
.kl .g button.p:hover { background: var(--fg); color: var(--bg); }
.kl .g .ic { min-width: 32px; padding: 0 6px; opacity: 0; }
.kl .g > div:hover .ic, .kl .g .ic:focus-visible { opacity: 1; }
`),
}

/** 규칙마다 한 줄, 팀마다 누를 단추 하나. 아래는 누른 차례 */
function Keys({ s, act, close }) {
  const [t, set] = useState('')
  const put = (r, p) => act.rules(s.rules.map(x => (x.id === r.id ? { ...x, ...p } : x)))
  const add = () => { const m = /^(.+?)\s+([+-]?\d+(?:~\d+)?)$/.exec(t.trim()); if (t.trim()) act.rules([...s.rules, item(m ? m[1] : t.trim(), { p: m ? m[2] : '1' })]); set('') }
  return html`<${Panel} title="점수 단추" close=${close}>
    <div class="kl"><div class="g" style=${`--n:${s.sides.length}`}>
      <div class="hd"><span /><span>점수</span>${s.sides.map((_, i) => html`<span key=${i} class="cut">${name(s, i)}</span>`)}</div>
      ${s.rules.map(r => html`<div key=${r.id}><input value=${r.t} aria-label="규칙 이름" maxlength="10" onInput=${e => put(r, { t: e.target.value })} /><input value=${r.p} aria-label=${r.t + ' 점수'} maxlength="9" onInput=${e => put(r, { p: e.target.value })} />
        ${s.sides.map((_, i) => html`<button type="button" class="p" key=${i} aria-label=${`${name(s, i)} ${r.t}`} onClick=${() => act.hit(i, r)}>${/~/.test(r.p) ? '?' : signed(roll(r.p))}</button>`)}<${IcBtn} n="close" aria-label=${r.t + ' 빼기'} on=${() => act.rules(s.rules.filter(x => x.id !== r.id))} /></div>`)}
    </div>
    <ul class="lst"><li><input value=${t} placeholder="보너스 3" aria-label="규칙 더하기" onInput=${e => set(e.target.value)} onKeyDown=${e => e.key === 'Enter' && !e.isComposing && add()} /></li>
      ${s.log.slice(0, 60).map(x => html`<li key=${x.id}><div>${name(s, x.side)} ${x.t} ${signed(x.n)}</div><${IcBtn} n="close" aria-label="이 줄 지우기" on=${() => act.cut(x.id)} /></li>`)}</ul></div><//>`
}
