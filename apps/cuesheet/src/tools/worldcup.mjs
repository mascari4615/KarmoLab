// 이상형 월드컵. 그림이나 이름 둘 중 하나를 골라 우승까지. 고르는 사람은 진행자 또는 채팅
import { html, Frame, Versus, Wall, Field, Remain, Pic, Panel, Icon, IcBtn, u, fit, fitPara, useStage, useFrame, useNow, useRef, useState, useEffect, item, px, ease } from '../kit/ui.mjs'
import { castVote, countVotes, leaders, percents, readChoice } from '../lib/tally.mjs'
import { shuffle } from '../lib/rand.mjs'
import { plain } from '../lib/words.mjs'
import { putPic, picFiles, choosePics } from '../lib/pics.mjs'
import { width100 } from '../lib/fit.mjs'
import { cup, ranks, roundName, sizeOf, nameOf, tiles } from '../lib/worldcup.mjs'
import PACKS from '../data/worldcup.mjs'
import { LATE } from '../lib/late.mjs'

const MAX = 64
/** 화면 가득 키워도 뭉개지지 않을 만큼 */
const WIDE = 1600
const ENTER = 420
const FILL = 500
/** 고른 뒤 다음 경기까지. 채운 화면에서 이름을 읽을 시간이 들어감 */
const STAY = 1200

const real = list => list.filter(x => x.t.trim() || x.pic)
const packed = k => PACKS[k][1].map(t => item(t))
/** 경기 하나의 처음 상태 */
const match = (s, now) => ({ at: now, votes: {}, pick: null, endsAt: s.by === 'chat' ? now + s.secs * 1000 : 0 })
const pairOf = s => (s.phase === 'play' ? cup(s.run, s.wins).pair : null)

export default {
  id: 'worldcup',
  digits: true,
  save: ['title', 'list', 'by', 'secs', 'cut'],
  // pack 은 준비된 묶음을 손대지 않고 쓰는 동안의 번호. cut 은 몇 명만 뽑아 할지 (0 전부)
  init: () => ({ title: '', list: [], pack: 0, by: 'me', secs: 10, cut: 0, phase: 'edit', run: [], wins: [], votes: {}, endsAt: 0, at: 0, pick: null, last: null, rank: false, miss: 0 }),
  demo() {
    const list = packed(0)
    const at = ts => ts.map(t => list.find(x => x.t === t))
    const run = at(['라면', '순대', '떡볶이', '만두', '치킨', '회', '족발', '국밥', '피자', '타코야키', '곱창', '김밥', '마라탕', '보쌈', '닭발', '햄버거'])
    return { title: '야식 월드컵', list, pack: 0, by: 'chat', secs: 10, cut: 0, phase: 'play', run, wins: [0, 0, 0, 0, 0, 0, 0, 0, 1], votes: {}, endsAt: Date.now() + 10e3, at: Date.now(), pick: null, rank: false, miss: 0 }
  },
  demoPress: [4800],
  demoMs: 8200,
  // 누가 어디에 냈는지는 빼고 표 수만
  view(s) {
    const base = { title: s.title, hint: (s.pack == null ? '이상형' : PACKS[s.pack][0]) + ' 월드컵', phase: s.phase }
    if (s.phase === 'edit') {
      const list = real(s.list)
      const n = list.length || PACKS[0][1].length
      return { ...base, ghost: !list.length, list: list.length ? list : PACKS[s.pack ?? 0][1].map((t, i) => ({ id: 'g' + i, t })), size: sizeOf(s.cut ? Math.min(s.cut, n) : n) }
    }
    if (s.phase === 'done') return { ...base, at: s.at, rank: s.rank, p: s.last, top: ranks(s.run, s.wins) }
    const { size, no, of, pair, soon } = cup(s.run, s.wins)
    const prev = s.wins.length ? cup(s.run, s.wins.slice(0, -1)).pair[s.wins.at(-1)] : null
    return { ...base, at: s.at, size, no, of, pair, soon: soon.filter(x => x.pic).map(({ id, pic }) => ({ id, pic })), prev: prev?.pic ? { id: prev.id, pic: prev.pic } : null, pick: s.pick, endsAt: s.endsAt, counts: countVotes(s.votes, 2) }
  },

  open: s => s.phase === 'play' && s.endsAt > 0 && !s.pick,
  chat(s, m) {
    if (s.phase !== 'play' || !s.endsAt || s.pick) return s
    const votes = castVote(s.votes, m.id, readChoice(m.text, pairOf(s).map(x => x.t)))
    return votes === s.votes ? s : { ...s, votes }
  },
  // 연습 채팅: 경기마다 몰리는 쪽이 다름. 가끔 번호 대신 이름
  say(s, rnd, uid) {
    if (rnd() > .82) return null
    const i = (uid * 7 + s.wins.length * 13) % 10 < 4 + (s.wins.length % 3) ? 1 : 0
    return rnd() < .86 ? String(i + 1) : pairOf(s)?.[i].t ?? null
  },
  rate: 14,
  tick(s, now, room, act) {
    if (s.phase !== 'play') return s
    if (s.pick) {
      if (now < s.pick.at + STAY) return s
      const wins = [...s.wins, s.pick.i]
      if (!cup(s.run, wins).champ) return { ...s, wins, ...match(s, now) }
      act.sfx.hit()
      return { ...s, ...match(s, now), wins, endsAt: 0, phase: 'done', rank: false, last: s.pick.p ?? null }
    }
    if (!s.endsAt || now < s.endsAt + LATE) return s
    const c = countVotes(s.votes, 2)
    const top = leaders(c)
    // 아무도 안 냈으면 시간을 다시 주고, 동점이면 한 표가 갈릴 때까지 기다림
    if (!top.length) return { ...s, endsAt: now + s.secs * 1000 }
    if (top.length > 1) return s
    act.sfx.pop()
    return { ...s, endsAt: 0, pick: { i: top[0], at: now, p: percents(c)[top[0]] } }
  },

  acts: ({ get, set, sfx }) => ({
    /** 이름과 그림을 고치면 하고 있는 경기에도 바로 보임. 뺀 후보는 다음 판부터 빠짐 */
    list(list) { const s = get(); set({ list: list.slice(0, MAX), pack: list.length ? null : 0, miss: 0, run: s.run.map(x => list.find(y => y.id === x.id) ?? x) }) },
    /** 그림 파일을 후보로. 이름이 같은 후보가 그림 없이 있으면 거기에 넣음 */
    async pics(files, id) {
      let first = true
      let miss = 0
      for (const f of files) {
        const pic = await putPic(f, WIDE)
        if (!pic) { miss++; continue }
        const list = get().list
        const t = nameOf(f.name)
        const to = id ?? list.find(x => !x.pic && t && plain(x.t) === plain(t))?.id
        if (!to && list.length >= MAX) break
        const next = to ? list.map(x => (x.id === to ? { ...x, t: x.t || t, pic } : x)) : [...list, item(t, { pic })]
        set({ list: next, pack: null, run: get().run.map(x => next.find(y => y.id === x.id) ?? x) }, first)
        first = false
      }
      set({ miss }, false)
    },
    other() { const k = ((get().pack ?? -1) + 1) % PACKS.length; set({ pack: k, title: PACKS[k][0] + ' 월드컵', list: packed(k) }) },
    start() {
      const s = get()
      const own = real(s.list)
      const list = own.length ? own : packed(s.pack ?? 0)
      if (list.length < 2) return
      set({ list, title: s.title.trim() || (own.length ? '' : PACKS[s.pack ?? 0][0] + ' 월드컵'), run: shuffle(list).slice(0, s.cut || MAX), wins: [], ...match(s, Date.now()), phase: 'play', rank: false, miss: 0 })
      sfx.count()
    },
    pick(i) { const s = get(); if (s.phase !== 'play' || s.pick) return; set({ pick: { i, at: Date.now() }, endsAt: 0 }); sfx.pop() },
    ask: () => set({ votes: {}, endsAt: Date.now() + get().secs * 1000 }),
    close() { const s = get(); const c = countVotes(s.votes, 2); const top = leaders(c); if (top.length === 1) { set({ endsAt: 0, pick: { i: top[0], at: Date.now(), p: percents(c)[top[0]] } }); sfx.pop() } },
    by(by) { const s = get(); set({ by, ...(s.phase === 'play' && !s.pick ? { votes: {}, endsAt: by === 'chat' ? Date.now() + s.secs * 1000 : 0 } : {}) }) },
    back() { const s = get(); set({ ...match(s, Date.now()), wins: s.pick ? s.wins : s.wins.slice(0, -1), phase: 'play', rank: false }) },
    again: () => set({ phase: 'edit', run: [], wins: [], votes: {}, pick: null, endsAt: 0, rank: false }),
  }),
  bar(s, a) {
    const n = real(s.list).length || PACKS[0][1].length
    const cuts = [32, 16, 8].filter(k => k < n)
    const opts = [
      { label: '고르기', v: s.by, seg: [['me', '내가'], ['chat', '채팅']], on: a.by },
      { label: '투표 시간', v: s.secs, seg: [[10, '10초'], [20, '20초'], [30, '30초']], on: secs => a.set({ secs }) },
      ...(s.phase === 'edit' && cuts.length ? [{ label: '몇 강', v: cuts.includes(s.cut) ? s.cut : 0, seg: [[0, String(sizeOf(n))], ...cuts.filter(k => k < sizeOf(n)).map(k => [k, String(k)])], on: cut => a.set({ cut }) }] : []),
    ]
    if (s.phase === 'edit') return { main: { label: '시작', on: a.start, off: n < 2 }, left: s.pack != null ? [{ icon: 'shuffle', tip: '다른 주제', on: a.other }] : [], opts }
    if (s.phase === 'done') {
      return s.rank
        ? { main: { label: '다시 하기', on: a.again }, left: [{ icon: 'back', tip: '우승 화면', on: () => a.set({ rank: false }) }], opts }
        : { main: { label: '순위', on: () => a.set({ rank: true }) }, left: [{ icon: 'back', tip: '앞 경기', on: a.back }], opts }
    }
    const asking = s.endsAt > 0 && !s.pick
    return {
      main: asking ? { label: '마감', on: a.close, off: leaders(countVotes(s.votes, 2)).length !== 1 } : { label: '채팅 투표', on: a.ask, off: !!s.pick },
      left: [{ icon: 'back', tip: '앞 경기', on: a.back, off: !s.wins.length && !s.pick }],
      right: [{ icon: 'stop', tip: '그만하기', on: a.again }],
      opts,
    }
  },
  key(e, a, s) {
    const i = /^(Digit1|Numpad1|ArrowLeft|ArrowUp)$/.test(e.code) ? 0 : /^(Digit2|Numpad2|ArrowRight|ArrowDown)$/.test(e.code) ? 1 : -1
    if (i < 0 || s.phase !== 'play') return
    e.preventDefault()
    a.pick(i)
  },
  line(v) {
    if (v.phase === 'edit') return [{ t: v.title.trim() || v.hint, v: v.size + '강' }]
    if (v.phase === 'done') return [{ t: v.title.trim() || v.hint, v: v.top[0][0].t || '우승', on: true }]
    const c = v.pick ? [] : leaders(v.counts)
    const pct = percents(v.counts)
    const ask = v.endsAt > 0
    return [{ t: round(v) }, ...v.pair.map((x, i) => ({ t: x.t || i + 1 + '번', v: ask ? pct[i] + '%' : null, p: ask ? pct[i] / 100 : null, on: v.pick ? v.pick.i === i || undefined : c.includes(i) && c.length === 1 }))]
  },

  side: { icon: 'list', tip: '후보' },
  Side: ({ s, act, close }) => html`<${Panel} title="후보" n=${s.list.length} close=${close} acts=${[{ icon: 'trash', tip: '비우기', off: !s.list.length, on: () => act.list([]) }]}
    foot=${html`<${PicFoot} on=${act.pics} miss=${s.miss} />`}><${PicList} list=${s.list} on=${act.list} pics=${act.pics} max=${MAX} /><//>`,

  Stage({ v, act }) {
    const over = usePics(act?.pics)
    const P = { v, act, over }
    if (v.phase === 'edit') return html`<${Ready} ...${P} />`
    if (v.phase === 'done') return v.rank ? html`<${Rank} ...${P} />` : html`<${Champ} ...${P} />`
    return v.pair.some(x => x.pic) ? html`<${Faces} ...${P} />` : html`<${Words} ...${P} />`
  },
  css: picCss() + px(`
.t-worldcup.ghost .wall { color: var(--fg3); }
.t-worldcup .rd { color: var(--fg2); }
.t-worldcup .rd + span { margin-left: .5em; }

/* 그림 칸. 제목 줄 바로 아래 (--top) 부터 화면 끝까지 */
.wc { position: absolute; inset: var(--top) 0 0; overflow: hidden; color: #fff; }
.wc .pic { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 32%; }
.wcc { position: absolute; inset: 0; overflow: hidden; background: var(--w2); }
.wcc.soon { opacity: 0; pointer-events: none; }
.wcc.l { right: 50%; transform: translateX(calc((var(--a, 1) - 1) * 100%)); }
.wcc.r { left: 50%; transform: translateX(calc((1 - var(--a, 1)) * 100%)); }
.wcc.l.won { z-index: 1; right: calc((1 - var(--b, 1)) * 50%); }
.wcc.r.won { z-index: 1; left: calc((1 - var(--b, 1)) * 50%); }
.tall .wcc.l { inset: 0 0 50%; transform: translateY(calc((var(--a, 1) - 1) * 100%)); }
.tall .wcc.r { inset: 50% 0 0; transform: translateY(calc((1 - var(--a, 1)) * 100%)); }
.tall .wcc.l.won { bottom: calc((1 - var(--b, 1)) * 50%); }
.tall .wcc.r.won { top: calc((1 - var(--b, 1)) * 50%); }
.wcc:has(.pic)::after, .wct:has(.pic):has(.wcn)::after { content: ""; position: absolute; inset: 40% 0 0; background: linear-gradient(transparent, rgb(0 0 0 / .8)); }
.wcc > .ln { position: absolute; z-index: 2; inset: 0 0 auto; --fill: rgb(0 0 0 / .45); --fg3: rgb(255 255 255 / .5); --key: #fff; }
.wcn { position: absolute; z-index: 2; left: var(--pad); right: var(--pad); bottom: 60u; display: flex; align-items: baseline; line-height: 1.12; letter-spacing: -.04em; }
.mini .wcn { bottom: 34u; }
.wcn em { font-style: normal; width: .85em; flex: none; opacity: .62; }
.wcn b { font-weight: 600; margin-left: auto; }
.wcc:not(:has(.pic)), .wct:not(:has(.pic)) { color: var(--fg); }
.wc.act .wcc { cursor: pointer; }
.wc.act .pic { transition: opacity .15s; }
.wc.act:hover .wcc:not(:hover) .pic { opacity: .62; }
.t-worldcup.act .vs .tap:hover { background: var(--w1); }

/* 준비한 후보와 순위. 빈틈없이 깐 그림 */
.wc.all > div, .tall .wc.rank > div { display: flex; }
.wc.rank { display: flex; }
.tall .wc.rank { display: block; }
.wct { position: relative; min-width: 0; overflow: hidden; background: var(--w1); }
.wck { position: absolute; z-index: 2; font-weight: 600; font-size: 52u; letter-spacing: -.02em; }
.mini .wck { font-size: 34u; }
.wct:has(.wck):has(.pic)::before { content: ""; position: absolute; z-index: 1; inset: 0 0 auto; height: 180u; background: linear-gradient(rgb(0 0 0 / .6), transparent); }

/* 우승 그림은 제목 줄 뒤까지. 이름은 뒤집힌 띠에 */
.wc.one { top: calc((1 - var(--c, 1)) * var(--top)); }
.wc.one::before { content: ""; position: absolute; z-index: 1; inset: 0 0 auto; height: 300u; background: linear-gradient(rgb(0 0 0 / .62), transparent); }
.wc.one > .inv { position: absolute; z-index: 2; inset: auto 0 0; padding: 36u var(--pad) 44u; clip-path: inset(0 calc((1 - var(--d, 1)) * 100%) 0 0); }
.mini .wc.one > .inv { padding-block: 18u 22u; }
.t-worldcup.top { color: #fff; }

/* 글만 있는 경기에서 고른 말. 그 반쪽이 뒤집힌 채 화면 끝까지 넓어짐 */
.fr.won { z-index: 3; clip-path: inset(calc((1 - var(--b, 1)) * var(--top)) calc((1 - var(--b, 1)) * 50%) 0 0); }
.fr.won.r { clip-path: inset(calc((1 - var(--b, 1)) * var(--top)) 0 0 calc((1 - var(--b, 1)) * 50%)); }
.wcg { position: absolute; inset: 0; display: grid; align-content: center; line-height: 1.12; letter-spacing: -.045em; transform: translateX(calc((1 - var(--b, 1)) * var(--from, 0%))); }
.fr.won.r .wcg { --from: 50%; }
.wcg b { font-weight: 600; font-size: 104u; letter-spacing: -.04em; margin-top: 44u; }
.mini .wcg b { font-size: 60u; margin-top: 24u; }
.wcg p { transform: scale(calc(.55 + .45 * var(--b, 1))); transform-origin: 0 50%; }
.t-worldcup .vs p { line-height: 1.12; letter-spacing: -.045em; }

/* 글만 있는 순위. 우승 줄만 화면 끝에서 끝까지 뒤집힘 */
.wcr { list-style: none; padding: 0; margin: 0 calc(-1 * var(--pad)); }
.wcr li { display: flex; align-items: center; padding: 0 var(--pad); letter-spacing: -.045em; white-space: nowrap; }
.wcr span + span { margin-left: .6em; }
.wcr em { font-style: normal; flex: none; font-size: 52u; letter-spacing: -.02em; color: var(--fg2); }
.mini .wcr em { font-size: 34u; }
`),
}

/** 그림이 시작하는 높이 (u). 제목 줄 바로 아래 */
const topOf = S => (S.mini ? 106 : 184)
const round = v => (v.size === 2 ? '결승' : `${roundName(v.size)} ${v.no}/${v.of}`)

/** 제목. 오른쪽 글 (side) 을 피해 줄어듦. 방송 화면에서는 비어 있으면 묶음 이름 */
function Title({ v, act, side = '' }) {
  const S = useStage()
  const base = S.mini ? 52 : 72
  const t = v.title.trim() || v.hint
  // 틈 48, 오른쪽 글 안의 사이, 채팅을 받는 중이라는 네모까지
  const style = `font-size:${u(fit(t, S.bw - (side ? (width100(side, 600, -.03) / 100 + .5) * base + 56 + (S.open ? 50 : 0) : 0), base, base * .4, 600, -.03))}`
  return act ? html`<${Field} v=${v} act=${act} k=title hint=${v.hint} max=${40} cls="cut" style=${style} />` : html`<span class="cut" style=${style}>${t}</span>`
}
const Score = ({ v }) => {
  const now = useNow(v.endsAt > 0, 200)
  if (!v.endsAt || v.pick) return html`<span class="rd">${round(v)}</span>`
  return html`<span class="rd">${round(v)}</span><span>${now >= v.endsAt + LATE && v.counts[0] ? '동점' : html`<${Remain} at=${v.endsAt} />`}</span>`
}

/** 낱말이 가운데서 끊기지 않는 가장 큰 글자. 여러 글을 주면 모두에 맞는 크기 */
const word = (ts, w, h, max, min, lh = 1.12) => Math.min(...ts.map(t => {
  const long = Math.min(...t.split(/\s+/).map(k => fit(k, w, max)))
  return Math.max(min, Math.min(long, fitPara(t, w, h, { max, min, lh })))
}))

/** 되도록 한 줄로. 한 줄로는 너무 작아질 때만 두 줄 */
const line1 = (t, w, h, max, min) => { const one = fit(t, w, max); return one >= max * .62 ? one : word([t], w, h, max, min) }

/** 그림 한 칸. 그림이 없으면 이름이 그 자리를 채움. w, h 는 칸 크기 (u). bare 면 그림에 이름을 안 얹음 */
function Tile({ x, w, h, fs, tag, bare }) {
  const S = useStage()
  const pad = Math.min(S.pad, w * .12)
  // 위아래는 옆 칸과 줄이 맞게 칸 크기와 무관
  const edge = Math.min(S.mini ? 24 : 44, h * .13)
  const lo = S.mini ? 34 : 48
  const size = x.pic ? fs ?? line1(x.t, w - pad * 2, h * .4, Math.min(h * .24, w * .2, S.h * .16), lo) : word([x.t], w - pad * 2, h - pad * 2 - (tag ? lo * 1.6 : 0), S.h * .2, lo * .8)
  return html`<div class="wct" style=${`flex:${w} 1 0;height:${u(h)}`}>
    ${x.pic && html`<${Pic} id=${x.pic} alt=${x.t} />`}
    ${tag && html`<b class="wck" style=${`left:${u(pad)};top:${u(edge)}`}>${tag}</b>`}
    ${x.t && !(x.pic && bare) && html`<div class="wcn" style=${`left:${u(pad)};right:${u(pad)};bottom:${u(edge)};font-size:${u(size)}`}><span class="txt">${x.t}</span></div>`}
  </div>`
}

function Ready({ v, act, over }) {
  const S = useStage()
  const pics = v.list.some(x => x.pic)
  const W = S.w
  const H = S.h - topOf(S)
  const rows = pics ? tiles(v.list.length, W, H) : []
  const [w, h] = [W / Math.max(1, ...rows), H / rows.length]
  // 이름은 모든 칸에 같은 크기로 들어갈 때만. 빽빽하면 그림만
  const lo = S.mini ? 34 : 48
  const fs = Math.min(...v.list.filter(x => x.pic && x.t).map(x => line1(x.t, w * .75, h * .5, Math.min(h * .24, S.h * .11), lo)), S.h * .11)
  let at = 0
  // 그림을 끌고 들어오면 판이 뒤집힘
  return html`<${Frame} cls=${'t-worldcup' + (v.ghost ? ' ghost' : '') + (over ? ' inv' : '')} title=${html`<${Title} v=${v} act=${act} side=${v.size + '강'} />`} side=${html`<span class="rd">${v.size}강</span>`}>
    ${!pics && html`<${Wall} names=${v.list.map(x => x.t)} w=${S.bw} h=${S.bh - 60} max=${S.h * (v.list.length > 6 ? .15 : .3)} />`}<//>
    ${pics && html`<div class="wc all" style=${`--top:${u(topOf(S))}`}>${rows.map((n, r) => html`<div key=${r}>${v.list.slice(at, at += n).map(x => html`<${Tile} key=${x.id} x=${x} w=${W / n} h=${h} fs=${fs} bare=${w < lo * 5.6 || h < lo * 3.6} />`)}</div>`)}</div>`}`
}

/** 글만 있는 경기. 고르면 그 반쪽이 뒤집힌 채 화면을 채움 */
function Words({ v, act }) {
  const S = useStage()
  const box = useRef()
  const ask = v.endsAt > 0
  const pct = percents(v.counts)
  const top = ask ? leaders(v.counts) : []
  const won = v.pick
  useFrame(!!won && !S.still, () => {
    const b = Math.min(1, Math.max(0, (Date.now() - won.at) / FILL))
    box.current?.style.setProperty('--b', ease.inOut(b))
    return b < 1
  }, [won?.at])
  const head = { title: html`<${Title} v=${v} act=${act} side=${round(v) + (ask ? ' 0:00' : '')} />`, side: html`<${Score} v=${v} />` }
  const cw = S.w / 2 - S.pad * 1.6
  const fs = word(v.pair.map(x => x.t), cw, S.ah * .8 - (S.mini ? 20 : 60), S.h * .3, S.mini ? 34 : 48)
  return html`<div ref=${box} class="wcx" style=${`--top:${u(topOf(S))}`}><${Frame} area cls=${'t-worldcup' + (act ? ' act' : '')} ...${head}>
    <${Versus} h=${S.ah} click=${act?.pick} sides=${v.pair.map((x, i) => ({ el: html`<p class="txt" style=${`font-size:${u(fs)};visibility:${won ? 'hidden' : 'visible'}`}>${x.t}</p>`, p: ask ? pct[i] / 100 : 0, on: top.length === 1 && top[0] === i, r: html`<span class="d2">${won ? '' : i + 1}</span>` }))} />
  <//>${won && html`<div data-over><${Grown} x=${v.pair[won.i]} p=${won.p} cls=${'t-worldcup won' + (won.i ? ' r' : '')} ...${head} /></div>`}</div>`
}
/** 뒤집힌 화면 한 장에 이름 하나. 고른 순간과 우승이 같은 자리, 같은 크기 */
function Grown({ x, p, cls, ...head }) {
  const S = useStage()
  const has = p != null
  return html`<${Frame} cls=${'inv ' + cls} ...${head}><div class="wcg"><p class="txt" style=${`font-size:${u(word([x.t], S.bw, S.bh * (has ? .66 : .86), S.h * (has ? .38 : .45), S.mini ? 34 : 48))}`}>${x.t}</p>${has && html`<b>${p}%</b>`}</div><//>`
}

const Name = ({ x, n, w, fs, p }) => html`<div class="wcn" style=${`font-size:${u(fs)}`}><em>${n}</em><span class="txt" style=${`width:${u(w - fs * .85)}`}>${x.t}</span>${p != null && html`<b class="k">${p}%</b>`}</div>`

function Faces({ v, act }) {
  const S = useStage()
  const box = useRef()
  const ask = v.endsAt > 0
  const pct = percents(v.counts)
  const top = ask ? leaders(v.counts) : []
  useFrame(!S.still, () => {
    const t = Date.now()
    const a = Math.min(1, (t - v.at) / ENTER)
    const b = v.pick ? Math.min(1, (t - v.pick.at) / FILL) : 1
    box.current?.style.setProperty('--a', ease.out4(Math.max(0, a)))
    box.current?.style.setProperty('--b', ease.inOut(Math.max(0, b)))
    return a < 1 || b < 1
  }, [v.at, v.pick?.at])
  const w = (S.tall ? S.w : S.w / 2) - S.pad * 2
  const max = S.mini ? 60 : 118
  const lo = S.mini ? 34 : 48
  // 번호 자리 (.9em) 를 뺀 폭에 맞춤. 그림이 있는 이름끼리는 같은 크기, 글만 있는 쪽은 칸을 채움
  const size = (ts, h, top) => word(ts, w - word(ts, w, h, top, lo) * .85, h, top, lo)
  const fs = size(v.pair.filter(x => x.pic).map(x => x.t), S.mini ? 136 : 270, max)
  // 칸은 후보마다 하나. 미리 띄운 그림이 그대로 들어오고, 이긴 그림은 다음 두 칸이 덮을 때까지 뒤에 남음
  const ids = v.pair.map(x => x.id)
  const back = [v.prev && { ...v.prev, as: 'prev' }, ...v.soon.map(x => ({ ...x, as: 'soon' }))].filter(x => x && !ids.includes(x.id))
  return html`<${Frame} cls="t-worldcup" title=${html`<${Title} v=${v} act=${act} side=${round(v) + (ask ? ' 0:00' : '')} />`} side=${html`<${Score} v=${v} />`} />
    <div ref=${box} class=${'wc' + (act && !v.pick ? ' act' : '')} style=${`--top:${u(topOf(S))}`}>
      ${back.map(x => html`<div key=${x.id} class=${'wcc ' + x.as} aria-hidden="true"><${Pic} id=${x.pic} /></div>`)}
      ${v.pair.map((x, i) => html`<div key=${x.id} class=${'wcc ' + 'lr'[i] + (v.pick?.i === i ? ' won' : '')} role=${act && 'button'} aria-label=${act && (x.t || i + 1 + '번')} onClick=${act && (() => act.pick(i))}>
        ${x.pic && html`<${Pic} id=${x.pic} alt=${x.t} />`}
        ${ask && html`<i class=${'ln' + (top.length === 1 && top[0] === i ? ' on' : '')} style=${`--p:${pct[i] / 100}`} />`}
        ${!(v.pick && v.pick.i !== i) && html`<${Name} x=${x} n=${i + 1} w=${w} fs=${x.pic ? fs : size([x.t], S.h * (S.tall ? .28 : .6), S.h * .2)} p=${v.pick?.p} />`}
      </div>`)}
    </div>`
}

/** 우승. 그림이 제목 줄 뒤까지 화면 전체로 */
function Champ({ v, act }) {
  const S = useStage()
  const box = useRef()
  const x = v.top[0][0]
  useFrame(!!x.pic && !S.still, () => {
    const t = Date.now() - v.at
    box.current?.style.setProperty('--c', ease.inOut(Math.min(1, Math.max(0, t / FILL))))
    box.current?.style.setProperty('--d', ease.out4(Math.min(1, Math.max(0, (t - FILL * .6) / FILL))))
    return t < FILL * 1.6
  }, [v.at])
  const head = { title: html`<${Title} v=${v} act=${act} side="우승" />`, side: '우승' }
  if (!x.pic) return html`<${Grown} x=${x} p=${v.p} cls="t-worldcup" ...${head} />`
  return html`<div ref=${box} class="wc one" style=${`--top:${u(topOf(S))}`}><${Pic} id=${x.pic} alt=${x.t} />
      ${x.t && html`<div class="inv"><p class="txt" style=${`font-size:${u(word([x.t], S.bw, S.h * .3, S.h * .2, S.mini ? 34 : 48))};line-height:1.12;letter-spacing:-.045em`}>${x.t}</p></div>`}</div>
    <${Frame} cls="t-worldcup top" ...${head} />`
}

const PLACE = ['우승', '준우승', '4강', '8강']
function Rank({ v, act }) {
  const S = useStage()
  const top = S.mini && v.top.flat().some(x => x.pic) ? v.top.slice(0, 3) : v.top
  const title = html`<${Title} v=${v} act=${act} />`
  if (!top.flat().some(x => x.pic)) {
    const part = [.4, .24, .18, .18].slice(0, top.length)
    const all = part.reduce((a, b) => a + b, 0)
    const lead = S.bw * (S.tall ? .2 : S.mini ? .16 : .14)
    return html`<${Frame} area cls="t-worldcup" title=${title}><ol class="wcr">${top.map((list, i) => {
      const h = (S.ah * part[i]) / all
      const t = list.map(x => x.t).join('  ')
      const gap = (list.length - 1) * .6
      const fs = Math.min(h * (i ? .54 : .7), fit(t, S.bw - lead, 999) * (1 - gap * .06))
      return html`<li key=${i} class=${i ? '' : 'inv'} style=${`height:${u(h)};font-size:${u(Math.max(S.mini ? 30 : 44, fs))}`}><em style=${`width:${u(lead)}`}>${PLACE[i]}</em>${list.map(x => html`<span key=${x.id} class="cut">${x.t}</span>`)}</li>`
    })}</ol><//>`
  }
  const H = S.h - topOf(S)
  const part = (S.tall ? [.4, .26, .19, .15] : [.42, .26, .18, .14]).slice(0, top.length)
  const all = part.reduce((a, b) => a + b, 0)
  return html`<${Frame} cls="t-worldcup" title=${title} />
    <div class="wc rank" style=${`--top:${u(topOf(S))}`}>${top.map((list, i) => {
      const len = ((S.tall ? H : S.w) * part[i]) / all
      return html`<div key=${i} style=${S.tall ? `height:${u(len)}` : `width:${u(len)}`}>${list.map((x, k) => html`<${Tile} key=${x.id} x=${x} w=${S.tall ? S.w / list.length : len} h=${S.tall ? len : H / list.length} tag=${k ? null : PLACE[i]} />`)}</div>`
    })}</div>`
}

// 그림을 넣는 부품. 티어표도 씀 ------------------------------------------
/** 창 어디에 끌어 놓거나 붙여넣은 그림을 받음. 끌고 있는 동안 true */
export function usePics(on) {
  const [over, set] = useState(false)
  const f = useRef()
  f.current = on
  useEffect(() => {
    if (!f.current) return
    const has = e => [...(e.dataTransfer?.types ?? [])].includes('Files')
    const drag = e => { if (has(e)) { e.preventDefault(); set(true) } }
    const leave = e => { if (!e.relatedTarget) set(false) }
    const drop = e => { if (!has(e)) return; e.preventDefault(); set(false); const fs = picFiles(e.dataTransfer); if (fs.length) f.current(fs) }
    // 글 칸에 글을 붙이는 중이면 딸려 온 그림은 넘김
    const paste = e => { const fs = picFiles(e.clipboardData); if (!fs.length || (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.clipboardData.getData('text'))) return; e.preventDefault(); f.current(fs) }
    addEventListener('dragover', drag); addEventListener('dragleave', leave); addEventListener('drop', drop); addEventListener('paste', paste)
    return () => { removeEventListener('dragover', drag); removeEventListener('dragleave', leave); removeEventListener('drop', drop); removeEventListener('paste', paste) }
  }, [!!on])
  return over
}
/** 옆 판의 후보 목록. 앞 칸을 누르면 그 줄의 그림을 고름. 맨 위 칸에 쓰고 Enter, 여러 줄 붙여넣기도 됨 */
export function PicList({ list, on, pics, max, hint = '쓰거나 붙여넣기' }) {
  const [fresh, setFresh] = useState('')
  const push = ts => { on([...list, ...ts.map(t => item(t.trim().slice(0, 40)))].slice(0, max)); setFresh('') }
  return html`<ul class="lst">
    <li><input value=${fresh} placeholder=${hint} aria-label=${hint} disabled=${list.length >= max} onInput=${e => setFresh(e.target.value)} onKeyDown=${e => e.key === 'Enter' && !e.isComposing && fresh.trim() && push([fresh])}
      onPaste=${e => { const ts = e.clipboardData.getData('text').split(/\r?\n/).filter(x => x.trim()); if (ts.length > 1) { e.preventDefault(); push(ts) } }} /></li>
    ${list.map(x => html`<li key=${x.id}>
      <button type="button" class="th" aria-label=${(x.t || '후보') + ' 그림 고르기'} onClick=${async () => { const [f] = await choosePics(false); if (f) pics([f], x.id) }}>${x.pic ? html`<${Pic} id=${x.pic} />` : html`<${Icon} n="image" />`}</button>
      <div><input value=${x.t} maxlength="40" placeholder="이름" aria-label="이름" onInput=${e => on(list.map(y => (y.id === x.id ? { ...y, t: e.target.value } : y)))} /></div>
      <${IcBtn} n="close" on=${() => on(list.filter(y => y.id !== x.id))} aria-label="빼기" /></li>`)}</ul>`
}
export const PicFoot = ({ on, miss }) => html`<div class="pf"><button type="button" class="wide" onClick=${async () => { const fs = await choosePics(); if (fs.length) on(fs) }}><${Icon} n="image" />그림 넣기</button>${miss > 0 && html`<p>${miss}장은 읽지 못한 그림</p>`}</div>`
/** 함수 선언이라 위의 도구 정의에서 먼저 불러도 됨 */
export function picCss() {
  return px(`
.lst .th { width: 40px; height: 40px; flex: none; border-radius: 8px; overflow: hidden; background: var(--fill); display: grid; place-items: center; color: var(--fg3); }
.lst .th:hover { color: var(--fg); }
.lst .th .pic { width: 100%; height: 100%; object-fit: cover; }
.lst .th svg.i { width: 18px; height: 18px; }
.pf { flex: 1; }
.pf p { margin-top: 10px; color: var(--fg2); font-size: 15px; }
`)
}
