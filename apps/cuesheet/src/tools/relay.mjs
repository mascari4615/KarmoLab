// 끝말잇기. 채팅이 이은 낱말 가운데 먼저 온 것이 들어감. 없는 말은 진행자가 빼면 그 앞으로 돌아감
import { html, Frame, Edit, Win, Num, u, useStage, useNow, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { heads, wordOf, why } from '../lib/relay.mjs'
import { shuffle } from '../lib/rand.mjs'
import { START, BANK } from '../data/relay.mjs'

const last = s => s.words.at(-1)
/** 나 대 채팅에서 내 차례. 첫 낱말은 내가 낸 것 */
const mine = s => s.vs && !last(s).me
const until = s => (s.secs ? Date.now() + s.secs * 1000 : 0)
const first = (was = '') => ({ t: shuffle(START.filter(w => w !== was))[0], by: '', me: true })
const byHead = Map.groupBy(BANK, w => w[0])
const nexts = (w, had) => heads(w.at(-1)).flatMap(h => byHead.get(h) ?? []).filter(x => x !== w && !had.includes(x))
const link = (s, w) => ({ ...s, words: [...s.words, w], draft: '', no: '', endsAt: until(s) })
const DEMO = [['기차', ''], ['차표', '구름감자'], ['표범', '겨울딸기'], ['범고래', '라면참새'], ['내일', '노을젤리'], ['일기장', '새벽고래'], ['장난감', '민트수달'], ['감자', '반숙호두'], ['자전거', '졸린너구리'], ['거북이', '구름감자'], ['이야기', '우주만두'], ['기린', '고요한펭귄'], ['인사', '새벽고래'], ['사다리', '겨울딸기']]

export default {
  id: 'relay',
  // words 첫 낱말부터 { t, by 친 사람, id, me 진행자 }, cut 뺀 말, draft 내가 치는 중, no 못 받은 까닭
  init: () => ({ phase: 'idle', vs: false, secs: 10, words: [first()], cut: [], draft: '', no: '', endsAt: 0 }),
  demo: () => ({ phase: 'play', vs: false, secs: 10, words: DEMO.map(([t, by], i) => ({ t, by, id: i ? 'x' + i : undefined, me: !i })), cut: [], draft: '', no: '', endsAt: Date.now() + 9e3 }),
  // 지나온 낱말은 화면에 놓일 만큼만
  view: s => ({ phase: s.phase, vs: s.vs, mine: mine(s), secs: s.secs, endsAt: s.endsAt, draft: s.draft, no: s.no, n: s.words.length - 1, words: s.words.slice(-24).map(({ t, by, me }) => ({ t, by, me })) }),
  demoMs: 9000,

  open: s => s.phase === 'play' && !mine(s),
  chat(s, m) {
    if (s.phase !== 'play' || mine(s) || last(s).id === m.id) return s
    const w = wordOf(m.text)
    return why(w, last(s).t, s.words.map(x => x.t), s.cut) ? s : link(s, { t: w, by: m.name, id: m.id })
  },
  // 연습 채팅: 더 이을 수 있는 말을 주로 고르고, 가끔 틀림
  say(s, rnd) {
    const had = [...s.words.map(x => x.t), ...s.cut]
    const all = nexts(last(s).t, had)
    const easy = all.filter(w => nexts(w, had).length)
    const from = easy.length ? easy : all
    const x = rnd()
    return x < .2 && from.length ? from[Math.floor(rnd() * from.length)] : x < .4 ? BANK[Math.floor(rnd() * BANK.length)] : null
  },
  rate: 3.4,
  tick(s, now, room, act) {
    if (s.phase !== 'play' || !s.endsAt || now < s.endsAt) return s
    act?.sfx.end()
    return { ...s, phase: 'done', endsAt: 0, draft: '' }
  },

  acts: ({ get, set, sfx }) => ({
    word: t => set(s => ({ ...s, words: [{ ...s.words[0], t: t.replace(/\s/g, '') }] }), false),
    other: () => set(s => ({ ...s, words: [first(s.words[0].t)], cut: [] })),
    start: () => set(s => ({ ...s, phase: 'play', words: [s.words[0].t ? s.words[0] : first()], cut: [], draft: '', no: '', endsAt: until(s) })),
    draft: draft => set({ draft, no: '' }, false),
    put() {
      const s = get()
      const w = wordOf(s.draft)
      const no = why(w, last(s).t, s.words.map(x => x.t), s.cut)
      if (s.phase !== 'play' || !mine(s)) return
      if (no) return set({ no }, false)
      set(link(s, { t: w, by: '나', me: true }))
      sfx.pop()
    },
    /** i 번째 낱말부터 빼고 그 앞으로. 뺀 말은 다시 안 받음 */
    drop(i) { set(s => (i < 1 || !s.words[i] ? s : { ...s, phase: 'play', words: s.words.slice(0, i), cut: [...s.cut, s.words[i].t], draft: '', no: '', endsAt: until(s) })) },
    stop: () => set({ phase: 'done', endsAt: 0, draft: '' }),
    more: () => set(s => ({ ...s, phase: 'play', endsAt: until(s) })),
    again: () => set(s => ({ ...s, phase: 'idle', words: [first(s.words[0].t)], cut: [], draft: '', no: '', endsAt: 0 })),
  }),
  bar(s, a) {
    const drop = s.words.length > 1 && { icon: 'ban', tip: `없는 말, "${last(s).t}" 빼기`, on: () => a.drop(s.words.length - 1) }
    const opts = [
      { label: '누가', v: s.vs, seg: [[false, '채팅끼리'], [true, '나 대 채팅']], on: vs => a.set({ vs }) },
      { label: '시간', v: s.secs, seg: [[10, '10초'], [20, '20초'], [30, '30초'], [0, '없음']], on: secs => a.set({ secs, endsAt: s.phase === 'play' && secs ? Date.now() + secs * 1000 : 0 }) },
    ]
    if (s.phase === 'idle') return { left: [{ icon: 'shuffle', tip: '다른 낱말', on: a.other }], main: { label: '시작', on: a.start, off: !!s.words[0].t && (wordOf(s.words[0].t) ?? '').length < 2 }, opts }
    if (s.phase === 'play') return { left: [drop], main: mine(s) ? { label: '넣기', on: a.put, off: !s.draft.trim() } : { label: '그만', on: a.stop }, opts }
    return { left: [drop, { icon: 'back', tip: '이어서', on: a.more }], main: { label: '새 판', on: a.again }, opts }
  },
  line(v) { const w = v.words.at(-1); return v.phase === 'done' ? [{ t: '끝말잇기', v: v.n + '개', on: true }] : [{ t: w.by || '끝말잇기', v: w.t, on: v.phase === 'play' && v.secs > 0, p: v.phase === 'play' && v.secs ? Math.max(0, v.endsAt - Date.now()) / (v.secs * 1000) : 0 }] },

  Stage({ v, act }) {
    const S = useStage()
    const w = v.words.at(-1)
    const past = html`<${Past} v=${v} act=${act} size=${S.mini ? 44 : 60} />`
    if (v.phase === 'done') return html`<${Win} cls="t-relay" title="끝말잇기" side=${w.t} t=${v.n + '개'} sub=${v.n > 0 && `마지막 ${w.by}`} left=${v.n > 0 && past} />`
    const play = v.phase === 'play'
    const t = w.t || START[0]
    const alt = play && heads(t.at(-1))[1]
    // 나 대 채팅이면 내가 칠 줄을 늘 비워 둠. 차례가 바뀌어도 낱말 크기가 그대로
    const low = v.vs && play ? (S.mini ? 64 : 128) : S.mini ? 44 : 0
    const H = S.ah - low * 1.35
    const wide = play ? width100(t.slice(0, -1), 600, -.045) + 106 + (alt ? 58 : 0) : width100(t, 600, -.045)
    const fs = Math.min(H * .8, (S.bw / wide) * 98)
    return html`<${Frame} area cls="t-relay" title=${v.vs && play ? (v.mine ? '내 차례' : '채팅 차례') : html`<span class="cut">${w.by || '끝말잇기'}</span>`} side=${v.n > 0 && html`<${Num} v=${v.n} />`}
      left=${v.no || (!v.n ? play && '채팅에 이어서' : !v.vs && past)}>
      <div class="w" style=${`bottom:${u(low * 1.35)};font-size:${u(fs)}`}>${play
        ? html`<p key=${v.n + t} class="pin"><span>${t.slice(0, -1)}</span><b>${t.at(-1)}</b>${alt && html`<b class="alt">${alt}</b>`}</p>`
        : html`<${Edit} value=${w.t} on=${act?.word} hint=${START[0]} max=${12} label="첫 낱말" />`}</div>
      ${low > 0 && html`<div class="low" style=${`font-size:${u(low)}`}>${v.mine && play ? html`<${Edit} value=${v.draft} on=${act?.draft} hint=${heads(t.at(-1)).join(' ')} max=${12} auto=${v.n} label="이을 낱말" onKey=${e => e.key === 'Enter' && act.put()} />` : v.n > 0 && html`<${Past} v=${v} act=${act} size=${low} />`}</div>`}
      ${play && v.secs > 0 && html`<${Left} at=${v.endsAt} secs=${v.secs} />`}
    <//>`
  },
  css: px(`
.t-relay .w { position: absolute; inset: 0; display: grid; align-content: center; letter-spacing: -.045em; line-height: 1.12; white-space: nowrap; }
.t-relay .w p { display: flex; align-items: flex-end; }
.t-relay .w b { font-weight: 600; background: var(--key); color: var(--on); width: 1em; text-align: center; letter-spacing: 0; margin-left: .06em; }
[data-plate=clear] .t-relay .w b { text-shadow: none; }
.t-relay .w .alt { font-size: .5em; }
.t-relay .low { position: absolute; left: 0; right: 0; bottom: 0; white-space: nowrap; line-height: 1.2; }
.t-relay .fr-f { height: 60u; }
.t-relay .ln { position: absolute; left: -96u; right: -96u; bottom: -148u; height: 36u; }
.mini .t-relay .ln { left: -44u; right: -44u; bottom: -40u; height: 20u; }
.t-relay .past { display: flex; gap: .5em; color: var(--fg3); letter-spacing: -.03em; }
.t-relay .past b { font-weight: 600; color: var(--fg2); }
.t-relay .past button { letter-spacing: inherit; font-weight: 600; opacity: 1; white-space: nowrap; }
.t-relay .past button:hover:not(:disabled) { text-decoration: line-through; text-decoration-thickness: max(2px, .06em); }
`),
}

/** 남은 시간 띠. 무대가 이 박자에 맞춰 다시 그려지면 치던 글자가 옛 값으로 돌아가므로 따로 둠 */
const Left = ({ at, secs }) => html`<i class="ln on now" style=${`--p:${Math.max(0, at - useNow(at > 0, 60)) / (secs * 1000)}`} />`

/** 지나온 낱말. 오른쪽 끝이 바로 앞 낱말. 폭에 들어가는 만큼만 */
function Past({ v, act, size }) {
  const S = useStage()
  const list = []
  let x = 0
  for (let i = v.words.length - 2; i >= 0; i--) {
    x += (width100(v.words[i].t, 600, -.03) / 100 + (list.length ? .55 : 0)) * size
    if (x > S.bw) break
    list.unshift(i)
  }
  const off = v.n + 1 - v.words.length
  return html`<div class="past" style=${`font-size:${u(size)}`}>${list.map(i => { const t = v.words[i].t; return html`<button type="button" key=${off + i} disabled=${!act || off + i < 1} title=${act && off + i > 0 ? '없는 말, 여기부터 빼기' : undefined} onClick=${() => act?.drop(off + i)}>${t.slice(0, -1)}<b>${t.at(-1)}</b></button>` })}</div>`
}
