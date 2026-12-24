// 출석. 날마다 이름을 남기고 며칠 이어서 왔는지 셈
import { html, Frame, Field, Call, Rows, useStage, u, px } from '../kit/ui.mjs'
import { cmd } from '../lib/words.mjs'
import { width100 } from '../lib/fit.mjs'
import { dayNo, dayText, roll, mark, ranking } from '../lib/attend.mjs'
import { toDraw } from '../lib/hand.mjs'

const WORD = '!출석'
const SHOW = 160    // 방송 화면에 보내는 이름 수. 이보다 많으면 어차피 안 보임
const LONG = 3      // 이만큼 이어서 오면 이름 뒤에 며칠째인지
const fake = id => id.startsWith('demo:')


export default {
  id: 'attend',
  // day 오늘 (오전 6시 기준 날짜 번호), prev 사람이 온 지난번 날, today 오늘 온 차례, book 사람마다 { t, d 마지막 날, n 연속, sum 합계 }, no 지금까지 찍은 수
  init: () => ({ word: WORD, phase: 'idle', show: 'wall', day: dayNo(Date.now()), prev: 0, today: [], book: {}, no: 0, real: false }),
  demo() {
    const day = dayNo(Date.now())
    const all = [['새벽두더지', 30], ['우주참새', 1], ['작은여우', 12], ['포도식빵', 2], ['노을만두', 27], ['반숙펭귄', 1], ['느긋한수달', 8], ['구름딸기', 5], ['졸린두더지', 1], ['겨울젤리', 19], ['바삭한감자', 1], ['비오는펭귄', 3], ['숨은수달', 2], ['민트식빵', 14], ['하얀곰탱이', 1], ['배고픈해달', 7], ['달콤한토끼', 23], ['조용한만두', 1]]
    return { word: WORD, phase: 'open', show: 'wall', day, prev: day - 1, today: all.map((_, i) => 'a' + i), book: Object.fromEntries(all.map(([t, n], i) => ['a' + i, { t, d: day, n, sum: n + 4 }])), no: all.length, real: false }
  },
  demoMs: 9000,
  view: s => ({
    word: s.word, phase: s.phase, show: s.show, date: dayText(s.day), count: s.today.length,
    list: s.show === 'wall' ? s.today.slice(-SHOW).reverse().map(id => ({ id, t: s.book[id].t, n: s.book[id].n })) : [],
    rank: s.show === 'rank' ? ranking(s) : [],
  }),

  open: s => s.phase === 'open',
  chat(s, m) {
    s = roll(s, dayNo(m.at))
    if (s.phase !== 'open' || cmd(m.text, s.word.trim() || WORD) === null) return s
    if (fake(m.id)) return s.real ? s : mark(s, m.id, m.name)
    // 진짜 사람이 처음 오면 연습으로 찍힌 출석은 지움
    if (!s.real) s = { ...s, real: true, today: s.today.filter(id => !fake(id)), book: Object.fromEntries(Object.entries(s.book).filter(([id]) => !fake(id))) }
    return mark(s, m.id, m.name)
  },
  say: (s, rnd) => (rnd() < .4 ? s.word : null),
  rate: 4,
  tick: (s, now) => roll(s, dayNo(now)),
  // 되돌려도 그 사이에 온 사람은 남김
  undo(s, now) {
    if (now.day !== s.day || now.no <= s.no) return s
    const lost = now.today.filter(id => !s.today.includes(id))
    return { ...s, no: now.no, today: [...s.today, ...lost], book: { ...s.book, ...Object.fromEntries(lost.map(id => [id, now.book[id]])) } }
  },

  acts: ({ get, set, room, go }) => ({
    take: on => set(s => ({ ...s, phase: on ? 'open' : 'idle', show: on ? 'wall' : s.show, word: s.word.trim() || WORD }), false),
    rank: () => set(s => ({ ...s, show: s.show === 'rank' ? 'wall' : 'rank' }), false),
    draw() { const s = get(); toDraw({ room, go }, s.today.map(id => ({ id, t: s.book[id].t }))) },
    clear: () => set({ prev: 0, today: [], book: {}, show: 'wall', real: false }),
  }),
  bar(s, a) {
    const none = !Object.keys(s.book).length
    return {
      main: s.phase === 'open' ? { label: '그만 받기', on: () => a.take(false) } : { label: '출석 받기', on: () => a.take(true) },
      right: [{ word: '개근', tip: '연속 일수 순위', on: a.rank, hot: s.show === 'rank', off: none && s.show !== 'rank' }, { word: '추첨', tip: '오늘 온 사람으로', on: a.draw, off: !s.today.length }],
      opts: [{ btn: '기록 지우기', icon: 'trash', off: none, on: a.clear }],
    }
  },
  line: v => [{ t: `채팅에 ${v.word}`, v: `${v.count}명` }, v.list[0] && { t: v.list[0].t, v: v.list[0].n >= LONG ? `${v.list[0].n}일` : null, on: v.phase === 'open' }],

  Stage({ v, act }) {
    const S = useStage()
    if (v.show === 'rank') return html`<${Rank} v=${v} />`
    if (!v.count) return html`<${Frame} title=${v.date}><${Call} v=${v} act=${act} hint=${WORD} /><//>`
    const on = v.phase === 'open'
    const title = on ? html`<div class="cut">채팅에 <${Field} v=${v} act=${act} k="word" hint=${WORD} max=${12} /></div>` : v.date
    return html`<${Frame} area cls="t-attend" title=${title} side=${html`<span>${v.count.toLocaleString('ko-KR')}명</span>`}><${Names} list=${v.list} on=${on} w=${S.bw} h=${S.ah} /><//>`
  },
  css: px(`
.t-attend .nm { height: 100%; overflow: hidden; margin: -.16em; padding: .16em; box-sizing: content-box; display: flex; flex-wrap: wrap; align-content: flex-start; gap: .42em .85em; line-height: 1.12; letter-spacing: -.03em; color: var(--fg2); }
.t-attend .nm.long { mask: linear-gradient(#000 calc(100% - 60u), transparent); }
.t-attend .nm.all { color: var(--fg); }
.t-attend .nm span { white-space: nowrap; }
.t-attend .nm small { font-size: .56em; margin-left: .3em; color: var(--fg3); }
.t-attend .nm .hit { animation: pin .45s var(--ease); }
.t-attend .nm .hit small { color: inherit; }
.t-attend .rws li, .t-attend .rws .cut { letter-spacing: -.03em; }
.t-attend .rws b { color: var(--fg2); font-size: .8em; position: relative; top: .09em; }
.t-attend .rws .k b { color: inherit; }
`),
}

/** 이름 벽. 막 온 이름이 맨 앞. 며칠째인지는 읽힐 크기일 때만 */
function Names({ list, on, w, h }) {
  const S = useStage()
  const min = S.mini ? 34 : 48
  const small = S.mini ? 31 : 45
  const fit = days => {
    const size = list.map(p => (width100(p.t, 600, -.03) + (days && p.n >= LONG ? width100(`${p.n}일`, 600, -.03) * .6 + 30 : 0)) / 100)
    for (let fs = S.mini ? 76 : 148; ; fs = Math.max(min, fs * .95)) {
      let x = 0
      let n = 1
      for (const k of size) { if (x && x + k * fs > w) { n++; x = 0 } x += (k + .85) * fs }
      const ok = n * 1.54 * fs - .42 * fs <= h
      if (ok || fs <= min) return [fs, ok]
    }
  }
  let [fs, ok] = fit(true)
  const days = fs * .6 >= small
  if (!days) [fs, ok] = fit(false)
  return html`<div class=${'nm' + (ok ? '' : ' long') + (on ? '' : ' all')} style=${`font-size:${u(fs)}`}>${list.map((p, i) => html`<span key=${p.id} class=${on && i === 0 ? 'hit' : ''}>${p.t}${days && p.n >= LONG && html`<small>${p.n}일</small>`}</span>`)}</div>`
}

function Rank({ v }) {
  const S = useStage()
  const list = v.rank.slice(0, S.mini ? 5 : 10)
  return html`<${Frame} area cls="t-attend" title="개근"><${Rows} rows=${list.map(p => ({ id: p.id, n: p.at, t: p.t, r: `${p.n}일`, on: p.at === 1 }))} w=${S.bw} h=${S.ah} cols=${list.length > 5 && !S.tall ? 2 : 1} max=${S.mini ? 60 : 124} /><//>`
}
