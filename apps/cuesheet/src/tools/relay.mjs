// 끝말잇기. 채팅이 이은 단어 가운데 먼저 온 것이 들어감. 없는 말은 스트리머가 빼면 그 앞으로 돌아감
import { html, Frame, Edit, Win, Num, u, useStage, useNow, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { heads, begin, wordOf, why } from '../lib/relay.mjs'
import { shuffle } from '../lib/rand.mjs'
import { START, BANK } from '../data/relay.mjs'
import { LATE, retime } from '../lib/late.mjs'

const last = s => s.words.at(-1)
/** 스트리머 대 채팅에서 스트리머 차례. 첫 단어는 스트리머가 낸 것 */
const mine = s => s.vs && !last(s).me
const until = s => (s.secs ? Date.now() + s.secs * 1000 : 0)
const first = (was = '') => ({ t: shuffle(START.filter(w => w !== was))[0], by: '', me: true })
const byHead = Map.groupBy(BANK, w => w[0])
const nexts = (w, had) => heads(w.at(-1)).flatMap(h => byHead.get(h) ?? []).filter(x => x !== w && !had.includes(x))
const link = (s, w) => ({ ...s, words: [...s.words, w], draft: '', no: '', won: '', endsAt: until(s) })
const DEMO = [['기차', ''], ['차표', '구름감자'], ['표범', '겨울딸기'], ['범고래', '라면참새'], ['내일', '노을젤리'], ['일기장', '새벽고래'], ['장난감', '민트수달'], ['감자', '반숙호두'], ['자전거', '졸린너구리'], ['거북이', '구름감자'], ['이야기', '우주만두'], ['기린', '고요한펭귄'], ['인사', '새벽고래'], ['사다리', '겨울딸기']]

export default {
  id: 'relay',
  // words 첫 단어부터 { t, by 친 사람, id, me 스트리머 }, cut 뺀 말, draft 스트리머가 치는 중, no 못 받은 까닭, won 시간이 다 됐을 때 이긴 쪽
  init: () => ({ phase: 'idle', vs: false, secs: 10, words: [first()], cut: [], draft: '', no: '', won: '', endsAt: 0 }),
  demo: () => ({ phase: 'play', vs: false, secs: 10, words: DEMO.map(([t, by], i) => ({ t, by, id: i ? 'x' + i : undefined, me: !i })), cut: [], draft: '', no: '', endsAt: Date.now() + 9e3 }),
  // 지나온 단어는 화면에 놓일 만큼만
  view: s => ({ phase: s.phase, vs: s.vs, mine: mine(s), secs: s.secs, endsAt: s.endsAt, draft: s.draft, no: s.no, won: s.won, n: s.words.length - 1, words: s.words.slice(-24).map(({ t, by, me }) => ({ t, by, me })) }),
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
    // 방송을 늦게 보는 것은 시청자뿐이라 스트리머 차례에는 덤이 없음
    if (s.phase !== 'play' || !s.endsAt || now < s.endsAt + (mine(s) ? 0 : LATE)) return s
    act?.sfx.end()
    return { ...s, phase: 'done', endsAt: 0, draft: '', won: s.vs ? (mine(s) ? '채팅' : '스트리머') : '' }
  },

  acts: ({ get, set, sfx }) => ({
    word: t => set(s => ({ ...s, words: [{ ...s.words[0], t: t.replace(/\s/g, '') }] }), false),
    other: () => set(s => ({ ...s, words: [first(s.words[0].t)], cut: [] })),
    start: () => set(s => ({ ...s, phase: 'play', words: [s.words[0].t ? s.words[0] : { t: START[0], by: '', me: true }], cut: [], draft: '', no: '', won: '', endsAt: until(s) })),
    draft: draft => set({ draft, no: '' }, false),
    put() {
      const s = get()
      const w = wordOf(s.draft)
      const no = why(w, last(s).t, s.words.map(x => x.t), s.cut)
      if (s.phase !== 'play' || !mine(s)) return
      if (no) return set({ no }, false)
      set(link(s, { t: w, by: '스트리머', me: true }))
      sfx.pop()
    },
    /** i 번째 단어부터 빼고 그 앞으로. 뺀 말은 다시 안 받음 */
    drop(i) { set(s => (i < 1 || !s.words[i] ? s : { ...s, phase: 'play', words: s.words.slice(0, i), cut: [...s.cut, s.words[i].t], draft: '', no: '', won: '', endsAt: until(s) })) },
    stop: () => set({ phase: 'done', endsAt: 0, draft: '' }),
    more: () => set(s => ({ ...s, phase: 'play', won: '', endsAt: until(s) })),
    again: () => set(s => ({ ...s, phase: 'idle', words: [first(s.words[0].t)], cut: [], draft: '', no: '', won: '', endsAt: 0 })),
  }),
  bar(s, a) {
    const drop = s.words.length > 1 && { icon: 'ban', tip: `없는 말, "${last(s).t}" 빼기`, on: () => a.drop(s.words.length - 1) }
    const opts = [
      { label: '누가', v: s.vs, seg: [[false, '채팅끼리'], [true, '스트리머 대 채팅']], on: vs => a.set({ vs }) },
      { label: '제한 시간', v: s.secs, seg: [[10, '10초'], [20, '20초'], [30, '30초'], [0, '없음']], on: secs => a.set(retime(s.phase === 'play', secs)) },
    ]
    if (s.phase === 'idle') return { left: [{ icon: 'shuffle', tip: '다른 단어', on: a.other }], main: { label: '시작', on: a.start, off: !!s.words[0].t && (wordOf(s.words[0].t) ?? '').length < 2 }, opts }
    if (s.phase === 'play') return { left: [{ icon: 'reset', tip: '처음으로', on: a.again }, drop], main: mine(s) ? { label: '넣기', on: a.put, off: !s.draft.trim() } : { label: '그만', on: a.stop }, opts }
    return { left: [drop, { icon: 'back', tip: '이어서', on: a.more }], main: { label: '새 판', on: a.again }, opts }
  },
  line(v) { const w = v.words.at(-1); return v.phase === 'done' ? [{ t: v.won ? v.won + ' 승리' : '끝말잇기', v: v.n + '개', on: true }] : [{ t: w.by || '끝말잇기', v: w.t, on: v.phase === 'play' && v.secs > 0, p: v.phase === 'play' && v.secs ? Math.max(0, v.endsAt - Date.now()) / (v.secs * 1000) : 0 }] },

  Stage({ v, act }) {
    const S = useStage()
    const w = v.words.at(-1)
    const big = S.mini ? 44 : 60
    if (v.phase === 'done') return html`<${Win} cls="t-relay" title="끝말잇기" t=${v.won ? v.won + ' 승리' : v.n + '개'} sub=${v.n > 0 && `${v.won ? v.n + '개, ' : ''}마지막 ${w.t}${v.won ? '' : ', ' + w.by}`} left=${v.n > 0 && html`<${Past} v=${v} act=${act} size=${big} />`} />`
    const play = v.phase === 'play'
    const t = w.t || START[0]
    const alt = play && heads(t.at(-1))[1]
    // 스트리머 대 채팅이면 스트리머가 칠 줄을 늘 비워 둠. 차례가 바뀌어도 단어 크기가 그대로
    const low = v.vs && play ? (S.mini ? 64 : 128) : S.mini ? 44 : 0
    const H = S.ah - low * 1.35
    const wide = play ? width100(t.slice(0, -1), 600, -.045) + 106 + (alt ? 58 : 0) : width100(t, 600, -.045)
    const fs = Math.min(H * .8, (S.bw / wide) * 98)
    // 누가 이었는지는 지나온 단어 줄의 오른쪽 끝에. 그 폭만큼 단어를 덜 놓음
    const by = w.by && html`<span class="by" style=${`font-size:${u(big)}`}>${w.by}</span>`
    const past = size => html`<${Past} v=${v} act=${act} size=${size} less=${w.by ? (width100(w.by, 600, -.03) * big) / 100 + 60 : 0} />`
    return html`<${Frame} area cls="t-relay" title=${v.vs && play ? (v.mine ? '스트리머 차례' : '채팅 차례') : '끝말잇기'} say=${play && !v.mine && (S.mini || S.tall ? '채팅에 이어서' : `채팅에 ${begin(t.at(-1))}하는 말`)} side=${v.n > 0 && html`<${Num} v=${v.n} />개`}
      left=${v.no || (!v.vs && v.n > 0 && past(big))} right=${!v.vs && by}>
      <div class="w" style=${`bottom:${u(low * 1.35)};font-size:${u(fs)}`}>${play
        ? html`<p key=${v.n + t} class="pin"><span>${t.slice(0, -1)}</span><b>${t.at(-1)}</b>${alt && html`<b class="alt">${alt}</b>`}</p>`
        : html`<${Edit} value=${w.t} on=${act?.word} def=${START[0]} max=${12} label="첫 단어" />`}</div>
      ${low > 0 && html`<div class="low" style=${`font-size:${u(low)}`}>${v.mine && play ? html`<${Edit} value=${v.draft} on=${act?.draft} hint=${heads(t.at(-1)).join(' ')} max=${12} auto=${v.n} label="이을 단어" onKey=${e => e.key === 'Enter' && act.put()} />` : v.n > 0 && html`${past(low)}${by}`}</div>`}
      ${play && v.secs > 0 && html`<${Left} at=${v.endsAt} secs=${v.secs} />`}
    <//>`
  },
  css: px(`
.t-relay .w { position: absolute; inset: 0; display: grid; align-content: center; letter-spacing: -.045em; line-height: 1.12; white-space: nowrap; }
.t-relay .w p { display: flex; align-items: flex-end; }
.t-relay .w b { font-weight: 600; background: var(--key); color: var(--on); width: 1em; text-align: center; letter-spacing: 0; margin-left: .06em; }
[data-plate=clear] .t-relay .w b { text-shadow: none; }
.t-relay .w .alt { font-size: .5em; }
.t-relay .low { position: absolute; left: 0; right: 0; bottom: 0; white-space: nowrap; line-height: 1.2; display: flex; justify-content: space-between; align-items: baseline; }
.t-relay .by { color: var(--fg2); letter-spacing: -.02em; }
.t-relay .big { font-variant-numeric: proportional-nums; }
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

/** 지나온 단어. 오른쪽 끝이 바로 앞 단어. 폭에 들어가는 만큼만 */
function Past({ v, act, size, less = 0 }) {
  const S = useStage()
  const list = []
  let x = 0
  for (let i = v.words.length - 2; i >= 0; i--) {
    x += (width100(v.words[i].t, 600, -.03) / 100 + (list.length ? .55 : 0)) * size
    if (x > S.bw - less) break
    list.unshift(i)
  }
  const off = v.n + 1 - v.words.length
  return html`<div class="past" style=${`font-size:${u(size)}`}>${list.map(i => { const t = v.words[i].t; return html`<button type="button" key=${off + i} disabled=${!act || off + i < 1} title=${act && off + i > 0 ? '없는 말, 여기부터 빼기' : undefined} onClick=${() => act?.drop(off + i)}>${t.slice(0, -1)}<b>${t.at(-1)}</b></button>` })}</div>`
}
