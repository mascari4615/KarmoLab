// 제목학원. 이미지 한 장에 채팅이 제목을 달고, 하나씩 띄워 ㅋ 를 친 사람 수로 우승을 가림
import { html, Frame, Field, Num, Remain, Pic, Panel, IcBtn, Fill, Text, useStage, u, px } from '../kit/ui.mjs'
import { putPic, choosePics } from '../lib/pics.mjs'
import { useDrop } from '../kit/drop.mjs'
import { randInt, shuffle } from '../lib/rand.mjs'
import { cmd, plain } from '../lib/words.mjs'
import { ART } from '../data/art.mjs'
import LINES from '../data/caption.mjs'
import { LATE, retime } from '../lib/late.mjs'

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
  init: () => ({ pic: ART[randInt(ART.length)][1], title: '', phase: 'ready', caps: [], run: [], k: 0, at: 0, each: 8, pickN: 6, secs: 0, endsAt: 0, no: 0 }),
  demo: () => ({ pic: ART[2][1], title: '', phase: 'ask', caps: LINES.slice(0, 7).map((t, i) => ({ id: 'c' + i, uid: 'x' + i, t, who: ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '민트수달', '반숙호두'][i] })), run: [], k: 0, at: 0, each: 4, pickN: 2, secs: 0, endsAt: 0, no: 7 }),
  demoPress: [2200],
  demoMs: 16500,
  view(s) {
    const { pic, title, phase, endsAt, k } = s
    const v = { pic, title, phase, endsAt, k, n: s.caps.length, all: s.run.length, cur: null }
    const c = (phase === 'judge' || phase === 'done') && s.caps.find(x => x.id === s.run[k])
    if (!c) return v
    const n = count(c)
    const best = Math.max(...s.run.map(id => count(s.caps.find(x => x.id === id) ?? {})))
    // 띠는 제목을 쓴 사람 수에 견줌. 첫 제목이 한 명만 웃어도 가득 차지 않게
    v.cur = { id: c.id, t: c.t, n, ...(phase === 'done' ? { who: c.who, win: n > 0 && n === best } : { p: n / Math.max(5, best, s.caps.length) }) }
    return v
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
      // 시청자는 몇 초 늦게 봄. 막 바뀐 뒤에 온 웃음은 앞 제목의 것
      const id = s.run[s.k > 0 && m.at < s.at + LATE ? s.k - 1 : s.k]
      const c = s.caps.find(x => x.id === id)
      return !c || c.ha?.[m.id] ? s : { ...s, caps: s.caps.map(x => (x.id === id ? { ...x, ha: { ...x.ha, [m.id]: 1 } } : x)) }
    }
    return s
  },
  // 연습 채팅: 제목이 아니면 웃음만. 인사 같은 잡담이 제목으로 뽑히지 않게
  say: (s, rnd) => (s.phase === 'ask' ? (rnd() < .3 ? LINES[Math.floor(rnd() * LINES.length)] : rnd() < .6 ? 'ㅋㅋㅋㅋ' : 'ㄷㄷ') : rnd() < .3 + ((s.k * 7) % 5) * .13 ? 'ㅋㅋㅋㅋ' : 'ㄷㄷ'),
  rate: 8,
  tick(s, now, room, act) {
    if (s.phase === 'ask' && s.endsAt && now >= s.endsAt + LATE) return judge(s, now)
    if (s.phase === 'judge' && now >= s.at + s.each * 1000 + (s.k + 1 < s.run.length ? 0 : LATE)) { const t = step(s, now); act.sfx[t.phase === 'done' ? 'hit' : 'count'](); return t }
    return s
  },
  acts: ({ get, set, sfx }) => ({
    pic: pic => set(s => ({ ...s, pic, phase: 'ready', caps: [], run: [], no: 0, endsAt: 0 })),
    async pics(files) { const pic = await putPic(files[0], 1920); if (pic) this.pic(pic) },
    ask: () => set(s => ({ ...s, pic: s.pic ?? ART[0][1], phase: 'ask', caps: [], run: [], no: 0, endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 })),
    judge() { set(judge(get(), Date.now())); sfx.pop() },
    step() { const t = step(get(), Date.now()); set(t); sfx[t.phase === 'done' ? 'hit' : 'count']() },
    star: id => set(s => ({ ...s, caps: s.caps.map(c => (c.id === id ? { ...c, star: !c.star } : c)) })),
    drop: id => set(s => ({ ...s, caps: s.caps.filter(c => c.id !== id) })),
    see(id) { const s = get(); const k = s.run.indexOf(id); if (s.phase === 'done' && k >= 0) set({ k }) },
    back: () => set(s => ({ ...s, phase: 'ready', caps: [], run: [], no: 0, endsAt: 0 })),
  }),
  bar(s, a) {
    const pic = { word: '이미지 바꾸기', tip: '끌어 놓거나 붙여넣어도 됨', on: () => choose(a) }
    const back = { icon: 'reset', tip: '처음으로', on: a.back }
    const opts = [
      { label: '제한 시간', v: s.secs, seg: [[60, '1분'], [180, '3분'], [0, '없음']], on: secs => a.set(retime(s.phase === 'ask', secs)) },
      { label: '심사할 제목', v: s.pickN, step: { min: 2, max: 20 }, on: pickN => a.set({ pickN }) },
      { label: '제목마다', v: s.each, step: { min: 5, max: 30, unit: '초' }, on: each => a.set({ each }) },
    ]
    if (s.phase === 'ask') return { left: [back], main: { label: '심사 시작', on: a.judge, off: !s.caps.length }, opts }
    if (s.phase === 'judge') return { left: [back], main: { label: s.k + 1 < s.run.length ? '다음 제목' : '우승 보기', on: a.step }, opts }
    return { main: { label: s.phase === 'done' ? '제목 다시 받기' : '제목 받기', on: a.ask }, right: [pic], opts }
  },
  line: v => (v.cur ? [{ t: v.cur.t, v: v.cur.n + '명', on: v.phase === 'done' }] : [{ t: v.title.trim() || NAME, v: v.phase === 'ask' ? v.n + '개' : null }]),
  side: { icon: 'list', tip: '이미지와 제목' },
  Side: ({ s, act, close }) => (s.phase === 'ready' ? html`<${Panel} title="이미지" close=${close}>
    <ul class="lst t-caps">${!ART.some(([, pic]) => pic === s.pic) && s.pic && html`<li class="cur"><i><${Pic} id=${s.pic} /></i>내 이미지</li>`}${ART.map(([t, pic]) => html`<li key=${t} class=${s.pic === pic ? 'cur' : ''}><i><img src=${pic} alt="" /></i><button type="button" class="txtb" onClick=${() => act.pic(pic)}>${t}</button></li>`)}</ul><//>`
    : html`<${Panel} title="제목" n=${s.caps.length} close=${close}><ul class="lst">
    ${(s.phase === 'done' ? s.run.map(id => s.caps.find(c => c.id === id)).filter(Boolean).sort((a, b) => count(b) - count(a)) : s.caps).slice(0, 120).map(c => html`<li key=${c.id} class=${s.run[s.k] === c.id ? 'cur' : ''}><button type="button" class="txtb" disabled=${s.phase === 'judge'} style="opacity:1" onClick=${() => (s.phase === 'done' ? act.see(c.id) : act.star(c.id))}>${c.t}${s.phase === 'done' ? html`<small>${c.who}, ${count(c)}명</small>` : c.star && html`<small>심사에 넣음</small>`}</button>${s.phase === 'ask' && html`<${IcBtn} n="close" aria-label="빼기" on=${() => act.drop(c.id)} />`}</li>`)}</ul><//>`),

  Stage({ v, act }) {
    const S = useStage()
    const over = useDrop(act?.pics)
    const c = v.cur
    const done = v.phase === 'done' && c
    const H = S.mini ? 136 : S.tall ? 400 : 224
    // 옆에 놓일 웃은 사람 수 자리를 뺌
    const W = S.bw - (done || S.tall ? 0 : S.mini ? 220 : 420)
    // 다 차도 숫자 앞에서 멈춤
    const reach = S.tall ? 1 : (S.pad + W) / S.w
    const strip = c && html`<div class="st"><${Text} key=${c.id} value=${c.t} w=${W} h=${S.tall && !done ? H * .5 : H - (S.mini ? 20 : 52)} max=${S.mini ? 84 : 160} lh=${1.12} cls="pin" />${!done && html`<b><${Num} v=${c.n} /><i>명 웃음</i></b>`}</div>`
    const side = done ? `${c.n}명 웃음` : c ? html`${v.k + 1}<span class="d2"> / ${v.all}</span>` : v.phase === 'ask' && (v.n > 0 || v.endsAt > 0) && html`${v.n > 0 && html`<span class=${v.endsAt ? 'd2' : ''}>${v.n}개</span>`}${v.endsAt > 0 && html`${v.n > 0 && ' '}<${Remain} at=${v.endsAt} />`}`
    return html`<${Frame} cls="t-caption" flip=${!!done} title=${done ? html`<span class="cut">${c.win ? '우승 ' : ''}${c.who}</span>` : html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${24} cls="cut" />`} say=${c ? '웃기면 ㅋㅋ' : '채팅에 제목'} side=${side}>
      <div class="pz" style=${`grid-template-rows:minmax(0,1fr)${c ? ' ' + u(H) : ''}`}>
        <div class="pics"><${Pic} id=${v.pic} cls="back" /><${Pic} id=${v.pic} cls="front" /></div>
        ${c && (done ? strip : html`<${Fill} p=${c.p * reach} on>${strip}<//>`)}
      </div>
      ${over && html`<div class="over inv">여기에 놓기</div>`}<//>`
  },
  css: px(`
.t-caption .pz { position: absolute; inset: 28u -96u -112u; display: grid; }
.mini .t-caption .pz { inset: 22u -44u -40u; }
.t-caption .pics { position: relative; overflow: hidden; }
.t-caption .pic { position: absolute; inset: 0; width: 100%; height: 100%; }
.t-caption .front { object-fit: contain; }
/* 흐린 가장자리가 비쳐 보이지 않게 칸보다 크게 */
.t-caption .back { inset: -160u; width: calc(100% + 320u); height: calc(100% + 320u); object-fit: cover; filter: blur(60px) brightness(.45); }
.stage[data-plate=clear] .t-caption .back { display: none; }
.t-caption .fl { background: var(--bg); }
.t-caption .st { height: 100%; display: flex; align-items: center; justify-content: space-between; gap: 40u; padding: 0 var(--pad); }
.t-caption .st > .txt { letter-spacing: -.045em; }
.t-caption .st b { font-weight: 600; font-size: 120u; letter-spacing: -.045em; white-space: nowrap; flex: none; }
.mini .t-caption .st b { font-size: 64u; }
.t-caption .st i { font-style: normal; font-size: 48u; color: var(--fg2); letter-spacing: -.02em; margin-left: .25em; }
.mini .t-caption .st i { font-size: 34u; }
.tall .t-caption .st { flex-direction: column; align-items: flex-start; justify-content: center; gap: 24u; }
.t-caption .over { position: absolute; inset: -400u -96u -112u; z-index: 3; display: grid; place-content: center; font-size: 160u; letter-spacing: -.045em; }
.t-caps i { width: 96px; height: 54px; flex: none; overflow: hidden; margin: 8px 0; background: var(--fill); }
.t-caps img { display: block; width: 100%; height: 100%; object-fit: cover; }
`),
}
const NAME = '제목학원'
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
