// 보스전. 채팅 한 줄이 한 대. 모인 사람 수로 체력을 정해서 작은 방송에서도 큰 방송에서도 판이 됨
import { html, Frame, Field, Huge, Call, Win, Num, Remain, useStage, u, fit, px } from '../kit/ui.mjs'
import { randInt } from '../lib/rand.mjs'
import { norm } from '../lib/tally.mjs'
import { LATE } from '../lib/late.mjs'

const GATHER = 5e3
/** 한 사람이 이만큼에 한 번만 때림 */
const COOL = 900
/** 한 대. 열 번에 한 번은 세 배 */
export const blow = (rnd = randInt) => { const n = 6 + rnd(10); return rnd(10) ? { n } : { n: n * 3, big: true } }
/** 모인 사람 수와 길이로 체력. 한 대 평균이 12 안팎 */
export const health = (n, size) => Math.max(1, Math.round((Math.max(3, n) * 12 * size) / 50)) * 50
const best = by => Object.values(by).sort((a, b) => b.n - a.n)[0]
const ANY = '공격'
const wordOf = s => norm(s.word).toLowerCase() || ANY
/** 방송에 띄우는 칠 말 */
const says = v => '채팅에 ' + (v.any ? '아무 말' : v.word.trim() || ANY)
/** 모인 만큼 체력을 정하고 싸움 시작 */
const fight = (s, now) => { const max = health(Object.keys(s.by).length, s.size); return { ...s, phase: 'fight', hp: max, max, endsAt: s.secs ? now + s.secs * 1000 : 0 } }

export default {
  id: 'boss',
  save: ['title', 'word', 'any', 'size', 'secs'],
  // any 아무 채팅이나 / size 한 사람이 때릴 횟수 / by { 사람: { t, n, at } } / hits 방금 때린 것, 새것 먼저 / last 막타
  init: () => ({ title: '', word: '공격', any: false, size: 10, secs: 0, phase: 'ready', hp: 0, max: 0, by: {}, hits: [], no: 0, last: null, endsAt: 0 }),
  demo: () => ({ title: '월요일', word: '공격', any: false, size: 10, secs: 0, phase: 'fight', hp: 1610, max: 2400, by: { a: { t: '새벽고래', n: 164, at: 0 }, b: { t: '구름감자', n: 97, at: 0 } }, hits: [{ id: 2, t: '새벽고래', n: 14 }, { id: 1, t: '구름감자', n: 9 }], no: 2, last: null, endsAt: 0 }),
  demoMs: 9000,
  view: s => ({ title: s.title, word: s.word, any: s.any, phase: s.phase, hp: s.hp, max: s.max, n: Object.keys(s.by).length, hits: s.hits, last: s.last, top: s.phase === 'won' || s.phase === 'lost' ? best(s.by) ?? null : null, endsAt: s.endsAt }),

  open: s => s.phase === 'gather' || s.phase === 'fight',
  chat(s, m) {
    if (s.phase !== 'gather' && s.phase !== 'fight') return s
    const pay = m.pay > 0
    if (!pay && !s.any && !norm(m.text).toLowerCase().startsWith(wordOf(s))) return s
    const me = s.by[m.id] ?? { t: m.name, n: 0, at: 0 }
    if (s.phase === 'gather') return s.by[m.id] ? s : { ...s, by: { ...s.by, [m.id]: me } }
    if (!pay && m.at - me.at < COOL) return s
    // 후원은 천 원에 열 대
    const b = pay ? { n: Math.max(12, Math.round(m.pay / 1000) * 120), big: true } : blow()
    const hp = Math.max(0, s.hp - b.n)
    const by = { ...s.by, [m.id]: { t: m.name, n: me.n + b.n, at: m.at } }
    return { ...s, hp, by, no: s.no + 1, hits: [{ id: s.no + 1, t: m.name, ...b }, ...s.hits].slice(0, 3), ...(hp ? {} : { phase: 'won', last: m.name, endsAt: 0 }) }
  },
  say: (s, rnd) => (rnd() < .85 ? (s.any ? 'ㅋㅋㅋ' : wordOf(s)) : null),
  rate: 12,
  tick(s, now, room, act) {
    if (s.phase === 'gather' && now >= s.endsAt + LATE) { act.sfx.hit(); return fight(s, now) }
    if (s.phase === 'fight' && s.endsAt && now >= s.endsAt + LATE) { act.sfx.end(); return { ...s, phase: 'lost', endsAt: 0 } }
    return s
  },
  acts: ({ set, sfx }) => ({
    start() { set({ phase: 'gather', by: {}, hits: [], no: 0, last: null, hp: 0, max: 0, endsAt: Date.now() + GATHER }); sfx.count() },
    fight() { set(s => fight(s, Date.now())); sfx.hit() },
    stop: () => set({ phase: 'lost', endsAt: 0 }),
    back: () => set({ phase: 'ready', endsAt: 0 }),
  }),
  bar(s, a) {
    const opts = [
      { label: '체력', v: s.size, seg: [[5, '짧게'], [10, '보통'], [25, '길게']], on: size => a.set({ size }) },
      { label: '제한 시간', v: s.secs, seg: [[0, '없음'], [60, '1분'], [180, '3분']], on: secs => a.set({ secs }) },
      { label: '아무 채팅이나', v: s.any, on: any => a.set({ any }) },
    ]
    if (s.phase === 'ready') return { main: { label: '시작', on: a.start }, opts }
    if (s.phase === 'won' || s.phase === 'lost') return { left: [{ icon: 'reset', tip: '처음으로', on: a.back }], main: { label: '다시', on: a.start }, opts }
    return { left: [{ icon: 'reset', tip: '처음으로', on: a.back }], main: s.phase === 'gather' ? { label: '바로 시작', on: a.fight } : { label: '그만', on: a.stop }, opts }
  },
  line: v => (v.phase === 'fight' ? [{ t: v.title || '보스', v: v.hp.toLocaleString('ko-KR'), p: v.hp / v.max, on: true }, { v: says(v) }] : v.phase === 'won' ? [{ t: '막타', v: v.last, on: true }] : v.phase === 'gather' ? [{ t: says(v), v: v.n + '명' }] : v.phase === 'lost' ? [{ t: `${v.title.trim() || '보스'} 승리`, v: v.hp.toLocaleString('ko-KR'), p: v.hp / v.max }] : [{ v: v.title.trim() || '보스전' }]),

  Stage({ v, act }) {
    const S = useStage()
    const title = html`<${Field} v=${v} act=${act} k=title def="보스전" max=${20} cls="cut" />`
    if (v.phase === 'won') return html`<${Win} title=${html`<span class="cut">${v.title || '보스'} 쓰러뜨림</span>`} side=${v.n + '명'} t=${v.last} sub=${v.top && v.top.t !== v.last ? `막타, 딜 1등은 ${v.top.t}` : '막타에 딜 1등까지'} />`
    if (v.phase === 'lost') return html`<${Win} title="보스전" side=${v.n + '명'} t=${(v.title.trim() || '보스') + ' 승리'} sub=${`남은 체력 ${v.hp.toLocaleString('ko-KR')}`} />`
    const pre = v.phase === 'gather' ? '채팅에' : '시작하면 채팅에'
    if (v.phase !== 'fight') return html`<${Frame} title=${title} side=${v.phase === 'gather' && html`<${Num} v=${v.n} />명`} right=${v.phase === 'gather' && html`<${Remain} at=${v.endsAt} />`}>
      ${v.any ? html`<${Call} v=${{ word: '아무 말' }} pre=${pre} />` : html`<div class="call"><p>${pre}</p><${Field} v=${v} act=${act} k=word cls="k" def=${ANY} max=${8} style=${`font-size:${u(fit(v.word || ANY, S.bw, S.bh * .62))};letter-spacing:-.045em;line-height:1.1`} /></div>`}<//>`
    const hit = v.hits[0]
    return html`<${Frame} cls="t-boss" title=${title} say=${says(v)} side=${v.endsAt ? html`<${Remain} at=${v.endsAt} />` : v.n + '명'}
      left=${hit && html`<span class="ht" style=${`max-width:${u(S.bw)}`}>${v.hits.slice(0, S.tall ? 1 : 3).map(h => html`<span key=${h.id} class=${h.big ? 'big1' : ''}><i class="cut">${h.t}</i> <b>${h.n}</b></span>`)}</span>`}>
      <${Huge} tall=${S.tall ? .5 : .7} t=${v.hp.toLocaleString('ko-KR')} foot=${html`<i class="ln on" style=${`--p:${v.hp / v.max}`} />`} />
      ${hit?.big && html`<i key=${hit.id} class="shake" />`}<//>`
  },
  css: px(`
.t-boss .ht { display: flex; gap: 1.1em; }
.t-boss .ht span { display: flex; gap: .25em; min-width: 0; }
.t-boss .ht i { font-style: normal; }
.t-boss .ht b { font-weight: 600; color: var(--fg); }
.t-boss .ht .big1 { color: var(--fg); }
.t-boss .fr-f { transform: translateY(-24u); }
.t-boss .huge > div:first-child { font-variant-numeric: proportional-nums; }
.t-boss .shake { position: absolute; }
.t-boss:has(.shake) .huge > div:first-child { animation: jolt .3s linear; }
@keyframes jolt { 0%, 100% { transform: none; } 20% { transform: translate(-14u, 8u); } 45% { transform: translate(12u, -6u); } 70% { transform: translate(-6u, 3u); } }
@media (prefers-reduced-motion: reduce) { .t-boss:has(.shake) .huge > div:first-child { animation: none; } }
`),
}
