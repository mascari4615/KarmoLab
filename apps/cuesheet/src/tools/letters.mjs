// 사연과 질문. 받은 글은 옆 판에만 모이고, 펼친 한 통만 방송 화면에 나감
import { html, Frame, Field, Edit, Huge, Text, Panel, IcBtn, useStage, useRef, fit, fitPara, u, px } from '../kit/ui.mjs'
import { cmd } from '../lib/words.mjs'
import { randInt } from '../lib/rand.mjs'
import { pages } from '../lib/letters.mjs'
import STORIES from '../data/letters.mjs'

const WORD = '!사연'
const TITLE = '사연과 질문'
const FULL = 2000
const LONG = 1000

const cut = new WeakMap()
const pagesOf = x => cut.get(x) ?? (cut.set(x, pages(x.t)), cut.get(x))
const now = s => s.list.find(x => x.id === s.cur)
const fresh = s => s.list.filter(x => !x.read)

export default {
  id: 'letters',
  // list 받은 글 { id, uid, t, name, read }, no 마지막 번호, cur 펼친 글, page 펼친 쪽, one 한 사람 한 통, anon 이름 가리기
  init: () => ({ title: '', word: WORD, phase: 'idle', one: false, anon: false, list: [], no: 0, cur: null, page: 0 }),
  save: ['title', 'word', 'one', 'anon'],
  demo: () => ({
    title: TITLE, word: WORD, phase: 'open', one: false, anon: false, no: 7, cur: 3, page: 0,
    list: ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄', '졸린너구리'].map((name, i) => ({ id: i + 1, uid: 'l' + i, name, t: STORIES[[5, 1, 0, 3, 10, 17, 14][i]], read: i < 3 })),
  }),
  demoPress: [3600, 7600],
  demoMs: 11000,
  // 안 펼친 글은 몇 통인지만. 가린 이름은 아예 안 보냄
  view(s) {
    const x = now(s)
    const p = x && pagesOf(x)
    return { title: s.title, word: s.word, phase: s.phase, n: s.list.length, cur: x ? { id: x.id, pages: p, page: Math.min(s.page, p.length - 1), name: s.anon ? '익명' : x.name } : null }
  },

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open' || s.list.length >= FULL) return s
    const t = cmd(m.text, s.word.trim() || WORD)?.replace(/\s+/g, ' ').slice(0, LONG).trim()
    if (!t || s.list.some(x => x.uid === m.id && (s.one || x.t === t))) return s
    return { ...s, no: s.no + 1, list: [...s.list, { id: s.no + 1, uid: m.id, t, name: m.name, read: false }] }
  },
  say: (s, rnd) => (rnd() < .15 ? `${s.word} ${STORIES[Math.floor(rnd() * STORIES.length)]}` : null),
  rate: 4,
  // 되돌려도 그 사이에 온 글은 남김
  undo: (s, now) => (now.no > s.no && (s.no > 0 || s.phase === 'open') ? { ...s, no: now.no, list: [...s.list, ...now.list.filter(x => x.id > s.no)] } : s),

  acts({ get, set, sfx }) {
    const show = id => { set(s => ({ ...s, cur: id, page: 0, list: s.list.map(x => (x.id === id ? { ...x, read: true } : x)) })); sfx.pop() }
    return {
      show,
      receive: on => set(s => ({ ...s, phase: on ? 'open' : 'idle', title: s.title.trim() || TITLE, word: s.word.trim() || WORD })),
      any() { const l = fresh(get()); if (l.length) show(l[randInt(l.length)].id) },
      turn: by => set(s => { const x = now(s); const to = x ? Math.max(0, Math.min(pagesOf(x).length - 1, s.page + by)) : s.page; return to === s.page ? s : { ...s, page: to } }, false),
      fold: () => set({ cur: null, page: 0 }),
      drop: id => set(s => ({ ...s, list: s.list.filter(x => x.id !== id), cur: s.cur === id ? null : s.cur })),
      clear: () => set({ list: [], cur: null, page: 0 }),
    }
  },
  key(e, a) { if (e.code === 'ArrowRight') a.turn(1); if (e.code === 'ArrowLeft') a.turn(-1) },
  bar(s, a) {
    const x = now(s)
    const last = x ? pagesOf(x).length - 1 : 0
    const left = fresh(s).length
    const on = s.phase === 'open'
    return {
      main: x ? (s.page < last ? { label: '다음 쪽', on: () => a.turn(1) } : left ? { label: '다음', on: a.any } : { label: '접기', on: a.fold })
        : left || on ? { label: '하나 열기', on: a.any, off: !left } : { label: '받기 시작', on: () => a.receive(true) },
      left: [on ? { icon: 'lock', tip: '마감', on: () => a.receive(false) } : (x || left > 0) && { icon: 'inbox', tip: '다시 받기', on: () => a.receive(true) }, x && { icon: 'close', tip: '접기', on: a.fold }],
      right: last > 0 ? [{ icon: 'left', tip: '앞 쪽', on: () => a.turn(-1), off: s.page <= 0 }, { icon: 'right', tip: '다음 쪽', on: () => a.turn(1), off: s.page >= last }] : [],
      opts: [
        { label: '한 사람 한 통', v: s.one, on: one => a.set({ one }) },
        { label: '이름 가리기', v: s.anon, on: anon => a.set({ anon }) },
      ],
    }
  },
  line: v => [v.cur ? { t: v.title.trim() || TITLE, v: v.cur.name } : { t: v.phase === 'open' ? `채팅에 ${v.word} 내용` : v.title.trim() || TITLE, v: `${v.n.toLocaleString('ko-KR')}통`, on: v.phase === 'open' }],

  Stage({ v, act }) {
    const S = useStage()
    const title = html`<${Field} v=${v} act=${act} k="title" cls="cut" def=${TITLE} max=${40} />`
    const say = `채팅에 ${v.word} 내용`
    if (v.cur) return html`<${Letter} v=${v} title=${title} say=${say} />`
    if (v.n) return html`<${Frame} cls="t-letters" title=${title} say=${say}><${Huge} t=${v.n.toLocaleString('ko-KR') + '통'} tall=${S.mini ? .9 : .98} /><//>`
    return html`<${Frame} cls="t-letters" title=${title}><div class="call"><p>${v.phase === 'open' ? '채팅에' : '시작하면 채팅에'}</p><div class="ask" style=${`font-size:${u(fit((v.word || WORD) + ' 내용', S.bw * .97, S.bh * .62))}`}><${Edit} value=${v.word} on=${act && (word => act.set({ word }))} hint=${WORD} max=${12} /><span>내용</span></div></div><//>`
  },

  side: { icon: 'inbox', tip: '받은 글' },
  Side({ s, act, close }) {
    // 안 읽은 것 먼저. 펼친 글은 맨 위. 글이 수천 통이어도 바뀐 줄만 다시 그림
    const kept = useRef(new WeakMap())
    const row = x => {
      const on = s.cur === x.id
      const was = kept.current.get(x)
      if (was?.on === on) return was.el
      const el = html`<li key=${x.id} class=${on ? 'cur' : x.read ? 'done' : ''}><button type="button" class="txtb" title="띄우기" onClick=${() => act.show(x.id)}><span>${x.t}</span><small>${x.name}</small></button><${IcBtn} n="close" on=${() => act.drop(x.id)} aria-label="빼기" /></li>`
      kept.current.set(x, { on, el })
      return el
    }
    const rank = x => (s.cur === x.id ? 0 : x.read ? 2 : 1)
    const list = [0, 1, 2].flatMap(k => s.list.filter(x => rank(x) === k))
    return html`<${Panel} title="받은 글" n=${s.list.length} close=${close} acts=${[{ icon: 'trash', tip: '모두 지우기', on: act.clear, off: !s.list.length }]}>
      <ul class="l-letters">${list.map(row)}</ul><//>`
  },
  css: px(`
.t-letters .ask { display: flex; align-items: baseline; gap: .2em; letter-spacing: -.045em; line-height: 1.1; white-space: nowrap; }
.t-letters .ask .ed { flex: none; }
.t-letters .ask > span:last-child { color: var(--fg3); }
.t-letters .huge { font-variant-numeric: proportional-nums; }
.t-letters .bd { height: calc(100% - 36u); display: grid; align-content: center; }
.t-letters .bd.from { align-content: start; }
.t-letters .fr-f .l { color: var(--fg); }
.mini .t-letters .bd { height: 100%; }
.l-letters li { align-items: flex-start; content-visibility: auto; contain-intrinsic-height: auto 92px; }
.l-letters li .ic { margin-top: 10px; }
.l-letters .txtb span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; word-break: keep-all; }
.l-letters .txtb small { margin-top: 3px; }
.l-letters .done, .l-letters .done small { color: var(--fg3); }
.l-letters .cur { background: var(--key); color: var(--on); margin: 0 -24px; padding: 0 24px; border-color: var(--key); }
.l-letters .cur small, .l-letters .cur .ic { color: inherit; }
.l-letters .txtb:hover { color: inherit; }
.l-letters li:not(.cur):hover { background: var(--fill); box-shadow: -24px 0 var(--fill), 24px 0 var(--fill); }
`),
}

function Letter({ v, title, say }) {
  const S = useStage()
  const h = S.ah - (S.mini ? 0 : 36)
  const { id, pages, page, name } = v.cur
  const o = { min: S.mini ? 34 : 48, lh: 1.3 }
  // 쪽마다 글자 크기가 달라지지 않게 제일 빽빽한 쪽에 맞춤
  const max = Math.min(...pages.map(t => fitPara(t, S.bw, h, { ...o, max: S.mini ? 84 : 150 })))
  const at = pages.length > 1 && html`<span>${page + 1}/${pages.length}</span>`
  return html`<${Frame} area cls="t-letters" title=${S.mini ? html`<div class="cut">${name}</div>` : title} say=${say} side=${S.mini && at} left=${name} right=${at}>
    <div key=${id + '.' + page} class=${'bd pin' + (pages.length > 1 ? ' from' : '')}><${Text} value=${pages[page]} w=${S.bw} h=${h} ...${o} max=${max} /></div><//>`
}
