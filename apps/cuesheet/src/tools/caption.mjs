// 제목학원. 그림 한 장에 채팅이 제목을 달고, 하나씩 띄워 ㅋ 를 친 사람 수로 우승을 가림
import { html, Field, Num, Remain, Pic, Panel, Icon, IcBtn, Fill, Text, useStage, fit, u, px } from '../kit/ui.mjs'
import { putPic, choosePics } from '../lib/pics.mjs'
import { useDrop } from '../kit/drop.mjs'
import { shuffle } from '../lib/rand.mjs'
import { cmd, plain } from '../lib/words.mjs'
import { ART } from '../data/art.mjs'
import LINES from '../data/caption.mjs'
import { LATE } from '../lib/late.mjs'

const MAX = 300
/** 웃음. ㅋ 두 번, ㅎ 세 번부터 */
export const laugh = t => /ㅋ\s*ㅋ|ㅎ\s*ㅎ\s*ㅎ/.test(t)
/** 채팅 한 줄에서 제목. 웃음뿐이거나 너무 짧으면 null. "!제목 ..." 도 받음 */
export function readTitle(text) {
  const t = (cmd(text, '!제목') ?? String(text ?? '')).replace(/\s+/g, ' ').trim().slice(0, 60)
  return t.startsWith('!') || [...plain(t).replace(/[ㅋㅎㅠㅜㄷ]/g, '')].length < 2 ? null : t
}
/** 심사할 것. 골라 둔 것이 먼저, 모자라면 아무거나 */
export function lineup(caps, n, mix = shuffle) {
  const star = caps.filter(c => c.star)
  return mix([...star, ...mix(caps.filter(c => !c.star)).slice(0, Math.max(0, n - star.length))].slice(0, Math.max(n, star.length)))
}
const count = c => Object.keys(c.ha ?? {}).length

export default {
  id: 'caption',
  // caps { id, t 제목, who, star 골라 둠, ha 웃은 사람 } / run 심사하는 차례 (id) , k 지금 몇째 / each 하나를 보는 시간
  init: () => ({ pic: null, title: '', phase: 'ready', caps: [], run: [], k: 0, at: 0, each: 8, pickN: 6, secs: 0, endsAt: 0, no: 0 }),
  demo: () => ({ pic: ART[2][1], title: '', phase: 'ask', caps: LINES.slice(0, 7).map((t, i) => ({ id: 'c' + i, uid: 'x' + i, t, who: ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '민트수달', '반숙호두'][i] })), run: [], k: 0, at: 0, each: 3, pickN: 3, secs: 0, endsAt: 0, no: 7 }),
  demoPress: [2200],
  demoMs: 14500,
  view(s) {
    const c = s.caps.find(x => x.id === s.run[s.k])
    const best = Math.max(1, ...s.run.map(id => count(s.caps.find(x => x.id === id) ?? {})))
    return { pic: s.pic, title: s.title, phase: s.phase, n: s.caps.length, endsAt: s.endsAt, k: s.k, all: s.run.length, cur: s.phase === 'judge' || s.phase === 'done' ? c && { id: c.id, t: c.t, who: s.phase === 'done' ? c.who : '', n: count(c), p: count(c) / best } : null }
  },
  open: s => s.phase === 'ask' || s.phase === 'judge',
  chat(s, m) {
    if (s.phase === 'ask') {
      const t = readTitle(m.text)
      if (!t || s.caps.some(c => plain(c.t) === plain(t))) return s
      const one = { id: 'c' + (s.no + 1), uid: m.id, t, who: m.name }
      return { ...s, no: s.no + 1, caps: [one, ...s.caps.filter(c => c.uid !== m.id || c.star)].slice(0, MAX) }
    }
    if (s.phase === 'judge' && laugh(m.text)) {
      const id = s.run[s.k]
      const c = s.caps.find(x => x.id === id)
      return !c || c.ha?.[m.id] ? s : { ...s, caps: s.caps.map(x => (x.id === id ? { ...x, ha: { ...x.ha, [m.id]: 1 } } : x)) }
    }
    return s
  },
  say: (s, rnd) => (s.phase === 'ask' ? (rnd() < .3 ? LINES[Math.floor(rnd() * LINES.length)] : null) : rnd() < .3 + ((s.k * 7) % 5) * .13 ? 'ㅋㅋㅋㅋ' : '음'),
  rate: 8,
  tick(s, now, room, act) {
    if (s.phase === 'ask' && s.endsAt && now >= s.endsAt + LATE) return judge(s, now)
    if (s.phase === 'judge' && now >= s.at + s.each * 1000) { const t = step(s, now); act.sfx[t.phase === 'done' ? 'hit' : 'count'](); return t }
    return s
  },
  acts: ({ get, set, sfx }) => ({
    async pics(files) { const pic = await putPic(files[0], 1920); if (pic) set(s => ({ ...s, pic, phase: 'ready', caps: [], run: [], no: 0 })) },
    ask: () => set(s => ({ ...s, phase: 'ask', caps: [], run: [], no: 0, endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 })),
    judge() { set(judge(get(), Date.now())); sfx.pop() },
    step() { const t = step(get(), Date.now()); set(t); sfx[t.phase === 'done' ? 'hit' : 'count']() },
    star: id => set(s => ({ ...s, caps: s.caps.map(c => (c.id === id ? { ...c, star: !c.star } : c)) })),
    drop: id => set(s => ({ ...s, caps: s.caps.filter(c => c.id !== id) })),
    see(id) { const s = get(); const k = s.run.indexOf(id); if (s.phase === 'done' && k >= 0) set({ k }) },
  }),
  bar(s, a) {
    const pic = { icon: 'image', tip: '그림 바꾸기', on: () => choose(a) }
    const opts = [
      { label: '받는 시간', v: s.secs, seg: [[0, '손으로'], [60, '1분'], [180, '3분']], on: secs => a.set({ secs }) },
      { label: '심사할 제목', v: s.pickN, step: { min: 2, max: 20, unit: '개' }, on: pickN => a.set({ pickN }) },
      { label: '하나에', v: s.each, step: { min: 3, max: 30, unit: '초' }, on: each => a.set({ each }) },
    ]
    if (!s.pic) return { main: { label: '그림 고르기', on: () => choose(a) }, opts }
    if (s.phase === 'ask') return { left: [pic], main: { label: '심사 시작', on: a.judge, off: s.caps.length < 2 }, opts }
    if (s.phase === 'judge') return { left: [pic], main: { label: s.k + 1 < s.run.length ? '다음 제목' : '우승 보기', on: a.step }, opts }
    return { left: [pic], main: { label: s.phase === 'done' ? '제목 다시 받기' : '제목 받기', on: a.ask }, opts }
  },
  line: v => (v.cur ? [{ t: v.cur.t, v: v.cur.n + '명', on: v.phase === 'done' }] : [{ t: '이 그림 제목은', v: v.n + '개' }]),
  side: { icon: 'list', tip: '들어온 제목' },
  Side: ({ s, act, close }) => html`<${Panel} title="제목" n=${s.caps.length} close=${close}><ul class="lst t-caps">
    ${(s.phase === 'done' ? s.run.map(id => s.caps.find(c => c.id === id)).filter(Boolean).sort((a, b) => count(b) - count(a)) : s.caps).slice(0, 120).map(c => html`<li key=${c.id} class=${s.run[s.k] === c.id ? 'cur' : ''}><button type="button" class="txtb" onClick=${() => (s.phase === 'done' ? act.see(c.id) : act.star(c.id))}>${c.t}<small>${s.phase === 'done' ? `${c.who}, ${count(c)}명` : c.star ? '심사에 넣음' : ' '}</small></button>${s.phase !== 'done' && html`<${IcBtn} n="close" aria-label="빼기" on=${() => act.drop(c.id)} />`}</li>`)}</ul><//>`,

  Stage({ v, act }) {
    const S = useStage()
    const over = useDrop(act?.pics)
    const c = v.cur
    const done = v.phase === 'done'
    const H = S.mini ? 128 : S.tall ? 300 : done ? 300 : 236
    const W = S.w - S.pad * 2 - (S.mini ? 130 : S.tall ? 0 : 300)
    const big = `font-size:${u(fit(v.title || CALL, W, H * .42))}`
    const strip = html`<div class="st">${c
      ? html`<${Text} key=${c.id} value=${c.t} w=${W} h=${H * (done && !S.tall ? .52 : .7)} max=${S.mini ? 72 : 150} lh=${1.12} cls="pin" />${done && html`<p class="cut">${c.who}</p>`}`
      : act ? html`<${Field} v=${v} act=${act} k=title hint=${CALL} max=${24} cls="cut" style=${big} />` : html`<p class="txt" style=${big}>${v.title || CALL}</p>`}
      <b>${c ? html`<${Num} v=${c.n} /><i>명 웃음</i>` : v.phase === 'ask' ? html`<${Num} v=${v.n} /><i>개</i>` : ''}</b></div>`
    return html`<div class="t-caption" style=${`--h:${u(H)}`}>
      ${v.pic ? html`<div class="pics"><${Pic} id=${v.pic} cls="back" /><${Pic} id=${v.pic} cls="front" /></div>` : html`<button type="button" class="none" disabled=${!act} onClick=${() => choose(act)}><${Icon} n="image" />${act && '그림을 끌어 놓거나 붙여 넣기'}</button>`}
      ${v.pic && html`<div class="low"><${Fill} p=${c ? c.p : 0} on=${!!c}>${strip}<//></div>`}
      ${v.pic && (v.phase === 'ask' || v.phase === 'judge') && html`<div class="tag"><i class="sig" />${v.phase === 'judge' ? html`<span>${v.k + 1} / ${v.all}</span>` : v.endsAt ? html`<${Remain} at=${v.endsAt} />` : ''}</div>`}
      ${over && html`<div class="over inv">놓으면 넣음</div>`}</div>`
  },
  css: px(`
.t-caption, .t-caption .pics, .t-caption .over { position: absolute; inset: 0; overflow: hidden; }
.t-caption .pics { bottom: var(--h); }
.t-caption .pic { position: absolute; inset: 0; width: 100%; height: 100%; }
.t-caption .front { object-fit: contain; }
.t-caption .back { object-fit: cover; filter: blur(60px) brightness(.45); transform: scale(1.12); }
.stage[data-plate=clear] .t-caption .back { display: none; }
.t-caption .low { position: absolute; left: 0; right: 0; bottom: 0; height: var(--h); background: var(--bg); }
.t-caption .low .fl > .f2 { display: none; }
.t-caption .st { height: 100%; display: flex; align-items: center; justify-content: space-between; gap: 40u; padding: 0 var(--pad); position: relative; }
.t-caption .st > .txt { flex: 1; letter-spacing: -.045em; text-wrap: wrap; }
.t-caption .st > p:not(.txt) { position: absolute; left: var(--pad); bottom: 34u; font-size: 56u; color: var(--fg2); line-height: 1; }
.mini .t-caption .st > p:not(.txt) { font-size: 36u; bottom: 10u; }
.t-caption .st:has(> p:not(.txt)) > .txt { align-self: flex-start; margin-top: 40u; }
.mini .t-caption .st:has(> p:not(.txt)) > .txt { margin-top: 14u; }
.t-caption .st b { font-weight: 600; font-size: 120u; letter-spacing: -.045em; white-space: nowrap; flex: none; }
.mini .t-caption .st b { font-size: 64u; }
.t-caption .st i { font-style: normal; font-size: 48u; color: var(--fg2); letter-spacing: -.02em; margin-left: .25em; }
.mini .t-caption .st i { font-size: 34u; }
.tall .t-caption .st { flex-direction: column; align-items: flex-start; justify-content: center; gap: 24u; }
.tall .t-caption .st > .txt { flex: none; align-self: flex-start; margin: 0; }
.tall .t-caption .st > p:not(.txt) { position: static; }
.t-caption .tag { position: absolute; left: 0; top: 0; background: var(--bg); padding: 26u 40u 26u var(--pad); font-size: 64u; line-height: 1; }
.mini .t-caption .tag { font-size: 44u; padding-block: 16u; padding-right: 24u; }
.t-caption .none { position: absolute; inset: 0; width: 100%; display: grid; place-content: center; justify-items: center; gap: 40u; font-size: 72u; color: var(--fg2); opacity: 1; }
.t-caption .none svg.i { width: 200u; height: 200u; stroke-width: 1.2; color: var(--fg3); }
.t-caption .over { display: grid; place-content: center; font-size: 160u; letter-spacing: -.045em; }
`),
}
const CALL = '채팅에 제목 쓰기'
const choose = async act => { const f = await choosePics(false); if (f.length) act.pics(f) }
function judge(s, now) {
  const run = lineup(s.caps, s.pickN).map(c => c.id)
  return run.length ? { ...s, phase: 'judge', run, k: 0, at: now, endsAt: 0, caps: s.caps.map(c => ({ ...c, ha: {} })) } : { ...s, endsAt: 0 }
}
/** 다음 제목으로. 마지막 뒤에는 가장 많이 웃긴 것을 띄움 */
function step(s, now) {
  if (s.k + 1 < s.run.length) return { ...s, k: s.k + 1, at: now }
  const n = s.run.map(id => count(s.caps.find(c => c.id === id) ?? {}))
  return { ...s, phase: 'done', k: n.indexOf(Math.max(...n)) }
}
