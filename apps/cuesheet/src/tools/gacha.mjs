// 채팅 가챠. 한 줄 치면 하나 나옴. 확률과 수량은 옆 판에서
import { html, Frame, Field, Call, Text, Split, Panel, IcBtn, useStage, useState, useRef, newId, fit, fitPara, u, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { cmd } from '../lib/words.mjs'
import { copyText } from '../lib/clip.mjs'
import { pickWeighted } from '../lib/rand.mjs'
import { weights, percents, rare, pct, readLine } from '../lib/gacha.mjs'
import SETS from '../data/gacha.mjs'

const WORD = '!뽑기'
const FULL = 2000
const HOLD = 1200       // 하나를 보여 주는 시간. 여럿이 한꺼번에 쳐도 읽을 수 있게
const HOLD_RARE = 3500
const MIN = 60e3

const make = x => ({ id: newId(), ...x })
const setOf = k => ({ title: SETS[k].title, items: SETS[k].items.map(([t, w, n = null]) => make({ t, w, n })) })
const none = { given: {}, last: {}, log: [], hero: null }
const can = (s, m) => s.limit === 'any' || s.last[m.id] == null || (s.limit === 'min' && m.at - s.last[m.id] >= MIN)
const left = s => weights(s.items, s.given).some(w => w > 0)

export default {
  id: 'gacha',
  // items { id, t, w 확률, n 처음 수량 (null 은 무제한) }, given 나간 수, limit 한 사람 한 번 one | 1분마다 min | 계속 any, last 사람마다 뽑은 때
  // log 나온 것 { k, uid, who, i 물건, t, rare }, 새것이 앞. seq 마지막 번호, hero 지금 크게 보이는 것 { k, at }
  init: () => ({ ...setOf(0), word: WORD, phase: 'idle', limit: 'one', seq: 0, copied: 0, ...none }),
  save: ['title', 'word', 'items', 'limit'],
  demo() {
    const s = setOf(0)
    const log = [['새벽두더지', 0], ['우주참새', 3], ['작은여우', 2], ['포도식빵', 4], ['노을만두', 1], ['반숙펭귄', 3], ['느긋한수달', 5], ['구름딸기', 3]].map(([who, i], j) => ({ k: 8 - j, uid: 'g' + j, who, i: s.items[i].id, t: s.items[i].t, rare: i === 0 }))
    return { ...s, word: WORD, phase: 'open', limit: 'one', seq: 8, copied: 0, given: {}, last: {}, log, hero: { k: 8, at: Date.now() } }
  },
  demoMs: 11000,
  // 확률과 남은 수량은 안 보냄
  view(s) {
    const at = s.log.findIndex(x => x.k === s.hero?.k)
    const pub = x => ({ k: x.k, t: x.t, who: x.who, rare: x.rare })
    const from = Math.max(0, at)
    return { title: s.title, word: s.word, phase: s.phase, hero: s.log[from] ? pub(s.log[from]) : null, list: s.log.slice(from + 1, from + 7).map(pub) }
  },

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open' || cmd(m.text, s.word.trim() || WORD) === null || !can(s, m)) return s
    const p = percents(s.items, s.given)
    const i = pickWeighted(p)
    if (i < 0) return { ...s, phase: 'idle' }
    const x = s.items[i]
    const one = { k: s.seq + 1, uid: m.id, who: m.name, i: x.id, t: x.t.trim(), rare: rare(p[i], p.filter(q => q > 0).length) }
    const t = { ...s, seq: one.k, last: { ...s.last, [m.id]: m.at }, given: x.n == null ? s.given : { ...s.given, [x.id]: (s.given[x.id] ?? 0) + 1 }, log: [one, ...s.log].slice(0, FULL) }
    return left(t) ? t : { ...t, phase: 'idle' }   // 수량이 다 나가면 자동으로 닫힘
  },
  say: (s, rnd) => (rnd() < .3 ? s.word : null),
  rate: 3,
  // 되돌려도 그 사이에 나온 것과 나간 수량은 남김
  undo(s, now) {
    if (now.seq <= s.seq || !(s.seq > 0 || s.phase === 'open')) return s
    const lost = now.log.filter(x => x.k > s.seq)
    const given = { ...s.given }
    const last = { ...s.last }
    for (const x of lost) { if (s.items.find(y => y.id === x.i)?.n != null) given[x.i] = (given[x.i] ?? 0) + 1; last[x.uid] = now.last[x.uid] ?? Date.now() }
    return { ...s, seq: now.seq, given, last, log: [...lost, ...s.log].slice(0, FULL) }
  },
  tick(s, now) {
    if (s.copied && now - s.copied > 1500) s = { ...s, copied: 0 }
    // 귀한 것은 하나도 안 지나치고, 나머지는 밀리면 최근 것으로
    const h = s.hero && s.log.find(x => x.k === s.hero.k)
    const top = s.log[0]
    if (top && top.k !== s.hero?.k && (!h || now - s.hero.at >= (h.rare ? HOLD_RARE : HOLD))) {
      const next = (h && s.log.findLast(x => x.k > h.k && x.rare)) ?? top
      s = { ...s, hero: { k: next.k, at: now } }
    }
    return s
  },

  acts: ({ get, set, sfx }) => ({
    // 나올 것이 없으면 채워서 받음. 다 나갔으면 처음 수량으로, 목록이 비었으면 예시로
    take: () => set(s => {
      const t = left(s) ? s : { ...s, ...none, items: left({ ...s, given: {} }) ? s.items : setOf(0).items }
      return { ...t, phase: 'open', word: s.word.trim() || WORD }
    }),
    close: () => set({ phase: 'idle' }),
    again: () => set(s => ({ ...s, ...none })),
    use: k => set(s => ({ ...s, ...setOf(k), ...none })),
    items(items) { this.set({ items }) },
    put(id, p) { this.set({ items: get().items.map(x => (x.id === id ? { ...x, ...p } : x)) }) },
    drop: id => set(s => ({ ...s, items: s.items.filter(x => x.id !== id) })),
    add: ls => set(s => ({ ...s, items: [...s.items, ...ls.map(x => make(typeof x === 'string' ? readLine(x) : x)).filter(x => x.t)].slice(0, 200) })),
    copy() {
      copyText(get().log.toReversed().map(x => `${x.who}\t${x.t}`).join('\n'))
      set({ copied: Date.now() }, false)
      sfx.pop()
    },
  }),
  bar(s, a) {
    return {
      main: s.phase === 'open' ? { label: '마감', on: a.close } : { label: left(s) || !s.log.length ? '받기 시작' : '처음부터', on: a.take },
      left: s.log.length ? [{ icon: 'reset', tip: '처음으로', on: a.again }] : [],
      right: s.log.length ? [{ icon: s.copied ? 'check' : 'copy', tip: '결과 복사', on: () => a.copy() }] : [],
      opts: [{ label: '한 사람', v: s.limit, seg: [['one', '한 번'], ['min', '1분마다'], ['any', '무제한']], on: limit => a.set({ limit }) }],
    }
  },
  line: v => (v.hero ? [{ t: v.hero.who, v: v.hero.t, on: v.hero.rare }] : [{ t: `채팅에 ${v.word}`, v: v.title.trim(), on: v.phase === 'open' }]),

  Stage({ v, act }) {
    const S = useStage()
    const on = v.phase === 'open'
    const title = html`<${Field} v=${v} act=${act} k="title" cls="cut" def="채팅 가챠" max=${30} />`
    if (!v.hero) return html`<${Frame} title=${title}><${Call} v=${v} act=${act} hint=${WORD} /><//>`
    const h = v.hero
    const top = { title, say: on && `채팅에 ${v.word}` }
    if (h.rare) return html`<${Frame} key=${'r' + h.k} flip area cls="t-gacha" ...${top}><${Hero} h=${h} w=${S.bw} tall=${S.ah} /><//>`
    return html`<${Frame} key="n" area cls="t-gacha" ...${top}>
      <${Split} at=${S.tall ? .4 : .54} a=${(w, H) => html`<${Hero} key=${h.k} h=${h} w=${w} tall=${H} />`} b=${!S.mini && ((w, H) => html`<${Past} list=${v.list} w=${w} h=${H} />`)} /><//>`
  },

  side: { icon: 'list', tip: '확률' },
  Side({ s, act, close }) {
    const blank = { t: '', w: null, n: null }
    const [fresh, setFresh] = useState(blank)
    const name = useRef()
    const p = percents(s.items, s.given)
    // 적은 확률이 그대로 나오면 실제 칸은 같은 수가 두 번
    const same = s.items.every((x, i) => !x.t.trim() || Math.abs(p[i] - x.w) < .05)
    const push = ls => { act.add(ls); setFresh(blank) }
    const done = () => fresh.t.trim() && push([fresh.w == null && fresh.n == null ? fresh.t : { t: fresh.t.trim(), w: fresh.w ?? 10, n: fresh.n }])
    return html`<${Panel} title="확률" n=${s.items.length} close=${close} foot=${SETS.map((x, k) => html`<button type="button" class="wide" onClick=${() => act.use(k)}>${x.title}</button>`)}>
      <ul class="l-gacha">
        <li class="hd"><span>이름</span><span>확률</span><span>수량</span>${!same && html`<span>실제</span>`}</li>
        ${s.items.map((x, i) => { const gone = x.n != null && (s.given[x.id] ?? 0) >= x.n; return html`<li key=${x.id} class=${gone ? 'gone' : ''}>
          <input value=${x.t} maxlength="40" aria-label="이름" onInput=${e => act.put(x.id, { t: e.target.value })} />
          <${Num} v=${x.w} label="확률" on=${w => act.put(x.id, { w: w ?? 0 })} />
          <${Num} v=${x.n == null ? null : x.n - (s.given[x.id] ?? 0)} label="남은 수량" int on=${n => act.put(x.id, { n: n == null ? null : n + (s.given[x.id] ?? 0) })} />
          ${!same && html`<b>${gone ? '없음' : pct(p[i])}</b>`}<${IcBtn} n="close" on=${() => act.drop(x.id)} aria-label="빼기" /></li>` })}
        <li class="new" onfocusout=${e => !e.currentTarget.contains(e.relatedTarget) && done()} onKeyDown=${e => { if (e.key === 'Enter' && !e.isComposing) { done(); name.current.focus() } }}>
          <input ref=${name} value=${fresh.t} maxlength="60" placeholder="이름" aria-label="새 이름" onInput=${e => setFresh({ ...fresh, t: e.target.value })}
            onPaste=${e => { const ls = e.clipboardData.getData('text').split(/\r?\n/).filter(x => x.trim()); if (ls.length > 1) { e.preventDefault(); push(ls) } }} />
          <${Num} v=${fresh.w} label="새 확률" hint=${fresh.t ? '10' : ''} on=${w => setFresh({ ...fresh, w })} />
          <${Num} v=${fresh.n} label="새 수량" int hint=${fresh.t ? '무제한' : ''} on=${n => setFresh({ ...fresh, n })} />
          ${!same && html`<b />`}</li>
      </ul><//>`
  },
  css: px(`
.t-gacha .one { height: 100%; display: grid; align-content: center; }
.t-gacha .who { margin-top: 40u; color: var(--fg2); white-space: nowrap; line-height: 1.2; }
.t-gacha.flip .who { color: var(--fg); }
.mini .t-gacha .who { margin-top: 22u; }
.t-gacha .past { list-style: none; padding: 0; }
.t-gacha .past li { display: flex; align-items: center; justify-content: space-between; gap: 48u; white-space: nowrap; animation: pin .45s var(--ease); }
.t-gacha .past span { color: var(--fg2); }
.l-gacha li { position: relative; gap: 6px; }
.l-gacha li input { min-width: 0; text-overflow: ellipsis; }
.l-gacha li .nb, .l-gacha .hd span + span { flex: none; width: 52px; text-align: right; }
.l-gacha li b, .l-gacha .hd span:nth-child(4) { flex: none; width: 62px; text-align: right; font-size: 15px; font-weight: 500; color: var(--fg2); }
.l-gacha .hd span:nth-child(4) { font-size: inherit; color: inherit; }
.l-gacha .hd { min-height: 32px; font-size: 13px; font-weight: 500; color: var(--fg3); border-top: 0; }
.l-gacha .hd span:first-child { flex: 1; }
.l-gacha .gone, .l-gacha .gone b { color: var(--fg3); }
.l-gacha li .ic { position: absolute; right: -6px; background: var(--pop); }
`),
}

/** 나온 것을 크게, 그 아래 뽑은 사람 */
function Hero({ h, w, tall }) {
  const S = useStage()
  const who = S.mini ? 56 : h.rare ? 104 : 84
  const low = S.mini ? 34 : 44
  const box = tall - who * 1.2 - (S.mini ? 26 : 44)
  const o = { w, h: box, min: S.mini ? 40 : 64, tight: -.045, lh: 1.08 }
  const max = fitPara(h.t, w * .98, box, { ...o, max: S.h * (S.tall ? .2 : h.rare ? .46 : .36) })
  const fs = fit(h.who, w, who, low)
  return html`<div class="one pin"><${Text} value=${h.t} ...${o} max=${max} /><p class="who" style=${`font-size:${u(fs)}`}>${clip(h.who, w, fs)}</p></div>`
}

const wide = (t, fs) => width100(t, 600, -.03) / 100 * fs
/** 칸보다 길면 글자에서 자르고 줄임표 */
function clip(t, w, fs) {
  if (wide(t, fs) <= w) return t
  const l = [...t]
  while (l.length > 1 && wide(l.join('') + '…', fs) > w) l.pop()
  return l.join('').trimEnd() + '…'
}

/** 지난 여섯. 자리는 처음부터 비워 둠. 이름과 나온 것이 한 줄에 안 들어가면 함께 작아짐 */
function Past({ list, w, h }) {
  const S = useStage()
  const row = Math.min(h / 6, 132)
  const base = Math.min(72, row * .56)
  return html`<ul class="past">${list.map(x => {
    const all = wide(x.who, base) + wide(x.t, base) + 48
    const fs = Math.max(48, Math.min(base, base * w / all))
    const room = w - 48
    const a = Math.min(wide(x.who, fs), Math.max(room * .42, room - wide(x.t, fs)))
    return html`<li key=${x.k} style=${`height:${u(row)};font-size:${u(fs)}`}><span>${clip(x.who, a + 1, fs)}</span><b>${clip(x.t, room - a + 1, fs)}</b></li>`
  })}</ul>`
}

/** 치는 동안은 친 글 그대로, 비우면 null */
function Num({ v, on, label, int, hint = int ? '무제한' : '0' }) {
  const [t, set] = useState(null)
  return html`<input class="nb" inputmode="decimal" value=${t ?? v ?? ''} placeholder=${hint} aria-label=${label} maxlength="8" onBlur=${() => set(null)}
    onInput=${e => { const x = e.target.value; set(x); const n = parseFloat(x); on(Number.isFinite(n) && n >= 0 ? (int ? Math.floor(n) : n) : null) }} />`
}
