// 모의고사. 모두가 모든 문제를 번호로 풀고, 끝나면 점수로 줄을 섬. 나를 얼마나 아나 같은 시험지를 만들어 둠
import { html, Frame, Field, Text, TimeEdit, Remain, Rows, Num, Panel, Listing, item, useStage, px } from '../kit/ui.mjs'
import { castVote, countVotes, percents, readChoice } from '../lib/tally.mjs'
import { fakeName } from '../lib/chat.mjs'
import { shuffle } from '../lib/rand.mjs'
import { LATE, retime } from '../lib/late.mjs'
import { toDraw } from '../lib/hand.mjs'

// OX 서바이벌과 퀴즈쇼에 없는 문제로. 한 방송에서 이어 써도 답이 겹치지 않게
const START = [['체스판은 모두 몇 칸', '49 / *64 / 81 / 100'], ['가장 넓은 대륙', '아프리카 / 유럽 / *아시아 / 북아메리카'], ['주사위에서 마주 보는 두 면의 합', '6 / *7 / 8 / 9'], ['밤이 가장 긴 날', '춘분 / 하지 / 추분 / *동지'], ['피아노 건반은 모두 몇 개', '*88 / 76 / 96 / 100']]
const base = () => START.map(([t, c]) => item(t, { c, mix: true }))
/** "하나 / *둘 / 셋" 을 보기와 정답 번호로. 별이 없으면 첫 보기가 정답 */
export function read(c) {
  const l = String(c ?? '').split('/').map(x => x.trim()).filter(Boolean).slice(0, 5)
  return { opts: l.map(x => x.replace(/^\*\s*/, '')), hit: Math.max(0, l.findIndex(x => x.startsWith('*'))) }
}
/** 기본 문제는 시작할 때 보기를 섞음. 답이 늘 같은 번호가 되지 않게 */
const mixed = x => { if (!x.mix) return x; const { opts, hit } = read(x.c); return { ...x, c: shuffle(opts.map((o, i) => (i === hit ? '*' : '') + o)).join(' / ') } }
const real = s => s.list.filter(x => x.t.trim() && read(x.c).opts.length > 1)
/** 지금 푸는 문제. 그새 고치면 고친 대로, 지웠으면 내던 그대로 */
const cur = s => s.list.find(x => x.id === s.q?.id) ?? s.q ?? real(s)[s.i]
/** 다음에 낼 문제의 차례. 지금 것을 지웠으면 그 자리로 당겨진 것 */
const after = s => { const k = real(s).findIndex(x => x.id === cur(s).id); return k < 0 ? s.i : k + 1 }
export const ranks = sc => { let at = 0; const l = Object.entries(sc).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.n - a.n); return l.map((x, i) => { if (!i || l[i - 1].n !== x.n) at = i + 1; return { ...x, at } }) }
const grade = s => {
  const { hit, opts } = read(cur(s).c)
  const sc = { ...s.sc }
  for (const id in s.votes) { const old = sc[id] ?? { t: s.names[id], n: 0 }; sc[id] = { ...old, n: old.n + (s.votes[id] === hit) } }
  return { ...s, phase: 'show', sc, endsAt: 0, counts: countVotes(s.votes, opts.length) }
}
const ask = (s, i) => ({ ...s, phase: 'ask', i, q: real(s)[i], votes: {}, names: {}, counts: [], endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 })

export default {
  id: 'exam',
  digits: true,
  save: ['title', 'list', 'secs'],
  // list { id, t 문제, c 보기 }, q 지금 문제, sc 점수 { 사람: { t, n } }
  init: () => ({ title: '', list: base(), secs: 20, phase: 'idle', i: 0, q: null, endsAt: 0, votes: {}, names: {}, counts: [], sc: {} }),
  demo() {
    const names = {}; const votes = {}; const sc = {}
    for (let k = 0; k < 46; k++) { const id = 'demo:demo' + k * 7; names[id] = fakeName((k * 7 * 37) % 400); votes[id] = [1, 1, 2, 1, 3, 0][k % 6]; sc[id] = { t: names[id], n: k % 3 } }
    return { title: '', list: base(), secs: 20, phase: 'ask', i: 0, endsAt: Date.now() + 9e3, votes, names, counts: [], sc }
  },
  demoPress: [3200, 6200],
  view(s) {
    const l = real(s)
    const v = { title: s.title, phase: s.phase, secs: s.secs, endsAt: s.endsAt, i: s.i, all: s.phase === 'idle' ? l.length : Math.max(l.length, s.i + 1), n: Object.keys(s.votes).length }
    if (s.phase === 'ask' || s.phase === 'show') { const { opts, hit } = read(cur(s).c); v.q = cur(s).t; v.opts = opts; if (s.phase === 'show') { v.hit = hit; v.counts = s.counts } }
    if (s.phase === 'end') { const r = ranks(s.sc); v.n = r.length; v.top = r.slice(0, 10); v.full = r.filter(x => x.n === v.all).length; v.best = r.filter(x => x.at === 1).length; v.avg = r.length ? Math.round((r.reduce((a, x) => a + x.n, 0) / r.length) * 10) / 10 : 0 }
    return v
  },
  open: s => s.phase === 'ask',
  chat(s, m) {
    if (s.phase !== 'ask') return s
    const votes = castVote(s.votes, m.id, readChoice(m.text, read(cur(s).c).opts))
    return votes === s.votes ? s : { ...s, votes, names: { ...s.names, [m.id]: m.name?.trim() || '익명' } }
  },
  say(s, rnd) { if (rnd() > .75) return null; const { opts, hit } = read(cur(s).c); return String(1 + (rnd() < .5 ? hit : Math.floor(rnd() * opts.length))) },
  rate: 12,
  tick(s, now, room, act) { if (s.phase !== 'ask' || !s.endsAt || now < s.endsAt + LATE) return s; act.sfx.hit(); return grade(s) },
  acts: ({ get, set, room, go, sfx }) => ({
    // 낼 문제가 하나도 없으면 기본 문제를 뒤에 붙임
    start: () => set(s => ask({ ...s, list: (real(s).length ? s.list : [...s.list, ...base()]).map(mixed), sc: {} }, 0)),
    close() { set(grade(get())); sfx.hit() },
    next: () => set(s => (after(s) < real(s).length ? ask(s, after(s)) : { ...s, phase: 'end' })),
    reset: () => set({ phase: 'idle', i: 0, q: null, votes: {}, names: {}, sc: {}, counts: [] }),
    draw() { const s = get(); const r = ranks(s.sc); toDraw({ room, go }, r.filter(x => x.n === r[0].n).map(({ id, t }) => ({ id, t }))) },
  }),
  bar(s, a) {
    const opts = [{ label: '제한 시간', v: s.secs, seg: [[10, '10초'], [20, '20초'], [40, '40초'], [0, '없음']], on: secs => a.set(retime(s.phase === 'ask', secs)) }]
    const left = s.phase === 'idle' ? [] : [{ icon: 'reset', tip: '처음으로', on: a.reset }]
    if (s.phase === 'ask') return { left, main: { label: '마감', on: a.close }, opts }
    if (s.phase === 'show') return { left, main: { label: after(s) < real(s).length ? '다음 문제' : '성적 보기', on: a.next }, opts }
    if (s.phase === 'end') return { left, main: { label: '새 모의고사', on: a.reset }, right: Object.keys(s.sc).length > 1 ? [{ word: '추첨', tip: '1등 중에서', on: a.draw }] : [], opts }
    return { main: { label: '시작', on: a.start }, opts }
  },
  line(v) {
    if (v.phase === 'end') return [v.top[0] && { t: '1등', v: v.top[0].t + (v.best > 1 ? ` 외 ${v.best - 1}명` : ''), on: true }, { t: '평균', v: `${v.avg} / ${v.all}` }]
    if (v.phase === 'idle') return [{ t: v.title.trim() || '모의고사', v: v.all + '문제' }]
    return [{ t: `${v.i + 1}번`, v: v.q }, v.phase === 'show' ? { v: v.opts[v.hit], on: true } : { t: '답안', v: v.n + '명' }]
  },
  side: { icon: 'list', tip: '문제' },
  Side: ({ s, act, close }) => html`<${Panel} title="문제" n=${real(s).length} close=${close} acts=${[{ icon: 'trash', tip: '모두 지우기', on: () => act.set({ list: [] }), off: !s.list.length }]}><${Listing} list=${s.list} on=${list => act.set({ list })} hint="문제 | 보기 / *정답 / 보기" sub=${{ k: 'c', hint: '보기 / *정답 / 보기', secret: true }} max=${100} /><//>`,

  Stage({ v, act }) {
    const S = useStage()
    const name = html`<${Field} v=${v} act=${act} k=title def="모의고사" max=${30} cls="cut" />`
    if (v.phase === 'idle') return html`<${Frame} area cls="t-exam" title=${name} side=${html`<${TimeEdit} secs=${v.secs} on=${act && (secs => act.set({ secs }))} />`}><p class="big pin many">${v.all}문제</p><//>`
    if (v.phase === 'end') {
      if (!v.top.length) return html`<${Frame} area cls="t-exam" title=${html`<span class="cut">${v.title.trim() || '모의고사'}</span>`}><p class="big pin many">0명</p><//>`
      const list = v.top.slice(0, S.mini ? 5 : 10)
      return html`<${Frame} area cls="t-exam" title=${html`<span class="cut">${v.title.trim() || '모의고사'}</span>`} side=${`평균 ${v.avg}점`} right=${!S.mini && v.full > 0 && `만점 ${v.full}명`}>
        <${Rows} w=${S.bw} h=${S.ah} cols=${list.length > 5 && !S.tall ? 2 : 1} max=${Math.min(S.h * .11, S.bw * .09)} rows=${list.map(x => ({ id: x.id, n: x.at, t: x.t, r: x.n + '점', on: x.at === 1 }))} /><//>`
    }
    const show = v.phase === 'show'
    const pct = show ? percents(v.counts) : []
    const cols = v.opts.length > 2 && !S.tall ? 2 : 1
    const H = Math.min(S.ah * .58, Math.ceil(v.opts.length / cols) * (S.mini ? 92 : 190))
    return html`<${Frame} area cls="t-exam" title=${`문제 ${v.i + 1} / ${v.all}`} say="채팅에 번호" side=${show ? '정답' : v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`} right=${!S.mini && v.n > 0 && html`<${Num} v=${v.n} />명`}>
      <${Text} key=${v.i} value=${v.q} w=${S.bw} h=${S.ah - H - (S.mini ? 24 : 50)} max=${S.h * .22} lh=${1.16} cls="pin" />
      <div class="a"><${Rows} w=${S.bw} h=${H} cols=${cols} gap=${S.mini ? 40 : 96} max=${S.mini ? 64 : 124} rows=${v.opts.map((t, i) => ({ id: i, n: i + 1, t, ...(show && { on: i === v.hit, dim: i !== v.hit, r: pct[i] + '%' }) }))} /></div><//>`
  },
  css: px(`
.t-exam { grid-template-columns: minmax(0, 1fr); }
.t-exam .a { position: absolute; left: 0; bottom: 0; }
.t-exam .many { margin: 0; position: absolute; left: 0; bottom: 0; font-size: 420u; }
.mini .t-exam .many { font-size: 200u; }
.tall .t-exam .many { font-size: 240u; }
`),
}
