// 타자 대결. 셋을 세고 문장이 열리면 똑같이 친 순서대로 들어옴
import { html, Frame, Text, Rows, Split, Call, Huge, Panel, Listing, u, fit, useStage, useNow, px } from '../kit/ui.mjs'
import { cells } from '../lib/wordle.mjs'
import { plain } from '../lib/words.mjs'
import { norm } from '../lib/tally.mjs'
import { shuffle } from '../lib/rand.mjs'
import LINES from '../data/typing.mjs'

const READY = 3000
/** 자판을 누르는 횟수. 겹모음과 겹받침은 두 번, 빈칸과 부호는 한 번 */
export const strokes = t => [...norm(t)].reduce((n, c) => n + (cells(c).length || 1), 0)
/** 분당 타수 */
export const speed = (t, ms) => Math.round((strokes(t) * 60000) / Math.max(300, ms))
export const same = (a, b, loose) => (loose ? !!plain(a) && plain(a) === plain(b) : norm(a).replace(/\s+/g, ' ') === norm(b).replace(/\s+/g, ' '))
const sec = ms => (ms / 1000).toFixed(ms < 99950 ? 2 : 0) + '초'
/** 다음 문장. 직접 쓴 것이 남아 있으면 쓴 차례대로, 다 쓰면 묶음에서 섞어서 */
function pick(s, id) {
  const own = s.mine.find(x => x.id === id) ?? s.mine.find(x => x.t.trim() && !s.used.includes(x.id))
  if (own?.t.trim()) return { text: own.t.trim(), cur: own.id, used: [...s.used.filter(x => x !== own.id), own.id] }
  const left = s.left.length ? s.left : shuffle(LINES.map((_, i) => i))
  return { text: LINES[left[0]], cur: null, left: left.slice(1) }
}

export default {
  id: 'typing',
  save: ['mine', 'size', 'loose'],
  // at 문장이 열리는 시각, list 들어온 차례 { id, t, ms, n 분당 타수 }, lag 방송이 늦는 만큼 (초) 시간에서 뺌
  init: () => ({ phase: 'idle', size: 5, loose: true, lag: 0, mine: [], used: [], left: [], text: '', cur: null, at: 0, list: [] }),
  demo: () => {
    const text = '고양이가 키보드 위에 누워서 비켜 주지 않는다'
    return { phase: 'run', size: 5, loose: true, lag: 0, mine: [], used: [], left: [], text, cur: null, at: Date.now() - 6400, list: [['민트수달', 4870], ['새벽고래', 5930]].map(([t, ms], i) => ({ id: 'x' + i, t, ms, n: speed(text, ms) })) }
  },
  demoMs: 9000,
  // 문장은 열린 뒤에만 보냄
  view: s => ({ phase: s.phase, size: s.size, at: s.at, text: s.phase === 'run' || s.phase === 'done' ? s.text : '', list: s.list.map(({ t, ms, n }) => ({ t, ms, n })) }),

  open: s => s.phase === 'run',
  chat(s, m) {
    if (s.phase !== 'run' || s.list.some(x => x.id === m.id) || !same(m.text, s.text, s.loose)) return s
    const ms = Math.max(300, m.at - s.at - s.lag * 1000)
    const list = [...s.list, { id: m.id, t: m.name, ms, n: speed(s.text, ms) }]
    return { ...s, list, phase: list.length >= s.size ? 'done' : 'run' }
  },
  // 연습 채팅: 몇은 잘못 치고, 열리고 조금 지나야 맞는 글이 옴
  say(s, rnd) {
    const x = rnd()
    if (Date.now() - s.at < 4000 + rnd() * 5000) return x < .3 ? s.text.slice(0, 2 + Math.floor(rnd() * 6)) : null
    return x < .12 ? s.text : x < .2 ? s.text.replace(/\s/g, '') : x < .6 ? s.text.replace(/[는을이가]/, 'ㄴ') : null
  },
  rate: 2,
  tick(s, now, room, act) {
    if (s.phase !== 'count' || now < s.at) return s
    act?.sfx.hit()
    return { ...s, phase: 'run' }
  },

  acts: ({ get, set, sfx }) => ({
    start(id) { set(s => ({ ...s, ...pick(s, id), phase: 'count', at: Date.now() + READY, list: [] })); sfx.count() },
    close() { set(s => ({ ...s, phase: s.list.length ? 'done' : 'idle' })); if (get().list.length) sfx.hit() },
    back: () => set({ phase: 'idle', list: [] }),
    size: size => set(s => ({ ...s, size, phase: s.phase === 'run' && s.list.length >= size ? 'done' : s.phase, list: s.list.slice(0, size) })),
  }),
  side: { icon: 'edit', tip: '직접 쓰는 문장', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="문장" n=${s.mine.length} close=${close}><${Listing} list=${s.mine} on=${mine => act.set({ mine })} hint="문장" cur=${s.cur} done=${x => s.used.includes(x.id)} pick=${x => x.t.trim() && act.start(x.id)} tip="이 문장으로 시작" /><//>`,
  bar(s, a) {
    const opts = [
      { label: '몇 명까지', v: s.size, seg: [[3, '3'], [5, '5'], [10, '10']], on: a.size },
      { label: '띄어쓰기와 부호 무시', v: s.loose, on: loose => a.set({ loose }) },
      { label: '방송 지연', v: s.lag, step: { min: 0, max: 20, unit: '초' }, on: lag => a.set({ lag }) },
    ]
    if (s.phase === 'idle') return { main: { label: '시작', on: () => a.start() }, opts }
    if (s.phase === 'done') return { left: [{ icon: 'reset', tip: '처음으로', on: a.back }], main: { label: '다음 문장', on: () => a.start() }, opts }
    return { left: [{ icon: 'reset', tip: '처음으로', on: a.back }], main: { label: '마감', on: a.close, off: s.phase === 'count' }, opts }
  },
  line: v => (v.phase === 'done' ? [{ t: v.list[0].t, v: sec(v.list[0].ms), on: true }] : v.phase === 'run' ? [{ t: v.text }] : [{ t: '타자 대결', v: v.phase === 'count' ? Math.max(1, Math.ceil((v.at - Date.now()) / 1000)) : null }]),

  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.phase === 'count', 60)
    const n = v.list.length
    if (v.phase === 'idle') return html`<${Frame} title="타자 대결" side=${`${v.size}명까지`}><${Call} v=${{ word: '똑같이' }} pre="시작하면 채팅에" /><//>`
    if (v.phase === 'count') { const t = String(Math.max(1, Math.ceil((v.at - now) / 1000))); return html`<${Frame} title="타자 대결"><${Huge} key=${t} t=${t} cls="pin" tall=${1.05} /><//>` }
    if (v.phase === 'done') return html`<${Result} v=${v} />`
    // 줄이 다 안 들어가면 막 들어온 쪽을 보여 줌. 빈 자리는 번호만
    const slots = k => Array.from({ length: Math.min(k, v.size) }, (_, i) => i + Math.max(0, Math.min(n + 1, v.size) - Math.min(k, v.size)))
    const row = i => ({ id: i, n: i + 1, t: v.list[i]?.t ?? '', r: v.list[i] ? sec(v.list[i].ms) : '' })
    const at = v.list.at(-1)
    const text = (w, h) => html`<div class="q" style=${`height:${u(h)}`}><${Text} value=${v.text} w=${w} h=${h} max=${S.tall ? 170 : S.mini ? 120 : 210} lh=${1.16} tight=${-.045} /></div>`
    return html`<${Frame} area cls="t-typing" title="타자 대결" say="채팅에 똑같이" side=${html`<span>${n}<span class="d2"> / ${v.size}</span></span>`}>${S.mini
      ? html`${text(S.bw, S.ah - 86)}<p class="got">${at && html`<span class="cut">${n} ${at.t}</span><b>${sec(at.ms)}</b>`}</p>`
      : html`<${Split} at=${S.tall ? .5 : .6} a=${text} b=${(w, h) => html`<${Rows} w=${w} h=${h} max=${S.tall ? 72 : 76} rows=${slots(Math.floor(h / 88)).map(row)} />`} />`}<//>`
  },
  css: px(`
.t-typing .q { display: grid; align-content: center; }
.t-typing .got { position: absolute; left: 0; right: 0; bottom: 0; display: flex; justify-content: space-between; gap: 40u; font-size: 50u; line-height: 1.2; color: var(--fg2); }
.t-typing .got b { font-weight: 600; }
.t-typing .one, .t-typing .etc { position: absolute; inset: 0; display: grid; align-content: center; }
.t-typing .one p { display: flex; gap: .7em; margin-top: 30u; white-space: nowrap; }
.t-typing .etc { list-style: none; padding: 0; }
.tall .t-typing .etc { align-content: start; }
.t-typing .etc li { display: flex; align-items: center; gap: .4em; white-space: nowrap; line-height: 1.2; }
.t-typing .etc li + li { border-top: var(--hair) solid var(--line); }
.t-typing .etc span { flex: 1; }
.t-typing .etc em { font-style: normal; color: var(--fg2); }
.t-typing .etc b { font-weight: 600; text-align: right; }
`),
}

/** 1등이 주인공, 나머지는 오른쪽에 차례대로 */
function Result({ v }) {
  const S = useStage()
  const [a, ...etc] = v.list
  const one = (w, h) => html`<div class="one"><span class="big pin" style=${`font-size:${u(fit(a.t, w, h * (S.tall ? .4 : .5)))}`}>${a.t}</span><p style=${`font-size:${u(Math.min(S.mini ? 60 : 104, w / 7.4))}`}>${sec(a.ms)}<span class="d2">${a.n}타</span></p></div>`
  const rest = (w, h) => {
    const list = etc.slice(0, S.mini ? 4 : 9)
    const rowH = Math.min(h / list.length, S.mini ? 88 : S.tall ? 120 : 150)
    const top = Math.min(rowH * .56, S.mini ? 46 : 76)
    const wide = fs => [fs * 3.5, fs * 2.7, fs * (v.list.length > 9 ? 1.2 : .7)]
    const each = (t, fs) => { const [msW, nW, numW] = wide(fs); return fit(t, w - msW - (S.mini ? 0 : nW) - numW - fs * (S.mini ? .85 : 1.25), fs, fs * .6, 600, -.03) }
    // 한 목록의 글자는 같은 크기. 긴 이름이 있으면 다 같이 .75 까지 줄이고, 그래도 긴 이름만 따로 더 줄임
    const fs = Math.max(top * .75, Math.min(...list.map(x => each(x.t, top))))
    const [msW, nW, numW] = wide(fs)
    return html`<ol class="etc" style=${`grid-auto-rows:${u(rowH)};font-size:${u(fs)}`}>${list.map((x, i) => html`<li key=${i}><em style=${`width:${u(numW)}`}>${i + 2}</em><span class="cut" style=${`font-size:${u(each(x.t, fs))}`}>${x.t}</span>${!S.mini && html`<em style=${`width:${u(nW)};text-align:right`}>${x.n}타</em>`}<b style=${`width:${u(msW)}`}>${sec(x.ms)}</b></li>`)}</ol>`
  }
  return html`<${Frame} flip area cls="t-typing" title="타자 대결" left=${v.text}><${Split} at=${S.tall ? .36 : v.list.length > 6 ? .4 : .46} a=${one} b=${etc.length > 0 && rest} /><//>`
}
