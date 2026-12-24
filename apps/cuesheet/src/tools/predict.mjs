// 승부예측. 마감까지 번호로 고르고, 경기가 끝나면 맞은 것을 눌러 맞힌 사람을 부름. 맞힌 수는 여러 판에 걸쳐 쌓임
import { html, Frame, Field, TimeEdit, Remain, Rows, Wall, Win, Num, u, fit, fitWall, item, useStage, useList, px } from '../kit/ui.mjs'
import { castVote, countVotes, leaders, readChoice } from '../lib/tally.mjs'
import { shares } from '../lib/share.mjs'
import { fakeName } from '../lib/chat.mjs'
import { LATE } from '../lib/late.mjs'
import { toDraw } from '../lib/hand.mjs'
import { blanks } from '../lib/blank.mjs'
import { titleFit } from '../lib/title.mjs'

const HINT = ['이긴다', '진다']
const MAX = 8
const KEEP = 2000   // 순위에 남기는 사람. 저장 칸이 넘치지 않게
const SHOW = 140    // 방송 화면으로 보내는 이름

/** 쓴 것만. 앞의 두 칸은 비워 두면 흐리게 보이던 예시가 들어감 */
function filled(s) {
  const all = s.opts.length > 1 ? s.opts : [...s.opts, item()]
  const eg = blanks(all.map(o => o.t), HINT)
  return all.map((o, i) => ({ ...o, t: o.t.trim() || (i < 2 ? eg[i] : '') })).filter(o => o.t)
}
/** 많이 맞힌 순, 같으면 지금 이어 맞히고 있는 순 */
const order = (a, b) => b.n - a.n || b.run - a.run
const ranks = sc => {
  const all = Object.entries(sc).map(([id, x]) => ({ id, ...x })).sort(order)
  let at = 0
  return all.map((x, i) => { if (!i || order(all[i - 1], x)) at = i + 1; return { ...x, at } })
}
/** 한 판의 결과를 순위에 더함. 고르지 않은 사람은 그대로, 틀린 사람은 이어 맞힌 수만 0 */
export function settle(sc, votes, names, hit) {
  const out = { ...sc }
  for (const id in votes) {
    const had = out[id]
    if (votes[id] === hit) out[id] = { t: names[id] ?? id, n: (had?.n ?? 0) + 1, run: (had?.run ?? 0) + 1 }
    else if (had) out[id] = { ...had, run: 0 }
  }
  const all = Object.entries(out)
  return all.length > KEEP ? Object.fromEntries(all.sort((a, b) => order(a[1], b[1])).slice(0, KEEP)) : out
}
const hitters = s => Object.keys(s.votes).filter(id => s.votes[id] === s.hit)

export default {
  id: 'predict',
  digits: true,
  save: ['title', 'opts', 'secs'],
  // sc 맞힌 수 { 사람: { t 이름, n 모두, run 이어서 } }, games 지금까지 판 수. 보관함에서 꺼내도 순위는 그대로 이어짐
  init: room => ({ title: '', opts: [item(), item()], votes: {}, names: {}, phase: 'edit', secs: 120, endsAt: 0, hit: -1, sc: room?.tools?.predict?.sc ?? {}, games: room?.tools?.predict?.games ?? 0, table: false }),
  demo() {
    const names = {}
    const votes = {}
    const sc = {}
    for (let k = 0; k < 60; k++) { const id = 'demo:demo' + k * 5; names[id] = fakeName((k * 5 * 37) % 400); votes[id] = +(k % 5 > 2) }
    Object.keys(names).slice(0, 24).forEach((id, k) => { const n = [6, 5, 5, 4, 4, 4, 3, 3, 3, 3][k] ?? 1; sc[id] = { t: names[id], n, run: [6, 3, 2, 4, 1, 0, 3, 2, 1, 0][k] ?? k % 2 } })
    return { title: '이번 판 결과', opts: [item('이긴다'), item('진다')], votes, names, phase: 'open', secs: 120, endsAt: Date.now() + 48e3, hit: -1, sc, games: 6, table: false }
  },
  view(s) {
    const { title, opts, phase, secs, endsAt, hit, games, table } = s
    const v = { title, opts, phase, secs, endsAt, hit, games, table, counts: countVotes(s.votes, opts.length) }
    if (table) v.top = ranks(s.sc).slice(0, 10).map(({ id, t, n, run, at }) => ({ id, t, n, run, at }))
    else if (phase === 'done') v.who = hitters(s).map(id => ({ t: s.names[id] ?? id, ...s.sc[id] })).sort(order).slice(0, SHOW).map(x => x.t)
    return v
  },
  demoPress: [3400, 5000],
  demoMs: 9000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const votes = castVote(s.votes, m.id, readChoice(m.text, s.opts.map(o => o.t)))
    return votes === s.votes ? s : { ...s, votes, names: { ...s.names, [m.id]: m.name } }
  },
  // 연습 채팅: 번호가 대부분, 가끔 이름 그대로
  say: (s, rnd) => { if (rnd() > .7) return null; const i = Math.floor(rnd() ** 1.35 * s.opts.length); return rnd() < .86 ? String(i + 1) : s.opts[i].t },
  rate: 12,
  tick: (s, now) => (s.phase === 'open' && s.endsAt && now >= s.endsAt + LATE ? { ...s, phase: 'wait' } : s),

  acts: ({ get, set, room, go, sfx }) => ({
    opts: opts => set({ opts }),
    start() { const s = get(); set({ opts: filled(s), votes: {}, names: {}, phase: 'open', hit: -1, table: false, endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 }) },
    close: () => set({ phase: 'wait', endsAt: 0 }),
    more() { set({ endsAt: Math.max(Date.now(), get().endsAt) + 30e3 }) },
    /** 맞은 것을 고름 */
    pick(i) {
      const s = get()
      if (s.phase !== 'wait' || !s.opts[i]) return
      set({ phase: 'done', hit: i, sc: settle(s.sc, s.votes, s.names, i), games: s.games + 1, table: false })
      sfx.hit()
    },
    again: () => set({ phase: 'edit', votes: {}, names: {}, endsAt: 0, hit: -1, table: false }),
    table() { set({ table: !get().table }) },
    clear: () => set({ sc: {}, games: 0, table: false }),
    draw() { const s = get(); toDraw({ room, go }, hitters(s).map(id => ({ id, t: s.names[id] ?? id }))) },
  }),
  // 결과를 기다릴 때 1 에서 8 을 눌러도 고름
  key(e, a, s) { const m = /^(?:Digit|Numpad)([1-8])$/.exec(e.code); if (m && s.phase === 'wait') a.pick(m[1] - 1) },
  bar(s, a) {
    const opts = [
      { label: '제한 시간', v: s.secs, seg: [[60, '1분'], [120, '2분'], [300, '5분'], [0, '없음']], on: secs => a.set({ secs }) },
      { btn: '순위 지우기', icon: 'trash', off: !s.games, on: a.clear },
    ]
    const table = s.games > 0 && { word: '순위', tip: '적중 순위', hot: s.table, on: a.table }
    if (s.phase === 'open') return { main: { label: '마감', on: a.close }, right: [s.endsAt > 0 && { word: '+30초', tip: '시간 더 주기', on: a.more }], opts }
    if (s.phase === 'wait') return {
      main: s.opts.length > 4 ? { label: '맞은 것 누르기', off: true } : s.opts.map((o, i) => ({ label: [...o.t].length > 9 ? [...o.t].slice(0, 8).join('') + '..' : o.t, on: () => a.pick(i) })),
      left: [{ icon: 'reset', tip: '처음으로', on: a.again }], opts,
    }
    if (s.phase === 'done') return { main: { label: '새 예측', on: a.again }, right: [table, hitters(s).length > 1 && { word: '추첨', tip: '맞힌 사람 중에서', on: a.draw }], opts }
    return { main: { label: '시작', on: a.start }, right: [table], opts }
  },

  line(v) {
    if (v.phase === 'done') return [{ t: v.title.trim(), v: v.opts[v.hit]?.t, on: true }, { t: '적중', v: (v.counts[v.hit] ?? 0).toLocaleString('ko-KR') + '명' }]
    const pct = shares(v.counts)
    const top = leaders(v.counts)
    const keep = v.opts.length > 5 && pct.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0]).slice(0, 4).map(x => x[1])
    const eg = blanks(v.opts.map(o => o.t), HINT)
    return v.opts.map((o, i) => (keep && !keep.includes(i) ? null : { t: `${i + 1} ${o.t || eg[i] || '항목'}`, v: v.phase === 'edit' ? null : pct[i] + '%', p: v.phase === 'edit' ? null : pct[i] / 100, on: top.includes(i) }))
  },

  Stage({ v, act }) {
    const S = useStage()
    const edit = act && v.phase === 'edit'
    const L = useList(v.opts, act?.opts, { max: MAX, fixed: v.phase !== 'edit' })
    if (v.table) return html`<${Table} v=${v} />`
    const title = html`<${Field} v=${v} act=${act} k=title ...${edit ? { hint: '무엇을 맞힐까' } : { def: '승부예측' }} max=${40} cls="cut" style=${titleFit(S, v.title.trim() || '무엇을 맞힐까', { say: '채팅에 번호', side: '0:00' })} />`
    if (v.phase === 'done') return html`<${Done} v=${v} title=${title} />`
    const total = v.counts.reduce((a, b) => a + b, 0)
    const pct = shares(v.counts)
    const lead = leaders(v.counts)
    const max = Math.max(...pct)
    const cols = v.opts.length > (S.mini ? 4 : 5) && !S.tall ? 2 : 1
    const eg = blanks(v.opts.map(o => o.t), HINT)
    const rows = v.opts.map((o, i) => ({
      id: o.id, n: i + 1, t: o.t || (v.phase === 'edit' && !act ? eg[i] : ''), hint: eg[i] || '항목', bind: act && v.phase !== 'wait' && L.bind(o, i),
      ...(v.phase !== 'edit' && { r: pct[i] === 100 ? '100%' : html`<${Num} v=${pct[i]} />%`, p: max ? (pct[i] / max) * (.55 + max * .0045) : 0, on: lead.includes(i), click: act && v.phase === 'wait' ? () => act.pick(i) : null }),
    }))
    const H = S.ah - (S.mini ? 0 : 24)
    return html`<${Frame} area cls="t-predict" title=${title} say="채팅에 번호"
      side=${v.phase === 'wait' ? '마감' : v.phase === 'open' ? v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />` : html`<${TimeEdit} secs=${v.secs} on=${act && (secs => act.set({ secs }))} />`}
      right=${total > 0 && html`<${Num} v=${total} />명`}>
      <${Rows} rows=${rows} w=${S.bw} h=${H} cols=${cols} gap=${S.mini ? 56 : 96} max=${S.tall ? 190 : Math.min(S.h * .17, S.bw * .15)} short add=${edit && v.opts.length < MAX && L.add} />
    <//>`
  },
  // 글자 사이는 물려받으면 .stage 의 작은 글자 기준으로 굳음. 줄마다 다시 줌
  css: px(`
:where(.t-predict .rws *, .t-predict .wall *) { letter-spacing: -.03em; }
.t-predict .rws b { padding-left: .25em; }
.t-predict .rws small { font-size: max(.5em, 46u); }
.t-predict .got { position: absolute; inset: 0 0 auto; display: flex; justify-content: space-between; align-items: baseline; gap: 48u; }
.t-predict .got b { font-size: 104u; font-weight: 600; white-space: nowrap; letter-spacing: -.04em; }
.mini .t-predict .got b { font-size: 60u; }
.t-predict .wall { inset: auto 0 0; }
`),
}

/** 맞은 것과 맞힌 사람들. 사람이 적을수록 맞은 것이 커짐 */
function Done({ v, title }) {
  const S = useStage()
  const t = v.opts[v.hit]?.t ?? ''
  const n = v.counts[v.hit] ?? 0
  if (!n) return html`<${Win} title=${title} t=${t} sub="0명 적중" />`
  const label = n.toLocaleString('ko-KR') + '명 적중'
  const [small, gap] = S.mini ? [60, 30] : [104, 64]
  const box = S.bw - small * label.length * .68 - 48
  const rest = fs => S.ah - fs * 1.08 - gap
  const [lo, hi, want] = [S.h * .2, S.h * .4, S.h * .1]
  let fs = hi
  while (fs > lo && fitWall(v.who, S.bw, rest(fs), want, 20) < want * .8) fs *= .95
  fs = Math.max(small, fit(t, box, fs))
  return html`<${Frame} area flip cls="t-predict" title=${title}>
    <div class="got pin"><span class="big" style=${`font-size:${u(fs)}`}>${t}</span><b>${label}</b></div>
    <${Wall} names=${v.who} w=${S.bw} h=${rest(fs)} max=${want} />
  <//>`
}

/** 여러 판에 걸친 순위 */
function Table({ v }) {
  const S = useStage()
  const list = v.top.slice(0, S.mini ? 5 : 10)
  return html`<${Frame} area cls="t-predict" title="적중 순위" side=${v.games + '판'}>
    <${Rows} w=${S.bw} h=${S.ah} cols=${list.length > 5 && !S.tall ? 2 : 1} max=${Math.min(S.h * .11, S.bw * .09)} rows=${list.map(x => ({ id: x.id, n: x.at, t: x.t, sub: x.run > 1 && !S.mini ? x.run + '연속' : null, r: x.n + '회', on: x.at === 1 }))} />
  <//>`
}
