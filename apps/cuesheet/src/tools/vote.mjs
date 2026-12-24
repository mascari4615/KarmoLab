// 투표. 채팅에 번호나 이름을 치면 한 표
import { html, Frame, Field, TimeEdit, Num, Remain, Rows, u, fit, useStage, useList, item, items, px } from '../kit/ui.mjs'
import { castVote, countVotes, leaders, readChoice } from '../lib/tally.mjs'
import { shares } from '../lib/share.mjs'
import { LATE } from '../lib/late.mjs'
import { toDraw } from '../lib/hand.mjs'
import { blanks } from '../lib/blank.mjs'
import { titleFit } from '../lib/title.mjs'

const words = s => s.opts.map(o => o.t)
/** 막대 길이. 1등이 늘 절반 넘게 차서 차이가 멀리서도 보임. 정확한 값은 숫자로 */
export const reach = (p, top) => (top ? (p / top) * (.55 + top * .0045) : 0)
const HINT = ['치킨', '마라탕', '피자', '굶기']
/** 쓴 것만. 하나 이하로 쓰고 시작하면 빈 칸에 흐리게 보이던 예시가 그대로 들어감 */
function filled(s) {
  const own = s.opts.filter(o => o.t.trim())
  if (own.length > 1) return own
  const all = s.opts.length > 1 ? s.opts : [...s.opts, item()]
  const eg = blanks(words({ opts: all }), HINT)
  return all.map((o, i) => (o.t.trim() ? o : { ...o, t: eg[i] })).filter(o => o.t)
}
/** 지금 표. 1 부터의 번호가 아니라 칸 차례 */
const count = s => countVotes(s.votes, s.opts.length)

export default {
  id: 'vote',
  digits: true,
  save: ['title', 'opts', 'secs', 'change'],
  init: () => ({ title: '', opts: items('', ''), votes: {}, names: {}, phase: 'edit', secs: 60, endsAt: 0, change: true, hide: false }),
  demo: () => ({ title: '오늘 저녁 뭐 먹지', opts: items('치킨', '마라탕', '피자', '굶기'), votes: {}, names: {}, phase: 'open', secs: 60, endsAt: Date.now() + 60e3, change: true, hide: false }),
  // 가린 동안에는 몇 명인지만
  view: s => ({ title: s.title, opts: s.opts, counts: s.hide ? s.opts.map(() => 0) : count(s), n: Object.keys(s.votes).length, phase: s.phase, secs: s.secs, endsAt: s.endsAt, hide: s.hide }),

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const votes = castVote(s.votes, m.id, readChoice(m.text, words(s)), s)
    return votes === s.votes ? s : { ...s, votes, names: { ...s.names, [m.id]: m.name } }
  },
  // 연습 채팅: 앞 번호에 조금 몰림
  say: (s, rnd) => (rnd() < .72 ? String(1 + Math.floor(rnd() ** 1.7 * s.opts.length)) : null),
  rate: 14,
  demoPress: [5600],
  tick: (s, now) => (s.phase === 'open' && s.endsAt && now >= s.endsAt + LATE ? { ...s, phase: 'done' } : s),

  acts: ({ get, set, room, go, sfx }) => ({
    opts: opts => set({ opts }),
    secs: secs => set({ secs }),
    start() { const s = get(); const opts = filled(s); if (opts.length > 1) set({ opts, votes: {}, names: {}, phase: 'open', hide: false, endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 }) },
    close() { set({ phase: 'done', hide: false }); sfx.hit() },
    more() { const s = get(); set({ endsAt: Math.max(Date.now(), s.endsAt) + 30e3 }) },
    again: () => set({ phase: 'edit', votes: {}, endsAt: 0 }),
    toDraw() { const s = get(); toDraw({ room, go }, Object.keys(s.votes).map(id => ({ id, t: s.names[id] ?? id }))) },
    runoff() { const s = get(); const top = leaders(count(s)); set({ opts: top.map(i => s.opts[i]), votes: {}, names: {}, phase: 'open', endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 }) },
  }),
  bar(s, a) {
    const tie = s.phase === 'done' && leaders(count(s)).length > 1
    const opts = [
      { label: '제한 시간', v: s.secs, seg: [[30, '30초'], [60, '1분'], [180, '3분'], [0, '없음']], on: a.secs },
      { label: '표 바꾸기', v: s.change, on: change => a.set({ change }) },
    ]
    if (s.phase === 'open') return { main: { label: '마감', on: a.close }, left: [{ icon: s.hide ? 'hide' : 'show', tip: s.hide ? '결과 보이기' : '결과 가리기', hot: s.hide, on: () => a.set({ hide: !s.hide }) }], right: s.endsAt ? [{ word: '+30초', tip: '시간 더 주기', on: a.more }] : [], opts }
    if (s.phase === 'done') return { right: Object.keys(s.votes).length > 1 ? [{ word: '추첨', tip: '투표한 사람 중에서', on: a.toDraw }] : [], main: tie ? { label: '결선 투표', on: a.runoff } : { label: '새 투표', on: a.again }, opts }
    return { main: { label: '시작', on: a.start, off: filled(s).length < 2 }, opts }
  },
  line(v) {
    const pct = shares(v.counts)
    const top = v.hide ? [] : leaders(v.counts)
    // 다섯 칸을 넘으면 앞선 넷만. 자리는 원래 순서대로
    const keep = v.opts.length > 5 ? pct.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0]).slice(0, 4).map(x => x[1]) : null
    const eg = blanks(words(v), HINT)
    return v.opts.map((o, i) => (keep && !keep.includes(i) ? null : { t: `${i + 1} ${o.t || eg[i]}`, v: v.phase === 'edit' || v.hide ? null : pct[i] + '%', p: v.phase === 'edit' ? null : v.hide ? 0 : pct[i] / 100, on: top.includes(i) }))
  },

  Stage({ v, act }) {
    const S = useStage()
    const edit = v.phase === 'edit'
    const L = useList(v.opts, act?.opts, { max: 20, fixed: !edit })
    const pct = shares(v.counts)
    const top = v.hide ? [] : leaders(v.counts)
    const max = Math.max(...pct)
    const title = html`<${Field} v=${v} act=${act} k=title ...${act && edit ? { hint: '무엇을 고를까' } : { def: '투표' }} max=${40} cls="cut" style=${titleFit(S, v.title.trim() || '무엇을 고를까', { say: '채팅에 번호', side: '0:00' })} />`
    const who = v.n > 0 && html`<${Num} v=${v.n} />명`
    if (v.phase === 'done' && top.length === 1) return html`<${Result} v=${v} i=${top[0]} pct=${pct} title=${title} who=${who} />`
    const side = v.phase === 'open' ? v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />` : edit ? html`<${TimeEdit} secs=${v.secs} on=${act?.secs} />` : top.length > 1 && '동점'
    const eg = blanks(words(v), HINT)
    // 작은 판에 다 못 들어가면 앞선 것만. 자리는 원래 순서대로
    const most = S.mini && v.opts.length > 14 ? 13 : v.opts.length
    const keep = pct.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, most).map(x => x[1])
    const rows = v.opts.map((o, i) => ({
      id: o.id, n: i + 1, t: o.t || (edit && !act ? eg[i] : ''), on: top.includes(i), bind: act && L.bind(o, i), hint: eg[i] || '선택지',
      p: edit ? null : v.hide ? 0 : reach(pct[i], max), r: edit ? null : v.hide ? '' : pct[i] + '%',
    })).filter((_, i) => keep.includes(i))
    if (most < v.opts.length) rows.push({ id: 'more', n: '', t: `외 ${v.opts.length - most}개`, dim: true, p: 0, r: '' })
    return html`<${Frame} area title=${title} say="채팅에 번호" side=${side} right=${who}>
      <${Rows} w=${S.bw} h=${S.ah} cols=${v.opts.length > 6 && !S.tall ? 2 : 1} gap=${S.mini ? 56 : 96} max=${S.tall ? 190 : 132} short add=${edit && act && v.opts.length < 20 && L.add} rows=${rows} />
    <//>`
  },
  css: px(`
.t-vote .win { position: absolute; inset: 0; display: grid; align-content: center; gap: 40u; }
.t-vote .win p { display: flex; align-items: baseline; justify-content: space-between; gap: 60u; white-space: nowrap; }
.t-vote .rest { display: flex; gap: 60u; }
.t-vote .rest b { font-weight: 600; color: var(--fg); margin-left: .3em; }
`),
}

function Result({ v, i, pct, title, who }) {
  const S = useStage()
  const name = v.opts[i].t
  // 이름과 몫을 한 줄에. 이름이 길면 두 줄로 나눔
  const one = fit(name + '   ' + pct[i] + '%', S.bw, S.h * .44)
  const two = one < S.h * .24
  const rest = v.opts.map((o, j) => ({ t: o.t, p: pct[j], j })).filter(o => o.j !== i && o.p > 0).sort((a, b) => b.p - a.p).slice(0, S.tall ? 2 : 4)
  return html`<${Frame} flip cls="t-vote" title=${title} right=${who} left=${rest.length > 0 && html`<span class="rest">${rest.map(o => html`<span key=${o.j}>${o.t}<b>${o.p}%</b></span>`)}</span>`}>
    <div class="win">
      <p class="pin" style=${`font-size:${u(two ? fit(name, S.bw, S.h * .4) : one)}`}><span class="big">${name}</span>${!two && html`<span class="big"><${Num} v=${pct[i]} ms=${700} />%</span>`}</p>
      ${two && html`<p class="pin" style=${`font-size:${u(S.h * .2)}`}><span class="big"><${Num} v=${pct[i]} ms=${700} />%</span></p>`}
    </div>
  <//>`
}
