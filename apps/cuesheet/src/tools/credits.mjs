// 엔딩 크레딧. 오늘 채팅한 사람은 자동으로 모이고, 이름이 아래에서 위로 흐름
import { html, Frame, Field, Big, Panel, Icon, useStage, useMemo, useNow, item, fit, u, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'

const MOST = 3000
const TITLE = '오늘 함께한 사람들'
/** 절마다 이름들. 직접 쓴 것 -> 매니저 -> 후원 -> 구독 -> 참가한 사람 -> 채팅. 앞에 나온 사람은 뒤에서 뺌 */
export function parts(s, people = []) {
  const had = new Set()
  const out = []
  const add = (id, t, list) => { const names = list.filter(x => x && !had.has(x) && had.add(x)); if (names.length) out.push({ id, t, names }) }
  for (const x of s.list) add(x.id, x.t, String(x.names).split(/[\n,]+/).map(n => n.trim()))
  const by = f => Object.values(s.seen).filter(f).map(x => x.t)
  if (s.mod) add('mod', '매니저', by(x => x.mod))
  if (s.pay) add('pay', '후원', Object.values(s.seen).filter(x => x.pay).sort((a, b) => b.pay - a.pay).map(x => x.t))
  if (s.sub) add('sub', '구독', by(x => x.sub))
  if (s.join) add('join', '참가', people.map(p => p.t))
  if (s.chat) add('chat', '채팅', by(() => true))
  return out
}
/** 줄 자리. 글자 크기를 1 로 친 높이. 절 이름은 넓은 화면에서 첫 줄 왼쪽, 좁은 화면 (own) 에서 윗줄. span 이름이 차지할 단 수 (아주 긴 이름은 옆 단까지) */
export function lay(list, cols, own, span = () => 1) {
  const rows = []
  let y = 0
  for (const p of list) {
    const t = p.t.trim() || '고마운 사람'
    if (own) { rows.push({ y, t, names: [] }); y += 1.15 }
    let row = null
    let c = cols
    p.names.forEach((name, i) => {
      const n = Math.min(cols, span(name))
      if (c + n > cols) { row = { y, t: own || i ? '' : t, names: [] }; rows.push(row); y += 1.5; c = 0 }
      row.names.push({ t: name, c, n })
      c += n
    })
    y += 1.1
  }
  return { rows, h: Math.max(0, y - 1.1) }
}
/** 다 흐르는 데 걸리는 시간. 이름이 많으면 길게. 한 줄에 셋, 한 줄이 지나가는 시간은 속도대로 */
const long = (list, speed) => Math.max(12e3, (list.reduce((n, p) => n + 1 + Math.ceil(p.names.length / 3), 0) + 9) * [1200, 850, 550][speed])
/** 멈춘 화면에 들어가는 줄만. 넘치면 마지막 줄이 남은 사람 수 */
export function cut(rows, most, n) {
  const l = rows.filter(r => r.y + 1.5 <= most)
  const rest = () => n - l.reduce((k, r) => k + r.names.length, 0)
  if (!rest()) return l
  l.pop()
  while (l.length && !l.at(-1).names.length) l.pop()
  return [...l, { y: l.length ? l.at(-1).y + 1.5 : 0, t: '', names: [], more: rest() }]
}
const count = list => list.reduce((n, p) => n + p.names.length, 0)

export default {
  id: 'credits',
  save: ['title', 'bye', 'list', 'speed', 'chat', 'pay', 'sub', 'join', 'mod'],
  // seen 오늘 온 사람 { id: { t, pay, sub, mod } }, list 직접 쓴 절 { id, t, names }, show 흐르는 동안의 이름들 (그사이 온 사람은 안 끼어듦), from 흐르기 시작한 때, ms 다 흐르는 데 걸리는 시간, gone 멈출 때까지 흐른 만큼
  init: () => ({ title: '', bye: '', list: [], seen: {}, speed: 1, chat: true, pay: true, sub: true, join: true, mod: true, show: null, phase: 'idle', from: 0, ms: 0, gone: 0 }),
  demo() {
    const s = { title: '', bye: '', list: [item('편집', { names: '반숙호두\n우주토끼' })], seen: Object.fromEntries(['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄', '졸린너구리', '민트수달', '바삭한식빵', '하얀여우', '숨은해달', '달콤한오리', '비오는만두', '작은다람쥐'].map((t, i) => [i, { t, pay: i < 4 ? 5000 - i : 0, sub: i > 3 && i < 7 }])), speed: 1, chat: true, pay: true, sub: true, join: true, mod: true, phase: 'run', from: Date.now() - 4600, ms: 17000, gone: 0 }
    return { ...s, show: parts(s) }
  },
  demoMs: 11000,
  // 흐르기 전에는 앞쪽 이름만. 흐를 때는 다 보냄
  view(s, room) { const l = (s.phase !== 'idle' && s.show) || parts(s, room.people); return { title: s.title, bye: s.bye, n: count(l), parts: s.phase === 'idle' ? l.slice(0, 8).map(p => ({ ...p, names: p.names.slice(0, 30) })) : l, phase: s.phase, from: s.from, ms: s.ms, gone: s.gone } },
  sig: false,
  open: () => true,
  chat(s, m) {
    const x = s.seen[m.id]
    if (!String(m.name ?? '').trim() || (!x && Object.keys(s.seen).length >= MOST)) return s
    const y = { t: m.name, pay: (x?.pay ?? 0) + (m.pay || 0), sub: !!(x?.sub || m.sub > 0), mod: !!(x?.mod || m.role === 'mod') }
    return x && x.pay === y.pay && x.sub === y.sub && !!x.mod === y.mod ? s : { ...s, seen: { ...s.seen, [m.id]: y } }
  },
  say: (s, rnd) => (rnd() < .05 ? { pay: 1000 } : rnd() < .03 ? { sub: 1 } : null),
  tick: (s, now) => (s.phase === 'run' && now >= s.from + s.ms ? { ...s, phase: 'end' } : s),
  acts: ({ get, set, room }) => ({
    start() { const s = get(); const show = parts(s, room.get().people); set({ phase: 'run', show, from: Date.now(), ms: long(show, s.speed), gone: 0 }) },
    pause: () => set(s => ({ ...s, phase: 'pause', gone: Math.min(s.ms, Date.now() - s.from) })),
    resume: () => set(s => ({ ...s, phase: 'run', from: Date.now() - s.gone })),
    // 흐르는 중에 바꾸면 지금 자리에서부터 그 빠르기로
    speed: speed => set(s => {
      if (s.phase !== 'run' && s.phase !== 'pause') return { ...s, speed }
      const ms = long(s.show ?? parts(s, room.get().people), speed)
      const gone = Math.min(1, (s.phase === 'pause' ? s.gone : Date.now() - s.from) / s.ms) * ms
      return { ...s, speed, ms, gone, from: Date.now() - gone }
    }),
    stop: () => set({ phase: 'idle', show: null }),
    add: () => set(s => ({ ...s, list: [...s.list, item('', { names: '' })] })),
    put: (id, p) => set({ list: get().list.map(x => (x.id === id ? { ...x, ...p } : x)) }),
    drop: id => set(s => ({ ...s, list: s.list.filter(x => x.id !== id) })),
    forget: () => set({ seen: {} }),
  }),
  bar: (s, a) => ({
    // 아무도 없어도 제목과 끝인사는 흐름
    main: { idle: { label: '흐르기', on: a.start }, run: { label: '멈춤', on: a.pause }, pause: { label: '이어서', on: a.resume }, end: { label: '다시 흐르기', on: a.start } }[s.phase],
    left: [{ icon: 'reset', tip: '처음으로', on: a.stop, off: s.phase === 'idle' }],
    opts: [
      { label: '속도', v: s.speed, seg: [[0, '느리게'], [1, '보통'], [2, '빠르게']], on: a.speed },
      { label: '매니저', v: s.mod, on: mod => a.set({ mod }) },
      { label: '후원한 사람', v: s.pay, on: pay => a.set({ pay }) },
      { label: '구독한 사람', v: s.sub, on: sub => a.set({ sub }) },
      { label: '참가한 사람 (명단)', v: s.join, on: join => a.set({ join }) },
      { label: '채팅한 사람', v: s.chat, on: chat => a.set({ chat }) },
      { btn: '모인 사람 모두 지우기', icon: 'trash', on: a.forget, off: !Object.keys(s.seen).length },
    ],
  }),
  line: v => [{ t: v.title.trim() || TITLE, v: v.n.toLocaleString('ko-KR') + '명' }],

  Stage({ v, act }) {
    const S = useStage()
    const roll = v.phase === 'run' || v.phase === 'pause'
    useNow(v.phase === 'run', 300)
    const gone = v.phase === 'pause' ? v.gone : Date.now() - v.from
    const thin = S.mini || S.tall
    // 이름 크기는 이름 길이대로. 아주 긴 이름 몇은 그 이름만 줄임
    const cols = thin ? 2 : 3
    const label = thin ? 0 : S.bw * .22
    const cw = (S.bw - label) / cols
    const lo = S.mini ? 38 : 56
    const fs = useMemo(() => { const w = v.parts.flatMap(p => p.names).map(t => width100(t, 600, -.03)).sort((a, b) => a - b); return Math.max(lo, Math.min(S.mini ? 60 : 104, ((cw * .9) / (w[Math.floor(w.length * .9)] || 100)) * 100)) }, [v.parts, cw, S.fonts])
    const L = useMemo(() => lay(v.parts, cols, thin, t => Math.ceil((width100(t, 600, -.03) * fs * .62) / 100 / (cw * .96))), [v.parts, cols, thin, fs, cw])
    const ago = useMemo(() => -gone, [v.from, v.phase, S.h])
    if (v.phase === 'end') return html`<${Frame} flip><div class="winr"><${Big} max=${S.h * .45}>${v.bye.trim() || '또 만나요'}<//></div><//>`
    // 흐르기 전에는 다 들어가게 조금 줄여 봄
    const H = S.bh + (S.mini ? -20 : S.tall ? 0 : 20)
    const f = roll ? fs : Math.max(lo, fs * .68, Math.min(fs, H / (L.h || 1)))
    const row = r => html`<div class="rw" key=${r.y} style=${`top:${u(r.y * f)}`}>${r.t && html`<h3 class="cut" style=${`width:${u(thin ? S.bw : label - f * .4)};font-size:${u(fit(r.t, thin ? S.bw : label - f * .4, f * .66, lo * .8, 600, -.03))}`}>${r.t}</h3>`}
      ${r.names.map(x => html`<span key=${x.c} class="cut" style=${`left:${u(label + cw * x.c)};width:${u(cw * x.n - f * .3)};font-size:${u(fit(x.t, cw * x.n - f * .4, f, f * .5, 600, -.03))}`}>${x.t}</span>`)}${r.more > 0 && html`<span class="d2" style=${`left:${u(label)};font-size:${u(f)}`}>외 ${r.more.toLocaleString('ko-KR')}명</span>`}</div>`
    const box = `font-size:${u(f)};--rh:${u(f * 1.5)}`
    if (!roll) return html`<${Frame} title=${html`<${Field} v=${v} act=${act} k=title def=${TITLE} max=${40} cls="cut" />`} side=${v.n > 0 && `${v.n.toLocaleString('ko-KR')}명`}><div class="t-credits still" style=${box}>${v.n ? cut(L.rows, H / f + 1e-6, v.n).map(row) : act && html`<p class="none d3">채팅한 사람이 여기 모임</p>`}</div><//>`
    // 화면에 걸친 줄만 그림. 몇천 명이어도 움직이는 판이 작아 끊기지 않음
    const title = v.title.trim() || TITLE
    const ts = fit(title, S.bw, S.mini ? 120 : 260, 60)
    const top = ts * 1.1 + fs * 1.4
    const far = S.h + top + L.h * fs
    const y = S.h - Math.min(1, Math.max(0, gone / v.ms)) * far
    const seen = r => { const at = y + top + r.y * fs; return at > -S.h * .5 && at < S.h * 1.5 }
    return html`<div class="t-credits" data-bleed data-over style=${box}><div class="roll" key=${v.from + v.phase + S.h} style=${`--a:${u(S.h)};--b:${u(S.h - far)};animation-duration:${v.ms}ms;animation-delay:${ago}ms${v.phase === 'pause' ? ';animation-play-state:paused' : ''}`}>
      ${y + top > -S.h * .5 && html`<h2 style=${`font-size:${u(ts)}`}>${title}</h2>`}<div class="in0" style=${`top:${u(top)}`}>${L.rows.filter(seen).map(row)}</div></div></div>`
  },
  side: { icon: 'edit', tip: '직접 쓰기', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="직접 쓰기" close=${close} foot=${html`<button type="button" class="wide" onClick=${act.add}><${Icon} n="plus" />묶음 더하기</button>`}>
    <div class="crd"><label>끝인사<input value=${s.bye} placeholder="또 만나요" maxlength="20" onInput=${e => act.set({ bye: e.target.value })} /></label>
      ${s.list.map(x => html`<div key=${x.id}><p><input value=${x.t} placeholder="묶음 이름" aria-label="묶음 이름" maxlength="20" onInput=${e => act.put(x.id, { t: e.target.value })} /><button type="button" class="ic" aria-label="빼기" onClick=${() => act.drop(x.id)}><${Icon} n="close" /></button></p>
        <textarea rows="4" value=${x.names} placeholder="이름을 줄이나 쉼표로" aria-label="이름" onInput=${e => act.put(x.id, { names: e.target.value })} /></div>`)}</div><//>`,
  css: px(`
.t-credits { position: absolute; inset: 0; overflow: hidden; letter-spacing: -.03em; }
.t-credits.still { inset: 40u 0 -60u; }
.tall .t-credits.still { inset: 40u 0 0; }
.mini .t-credits.still { inset: 20u 0 0; }
.t-credits .none { position: absolute; bottom: 60u; font-size: 104u; letter-spacing: -.045em; }
.tall .t-credits .none { font-size: 80u; }
.t-credits .roll { position: absolute; left: var(--pad); right: var(--pad); top: 0; height: 0; animation: credits linear both; will-change: transform; }
@keyframes credits { from { transform: translateY(var(--a)); } to { transform: translateY(var(--b)); } }
.t-credits h2 { position: absolute; top: 0; font-weight: 600; letter-spacing: -.045em; line-height: 1.1; margin: 0; white-space: nowrap; }
.t-credits .in0 { position: absolute; left: 0; right: 0; height: 0; }
.t-credits .rw { position: absolute; left: 0; right: 0; height: 1.5em; }
.t-credits .rw > * { position: absolute; top: 0; line-height: var(--rh); padding: 0; margin: 0; }
.t-credits h3 { color: var(--fg2); font-weight: 600; }
`) + `
.crd { display: grid; align-content: start; gap: 18px; padding: 4px 20px 20px; }
.crd label { display: grid; gap: 6px; font-size: 13px; color: var(--fg2); }
.crd p { display: flex; margin: 0; }
.crd input, .crd textarea { width: 100%; background: var(--fill); padding: 10px 12px; font: inherit; color: var(--fg); }
.crd textarea { resize: vertical; display: block; margin-top: 2px; }
`,
}
