// 티어표. 카드를 끌어 놓거나 누르고 줄 글자를 쳐서 줄에 넣음. 채팅에 맡기면 한 장씩 크게 띄우고 표의 평균 자리로
import { html, Frame, Edit, Field, Remain, Pic, Panel, u, fit, fitPara, useStage, useFrame, useRef, useState, useEffect, item, px, ease, savePic } from '../kit/ui.mjs'
import { castVote, countVotes } from '../lib/tally.mjs'
import { plain } from '../lib/words.mjs'
import { putPic } from '../lib/pics.mjs'
import { width100 } from '../lib/fit.mjs'
import { NAMES, layout, landing, poolOf, put, readRow, resize, rowKey, rowOf, spot } from '../lib/tier.mjs'
import { nameOf } from '../lib/worldcup.mjs'
import { usePics, PicList, PicFoot, picCss } from './worldcup.mjs'
import PACKS from '../data/tier.mjs'
import { LATE } from '../lib/late.mjs'
import { titleFit } from '../lib/title.mjs'

const MAX = 50
const WIDE = 1280
/** 그림의 가로 세로 비율. 표의 칸 모양을 여기에 맞춤 */
async function ratio(f) { try { const b = await createImageBitmap(f); return +(b.width / b.height).toFixed(2) } catch { return 1 } }
/** 카드가 바닥 줄에서 올라와 커지는 시간, 제자리로 날아가는 시간, 다음 카드까지 표를 보이는 시간 */
const ENTER = 460
const FLY = 700
const LAND = 2000

const line = t => item(t, { ids: [] })
/** 칠 말. 줄 이름이 길거나 줄이 많으면 다 늘어놓지 않음 */
const sayOf = rows => {
  const ts = rows.map((r, i) => r.t.trim() || String(i + 1))
  if (ts.some(t => t.length > 2)) return '채팅에 줄 이름'
  return '채팅에 ' + (ts.length > 5 ? `${ts[0]}에서 ${ts.at(-1)}` : ts.join(' '))
}
const ghosts = k => PACKS[k][1].map((t, i) => ({ id: `x${k}.${i}`, t }))
const cardsOf = s => (s.cards.length ? s.cards : ghosts(s.pack ?? 0))
const nameFor = s => (s.pack == null ? '티어표' : PACKS[s.pack][0] + ' 티어표')
/** 보기로 깔린 카드를 처음 만지는 순간 진짜 카드가 됨 */
const own = s => (s.cards.length ? { cards: s.cards, title: s.title } : { cards: cardsOf(s), title: s.title.trim() ? s.title : nameFor(s) })
const table = { phase: 'table', cur: null, votes: {}, endsAt: 0, land: null }
/** 다음 카드의 투표. 남은 카드가 없으면 표로 */
function ask(s, now, id) {
  const pool = poolOf(s.cards, s.rows)
  const cur = pool.find(c => c.id === id) ?? pool[0]
  return cur ? { ...table, phase: 'ask', cur: cur.id, at: now, endsAt: now + s.secs * 1000, hold: null } : { ...table, hold: null }
}
/** 투표하던 카드를 줄에 넣음. avg 가 있으면 줄 안에서도 평균 차례로 */
function land(s, row, now, avg) {
  const next = avg == null ? -1 : s.rows[row].ids.findIndex(x => s.avg[x] > avg)
  return { ...table, phase: 'land', rows: put(s.rows, s.cur, row, next < 0 ? Infinity : next), avg: avg == null ? s.avg : { ...s.avg, [s.cur]: avg }, land: { id: s.cur, row, at: now } }
}

const tool = {
  id: 'tier',
  save: ['title', 'cards', 'rows', 'pack', 'secs'],
  // rows [{ id, t 줄 이름, ids 카드 차례 }] / pack 준비된 묶음을 그대로 쓰는 동안의 번호 / hold 누른 카드 / avg 채팅이 매긴 평균 { 카드: 0 이 첫 줄 }
  init: () => ({ title: '', cards: [], rows: NAMES.slice(0, 5).map(line), pack: 0, secs: 15, hold: null, avg: {}, at: 0, miss: 0, ...table }),
  demo() {
    const cards = ghosts(0)
    const id = t => cards.find(x => x.t === t).id
    const rows = [['떡볶이', '라볶이'], ['김밥', '순대', '튀김'], ['라면', '돈가스', '만두', '쫄면'], ['어묵', '우동'], ['컵밥']].map((ts, i) => ({ id: 'r' + i, t: NAMES[i], ids: ts.map(id) }))
    return { title: '분식 티어표', cards, rows, pack: 0, secs: 15, hold: null, avg: {}, at: 0, miss: 0, ...table }
  },
  demoPress: [1600, 9000],
  demoMs: 13e3,
  // 누가 어느 줄을 골랐는지는 빼고 표 수만
  view(s) {
    const base = { title: s.title, hint: nameFor(s), phase: s.phase, ghost: !s.cards.length, cards: cardsOf(s), rows: s.rows, hold: s.hold }
    if (s.phase === 'ask') { const counts = countVotes(s.votes, s.rows.length); return { ...base, cur: s.cur, at: s.at, endsAt: s.endsAt, counts, to: landing(counts)?.row ?? null } }
    return s.phase === 'land' ? { ...base, land: s.land } : base
  },

  open: s => s.phase === 'ask',
  chat(s, m) {
    if (s.phase !== 'ask') return s
    const votes = castVote(s.votes, m.id, readRow(m.text, s.rows))
    return votes === s.votes ? s : { ...s, votes }
  },
  // 연습 채팅: 카드마다 몰리는 줄이 다르고 앞뒤로 한두 줄 흩어짐
  say(s, rnd) {
    if (rnd() > .86) return null
    const n = s.rows.length
    const mid = ([...s.cur ?? ''].reduce((a, c) => a + c.charCodeAt(0), 0) * 3) % n
    const i = Math.max(0, Math.min(n - 1, Math.round(mid + (rnd() + rnd() - 1) * 2.4)))
    const t = s.rows[i].t.trim() || String(i + 1)
    const k = rnd()
    return k < .2 ? t.toLowerCase() : k < .34 ? t + '티어' : k < .4 && t.length < 3 ? t + t : t
  },
  rate: 14,
  tick(s, now, room, act) {
    if (s.phase === 'land') return now < s.land.at + LAND ? s : { ...s, ...ask(s, now) }
    if (s.phase !== 'ask') return s
    // 투표하던 카드를 옆 판에서 뺀 경우
    if (!poolOf(s.cards, s.rows).some(c => c.id === s.cur)) return { ...s, ...ask(s, now) }
    if (now < s.endsAt + LATE) return s
    const to = landing(countVotes(s.votes, s.rows.length))
    // 아무도 안 냈으면 시간을 다시 줌
    if (!to) return { ...s, endsAt: now + s.secs * 1000 }
    act.sfx.pop()
    return { ...s, ...land(s, to.row, now, to.avg) }
  },

  acts: ({ get, set, sfx }) => {
    const shot = copy => {
      const s = get()
      const used = new Set(s.rows.flatMap(r => r.ids))
      const v = tool.view({ ...s, ...table, hold: null })
      return savePic(tool.Stage, { ...v, title: s.title.trim() || nameFor(s), cards: v.cards.filter(c => used.has(c.id)) }, { name: s.title.trim() || '티어표', copy })
    }
    const a = {
      hold: id => set({ hold: get().hold === id ? null : id }, false),
      /** 카드를 줄에. 바닥 줄에서 골라 넣었으면 다음 카드를 이어서 쥠 (next) */
      put(id, row, at, next = true) {
        const s = { ...get(), ...own(get()) }
        if (s.phase === 'land' || !s.cards.some(c => c.id === id)) return
        if (s.phase === 'ask') { if (row >= 0) { set({ ...land(s, row, Date.now()) }); sfx.pop() } return }
        const pool = poolOf(s.cards, s.rows)
        const i = pool.findIndex(c => c.id === id)
        const hold = !next || i < 0 || row < 0 || s.hold !== id ? s.hold : (pool[i + 1] ?? pool[i - 1])?.id ?? null
        const { [id]: _, ...avg } = s.avg
        set({ cards: s.cards, title: s.title, rows: put(s.rows, id, row, at), hold, avg })
        sfx.tick()
      },
      /** 화살표. 바닥 줄에서는 옆 카드로, 줄에서는 카드를 그쪽으로 */
      move(dx, dy) {
        const s = get()
        const pool = poolOf(cardsOf(s), s.rows)
        const r = rowOf(s.rows, s.hold)
        if (!s.hold) return set({ hold: pool[0]?.id ?? s.rows.find(x => x.ids.length)?.ids[0] ?? null }, false)
        if (r < 0) {
          const i = pool.findIndex(c => c.id === s.hold)
          if (dx) set({ hold: pool[Math.max(0, Math.min(pool.length - 1, i + dx))]?.id ?? null }, false)
          if (dy < 0) a.put(s.hold, s.rows.length - 1, Infinity, false)
          return
        }
        const i = s.rows[r].ids.indexOf(s.hold)
        if (dx && i + dx >= 0 && i + dx < s.rows[r].ids.length) a.put(s.hold, r, i + dx)
        if (dy && r + dy >= 0) a.put(s.hold, r + dy < s.rows.length ? r + dy : -1, i)
      },
      name: (i, t) => set({ rows: get().rows.map((r, k) => (k === i ? { ...r, t } : r)) }),
      size: n => set({ rows: resize(get().rows, n, line) }),
      /** 뺀 카드는 줄에서도 빠짐 */
      cards(list) {
        const s = get()
        const cards = list.slice(0, MAX)
        const has = new Set(cards.map(c => c.id))
        set({ cards, pack: cards.length ? null : 0, hold: has.has(s.hold) ? s.hold : null, miss: 0, rows: s.rows.map(r => (r.ids.every(x => has.has(x)) ? r : { ...r, ids: r.ids.filter(x => has.has(x)) })) })
      },
      /** 그림 파일을 카드로. 이름이 같은 카드가 그림 없이 있으면 거기에 넣음 */
      async pics(files, id) {
        let first = true
        let miss = 0
        for (const f of files) {
          const pic = await putPic(f, WIDE)
          if (!pic) { miss++; continue }
          const r = await ratio(f)
          const { cards } = get()
          const t = nameOf(f.name)
          const to = id ?? cards.find(x => !x.pic && t && plain(x.t) === plain(t))?.id
          if (!to && cards.length >= MAX) break
          set({ cards: to ? cards.map(x => (x.id === to ? { ...x, t: x.t || t, pic, r } : x)) : [...cards, item(t, { pic, r })], pack: null }, first)
          first = false
        }
        set({ miss }, false)
      },
      other: () => set({ pack: ((get().pack ?? -1) + 1) % PACKS.length, cards: [], title: '', hold: null }),
      clear: () => set({ rows: get().rows.map(r => ({ ...r, ids: [] })), avg: {}, hold: null }),
      ask() { const s = { ...get(), ...own(get()) }; set({ cards: s.cards, title: s.title, ...ask(s, Date.now(), s.hold) }); sfx.count() },
      /** 아무도 안 냈으면 표로 */
      close() { const s = get(); if (s.phase !== 'ask') return; const to = landing(countVotes(s.votes, s.rows.length)); if (!to) return a.stop(); set(land(s, to.row, Date.now(), to.avg)); sfx.pop() },
      stop: () => set({ ...table }),
      shot: () => shot(false),
      // 복사를 막아 둔 창에서는 파일로
      copy: () => shot(true).catch(() => shot(false)),
    }
    return a
  },
  bar(s, a) {
    const opts = [
      { label: '줄 수', v: s.rows.length, seg: [3, 4, 5, 6, 7, 8].map(n => [n, String(n)]), on: a.size },
      { label: '제한 시간', v: s.secs, seg: [[10, '10초'], [15, '15초'], [30, '30초']], on: secs => a.set({ secs }) },
    ]
    if (s.phase !== 'table') return { main: { label: '마감', on: a.close, off: s.phase === 'land' }, right: [{ icon: 'stop', tip: '그만', on: a.stop }], opts }
    const some = s.rows.some(r => r.ids.length)
    const left = poolOf(cardsOf(s), s.rows).length
    return {
      main: left ? { label: '채팅 투표', on: a.ask } : { label: '이미지 저장', on: a.shot },
      left: some ? [{ icon: 'reset', tip: '처음으로', on: a.clear }] : s.pack != null ? [{ icon: 'shuffle', tip: '다른 주제', on: a.other }] : [],
      right: [left > 0 && { icon: 'image', tip: '이미지 저장', on: a.shot, off: !some }, { icon: 'copy', tip: '이미지 복사', on: a.copy, off: !some }].filter(Boolean),
      opts,
    }
  },
  /** 쓴 자판이면 true. 화면에서는 공통 단축키 (B 가리기, F 채우기) 보다 먼저 부름 */
  key(e, a, s) {
    if (s.phase === 'land') return false
    const id = s.phase === 'ask' ? s.cur : s.hold
    const row = id ? rowKey(e.code, s.rows) : -1
    if (row >= 0) a.put(id, row)
    else if (s.phase === 'ask') return false
    else if (/^Arrow/.test(e.code)) a.move(...{ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code])
    else if (!id) return false
    else if (e.code === 'Escape') a.hold(null)
    else if (e.code === 'Backspace' || e.code === 'Delete') a.put(id, -1)
    else return false
    e.preventDefault()
    return true
  },
  line(v) {
    const t = v.title.trim() || v.hint
    if (v.phase === 'ask') return [{ t: v.cards.find(c => c.id === v.cur)?.t || t }, v.to == null ? { v: v.rows.map(r => r.t).join(' ') } : { v: v.rows[v.to].t, on: true }]
    const top = v.rows.find(r => r.ids.length)
    return [{ t }, top && { t: top.ids.map(id => v.cards.find(c => c.id === id)?.t).filter(Boolean).join(' '), v: top.t, on: true }]
  },

  side: { icon: 'list', tip: '카드' },
  Side: ({ s, act, close }) => html`<${Panel} title="카드" n=${s.cards.length} close=${close} acts=${[{ icon: 'trash', tip: '모두 지우기', off: !s.cards.length, on: () => act.cards([]) }]}
    foot=${html`<${PicFoot} on=${act.pics} miss=${s.miss} />`}><${PicList} list=${s.cards} on=${act.cards} pics=${act.pics} max=${MAX} /><//>`,

  Stage({ v, act }) {
    const over = usePics(act?.pics)
    return html`<div class=${'tix' + (over ? ' inv' : '')}>${v.phase === 'ask' ? html`<${Ask} key=${v.cur} v=${v} act=${act} />` : html`<${Table} v=${v} act=${act} />`}</div>`
  },
  css: picCss() + px(`
.tix, .tix > .tic, .tix > .tib { position: absolute; inset: 0; }

/* 표. 줄 바탕 위에 모든 카드가 한 층. 자리가 바뀌면 미끄러져 감 */
.tix > .tic { inset: var(--top) 0 0; }
.tir { position: absolute; left: 0; right: 0; border-top: var(--hair) solid var(--line); display: flex; align-items: center; padding-left: var(--pad); transition: top .35s var(--ease), height .35s var(--ease); }
.tir.end { border-bottom: var(--hair) solid var(--line); }
.tir.inv { border-color: transparent; }
.tir.to { background: var(--w1); }
.tir.tap { cursor: pointer; }
.tir.tap:hover { background: var(--w1); }
.tir > * { flex: none; font-size: var(--l); letter-spacing: -.04em; white-space: nowrap; }
.tir .ed { padding: 0 .14em 0 0; margin: 0; line-height: 1; }
.tik { position: absolute; left: 0; top: 0; overflow: hidden; display: flex; align-items: center; justify-content: flex-start; padding: 0 0 0 .34em; letter-spacing: -.04em; line-height: 1.1; font-weight: 600; white-space: nowrap; color: var(--fg); text-align: left; transition: transform .35s var(--ease), width .35s var(--ease), height .35s var(--ease), color .2s; }
.tik.low { color: var(--fg2); }
.t-ghost .tik { color: var(--fg3); }
.tik.on { color: var(--ink-on); }
.tik .pic { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 32%; }
.tik.act { cursor: grab; touch-action: none; }
.tik.act:hover:not(.held) { background: var(--w2); }
.tik.held { background: var(--ink); color: var(--ink-on); z-index: 1; }
.tik.held:has(.pic)::after { content: ""; position: absolute; inset: 0; border: 10u solid var(--ink); }
.tik.on, .tik.held, .tik.fly, .tiv .on b { text-shadow: none; }
.tik.drag { z-index: 3; cursor: grabbing; transition: none; }
.tik.fly { z-index: 1; transition: none; background: var(--ink); color: var(--ink-on); }
.tis { position: absolute; background: var(--fill); }
.tim { position: absolute; font-weight: 600; color: var(--fg3); display: flex; align-items: center; justify-content: flex-end; padding-right: var(--pad); }

/* 투표. 카드가 크게, 오른쪽에 줄마다 모인 만큼. 지금 떨어질 줄의 글자가 뒤집힘 */
.tib .big1 { position: absolute; overflow: hidden; background: var(--w1); }
.tib .pic { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 32%; }
.tib .big1::before { content: ""; position: absolute; z-index: 1; inset: 0 0 auto; height: 300u; background: linear-gradient(rgb(0 0 0 / .62), transparent); }
.tall .tib .big1::before { height: 460u; }
.tib .big1:has(p)::after { content: ""; position: absolute; inset: 55% 0 0; background: linear-gradient(transparent, rgb(0 0 0 / .8)); }
.tib .big1 p { position: absolute; z-index: 2; left: var(--pad); right: var(--pad); bottom: 60u; color: #fff; }
.mini .tib .big1 p { bottom: 34u; }
.tib p { line-height: 1.12; letter-spacing: -.045em; }
.tib .word { position: absolute; display: grid; align-content: center; }
.top1 .fr-h > :first-child, .tall .top1 .fr-h { color: #fff; }
.tiv { position: absolute; display: grid; transform: translateX(calc((1 - var(--e, 1)) * 100%)); }
.tall .tiv { transform: translateY(calc((1 - var(--e, 1)) * 100%)); }
.tiv > * { position: relative; display: flex; align-items: center; overflow: hidden; min-height: 0; border-top: var(--hair) solid var(--line); text-align: left; font: inherit; letter-spacing: -.04em; line-height: 1; color: inherit; }
.tiv i { position: absolute; inset: 0; background: var(--fill); transform-origin: 0 50%; transform: scaleX(var(--p)); transition: transform .5s var(--ease), background-color .3s; }
.tiv b { position: relative; font-weight: 600; font-size: var(--l); display: grid; place-items: center; align-self: stretch; transition: background-color .3s, color .3s; white-space: nowrap; }
.tiv .nm { justify-items: start; padding-left: .25em; }
.tiv .on i { background: var(--key); }
.tiv .on b { background: var(--key); color: var(--on); }
.tiv button { cursor: pointer; }
.tiv button:hover:not(.on) b { background: var(--w2); }
`),
}
export default tool

/** 그림이 시작하는 높이 (u). 제목 줄 바로 아래 */
const topOf = S => (S.mini ? 106 : 184)
/** 투표 화면의 제목 줄 아래. 폰은 칠 말과 시간이 둘째 줄 */
const askTop = S => (S.tall ? 264 : topOf(S))
const low = S => (S.mini ? 34 : 48)
/** 대기 줄 오른쪽에 남은 수를 적을 폭 */
const MORE = 200
/** 투표 화면의 두 칸. 왼쪽 (세로로 긴 화면은 위) 이 카드 */
function halves(S, rows) {
  const top = topOf(S)
  if (S.tall) { const h = S.h * .54; return [{ x: 0, y: 0, w: S.w, h }, { x: 0, y: h, w: S.w, h: S.h - h }] }
  // 칠 말과 시간이 카드 위로 넘어가지 않는 폭
  const base = S.mini ? 52 : 72
  const head = (width100(sayOf(rows), 600, -.03) * .78 + width100('0:00', 600, -.03)) / 100 * base + base * 2.1
  const w = Math.min(S.w * (S.mini ? .58 : .62), S.w - S.pad - head)
  return [{ x: 0, y: 0, w, h: S.h }, { x: w, y: top, w: S.w - w, h: S.h - top }]
}
/** 단어가 가운데서 끊기지 않는 가장 큰 글자 */
const word = (t, w, h, max, min) => Math.max(min, Math.min(...t.split(/\s+/).map(k => fit(k, w, max)), fitPara(t, w, h, { max, min, lh: 1.12 })))
/** 크게 띄운 글 카드의 자리와 글자 크기 */
function bigWord(S, t, rows) {
  const [a] = halves(S, rows)
  const w = a.w - S.pad * 1.9
  const h = a.h - askTop(S) - (S.mini ? 40 : 60)
  return { x: S.pad, y: askTop(S), w, h, fs: word(t || ' ', w, h, S.h * (S.tall ? .16 : .3), low(S)) }
}

/** w 는 제목이 쓸 폭. 투표 중에는 카드 위까지만 */
function Title({ v, act, w, side }) {
  const S = useStage()
  return html`<${Field} v=${v} act=${act} k="title" def=${v.hint} max=${40} cls="cut" style=${titleFit(w ? { ...S, open: false } : S, v.title.trim() || v.hint, { side, w })} />`
}

/** 카드마다의 자리. 줄은 화면 폭을 다 쓰고, 바닥 줄은 그림뿐이면 폭을 줄여 다 보이고 글이 섞이면 들어가는 만큼만 */
function lay(S, rows, pool, held, from) {
  const all = [...rows.flat(), ...pool]
  const pics = all.filter(c => c.pic).map(c => c.r ?? 1).sort((a, b) => a - b)
  // 칸은 그림들의 가운데 비율. 세로 그림이 많으면 좁게, 가로 그림이 많으면 넓게
  const shape = pics.length ? Math.max(.72, Math.min(1.6, pics[pics.length >> 1])) : 1
  const top = topOf(S)
  const lo = low(S)
  const gap = 28
  const P = S.mini || !pool.length ? 0 : Math.min(pics.length ? 150 : 124, (S.h - top) / (rows.length + 1))
  const H = S.h - top - (P && P + gap)
  // 줄 글자 칸
  const name = Math.max(...held.names.map(t => width100(t || '0', 600, -.04))) / 100
  let l = Math.min((H / rows.length) * .74, (S.w * (S.tall ? .26 : .2)) / name)
  const X = S.pad + l * name + (S.mini ? 30 : 56)
  const W = S.w - X - (pics.length ? 0 : S.pad * .5)
  const em = s => Math.min(s * .58, S.h * .12)
  const wide = most => (c, s) => (c.pic ? s * shape : (Math.min(width100(c.t || ' ', 600, -.04) / 100, most) + .8) * em(s))
  let geo = layout(rows, W, H, wide(W))
  // 긴 이름이 많아 글자가 너무 작아지면 이름을 줄여서라도 크게
  if (em(geo.s) < lo) geo = layout(rows, W, H, wide(7))
  l = Math.min(l, geo.h * .74)
  const at = new Map()
  let rest = 0
  if (P) {
    const fs = Math.max(lo, Math.min(56, P * .5))
    const cell = pool.every(c => c.pic) ? Math.max(30, Math.min(P * shape, (S.w - S.pad) / pool.length)) : P * shape
    const end = S.w - (pics.length ? 0 : S.pad * .5)
    // 표의 줄로 읽히지 않게 화면 왼쪽 여백부터
    const x0 = S.pad - (pool.some(c => c.pic) ? 0 : fs * .34)
    const free = c => (c.pic ? cell : (width100(c.t || ' ', 600, -.04) / 100 + .8) * fs)
    const short = pool.reduce((n, c) => n + free(c), x0) > end
    const w = c => (short && !c.pic ? Math.min(free(c), 9 * fs) : free(c))
    // start 부터 놓아 들어가는 수. 다 안 들어가면 오른쪽에 남은 수를 적을 자리를 비움
    const count = start => {
      let [x, n] = [x0, 0]
      for (const c of pool.slice(start)) { x += w(c); if (x > end + 1) break; n++ }
      if (start + n >= pool.length) return n
      while (n > 1 && x > S.w - MORE - S.pad) x -= w(pool[start + --n])
      return Math.max(1, n)
    }
    // 쥔 카드가 밖에 있으면 거기부터
    const i = pool.findIndex(c => c.id === held.id)
    let start = Math.min(from, pool.length - 1)
    if (i >= 0 && (i < start || i >= start + count(start))) start = i
    const n = count(start)
    let x = x0
    for (const c of pool.slice(start, start + n)) { at.set(c.id, { x, y: H + gap, w: w(c), h: P, fs }); x += w(c) }
    rest = pool.length - start - n
    at.start = start
    at.next = start + n
  }
  for (const [id, g] of geo.at) at.set(id, { x: X + g.x, y: g.y, w: g.w, h: geo.h, fs: em(geo.s), row: g.row })
  return { geo, at, l, X, y: H + gap, P, rest, top }
}

function Table({ v, act }) {
  const S = useStage()
  const box = useRef()
  const down = useRef()
  const moved = useRef(0)
  const [drag, setDrag] = useState(null)
  const [from, setFrom] = useState(0)
  const by = new Map(v.cards.map(c => [c.id, c]))
  const held = { id: v.hold, names: v.rows.map(r => r.t) }
  const plan = (rows, out) => lay(S, rows.map(r => r.ids.map(id => by.get(id)).filter(c => c && c.id !== out)), poolOf(v.cards, rows), held, from)
  const L = plan(drag ? put(v.rows, drag.id, drag.row, drag.at) : v.rows)
  const go = v.land
  useFrame(!!go && !S.still, () => {
    const e = Math.min(1, Math.max(0, (Date.now() - go.at) / FLY))
    box.current?.style.setProperty('--e', ease.inOut(e))
    return e < 1
  }, [go?.at])
  useEffect(() => { if (!drag) return; const f = e => { if (e.key === 'Escape') { down.current = null; setDrag(null) } }; addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true) }, [!!drag])

  // 끌기. 자리는 이 카드를 뺀 배치에서 잼. 밀려나는 카드 때문에 자리가 왔다 갔다 하지 않게
  const point = e => { const r = box.current.getBoundingClientRect(); const k = r.width / S.w; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k] }
  const grab = id => e => { if (e.button) return; try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* 이미 뗀 손가락 */ } down.current = { id, x: e.clientX, y: e.clientY } }
  const pull = e => {
    const d = down.current
    if (!d || (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6)) return
    d.on ??= plan(v.rows, d.id)
    const [x, y] = point(e)
    setDrag({ id: d.id, x, y, ...spot(d.on.geo, x - d.on.X, y) })
  }
  const drop = () => { const d = down.current; down.current = null; if (!d?.on) return; moved.current = Date.now(); if (drag) act.put(drag.id, drag.row, drag.at, false); setDrag(null) }
  // 끌어 놓은 직후에 따라오는 click 은 누른 것이 아님
  const click = id => () => { if (Date.now() - moved.current > 60) act.hold(id) }

  // 다 놓은 표는 맨 윗줄이 뒤집힘
  const first = !drag && !v.hold && !go && v.cards.length > 0 && !poolOf(v.cards, v.rows).length ? v.rows.findIndex(r => r.ids.length) : -1
  const lit = go ? go.row : first
  const card = c => {
    const g = L.at.get(c.id)
    if (!g) return null
    const mine = drag?.id === c.id
    const w = mine && c.pic ? Math.max(g.w, 120) : g.w
    const pos = mine ? `transform:translate(${u(drag.x - w / 2)},${u(drag.y - g.h / 2)})` : go?.id === c.id && !S.still ? fly(S, c, g, v.rows) : `transform:translate(${u(g.x)},${u(g.y)})`
    const cls = 'tik' + (act ? ' act' : '') + (g.row == null ? ' low' : '') + (mine ? ' drag held' : v.hold === c.id ? ' held' : go?.id === c.id ? ' fly' : '') + (g.row === lit ? ' on' : '')
    // 그림은 1 칸 겹쳐 놓아 사이로 바탕이 비치지 않게
    const style = `width:${u(w + (c.pic ? 1 : 0))};height:${u(g.h)};font-size:${u(g.fs)};${pos}`
    const body = c.pic ? html`<${Pic} id=${c.pic} alt=${c.t} />` : html`<span class="cut">${c.t}</span>`
    return act
      ? html`<button type="button" key=${c.id} class=${cls} style=${style} aria-label=${c.t || '이미지'} aria-pressed=${v.hold === c.id} data-over=${mine || go?.id === c.id || undefined} onMouseDown=${e => e.preventDefault()} onPointerDown=${grab(c.id)} onPointerMove=${pull} onPointerUp=${drop} onPointerCancel=${() => { down.current = null; setDrag(null) }} onClick=${click(c.id)}>${body}</button>`
      : html`<div key=${c.id} class=${cls} style=${style} data-over=${go?.id === c.id || undefined}>${body}</div>`
  }
  const slot = drag && L.at.get(drag.id)
  // 작은 판에는 대기 줄이 없어 수만
  const more = S.mini && !v.ghost ? poolOf(v.cards, v.rows).length : 0
  const wheel = act && L.rest + from > 0 ? e => setFrom(Math.max(0, Math.min(v.cards.length, (L.at.start ?? 0) + Math.sign(e.deltaY || e.deltaX)))) : undefined
  return html`<${Frame} cls=${'t-tier' + (v.ghost ? ' t-ghost' : '')} title=${html`<${Title} v=${v} act=${act} side=${more ? '00개 남음' : ''} />`} side=${more > 0 && html`<span class="d2">${more}개 남음</span>`} />
    <div ref=${box} class=${'tic' + (v.ghost ? ' t-ghost' : '')} style=${`--top:${u(L.top)};--l:${u(L.l)}`} onWheel=${wheel}>
      ${v.rows.map((r, i) => {
        const g = L.geo.rows[i]
        const tap = act && v.hold && !drag
        return html`<div key=${r.id} class=${'tir' + (lit === i ? ' inv' : drag?.row === i ? ' to' : '') + (tap ? ' tap' : '') + (L.P && i === v.rows.length - 1 ? ' end' : '')} style=${`top:${u(g.y)};height:${u(g.h)}`} onClick=${tap ? () => act.put(v.hold, i) : undefined}>
          <${Edit} value=${r.t} on=${act && !tap && (t => act.name(i, t))} max=${8} hint=${String(i + 1)} label="줄 이름" /></div>`
      })}
      ${slot && html`<i class="tis" style=${`left:${u(slot.x)};top:${u(slot.y)};width:${u(slot.w)};height:${u(slot.h)}`} />`}
      ${v.cards.map(card)}
      ${L.rest > 0 && html`<button type="button" class="tim" disabled=${!act} style=${`right:0;top:${u(L.y)};height:${u(L.P)};width:${u(MORE + S.pad)};font-size:${u(48)}`} aria-label="더 보기" onClick=${() => setFrom(L.at.next)}>외 ${L.rest}개</button>`}
    </div>`
}
/** 크게 떠 있던 자리에서 제자리로. --e 가 0 에서 1 */
function fly(S, c, g, rows) {
  const mix = (a, b) => `calc(${u(a)} + (${u(b)} - ${u(a)}) * var(--e, 1))`
  const top = topOf(S)
  if (c.pic) { const [a] = halves(S, rows); return `transform:translate(${mix(a.x, g.x)},${mix(a.y - top, g.y)});width:${mix(a.w, g.w)};height:${mix(a.h, g.h)}` }
  const b = bigWord(S, c.t, rows)
  const k = b.fs / g.fs
  return `transform-origin:0 0;transform:translate(${mix(b.x - g.fs * .34 * k, g.x)},${mix(b.y + b.h / 2 - (g.h * k) / 2 - top, g.y)}) scale(calc(${k} + (1 - ${k}) * var(--e, 1)))`
}

function Ask({ v, act }) {
  const S = useStage()
  const box = useRef()
  const c = v.cards.find(x => x.id === v.cur)
  const [a, b] = halves(S, v.rows)
  useFrame(!S.still, () => {
    const e = Math.min(1, Math.max(0, (Date.now() - v.at) / ENTER))
    box.current?.style.setProperty('--e', ease.out4(e))
    return e < 1
  }, [v.at])
  if (!c) return null
  const n = v.rows.length
  const h = b.h / n
  const total = v.counts.reduce((p, q) => p + q, 0)
  const wide = Math.max(...v.rows.map(r => width100(r.t || ' ', 600, -.04))) / 100
  const l = Math.min(h * .74, (b.w * .5) / wide)
  const cell = Math.max(Math.min(h, b.w * .3), l * (wide + .5))
  // 바닥 줄의 첫 자리에서 커져 올라옴
  const mix = (p, q) => `calc(${u(p)} + (${u(q)} - ${u(p)}) * var(--e, 1))`
  const T = bigWord(S, c.t, v.rows)
  const big = c.pic
    ? html`<div class="big1" style=${`left:${u(a.x)};top:${mix(S.h - 150, a.y)};width:${mix(150, a.w)};height:${mix(150, a.h)}`}><${Pic} id=${c.pic} alt=${c.t} />${c.t && html`<p class="txt" style=${`font-size:${u(word(c.t, a.w - S.pad * 2, S.h * .24, S.mini ? 60 : 118, low(S)))};opacity:var(--e, 1)`}>${c.t}</p>`}</div>`
    : html`<div class="word" style=${`left:${u(T.x)};top:${u(T.y)};width:${u(T.w)};height:${u(T.h)};transform-origin:0 100%;transform:scale(calc(.24 + .76 * var(--e, 1)))`}><p class="txt" style=${`font-size:${u(T.fs)}`}>${c.t}</p></div>`
  return html`<div class="tix" ref=${box}><div class="tib">${big}</div>
    <${Frame} cls=${'t-tier' + (c.pic ? ' top1' : '')} title=${html`<${Title} v=${v} act=${act} w=${S.tall ? S.bw : a.w - S.pad - 40} />`} say=${sayOf(v.rows)} side=${html`<${Remain} at=${v.endsAt} />`} />
    <div class="tiv" style=${`left:${u(b.x)};top:${u(b.y)};width:${u(b.w)};height:${u(b.h)};grid-auto-rows:minmax(0,1fr);--l:${u(l)}`}>${v.rows.map((r, i) => {
      const p = total ? v.counts[i] / total : 0
      const body = html`<i style=${`left:${u(cell)};--p:${p}`} /><b class=${wide > 1.2 ? 'nm' : ''} style=${`width:${u(cell)}`}>${r.t || i + 1}</b>`
      return act ? html`<button type="button" key=${r.id} class=${v.to === i ? 'on' : ''} onClick=${() => act.put(v.cur, i)}>${body}</button>` : html`<div key=${r.id} class=${v.to === i ? 'on' : ''}>${body}</div>`
    })}</div></div>`
}
