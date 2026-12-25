// 퀴즈쇼. 채팅이 답을 치고 먼저 맞힌 사람이 점수
import { html, Frame, Call, Text, Win, Rows, Remain, Panel, IcBtn, clock, u, fit, useState, useStage, item, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { readLine, answers, right, choices, worth } from '../lib/quizshow.mjs'
import { readChoice } from '../lib/tally.mjs'
import { addScore, ranking } from '../lib/score.mjs'
import { shuffle } from '../lib/rand.mjs'
import DATA from '../data/quizshow.mjs'
import { LATE, retime } from '../lib/late.mjs'

const base = () => shuffle(DATA).map(l => { const { t, a } = readLine(l); return item(t, { a, mix: true }) })
const good = q => !!q.t.trim() && answers(q)[0].length > 0
const nextOf = s => s.qs.find(q => good(q) && !s.used[q.id])
const none = { phase: 'ready', q: null, opt: null, no: 0, used: {}, tried: {}, got: {}, names: [], hit: 0, score: {}, rank: false, rang: false, endsAt: 0 }

export default {
  id: 'quizshow',
  digits: true,
  save: ['qs', 'mode', 'secs'],
  // opt 보기 / tried 고르는 문제에 이미 답한 사람 / got 이번 문제를 맞힌 사람, names 앞선 셋, hit 맞힌 수 / rank 순위 화면
  init: () => ({ qs: base(), mode: 'first', secs: 20, ...none }),
  demo: () => {
    const q = item('원숭이도 떨어질 때가 있는 곳은?', { a: '나무' })
    const score = Object.fromEntries([['새벽고래', 4], ['구름감자', 3], ['겨울딸기', 2], ['라면참새', 2], ['노을젤리', 1], ['민트수달', 1]].map(([t, n]) => ['demo-' + t, { t, n }]))
    return { ...none, qs: [q, ...base()], mode: 'first', secs: 20, used: { [q.id]: 1 }, q, no: 14, phase: 'open', endsAt: Date.now() + 14e3, score }
  },
  // 정답은 끝난 뒤에만, 점수표는 순위 화면에서만
  view: s => ({ phase: s.phase, no: s.no, t: s.q?.t ?? '', opt: s.opt, mode: s.mode, endsAt: s.endsAt, hit: s.hit, ans: s.phase === 'done' ? answers(s.q)[0][0] ?? '' : '', names: s.phase === 'done' ? s.names : [], rank: s.rank ? ranking(s.score, 10).map(({ t, n, at }) => ({ t, n, at })) : null }),
  demoPress: [4200, 7400],
  demoMs: 11000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open' || s.got[m.id]) return s
    let ok
    if (s.opt) {
      // 고르는 문제는 한 사람 한 번
      const i = readChoice(m.text, s.opt)
      if (i < 0 || s.tried[m.id]) return s
      ok = right(s.q, s.opt[i])
      if (!ok) return { ...s, tried: { ...s.tried, [m.id]: 1 } }
    } else ok = right(s.q, m.text)
    if (!ok) return s
    const t = m.name?.trim() || '익명'
    const n = s.mode === 'all' ? worth(s.hit) : 1
    return { ...s, phase: s.mode === 'all' ? 'open' : 'done', got: { ...s.got, [m.id]: n }, names: s.names.length < 3 ? [...s.names, t] : s.names, hit: s.hit + 1, score: addScore(s.score, { id: m.id, name: t }, n) }
  },
  // 연습 채팅: 시간이 갈수록 맞는 답이 늘어남. 틀린 답은 다른 문제의 답
  say(s, rnd) {
    if (s.phase !== 'open') return null
    const x = rnd()
    if (s.opt) return x < .5 ? String(1 + Math.floor(rnd() * s.opt.length)) : null
    if (x < (s.mode === 'all' ? .3 : .05)) return answers(s.q)[0][0]
    if (x > .5) return null
    return answers(s.qs[Math.floor(rnd() * s.qs.length)])[0][0] ?? null
  },
  rate: 4,
  tick(s, now, room, act) {
    if (s.phase === 'open' && s.endsAt && now >= s.endsAt + LATE) s = { ...s, phase: 'done' }
    if (s.phase !== 'done' || s.rang) return s
    act.sfx[s.hit ? 'hit' : 'end']()
    return { ...s, rang: true }
  },

  acts: ({ get, set }) => {
    const ask = q => { const s = get(); if (q && good(q)) set({ ...none, qs: s.qs, q, opt: choices(q), used: { ...s.used, [q.id]: 1 }, no: s.no + 1, phase: 'open', score: s.score, endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 }) }
    return {
      // 낼 문제가 하나도 없으면 기본 문제를 뒤에 붙임
      next() { if (!get().qs.some(good)) set({ qs: [...get().qs, ...base()], used: {} }); ask(nextOf(get())) },
      pick: ask,
      close: () => set({ phase: 'done' }),
      rank: () => set({ rank: !get().rank }),
      again: () => set(none),
      // 새로 넣은 문제가 먼저 나오게 앞으로
      add(ts) { const qs = ts.map(readLine).filter(x => x.t).map(({ t, a }) => item(t, { a })); if (qs.length) set({ qs: [...qs, ...get().qs].slice(0, 2000) }) },
      put(id, p) { const s = get(); const qs = s.qs.map(x => (x.id === id ? { ...x, ...p } : x)); set({ qs, q: s.q && (qs.find(x => x.id === s.q.id) ?? s.q) }) },
      drop: id => set({ qs: get().qs.filter(x => x.id !== id) }),
      mix: () => set({ qs: shuffle(get().qs) }),
      base: () => set({ qs: base(), used: {} }),
      clear: () => set({ qs: [], used: {} }),
    }
  },
  side: { icon: 'list', tip: '문제' },
  Side: ({ s, act, close }) => html`<${Panel} title="문제" n=${s.qs.length} close=${close} acts=${[
    s.qs.length ? { icon: 'shuffle', tip: '섞기', on: act.mix } : { icon: 'book', tip: '기본 문제', on: act.base },
    { icon: 'trash', tip: '모두 지우기', on: act.clear, off: !s.qs.length },
  ]}><${Sheet} s=${s} act=${act} /><//>`,
  bar(s, a) {
    const opts = [
      { label: '점수', v: s.mode, seg: [['first', '첫 정답만'], ['all', '맞힌 사람 모두']], on: mode => a.set({ mode }) },
      { label: '제한 시간', v: s.secs, seg: [[10, '10초'], [20, '20초'], [30, '30초'], [0, '없음']], on: secs => a.set(retime(s.phase === 'open', secs)) },
    ]
    const back = { icon: 'reset', tip: '처음으로', on: a.again }
    if (s.phase === 'ready') return { main: { label: '시작', on: a.next }, opts }
    if (s.phase === 'open') return { left: [back], main: { label: '정답 공개', on: a.close }, opts }
    const scored = Object.keys(s.score).length > 0
    const main = nextOf(s) ? { label: '다음 문제', on: a.next } : s.rank || !scored ? { label: '새 퀴즈', on: a.again } : { label: '순위', on: a.rank }
    return { left: [back], main, right: scored ? [{ icon: 'trophy', tip: s.rank ? '정답으로' : '순위', on: a.rank, hot: s.rank || undefined }] : [], opts }
  },
  line: v => (v.rank ? v.rank.slice(0, 3).map((x, i) => ({ t: x.t, v: x.n, on: !i })) : v.phase === 'done' ? [{ t: who(v), v: v.ans, on: true }] : v.phase === 'open' ? [{ t: v.t, v: v.endsAt ? clock(Math.max(0, v.endsAt - Date.now())) : '' }] : [{ t: '퀴즈쇼' }]),

  Stage({ v }) {
    const S = useStage()
    if (v.rank) return html`<${Rank} list=${v.rank} />`
    if (v.phase === 'ready') return html`<${Frame} title="퀴즈쇼"><${Call} v=${{ w: '정답' }} k="w" /><//>`
    if (v.phase === 'done') {
      // 문제가 제목 자리로 올라가고 답이 화면 가득
      const fs = fit(v.t, S.bw, S.mini ? 52 : 72, 0, 600, -.03)
      // 이름이 길어 한 줄에 안 들어가면 앞선 사람부터 들어가는 만큼만
      const lo = S.mini ? 34 : 56
      const by = [3, 2, 1].map(n => who(v, n)).find((t, i) => i === 2 || (width100(t, 600, -.04) * lo) / 98 <= S.bw)
      return html`<${Win} title=${fs < (S.mini ? 34 : 48) ? `문제 ${v.no}` : html`<span style=${`font-size:${u(fs)};white-space:nowrap`}>${v.t}</span>`} t=${v.ans} sub=${by && html`<span class="cut" style=${`font-size:${u(fit(by, S.bw, S.mini ? 60 : 104, lo, 600, -.04))}`}>${by}</span>`} cls="t-quizshow" />`
    }
    const n = v.opt?.length ?? 0
    const cols = n > 3 && !S.tall ? 2 : 1
    const low = n ? Math.min(S.ah * .58, Math.ceil(n / cols) * (S.mini ? 92 : 190)) : 0
    const top = S.ah - low - (n ? (S.mini ? 24 : 50) : 0)
    return html`<${Frame} area cls="t-quizshow" title=${`문제 ${v.no}`} side=${v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`} say=${n ? '채팅에 번호' : '채팅에 정답'} right=${v.mode === 'all' && v.hit > 0 && `${v.hit.toLocaleString('ko-KR')}명 정답`}>
      <div class="q pin" key=${v.no} style=${`height:${u(top)}`}><${Text} value=${v.t} w=${S.bw} h=${top} max=${S.h * .27} lh=${1.16} /></div>
      ${n > 0 && html`<div class="opt"><${Rows} w=${S.bw} h=${low} cols=${cols} max=${S.mini ? 64 : 124} rows=${v.opt.map((t, i) => ({ id: i, n: i + 1, t }))} /></div>`}
    <//>`
  },
  css: px(`
.t-quizshow .q { position: absolute; inset: 0 0 auto; display: grid; align-content: center; }
.t-quizshow .opt { position: absolute; inset: auto 0 0; }
.t-quizshow .rws .cut { letter-spacing: -.03em; }
.t-quizshow .winr { grid-template-columns: minmax(0, 1fr); }
.t-quizshow .winr .cut { display: block; }
.t-quizshow-s .add { position: sticky; top: 0; z-index: 1; background: var(--pop); }
`),
}

/** 맞힌 사람. "새벽고래, 구름감자 외 12명" */
function who(v, n = 3) {
  const list = v.names.slice(0, n)
  return list.join(', ') + (v.hit > list.length ? ` 외 ${(v.hit - list.length).toLocaleString('ko-KR')}명` : '')
}

/** 점수 순위. 줄이 곧 막대이고 1등만 뒤집힘. 차례가 곧 등수라 번호는 안 적음 */
function Rank({ list }) {
  const S = useStage()
  const most = S.mini ? 5 : 10
  const cols = list.length > 5 && !S.tall && !S.mini ? 2 : 1
  return html`<${Frame} area cls="t-quizshow" title="순위"><${Rows} w=${S.bw} h=${S.ah} cols=${cols} max=${S.tall ? 96 : 120} rows=${list.slice(0, most).map((x, i) => ({ id: x.t + i, t: x.t, r: x.n, on: x.at === 1, p: x.n / list[0].n * (cols > 1 ? 1 : .8) }))} /><//>`
}

/** 문제 목록. 답 칸에는 "답, 다른 답 | 보기1, 보기2" 가 그대로 */
function Sheet({ s, act }) {
  const [fresh, setFresh] = useState('')
  const [see, setSee] = useState(null)
  const add = ts => { act.add(ts); setFresh('') }
  return html`<ul class="lst t-quizshow-s">
    <li class="add"><input value=${fresh} placeholder="문제 | 답 | 보기, 보기" aria-label="새 문제" onInput=${e => setFresh(e.target.value)} onKeyDown=${e => e.key === 'Enter' && !e.isComposing && fresh.trim() && add([fresh])}
      onPaste=${e => { const ts = e.clipboardData.getData('text').split(/\r?\n/).filter(x => x.trim()); if (ts.length > 1) { e.preventDefault(); add(ts) } }} /></li>
    ${s.qs.map(x => html`<li key=${x.id} class=${(s.q?.id === x.id ? 'cur' : '') + (s.used[x.id] ? ' done' : '')}>
      <div><input value=${x.t} aria-label="문제" onInput=${e => act.put(x.id, { t: e.target.value })} /><input class=${'sub' + (see !== x.id && x.a ? ' hid' : '')} value=${x.a} placeholder="답" aria-label="답" onFocus=${() => setSee(x.id)} onBlur=${() => setSee(null)} onInput=${e => act.put(x.id, { a: e.target.value })} /></div>
      <${IcBtn} n="close" aria-label="빼기" on=${() => act.drop(x.id)} />
      <${IcBtn} n="play" tip="이 문제 내기" off=${!good(x)} on=${() => act.pick(x)} /></li>`)}</ul>`
}
