// 훈민정음. 초성에 맞는 단어를 채팅이 겹치지 않게 쌓음
import { html, Frame, Edit, Num, Rows, Split, Remain, Panel, IcBtn, clock, u, fit, fitWall, useState, useStage, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { fitCount } from '../lib/crop.mjs'
import { readCho, wordsIn } from '../lib/hunmin.mjs'
import { ranking } from '../lib/score.mjs'
import { randInt } from '../lib/rand.mjs'
import DATA from '../data/hunmin.mjs'
import { LATE, retime } from '../lib/late.mjs'

const TOP = 2000
const SHOW = 160    // 단어 벽에 보낼 수. 가장 작은 글자로도 이만큼은 못 보임
const pickCho = (len, not) => { const list = Object.keys(DATA).filter(k => k.length === len && k !== not); return list[randInt(list.length)] }
/** 많이 낸 사람. 같으면 먼저 낸 사람이 위 */
function makers(words, max) {
  const sc = {}
  for (let i = words.length - 1; i >= 0; i--) (sc[words[i].id] ??= { t: words[i].t, n: 0 }).n++
  return ranking(sc, max).map(({ t, n, at }) => ({ t, n, at }))
}

export default {
  id: 'hunmin',
  // words 새것이 앞. { w 단어, id, t 낸 사람 } / ban 스트리머가 뺀 말. 그 판에서는 다시 안 받음
  init: () => ({ cho: pickCho(2), len: 2, words: [], ban: [], phase: 'ask', secs: 60, endsAt: 0 }),
  demo: () => {
    const N = ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '민트수달', '새벽고래', '겨울딸기', '새벽고래']
    return { cho: 'ㄱㅅ', len: 2, words: ['감사', '교실', '간식', '기술', '국수', '고생', '가수', '계산', '구슬', '교수', '검사'].map((w, i) => ({ w, id: 'demo-' + N[i % 9], t: N[i % 9] })), ban: [], phase: 'open', secs: 60, endsAt: Date.now() + 41e3 }
  },
  view: s => ({ cho: s.cho, phase: s.phase, endsAt: s.endsAt, n: s.words.length, words: s.phase === 'open' ? s.words.slice(0, SHOW).map(x => x.w) : [], top: s.phase === 'done' ? makers(s.words, 8) : [] }),
  demoPress: [7600],
  demoMs: 11000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open' || s.words.length >= TOP) return s
    const fresh = wordsIn(m.text, s.cho).filter(w => !s.ban.includes(w) && !s.words.some(x => x.w === w))
    if (!fresh.length) return s
    const t = m.name?.trim() || '익명'
    return { ...s, words: [...fresh.map(w => ({ w, id: m.id, t })).reverse(), ...s.words] }
  },
  say(s, rnd) {
    if (s.phase !== 'open') return null
    const list = DATA[s.cho]
    const x = rnd()
    if (x < .5 && list) return list[Math.floor(rnd() * list.length)]
    return x > .94 ? ['어렵다', '생각이 안 나', '아까 나왔어'][Math.floor(rnd() * 3)] : null
  },
  rate: 2.4,
  tick(s, now, room, act) {
    if (s.phase !== 'open' || !s.endsAt || now < s.endsAt + LATE) return s
    act.sfx.end()
    return { ...s, phase: 'done' }
  },

  acts: ({ get, set, sfx }) => ({
    cho: t => { const cho = readCho(t); if (cho.length > 1 && cho !== get().cho) set({ cho, len: cho.length === 3 ? 3 : 2 }) },
    mix: () => set({ cho: pickCho(get().len, get().cho) }),
    len: len => set({ len, ...(get().phase === 'ask' ? { cho: pickCho(len) } : {}) }),
    start() { set({ phase: 'open', words: [], ban: [], endsAt: get().secs ? Date.now() + get().secs * 1000 : 0 }); sfx.pop() },
    close() { set({ phase: 'done' }); sfx.end() },
    // 없는 말은 빼고, 이 판에서는 다시 안 받음
    drop: w => set({ words: get().words.filter(x => x.w !== w), ban: [...get().ban, w] }),
    again: () => set({ phase: 'ask', words: [], ban: [], endsAt: 0, cho: pickCho(get().len, get().cho) }),
    back: () => set({ phase: 'ask', words: [], ban: [], endsAt: 0 }),
  }),
  side: { icon: 'list', tip: '나온 단어', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="나온 단어" n=${s.words.length} close=${close}><ul>${s.words.slice(0, 400).map(x => html`<li key=${x.w}><span class="txtb">${x.w}<small>${x.t}</small></span><${IcBtn} n="close" tip="빼기" on=${() => act.drop(x.w)} /></li>`)}</ul><//>`,
  bar(s, a) {
    const opts = [
      { label: '무작위 초성', v: s.len, seg: [[2, '둘'], [3, '셋']], on: a.len },
      { label: '제한 시간', v: s.secs, seg: [[30, '30초'], [60, '60초'], [120, '2분'], [0, '없음']], on: secs => a.set(retime(s.phase === 'open', secs)) },
    ]
    if (s.phase === 'ask') return { left: [{ icon: 'shuffle', tip: '다른 초성', on: a.mix }], main: { label: '시작', on: a.start }, opts }
    if (s.phase === 'open') return { left: [{ icon: 'reset', tip: '처음으로', on: a.back }], main: { label: '마감', on: a.close }, opts }
    return { left: [{ icon: 'reset', tip: '같은 초성으로', on: a.back }], main: { label: '다음 초성', on: a.again }, opts }
  },
  line: v => (v.phase === 'done' ? [{ v: `${v.cho} ${v.n}개`, on: true }, v.top[0] && { t: v.top[0].t, v: v.top[0].n }] : v.phase === 'open' ? [{ v: v.cho }, v.words[0] && { v: v.words[0], on: true }, { v: v.n + '개' }, v.endsAt > 0 && { v: clock(Math.max(0, v.endsAt - Date.now())) }] : [{ t: '훈민정음', v: v.cho }]),

  Stage({ v, act }) {
    const S = useStage()
    if (v.phase === 'done') return html`<${Done} v=${v} />`
    // 첫 단어가 오기 전에는 초성이 화면 가득. 오면 위로 줄고 아래가 단어 벽. 막 들어온 것만 뒤집힘
    const ask = v.phase === 'ask'
    const full = !v.words.length
    const head = full ? S.ah : S.mini ? 118 : S.tall ? 260 : 210
    const big = Math.min(S.ah * (S.tall ? .4 : 1.04), fit('가'.repeat(Math.max(2, v.cho.length)), S.bw * 1.06, 2000))
    const h = S.ah - head - (S.mini ? 26 : 56)
    const lo = S.mini ? 34 : 48
    const fs = full ? 0 : fitWall(v.words, S.bw * .98, h - (S.mini ? 6 : 14), S.mini ? 64 : 116, lo)
    // 넘치면 온 줄까지만
    const k = fs > lo ? v.n : fitCount(v.words.map(t => width100(t, 600, -.03) / 100), S.bw, h, fs, v.n)
    return html`<${Frame} area cls="t-hunmin" title="훈민정음" say="채팅에 단어" side=${!ask && v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`} right=${v.n > 0 && html`<${Num} v=${v.n} />개`}>
      <div class="cho" onfocusin=${e => e.target.select?.()} onClick=${e => e.target.select?.()} style=${`height:${u(head)};font-size:${u(full ? big : head / .8)}`}>${ask && act ? html`<${Cho} v=${v} act=${act} />` : html`<span>${v.cho}</span>`}</div>
      ${!full && html`<div class="wall" style=${`height:${u(h)};font-size:${u(fs)}`}>${v.words.slice(0, k).map((w, i) => (act ? html`<button type="button" key=${w} class=${i ? '' : 'k'} aria-label=${w + ' 빼기'} onClick=${() => act.drop(w)}>${w}</button>` : html`<span key=${w} class=${i ? '' : 'k'}>${w}</span>`))}${k < v.n && html`<span key="more">외 ${(v.n - k).toLocaleString('ko-KR')}개</span>`}</div>`}
    <//>`
  },
  css: px(`
.t-hunmin .cho { position: absolute; inset: 0 auto auto; display: grid; align-content: center; letter-spacing: -.045em; line-height: 1; white-space: nowrap; margin-left: max(-.12em, var(--pad) * -.96); transition: font-size .45s var(--ease), height .45s var(--ease); }
.t-hunmin .cho .ed { padding: 0; margin: 0; max-width: none; }
.t-hunmin .cho .ed:hover, .t-hunmin .cho .ed:focus { background: none; }
.t-hunmin .cho .ed:hover:not(:focus) { color: var(--fg2); }
.t-hunmin .wall { inset: auto calc(var(--pad) * -.25) 0; padding: .16em calc(var(--pad) * .25) 0; letter-spacing: -.03em; }
.t-hunmin .wall button:hover, .t-hunmin .wall button:focus-visible { text-decoration: line-through; text-decoration-thickness: .08em; }
.t-hunmin .n { font-variant-numeric: proportional-nums; margin-left: -.04em; white-space: nowrap; letter-spacing: -.045em; line-height: .84; }
.t-hunmin .n i { font-style: normal; font-size: .4em; margin-left: .1em; letter-spacing: -.03em; }
.t-hunmin .mid { position: absolute; inset: 0; display: grid; align-content: center; }
.t-hunmin .j { margin-left: -.12em; }
.t-hunmin .rws .cut { letter-spacing: -.03em; }
.t-hunmin .one { margin-top: 28u; letter-spacing: -.04em; }
@media (prefers-reduced-motion: reduce) { .t-hunmin .cho { transition: none; } }
`),
}

/** 고칠 때는 다 치고 나서 초성만 추림 (치는 도중에 바꾸면 한글이 끊김) */
function Cho({ v, act }) {
  const [t, set] = useState(null)
  const done = () => { if (t != null) act.cho(t); set(null) }
  return html`<${Edit} value=${t ?? v.cho} on=${set} label="초성" max=${6} onBlur=${done} />`
}

/** 끝. 왼쪽에 모은 수, 오른쪽에 많이 낸 사람. 작은 판은 1등만 아래에 */
function Done({ v }) {
  const S = useStage()
  const n = v.n.toLocaleString('ko-KR')
  const top = v.top.slice(0, S.mini ? 1 : S.tall ? 5 : 6)
  const wide = width100(n.replace(/\d/g, '0'), 600, -.045) / 100 + .5   // 뒤의 "개" 까지
  const count = (w, h) => html`<div class="mid"><div class="n pin" style=${`font-size:${u(Math.min(h * .8, w / wide))}`}>${n}<i>개</i></div>${S.mini && top[0] && html`<p class="one cut" style=${`font-size:${u(fit(top[0].t + ' ' + top[0].n, S.bw, 60, 34, 600, -.04))}`}>${top[0].t} ${top[0].n}</p>`}</div>`
  const rows = (w, h) => { const tall = Math.min(h, top.length * 170); return html`<div class="mid"><${Rows} w=${w} h=${tall} max=${98} rows=${top.map((x, i) => ({ id: x.t + i, t: x.t, r: x.n, p: x.n / top[0].n }))} /></div>` }
  return html`<${Frame} area flip cls="t-hunmin" title=${html`<span class="j">${v.cho}</span>`}>${S.mini ? count(S.bw, S.ah * .8) : html`<${Split} at=${S.tall ? .4 : .46} a=${count} b=${top.length > 0 && rows} />`}<//>`
}
