// 초성 퀴즈. 초성만 보고 단어를 먼저 치는 사람이 점수
import { html, Frame, Text, Win, Rows, Remain, Panel, Listing, Secret, clock, u, fit, fitPara, useStage, item, px } from '../kit/ui.mjs'
import { mask, closed, hits, rhyme, twins } from '../lib/chosung.mjs'
import { addScore, ranking } from '../lib/score.mjs'
import { choseong } from '../lib/words.mjs'
import { randInt, shuffle } from '../lib/rand.mjs'
import DATA from '../data/chosung.mjs'
import { LATE, retime } from '../lib/late.mjs'

const HOLD = 4000   // 자동으로 다음 단어로 넘어가기까지
const SETS = [...Object.entries(DATA).map(([k, [t]]) => [k, t]), ['own', '내 단어']]
// 방송에 나가는 제목. 내 단어는 묶음 이름이 없음
const nameOf = k => DATA[k]?.[0] ?? '초성 퀴즈'
// 내 단어가 비었을 때의 본보기
const EG = ['딸기', '바나나', '복숭아', '파인애플', '블루베리']
const pool = s => (s.set === 'own' ? s.own.map(x => x.t.trim()).filter(t => /[가-힣]/.test(t)) : DATA[s.set][1])
const stock = s => (pool(s).length ? s : { ...s, own: [...s.own, ...EG.map(t => item(t))] })
const left = s => pool(s).filter(w => !s.used.includes(w))
const round = { w: '', shown: [], phase: 'ready', hit: null, alts: [], endsAt: 0, doneAt: 0, rank: false, rang: false }
const next = s => {
  const list = left(s)
  if (!list.length) return s
  // 내 단어는 적은 차례대로
  const w = s.set === 'own' ? list[0] : list[randInt(list.length)]
  return { ...s, ...round, w, used: [...s.used, w], phase: 'open', endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 }
}
const give = (s, id, t, w) => ({ ...s, phase: 'done', hit: { id, t, w }, doneAt: Date.now(), score: addScore(s.score, { id, name: t }) })

export default {
  id: 'chosung',
  save: ['set', 'own', 'secs', 'auto'],
  // w 지금 단어, shown 힌트로 연 자리 / alts 초성이 같은 다른 단어 (스트리머가 인정) / used 이미 낸 단어
  init: () => ({ set: 'food', own: [], secs: 30, auto: false, used: [], score: {}, ...round }),
  demo: () => ({ ...round, set: 'food', own: [], secs: 30, auto: false, w: '김치찌개', shown: [2], used: ['김치찌개'], phase: 'open', endsAt: Date.now() + 19e3,
    score: Object.fromEntries([['새벽고래', 5], ['민트수달', 3], ['겨울딸기', 2], ['구름감자', 1]].map(([t, n]) => ['demo-' + t, { t, n }])) }),
  // 단어는 끝난 뒤에만. 그전에는 초성과 연 글자만
  view: s => ({ phase: s.phase, set: s.set, own: s.set === 'own' ? pool(s).length : 0, cho: s.w && mask(s.w, s.shown), all: s.w && choseong(s.w), endsAt: s.endsAt, w: s.phase === 'done' ? s.hit?.w ?? s.w : '', who: s.phase === 'done' ? s.hit?.t ?? '' : '', rank: s.rank ? ranking(s.score, 10).map(({ t, n, at }) => ({ t, n, at })) : null }),
  demoPress: [4200, 7400],
  demoMs: 11000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const t = m.name?.trim() || '익명'
    const got = [s.w, ...twins(s.w, s.shown, pool(s))].find(w => hits(w, m.text))
    if (got) return give(s, m.id, t, got)
    const w = rhyme(s.w, m.text)
    if (!w || s.alts.some(x => x.w === w)) return s
    return { ...s, alts: [{ id: m.id, t, w }, ...s.alts].slice(0, 30) }
  },
  // 연습 채팅: 같은 묶음의 다른 단어를 치다가 가끔 맞힘
  say(s, rnd) {
    if (s.phase !== 'open') return null
    const x = rnd()
    if (x < .05) return s.w
    if (x > .5) return null
    const list = pool(s)
    const w = list[Math.floor(rnd() * list.length)]
    return !w || w === s.w || w.length > 14 ? null : w
  },
  rate: 4,
  tick(s, now, room, act) {
    if (s.phase === 'open' && s.endsAt && now >= s.endsAt + LATE) s = { ...s, phase: 'done', doneAt: now }
    if (s.phase !== 'done') return s
    if (!s.rang) { act.sfx[s.hit ? 'hit' : 'end'](); return { ...s, rang: true } }
    if (s.auto && !s.rank && now >= s.doneAt + HOLD) return left(s).length ? next(s) : Object.keys(s.score).length ? { ...s, rank: true } : s
    return s
  },

  acts: ({ get, set, sfx }) => ({
    pick: k => set({ set: k, used: [] }),
    next: () => set(next(get().phase === 'ready' ? stock(get()) : get())),
    say(w) { const s = get(); set({ ...s, ...round, w, used: [...s.used.filter(x => x !== w), w], phase: 'open', endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 }) },
    hint() { const s = get(); const list = closed(s.w, s.shown); if (list.length) { set({ shown: [...new Set([...s.shown, ...list[randInt(list.length)]])] }); sfx.pop() } },
    close: () => set({ phase: 'done', doneAt: Date.now() }),
    // 초성이 같은 다른 단어도 맞은 것으로
    allow(x) { const s = get(); if (!s.hit && s.phase !== 'ready') set({ ...give(s, x.id, x.t, x.w), rang: false }) },
    rank: () => set({ rank: !get().rank }),
    again: () => set({ ...round, used: [], score: {} }),
    mix: () => set({ own: shuffle(get().own) }),
  }),
  side: { icon: 'edit', tip: '단어', auto: false },
  Side({ s, act, close }) {
    const judge = !s.hit && s.phase !== 'ready' && s.alts.length > 0
    return html`<${Panel} title=${judge ? '다른 단어' : '내 단어'} n=${judge ? s.alts.length : s.own.length} close=${close} acts=${judge ? [] : [
      { icon: 'shuffle', tip: '섞기', on: act.mix, off: s.own.length < 2 }, { icon: 'trash', tip: '모두 지우기', on: () => act.set({ own: [] }), off: !s.own.length },
    ]} foot=${s.phase === 'open' && html`<${Secret} value=${s.w} />`}>${judge
      ? html`<ul class="t-chosung-s">${s.alts.map(x => html`<li key=${x.w}><span>${x.w}<small>${x.t}</small></span><button type="button" onClick=${() => act.allow(x)}>인정</button></li>`)}</ul>`
      : html`<${Listing} list=${s.own} on=${own => act.set({ own: own.map(x => ({ ...x, t: x.t.slice(0, 60) })) })} hint="단어" make=${item} cur=${s.own.find(x => x.t.trim() === s.w)?.id} done=${x => s.used.includes(x.t.trim())} pick=${x => /[가-힣]/.test(x.t) && (s.set === 'own' || act.set({ set: 'own', used: [] }), act.say(x.t.trim()))} tip="이 단어 내기" />`}<//>`
  },
  bar(s, a) {
    const opts = [
      { label: '제한 시간', v: s.secs, seg: [[15, '15초'], [30, '30초'], [60, '60초'], [0, '없음']], on: secs => a.set(retime(s.phase === 'open', secs)) },
      { label: '자동으로 넘기기', v: s.auto, on: auto => a.set({ auto }) },
    ]
    const back = { icon: 'reset', tip: '처음으로', on: a.again }
    const alt = !s.hit && s.alts[0] && { word: s.alts[0].w + ' 인정', tip: s.alts[0].t, on: () => a.allow(s.alts[0]) }
    if (s.phase === 'ready') return { main: { label: '시작', on: a.next }, opts }
    if (s.phase === 'open') return { left: [back, { icon: 'bulb', tip: '한 글자 열기', on: a.hint, off: !closed(s.w, s.shown).length }], main: { label: '정답 공개', on: a.close }, right: [alt], opts }
    const scored = Object.keys(s.score).length > 0
    const main = left(s).length ? { label: '다음 단어', on: a.next } : s.rank || !scored ? { label: '새 게임', on: a.again } : { label: '순위', on: a.rank }
    return { left: [back], main, right: [scored && { icon: 'trophy', tip: s.rank ? '정답으로' : '순위', on: a.rank, hot: s.rank || undefined }, !s.rank && alt], opts }
  },
  line: v => (v.rank ? v.rank.slice(0, 3).map((x, i) => ({ t: x.t, v: x.n, on: !i })) : v.phase === 'done' ? [{ t: v.who, v: v.w, on: true }] : v.phase === 'open' ? [{ t: nameOf(v.set), v: v.cho }, v.endsAt > 0 && { v: clock(Math.max(0, v.endsAt - Date.now())) }] : [{ t: '초성 퀴즈', v: SETS.find(x => x[0] === v.set)?.[1] }]),

  Stage({ v, act }) {
    const S = useStage()
    if (v.rank) return html`<${Rank} list=${v.rank} />`
    if (v.phase === 'ready') return html`<${Frame} area title="초성 퀴즈"><${Rows} w=${S.bw} h=${S.ah} cols=${S.tall ? 1 : 2} max=${S.tall ? 100 : 124} rows=${SETS.map(([k, t]) => ({ id: k, t, sub: k === 'own' && v.set === k && v.own > 0 ? v.own + '개' : '', on: v.set === k, click: act && (() => act.pick(k)) }))} /><//>`
    if (v.phase === 'done') return long(v.w) ? html`<${Frame} area flip cls="t-chosung" title=${nameOf(v.set)}><div class="mid pin"><${Text} value=${v.w} w=${S.bw} h=${S.ah - (v.who ? (S.mini ? 90 : 150) : 0)} max=${S.h * .28} lh=${1.16} />${v.who && html`<p class="who cut">${v.who}</p>`}</div><//>`
      : html`<${Win} title=${nameOf(v.set)} t=${v.w} sub=${v.who} />`
    // 힌트로 글자가 바뀌어도 크기가 그대로이게 모두 열린 글자로 보고 잼
    const all = v.all.replace(/[ㄱ-ㅎ]/g, '가')
    const max = Math.min(S.h * (S.tall ? .3 : .52), ...all.split(/\s+/).map(w => fit(w, S.bw, 2000)))
    const fs = fitPara(all, all.includes(' ') ? S.bw * .93 : S.bw + 4, S.ah, { max, tight: -.045, lh: 1.12 })
    return html`<${Frame} area cls="t-chosung" title=${nameOf(v.set)} say="채팅에 정답" side=${v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`}>
      <div class="mid pin" key=${v.all}><p class="txt cho" style=${`font-size:${u(fs)}`}>${v.cho.split(/\s+/).map((w, i) => html`${i ? ' ' : ''}<span key=${i} class=${/^[ㅆㅉ]/.test(w) ? 'jj' : /^[ㄱ-ㅎ]/.test(w) ? 'j' : ''}>${w}</span>`)}</p></div>
    <//>`
  },
  css: px(`
.t-chosung .mid { position: absolute; inset: 0; display: grid; align-content: center; }
.t-chosung .rws .cut { letter-spacing: -.03em; }
.t-chosung .cho { letter-spacing: -.045em; word-spacing: .26em; line-height: 1.12; }
.t-chosung .cho span { display: inline-block; }
/* 글자 왼쪽에 빈 만큼 당겨 제목과 줄을 맞춤. ㅆ 과 ㅉ 은 거의 꽉 참 */
.t-chosung .cho .j { margin-left: -.12em; }
.t-chosung .cho .jj { margin-left: -.05em; }
.t-chosung .who { font-size: 104u; letter-spacing: -.04em; margin-top: 44u; }
.mini .t-chosung .who { font-size: 60u; margin-top: 24u; }
.t-chosung-s li { justify-content: space-between; padding: 9px 0; }
.t-chosung-s li span { min-width: 0; overflow-wrap: anywhere; }
.t-chosung-s small { display: block; font-size: 14px; color: var(--fg2); font-weight: 600; margin-top: 3px; }
.t-chosung-s button { flex: none; padding: 8px 0 8px 14px; font-weight: 600; color: var(--fg2); }
.t-chosung-s button:hover, .t-chosung-s button:focus-visible { color: var(--fg); }
`),
}

const long = w => [...w.replace(/\s/g, '')].length > 9

/** 점수 순위. 줄이 곧 막대이고 1등만 뒤집힘. 차례가 곧 등수라 번호는 안 적음 */
function Rank({ list }) {
  const S = useStage()
  const most = S.mini ? 5 : 10
  const cols = list.length > 5 && !S.tall && !S.mini ? 2 : 1
  return html`<${Frame} area cls="t-chosung" title="순위"><${Rows} w=${S.bw} h=${S.ah} cols=${cols} max=${S.tall ? 96 : 120} rows=${list.slice(0, most).map((x, i) => ({ id: x.t + i, t: x.t, r: x.n, on: x.at === 1, p: x.n / list[0].n * (cols > 1 ? 1 : .8) }))} /><//>`
}
