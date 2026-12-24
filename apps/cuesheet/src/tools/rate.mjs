// 별점. 채팅이 준 점수의 평균이 화면 가득. 다음 것으로 넘어가면 지난 것은 순위에 쌓임
import { html, Frame, Field, Edit, Num, Rows, IcBtn, u, fit, newId, useStage, px } from '../kit/ui.mjs'
import { norm } from '../lib/tally.mjs'
import { titleFit } from '../lib/title.mjs'

const KEEP = 60
const one = n => n.toFixed(1)

/** 채팅 한 줄의 점수. "4", "4.5", "4.5점", 별 그림도 됨. 1 에서 max 를 벗어나거나 딴말이면 null */
export function readScore(text, max) {
  const t = norm(text).replace(/\s+/g, '')
  const m = /^(\d{1,2}(?:\.\d+)?)점?(?:이요|이용|요|임|!|\.)?$/.exec(t)
  const x = m ? Math.round(+m[1] * 10) / 10 : /^[★⭐]+[☆]*$/u.test(t) ? [...t].filter(c => c !== '☆').length : 0
  return x >= 1 && x <= max ? x : null
}
/** 표에서 평균과 점수별 사람 수. 4.5 는 5 막대로 */
export function sum(votes, max) {
  const xs = Object.values(votes)
  const bins = Array(max).fill(0)
  for (const x of xs) bins[Math.min(max, Math.round(x)) - 1]++
  return { n: xs.length, avg: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0, bins }
}
/** 지금 평가한 것을 순위 한 줄로. 이름을 안 썼으면 몇 번째인지로 */
const line = s => { const { n, avg } = sum(s.votes, s.max); return { id: 'now', t: s.title.trim() || `${s.past.length + 1}번째`, n, avg, max: s.max, mine: readScore(s.mine, s.max) } }
/** 순위. 5점과 10점이 섞여도 지금 만점으로 맞춰서 견줌 */
const table = s => [...(s.phase === 'done' ? [line(s)] : []), ...s.past].map(x => ({ id: x.id, t: x.t, avg: (x.avg * s.max) / x.max, mine: x.mine && Math.round((x.mine * s.max * 10) / x.max) / 10 })).sort((a, b) => b.avg - a.avg)

export default {
  id: 'rate',
  digits: true,
  // votes { 사람: 점수 }, mine 스트리머 점수 (쓴 그대로), past 지난 것 [{ id, t, n, avg, max, mine }], nextAt 다음으로 넘어온 때
  init: () => ({ title: '', max: 5, votes: {}, mine: '', phase: 'edit', past: [], table: false, nextAt: 0 }),
  demo: () => ({
    title: '민트초코', max: 5, mine: '4.5', phase: 'open', table: false, nextAt: 0,
    votes: Object.fromEntries([5, 5, 4.5, 1, 5, 4, 3, 1, 5, 2, 4.5, 5, 1, 4, 5, 3.5].map((x, i) => ['x' + i, x])),
    past: [['붕어빵', 4.7, 5], ['마라탕', 4.1, 4], ['평양냉면', 3.4, 5], ['파인애플 피자', 2.9, 2], ['고수', 2.2, 1]].map(([t, avg, mine], i) => ({ id: 'p' + i, t, avg, mine, n: 60, max: 5 })),
  }),
  view(s) {
    const { title, max, phase, table: on } = s
    if (on) return { title, max, phase, table: on, list: table(s) }
    const { n, avg, bins } = sum(s.votes, max)
    return { title, max, phase, table: on, n, avg, bins, mine: readScore(s.mine, max) }
  },
  demoPress: [4600],
  demoMs: 8000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const x = readScore(m.text, s.max)
    return x == null || s.votes[m.id] === x ? s : { ...s, votes: { ...s.votes, [m.id]: x } }
  },
  // 연습 채팅: 좋아하는 쪽과 싫어하는 쪽으로 갈림
  say(s, rnd) {
    if (rnd() > .8) return null
    const k = rnd()
    const x = 1 + (k < .42 ? 1 : k < .56 ? .875 : k < .7 ? .75 : k < .78 ? .5 : k < .86 ? .25 : 0) * (s.max - 1)
    const t = one(x).replace('.0', '')
    return rnd() < .15 ? t + '점' : t
  },
  rate: 12,

  acts: ({ get, set, sfx }) => ({
    start: () => set({ votes: {}, phase: 'open', table: false }),
    close() {
      const s = get()
      if (!Object.keys(s.votes).length) return set({ phase: 'edit' })
      set({ phase: 'done', table: false })
      sfx.hit()
    },
    next() { const s = get(); set({ past: [{ ...line(s), id: newId() }, ...s.past].slice(0, KEEP), title: '', votes: {}, mine: '', phase: 'edit', table: false, nextAt: Date.now() }) },
    table() { set({ table: !get().table }) },
    drop(id) { set({ past: get().past.filter(x => x.id !== id) }) },
    clear: () => set({ past: [], table: false }),
  }),
  bar(s, a) {
    const list = s.past.length > 0 || s.phase === 'done'
    return {
      main: s.phase === 'edit' ? { label: '시작', on: a.start } : s.phase === 'open' ? { label: '마감', on: a.close } : { label: '다음', on: a.next },
      right: [list && s.phase !== 'open' && { word: '순위', tip: '지금까지 평가한 것', hot: s.table, on: a.table }],
      opts: [
        { label: '만점', v: s.max, seg: [[5, '5점'], [10, '10점']], on: max => a.set({ max, ...(s.phase !== 'edit' && { votes: {}, phase: 'edit' }) }) },
        { btn: '순위 지우기', icon: 'trash', off: !s.past.length, on: a.clear },
      ],
    }
  },

  line(v) {
    if (v.table) return v.list.slice(0, 2).map((x, i) => ({ t: x.t, v: one(x.avg), on: !i }))
    return [{ t: v.title.trim() || '별점', v: v.n ? one(v.avg) : `1 ~ ${v.max}`, p: v.n ? v.avg / v.max : null, on: v.n > 0 }, v.mine && { t: '스트리머', v: v.mine }]
  },

  Stage({ v, act, s }) {
    const S = useStage()
    if (v.table) return html`<${Table} v=${v} act=${act} />`
    const done = v.phase === 'done'
    const edit = v.phase === 'edit'
    const say = `채팅에 1에서 ${v.max}`
    const title = html`<${Field} v=${v} act=${act} k=title ...${act && edit ? { hint: '무엇을 평가할까' } : { def: '별점' }} max=${30} cls="cut" style=${titleFit(S, v.title.trim() || '무엇을 평가할까', { say })} auto=${!!act && edit && Date.now() - s.nextAt < 800} onKey=${e => { if (e.key === 'Enter' && edit) { e.target.blur(); act.start() } }} />`
    // 스트리머의 점수. 채팅 평균과 헷갈리지 않게 이름을 붙이고 큰 수의 오른쪽에
    const mine = !edit && (act || v.mine) && html`<span class="me"><em>스트리머</em>${act ? html`<${Edit} value=${s.mine} on=${mine => act.set({ mine })} hint="점수" max=${4} />` : v.mine}</span>`
    const head = { title, say, side: S.tall && mine }
    if (!v.n) return html`<${Frame} cls="t-rate" ...${head}>${!S.tall && mine}<div class="call"><span class=${'big' + (edit ? ' d3' : '')} style=${`font-size:${u(fit('1 ~ ' + v.max, S.bw, S.bh * .62))}`}>1 ~ ${v.max}</span></div><//>`
    // 받는 동안은 막대가 크고, 마감하면 화면이 뒤집히며 평균이 커짐
    const [air, gap] = S.mini ? [14, 34] : [26, 64]
    const all = S.ah - (S.mini ? 0 : 20)
    const t = one(v.avg)
    const wide = fit(t.replace(/\d/g, '0'), S.bw, 1e6, 0)
    const fs = Math.min(wide, ((all - air - gap) * (done ? .72 : .56)) / .74)
    const bars = S.tall ? S.bw * (done ? .4 : .5) : all - air - gap - fs * .74
    const H = air + fs * .74 + gap + bars
    const top = Math.max(...v.bins)
    return html`<${Frame} area flip=${done} cls="t-rate" ...${head} right=${html`<${Num} v=${v.n} />명`}>
      <div class="sc" style=${`height:${u(H)}`}>
        <b style=${`top:${u(air)};font-size:${u(fs)}`}><${Num} v=${v.avg} f=${one} /></b>${!S.tall && mine}
        <ol style=${`height:${u(bars)};font-size:${u(Math.max(S.mini ? 34 : 52, Math.min(72, bars * .22)))}`}>${v.bins.map((c, i) => html`<li key=${i} class=${c === top ? 'on' : ''}><i style=${`--h:${c / top}`} /><em>${i + 1}</em></li>`)}</ol>
      </div>
    <//>`
  },
  // 글자 사이는 물려받으면 .stage 의 작은 글자 기준으로 굳음. 줄마다 다시 줌. 막대는 화면 끝에서 끝까지
  css: px(`
:where(.t-rate .rws *) { letter-spacing: -.03em; }
.t-rate .rws small { font-size: max(.5em, 46u); }
.t-rate .rws .end { position: absolute; right: var(--bl); }
.t-rate .rws li:hover:has(.end) b { opacity: 0; }
.t-rate .me { white-space: nowrap; line-height: 1; }
.t-rate .me em { font-style: normal; color: var(--fg2); margin-right: .3em; }
.stage:not(.tall) .t-rate .me { position: absolute; z-index: 1; right: 0; top: 26u; font-size: 84u; letter-spacing: -.04em; }
.stage.mini .t-rate .me { top: 14u; font-size: 52u; }
.stage:not(.tall) .t-rate .fr-b > .me { top: 56u; }
.stage.mini .t-rate .fr-b > .me { top: 40u; }
.t-rate :is(.sc b, .call .big) { font-variant-numeric: proportional-nums; }
.t-rate .sc { position: absolute; left: 0; right: 0; top: 0; }
.tall .t-rate .sc { top: 50%; transform: translateY(-50%); }
.t-rate .sc b { position: absolute; left: -.03em; font-weight: 600; line-height: .74; letter-spacing: -.045em; white-space: nowrap; transition: font-size .6s var(--ease); }
.t-rate .sc ol { position: absolute; left: calc(var(--pad) * -1); right: calc(var(--pad) * -1); bottom: 0; margin: 0; padding: 0; list-style: none; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); column-gap: 8u; transition: height .6s var(--ease); }
.t-rate .sc li { position: relative; }
/* 점수가 앉는 밑단은 늘 차 있고 그 위로 자람 */
.t-rate .sc li i { position: absolute; inset: auto 0 0; height: calc(1.6em + (100% - 1.6em) * var(--h)); background: var(--fill); transition: height .5s var(--ease), background-color .3s; }
.t-rate .sc li em { position: absolute; left: 0; right: 0; bottom: .3em; text-align: center; font-style: normal; line-height: 1; color: var(--fg2); transition: color .3s; }
.t-rate .sc .on i { background: var(--key); }
.t-rate .sc .on em { color: var(--on); text-shadow: none; }
`),
}

/** 지금까지 평가한 것. 막 평가한 것이 몇 등인지 강조 */
function Table({ v, act }) {
  const S = useStage()
  const rows = v.list.map((x, i) => ({ ...x, n: i + 1 }))
  const now = rows.find(x => x.id === 'now')
  const cur = now ?? rows[0]
  const cols = S.tall || S.mini || rows.length < 7 ? 1 : 2
  // 방송 화면은 굴릴 수 없으니 들어가는 만큼만. 막 평가한 것은 늘 보이고 나머지는 몇 개인지만
  const most = S.mini ? 5 : act ? rows.length : Math.floor(S.ah / 65) * cols
  let list = rows
  if (rows.length > most) { list = rows.slice(0, most - 1); if (now && now.n >= most) list[most - 2] = now }
  return html`<${Frame} area cls="t-rate" title="별점 순위" side=${v.max + '점 만점'}>
    <${Rows} w=${S.bw} h=${S.ah} cols=${cols} max=${Math.min(S.h * .11, S.bw * .09)} rows=${[...list.map(x => ({
      id: x.id, n: x.n, t: x.t, sub: x.mine && !S.mini && list.length < 14 ? '스트리머 ' + x.mine : null, r: one(x.avg), on: x === cur,
      end: act && x.id !== 'now' && html`<${IcBtn} n="close" on=${() => act.drop(x.id)} aria-label=${x.t + ' 빼기'} />`,
    })), ...(list.length < rows.length ? [{ id: 'more', n: '', t: `외 ${rows.length - list.length}개`, dim: true }] : [])]} />
  <//>`
}
