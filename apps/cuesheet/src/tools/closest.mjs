// 가까운 숫자 맞히기. 저마다 숫자 하나를 내고, 정답을 열면 가까운 순으로 줄을 섬
import { html, Frame, Edit, Secret, Text, Win, Rows, Num, u, fit, useStage, px } from '../kit/ui.mjs'
import { fakeName } from '../lib/chat.mjs'
import { width100 } from '../lib/fit.mjs'
import { nearest, readNumber, spread } from '../lib/closest.mjs'
import { titleFit } from '../lib/title.mjs'

const HINT = '이번 판 몇 킬 할까'
const say = (n, unit) => n.toLocaleString('ko-KR') + unit
const diff = d => (d ? (d > 0 ? '+' : '-') + Math.abs(d).toLocaleString('ko-KR') : '적중')
const answer = s => readNumber(s.ans, s.unit)

export default {
  id: 'closest',
  digits: true,
  save: ['title', 'unit', 'over'],
  // picks { 사람: { t 이름, n 낸 답, k 낸 차례 } }, ans 정답 (쓴 그대로)
  // phase: edit 준비, open 받는 중, wait 마감, show 정답, rank 순위
  init: () => ({ title: '', unit: '', ans: '', over: false, phase: 'edit', picks: {}, k: 0 }),
  demo() {
    const xs = [12, 9, 15, 17, 14, 22, 8, 13, 16, 11, 19, 14, 10, 25, 7, 13, 18, 15, 12, 20, 6, 14, 16, 11, 13, 28, 9, 15, 12, 17, 14, 21, 10, 13, 5, 16]
    return { title: HINT, unit: '킬', ans: '17', over: false, phase: 'open', picks: Object.fromEntries(xs.map((n, i) => ['demo:demo' + i * 7, { t: fakeName((i * 7 * 37) % 400), n, k: i }])), k: xs.length }
  },
  view(s) {
    const { title, unit, over, phase } = s
    const v = { title, unit, over, phase, size: Object.keys(s.picks).length }
    if (phase === 'edit' || phase === 'open' || phase === 'wait') return { ...v, sp: spread(Object.values(s.picks).map(p => p.n)) }
    const ans = answer(s)
    const all = nearest(s.picks, ans, over)
    Object.assign(v, { ans, hit: all.filter(p => !p.d).length, out: v.size - all.length })
    return phase === 'show' ? v : { ...v, top: all.slice(0, 11).map(({ id, t, n, d }) => ({ id, t, n, d })) }
  },
  demoPress: [3400, 4400, 6800],
  demoMs: 11000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const n = readNumber(m.text, s.unit)
    return n == null || s.picks[m.id]?.n === n ? s : { ...s, k: s.k + 1, picks: { ...s.picks, [m.id]: { t: m.name, n, k: s.k } } }
  },
  // 연습 채팅: 정답 둘레로 넓게 퍼짐
  say(s, rnd) {
    if (rnd() > .72) return null
    const a = answer(s) ?? 15
    const n = Math.max(0, Math.round(a * (.86 + (rnd() + rnd() + rnd() - 1.5) * .8)))
    return rnd() < .2 ? say(n, s.unit) : String(n)
  },
  rate: 11,

  acts({ get, set, sfx }) {
    // 화면만 바꾸는 것도 되돌리기에 하나씩 남도록 함수로 넘김 (글자만 바뀌면 이어 친 것으로 묶임)
    const to = phase => set(s => ({ ...s, phase }))
    return {
      start() { const s = get(); const bare = !s.title.trim(); set({ title: s.title.trim() || HINT, unit: s.unit.trim() || (bare ? '킬' : ''), picks: {}, k: 0, phase: 'open' }) },
      close: () => to(get().k ? 'wait' : 'edit'),
      show() { if (answer(get()) == null) return; to('show'); sfx.hit() },
      rank: () => to('rank'),
      again: () => set({ phase: 'edit', picks: {}, k: 0, ans: '' }),
    }
  },
  bar: (s, a) => ({
    main: {
      edit: { label: '시작', on: a.start }, open: { label: '마감', on: a.close }, wait: { label: '정답 공개', on: a.show, off: answer(s) == null },
      show: { label: '순위', on: a.rank }, rank: { label: '새 문제', on: a.again },
    }[s.phase],
    opts: [{ label: '넘으면 탈락', v: s.over, on: over => a.set({ over }) }],
  }),

  line(v) {
    const t = v.title.trim() || HINT
    if (v.phase === 'show') return [{ t, v: say(v.ans, v.unit), on: true }]
    if (v.phase === 'rank') return [{ t: '정답', v: say(v.ans, v.unit) }, v.top[0] ? { t: v.top[0].t, v: diff(v.top[0].d), on: true } : { v: '전원 탈락', on: true }]
    return [{ t }, v.sp ? { t: '가운데', v: say(v.sp.mid, v.unit), on: true } : { v: v.phase === 'open' ? '채팅에 숫자' : null }]
  },

  Stage({ v, act, s }) {
    const S = useStage()
    if (v.phase === 'show') return html`<${Win} title=${Quest(S, v)} t=${say(v.ans, v.unit)} sub=${v.hit > 0 && `${v.hit}명 적중`} />`
    if (v.phase === 'rank') return html`<${Rank} v=${v} />`
    const edit = v.phase === 'edit'
    const H = S.tall ? Math.min(S.ah, S.bw * 1.35) : S.ah
    const fs = S.mini ? 52 : 84
    const long = { style: `max-width:${u(S.bw * .5)}` }
    // 넘으면 탈락은 칠 숫자를 바꾸는 규칙이라 작은 판에서도 보임
    const name = !v.over ? '가까운 숫자 맞히기' : S.mini || S.tall ? '넘으면 탈락' : '가까운 숫자 맞히기, 넘으면 탈락'
    return html`<${Frame} area cls="t-closest" title=${name} say="채팅에 숫자" side=${v.phase === 'wait' && '마감'} right=${v.size > 0 && html`<${Num} v=${v.size} />명`}>
      <div class="q" style=${`height:${u(H)}`}>
        <${Text} value=${v.title} on=${edit && act && (x => act.set({ title: x.replace(/\n/g, ' ') }))} hint=${HINT} w=${S.bw} h=${H * (S.mini ? .42 : .46)} max=${S.h * .25} lh=${1.14} len=${60} />
        <div class="a" style=${`top:${u(H * (S.mini ? .44 : .5))};font-size:${u(fs)}`}>${act ? html`<${Secret} value=${s.ans} on=${ans => act.set({ ans })} max=${16} ...${long} /><${Edit} value=${s.unit} on=${unit => act.set({ unit })} hint=${v.title ? '단위' : '킬'} max=${8} />` : (v.unit || v.title) && html`<span class="d3">?</span>${v.unit}`}</div>
        <${Dots} v=${v} h=${H * (S.mini ? .39 : .32)} />
      </div>
    <//>`
  },
  // 글자 사이는 물려받으면 .stage 의 작은 글자 기준으로 굳음. 줄마다 다시 줌
  css: px(`
:where(.t-closest .rws *) { letter-spacing: -.03em; }
.t-closest .rws small { font-size: max(.5em, 46u); }
.t-closest .q { position: absolute; left: 0; right: 0; top: 0; }
.tall .t-closest .q { top: 50%; transform: translateY(-50%); }
.t-closest .a { position: absolute; left: 0; right: 0; display: flex; align-items: center; gap: .16em; }
.t-closest .a .sec { display: contents; }
.t-closest .a .sec button { order: 1; margin-left: .2em; }
.t-closest .spr { position: absolute; left: 0; right: 0; bottom: 0; }
.t-closest .plot { position: absolute; inset: 0 0 auto; border-bottom: var(--hair) solid var(--line); }
.t-closest .plot i { position: absolute; bottom: 10u; color: var(--fg3); background: radial-gradient(circle closest-side, currentColor 88%, transparent) 50% 100% / var(--d) var(--d) repeat-y; }
.t-closest .plot .on { color: var(--key); }
.t-closest .spr p { position: absolute; bottom: .1em; line-height: 1; color: var(--fg2); white-space: nowrap; }
.t-closest .spr p.on { background: var(--key); color: var(--on); text-shadow: none; padding: .16em .34em; bottom: -.06em; transform: translateX(-50%); }
.t-closest .one { position: absolute; left: calc(var(--pad) * -1); right: calc(var(--pad) * -1); top: 0; padding: 0 var(--pad); display: flex; align-items: center; gap: .3em; white-space: nowrap; }
.t-closest .one .big { flex: 1; min-width: 0; }
.t-closest .one small { font-size: .56em; color: var(--fg2); letter-spacing: -.03em; }
.t-closest .one b { font-weight: 600; letter-spacing: -.04em; }
.t-closest .rest { position: absolute; left: 0; bottom: 0; }
`),
}

/** 지금까지 나온 답. 점 하나가 한 사람 (많으면 여럿), 가운데 값만 강조 */
function Dots({ v, h }) {
  const S = useStage()
  const { sp } = v
  const fs = S.mini ? 34 : 48
  const plot = h - fs * 1.5
  if (!sp) return html`<div class="spr" style=${`height:${u(h)}`}><div class="plot" style=${`height:${u(plot)}`} /></div>`
  const n = sp.bins.length
  const top = Math.max(...sp.bins)
  // 사람이 몰리면 점이 작아지고, 그래도 넘치면 점 하나가 여럿
  const d = Math.max(5, Math.min((plot - 14) / Math.max(4.4, Math.min(10, top)), (S.bw / n) * .86, S.mini ? 22 : 38))
  const room = Math.floor((plot - 14) / d + .01)
  const each = Math.max(1, top / room)
  const x = i => (n === 1 ? 50 : ((d / 2 + (S.bw - d) * (i / (n - 1))) / S.bw) * 100)
  const at = x(sp.at)
  // 강조한 기둥이 정답으로 읽히지 않게 이름을 붙임
  const label = '가운데 ' + say(sp.mid, v.unit)
  const half = ((width100(label, 600, -.03) / 200 + .36) * fs / S.bw) * 100
  const mid = Math.max(half, Math.min(100 - half, at))
  const ends = n > 1 ? [say(sp.lo, ''), say(sp.hi, '')] : []
  const wide = t => ((fs * (t.length * .6 + .8)) / S.bw) * 100
  return html`<div class="spr" style=${`height:${u(h)};font-size:${u(fs)};--d:${u(d)}`}>
    <div class="plot" style=${`height:${u(plot)}`}>${sp.bins.map((c, i) => c > 0 && html`<i key=${i} class=${i === sp.at ? 'on' : ''} style=${`left:calc(${x(i)}% - ${u(d / 2)});width:${u(d)};height:${u(Math.max(1, Math.round(c / each)) * d)}`} />`)}</div>
    ${n > 1 && mid - half > wide(ends[0]) && html`<p style="left:0">${ends[0]}</p>`}
    <p class="on" style=${`left:${mid}%`}>${label}</p>
    ${n > 1 && 100 - mid - half > wide(ends[1]) && html`<p style="right:0">${ends[1]}</p>`}
  </div>`
}

/** 결과 화면의 제목 자리에 놓는 질문 */
const Quest = (S, v, side) => html`<span class="cut" style=${titleFit(S, v.title, { side })}>${v.title}</span>`

/** 가까운 순. 맨 앞 한 사람만 큰 띠로 뒤집힘 */
function Rank({ v }) {
  const S = useStage()
  const [one, ...rest] = v.top
  const ans = say(v.ans, v.unit)
  const title = Quest(S, v, ans)
  if (!one) return html`<${Win} title=${title} side=${ans} t="전원 탈락" />`
  if (!rest.length) return html`<${Win} title=${title} side=${ans} t=${one.t} sub=${one.d ? `${say(one.n, v.unit)}, ${diff(one.d)}` : '적중'} />`
  const list = rest.slice(0, S.mini ? 3 : S.tall ? 8 : 6)
  const cols = S.mini || S.tall || list.length < 4 ? 1 : 2
  const h1 = S.ah * (S.mini ? .36 : S.tall ? .15 : .36)
  const gap = S.mini ? 14 : 24
  // 이름 옆에 낸 답과 차이가 앉을 자리를 빼고 맞춤
  const fs2 = h1 * (S.tall ? .4 : .34)
  const tail = fs2 * (diff(one.d).length * .66 + (one.d ? say(one.n, v.unit).length * .4 : 0) + 1)
  return html`<${Frame} area cls="t-closest" title=${title} side=${ans} left=${v.out > 0 && `넘겨서 ${v.out}명 탈락`} right=${`${v.size.toLocaleString('ko-KR')}명`}>
    <div class="one inv" style=${`height:${u(h1)};font-size:${u(fs2)}`}><span class="big" style=${`font-size:${u(fit(one.t, S.bw - tail, h1 * .66))}`}>${one.t}</span>${one.d !== 0 && html`<small>${say(one.n, v.unit)}</small>`}<b>${diff(one.d)}</b></div>
    <div class="rest"><${Rows} w=${S.bw} h=${S.ah - h1 - gap} cols=${cols} max=${Math.min(S.h * .1, S.bw * .08)} rows=${list.map((p, i) => ({ id: p.id, t: p.t, sub: p.d && !S.mini ? say(p.n, v.unit) : null, r: diff(p.d) }))} /></div>
  <//>`
}
