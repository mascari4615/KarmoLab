// 팀장 경매. 선수를 한 명씩 올리고, 팀장이 부른 값을 스트리머가 누름
import { html, Frame, Fill, Field, Edit, TimeEdit, Rows, Split, Big, Num, Remain, Wall, fitWall, Panel, Listing, Opt, Seg, Icon, u, fit, clock, useStage, useState, useRef, useFrame, useList, item, px, readCount } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { shuffle } from '../lib/rand.mjs'
import { plain } from '../lib/words.mjs'
import { toScore, toBracket } from '../lib/match.mjs'

const HINT = ['새벽고래', '구름감자', '민트수달', '우주만두', '반숙호두', '하얀토끼', '작은해달', '느긋한오리', '비오는여우', '포도참새']
const SAMPLE = ['겨울딸기 탑 라이너', '라면참새 정글', '노을젤리 미드', '고요한펭귄 원딜', '졸린너구리 서포터', '바삭한식빵 탑 라이너', '숨은두더지 정글', '포도우체통 미드', '조용한곰탱이 원딜', '배고픈도마뱀 서포터', '달콤한다람쥐 탑 라이너', '겨울수달 정글', '라면호두 미드', '구름젤리 원딜', '민트오리 서포터', '새벽해달 미드']
  .map((x, i) => ({ id: 'x' + i, t: x.split(' ')[0], pos: x.slice(x.indexOf(' ') + 1) }))
const won = n => Number(n).toLocaleString('ko-KR')
const wide = (t, tight = -.045) => width100(String(t), 600, tight) / 100
const digits = t => readCount(t ?? '', 9999999)
const named = a => a.filter(x => x.t.trim())
const uniq = a => { const seen = new Set(); return a.filter(x => { const k = plain(x.t) || x.t; return !seen.has(k) && seen.add(k) }) }

/** 팀장. 둘도 안 쓰고 시작하면 흐리게 보이던 이름이 그대로 들어감 */
function captains(s) {
  if (named(s.teams).length > 1) return named(s.teams)
  const used = new Set(named(s.teams).map(t => plain(t.t)))
  const free = HINT.filter(t => !used.has(t))
  return [...s.teams, item('', { p: 1000 }), item('', { p: 1000 })].slice(0, Math.max(2, s.teams.length)).map((x, i) => (x.t.trim() ? x : { ...x, t: free.includes(HINT[i]) ? HINT[i] : free.at(-1 - i) }))
}
/** 올릴 선수. 안 썼으면 명단에서 팀장을 뺀 사람, 그것도 없으면 예시 */
function lineup(s, room) {
  const own = uniq(named(s.list))
  if (own.length) return own
  const skip = new Set(named(s.teams).map(t => plain(t.t)))
  const from = uniq(named(room.people)).filter(p => !skip.has(plain(p.t))).map(p => ({ id: p.id, t: p.t.trim(), pos: '' }))
  return from.length ? from : SAMPLE
}
const got = (s, id) => s.sold.filter(x => x.team === id)
const left = (s, t) => t.p - got(s, t.id).reduce((a, x) => a + x.n, 0)
const seats = (s, id) => Math.max(0, s.size - 1 - got(s, id).length)
/** 이 팀이 부를 수 있는 가장 큰 값. 못 부르면 -1. 포인트를 다 써도 아무도 안 부른 선수는 0 에 데려감 */
export function cap(s, t) {
  const n = seats(s, t.id)
  return n ? Math.max(0, left(s, t) - (s.spare ? n - 1 : 0)) : -1
}
/** 값 단추 넷. 입찰 단위가 10 이면 5 10 50 100 */
export const adds = n => (n % 2 ? [n, n * 2, n * 5, n * 10] : [n / 2, n, n * 5, n * 10])
const over = s => !s.queue.length || s.teams.every(t => !seats(s, t.id))
const blank = { bid: 0, by: null, prev: null, endsAt: 0, left: null }
/** 다음 선수를 올림. 올릴 선수나 빈자리가 없으면 끝 */
const lot = s => ({ ...s, ...blank, at: s.queue[0] ?? null, phase: over(s) ? 'end' : 'bid' })

export default {
  id: 'auction',
  save: ['title', 'teams', 'list', 'size', 'secs', 'unit', 'spare', 'auto'],
  // teams 팀장과 처음 포인트 p, list 선수 전체, queue 아직 안 팔린 선수, sold 낙찰 { id, team, n }, at 지금 보이는 선수
  // began 시작한 때 / bid 와 by 는 지금 값과 부른 팀. by 가 없으면 bid 는 시작가. prev 는 바로 앞에 부른 값, 방금 부른 값을 고칠 때 씀
  init: () => ({ title: '', teams: HINT.slice(0, 4).map(() => item('', { p: 1000 })), list: [], size: 5, secs: 10, unit: 10, spare: true, auto: false, phase: 'ready', began: 0, at: null, queue: [], sold: [], ...blank }),
  demo: () => {
    const sold = [[1, 0, 180], [2, 1, 460], [3, 3, 330], [4, 0, 100], [5, 2, 90], [6, 3, 290]].map(([i, t, n]) => ({ id: 'x' + i, team: 't' + t, n }))
    return {
      title: '팀장 경매', teams: HINT.slice(0, 4).map((t, i) => ({ id: 't' + i, t, p: 1000 })), list: SAMPLE, size: 5, secs: 10, unit: 10, spare: true, auto: false,
      phase: 'bid', began: Date.now(), at: 'x0', queue: ['x0', ...SAMPLE.slice(7).map(x => x.id)], sold, bid: 340, by: 't1', prev: { by: 't0', n: 320 }, endsAt: Date.now() + 9e3, left: null,
    }
  },
  demoPress: [4200, 6600],
  demoMs: 9500,

  view(s, room) {
    const by = Object.fromEntries(s.list.map(x => [x.id, x]))
    const own = s.phase === 'ready' ? lineup(s, room) : []
    const now = by[s.at]
    const deal = s.sold.find(x => x.id === s.at)
    return {
      title: s.title, phase: s.phase, size: s.size, secs: s.secs, unit: s.unit, bid: deal?.n ?? s.bid, by: deal?.team ?? s.by, turn: s.prev?.n, endsAt: s.endsAt, left: s.left, rest: s.queue.length,
      now: now ? { t: now.t, pos: now.pos } : null, count: own === SAMPLE ? 0 : own.length, names: own.slice(0, 60).map(x => x.t),
      teams: s.teams.map(t => ({ id: t.id, t: t.t, p: t.p, left: left(s, t), cap: cap(s, t), seats: seats(s, t.id), got: got(s, t.id).map(x => ({ id: x.id, t: by[x.id]?.t ?? '', n: x.n })) })),
    }
  },

  tick(s, now, room, act) {
    if (s.phase !== 'bid' || !s.endsAt) return s
    // 되돌리거나 새로고침하면 끝나는 시각이 옛것. 남은 시간을 처음부터 다시. 끝난 지 오래면 (다른 날 연 것) 멈춰 둠
    if (act.old(s.endsAt)) return now - s.endsAt > 60e3 ? { ...s, endsAt: 0, left: s.secs * 1000 } : { ...s, endsAt: act.until() }
    if (now < s.endsAt) act.count(s.endsAt - now)
    // 시간이 끝나 된 낙찰도 되돌리기에 남김
    else if (s.auto) act.done()
    return s
  },

  // 누른 것은 함수로 넣음. 값으로 넣으면 0.9초 안에 이어 누른 것이 되돌리기 하나로 합쳐짐
  acts: ({ get, set, room, go, sfx }) => {
    let mine = 0
    let beep = 0
    const until = () => (mine = get().secs ? Date.now() + get().secs * 1000 : 0)
    const push = f => { mine = 0; set(f) }
    /** 진행 중에 목록을 고친 뒤 나머지를 맞춤. 없어진 팀의 선수는 다시 대기, 지금 보이는 것이 없어지면 다음 선수로 */
    const tidy = s => {
      if (s.phase === 'ready') return s
      const has = new Set(s.list.map(x => x.id))
      const on = new Set(s.teams.map(t => t.id))
      const sold = s.sold.filter(x => has.has(x.id) && on.has(x.team))
      const known = new Set([...s.queue, ...sold.map(x => x.id)])
      const n = { ...s, sold, queue: [...s.queue.filter(id => has.has(id)), ...named(s.list).map(x => x.id).filter(id => !known.has(id))] }
      const gone = !has.has(s.at) || (s.by && !on.has(s.by)) || (s.phase === 'sold' && !sold.some(x => x.id === s.at))
      return s.phase !== 'end' && gone ? lot(n) : n
    }
    // 글자는 값으로 넣어 이어 친 것이 되돌리기 한 번
    const put = p => { const s = get(); const n = tidy({ ...s, ...p }); set(Object.fromEntries(Object.entries(n).filter(([k, x]) => x !== s[k]))) }
    return {
      until, old: at => at !== mine,
      count(ms) { const n = Math.ceil(ms / 1000); if (n !== beep) { beep = n; if (n < 4) sfx.tick() } },
      teams(list) {
        const was = get().teams
        const own = named(list)
        // 붙여넣은 팀장은 빈 칸부터 채움
        if (own.length > named(was).length && list.length > was.length) list = [...own, ...list.filter(x => !x.t.trim())].slice(0, Math.max(own.length, was.length))
        const old = new Set(was.map(t => t.id))
        put({ teams: list.slice(0, 10).map(({ id, t, p }) => ({ id, t, p: p === '' && !old.has(id) ? was[0]?.p ?? 1000 : digits(p) })) })
      },
      list: list => put({ list }),
      points: p => set({ teams: get().teams.map(t => ({ ...t, p })) }),
      time(secs) { const on = get().endsAt > 0 || get().left != null; set({ secs }); if (on) set({ endsAt: until(), left: null }, false) },
      mix: () => set(s => ({ ...s, list: shuffle(lineup(s, room.get())) })),
      fill: () => set(s => ({ ...s, list: lineup({ ...s, list: [] }, room.get()) })),
      start() { push(s => { const list = lineup(s, room.get()); return lot({ ...s, teams: captains(s), list, queue: list.map(x => x.id), sold: [], began: Date.now() }) }); sfx.pop() },

      /** 부르기. more 가 없으면 입찰 단위만큼, Infinity 면 부를 수 있는 끝까지
       *  앞선 팀은 이어서 못 부름. 값을 정해 누르면 방금 부른 값을 고침 */
      call(id, more) {
        const s = get()
        const t = s.teams.find(x => x.id === id)
        const own = s.by === id
        if (s.phase !== 'bid' || !t || (own && more == null)) return
        const prev = own ? s.prev : { by: s.by, n: s.bid }
        const top = cap(s, t)
        const n = more === Infinity ? top : more ? prev.n + more : Math.min(top, prev.by || !prev.n ? prev.n + s.unit : prev.n)
        if (n > top || n < prev.n + (prev.by ? 1 : 0)) return
        set(x => ({ ...x, by: id, bid: n, prev, endsAt: until(), left: null }))
        sfx.pop()
      },
      /** 지금 값을 바로 고침. 아직 아무도 안 불렀으면 시작가 */
      value(n) {
        const s = get()
        if (s.phase !== 'bid' || n === s.bid) return
        if (!s.by) return set({ bid: Math.max(0, n) })
        n = Math.min(cap(s, s.teams.find(t => t.id === s.by)), n)
        if (n >= s.prev.n + (s.prev.by ? 1 : 0)) set({ bid: n, endsAt: until(), left: null })
      },
      /** 부른 팀이 있으면 낙찰, 없으면 유찰. 유찰은 맨 뒤로 */
      done() {
        const s = get()
        if (s.phase !== 'bid') return
        push(() => (s.by ? { ...s, ...blank, phase: 'sold', queue: s.queue.slice(1), sold: [...s.sold, { id: s.at, team: s.by, n: s.bid }] } : { ...s, ...blank, phase: 'pass', queue: [...s.queue.slice(1), s.at] }))
        if (s.by) sfx.hit()
      },
      next() { if (['sold', 'pass', 'end'].includes(get().phase)) { push(lot); sfx.pop() } },
      pause: () => (get().left == null ? push(s => ({ ...s, left: Math.max(0, s.endsAt - Date.now()), endsAt: 0 })) : set(s => ({ ...s, left: null, endsAt: (mine = Date.now() + s.left) }))),
      /** 이 선수를 지금 올림. 이미 팔린 선수면 낙찰을 거두고 다시 */
      pick(id) {
        push(s => {
          const at = s.phase === 'ready' ? { ...s, teams: captains(s), list: lineup(s, room.get()), sold: [], began: Date.now() } : s
          const all = s.phase === 'ready' ? at.list.map(x => x.id) : s.queue
          return lot({ ...at, sold: at.sold.filter(x => x.id !== id), queue: [id, ...all.filter(x => x !== id)] })
        })
        sfx.pop()
      },
      end: () => push(s => ({ ...s, ...blank, phase: 'end' })),
      again: () => push(s => ({ ...s, ...blank, phase: 'ready', at: null, queue: [], sold: [] })),
      bracket() { const s = get(); toBracket({ room, go }, s.teams.map(x => x.t), s.title.trim()) },
      score() { const s = get(); toScore({ room, go }, s.teams.map(x => x.t), 'auction:' + s.began, s.title.trim()) },
    }
  },
  // 숫자 키는 팀장 (Shift 는 올인), QWER 은 방금 부른 값을 +5 +10 +50 +100 으로, 위아래는 한 칸씩
  key(e, a, s) {
    if (s.phase !== 'bid') return
    const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code)
    if (m) return a.call(s.teams[(+m[1] + 9) % 10]?.id, e.shiftKey ? Infinity : undefined)
    const q = ['KeyQ', 'KeyW', 'KeyE', 'KeyR'].indexOf(e.code)
    if (q >= 0 && s.by) return a.call(s.by, adds(s.unit)[q])
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { e.preventDefault(); a.value(s.bid + (e.code === 'ArrowUp' ? s.unit : -s.unit)) }
  },
  bar(s, a, room) {
    const opts = [
      { label: '제한 시간', v: s.secs, seg: [[5, '5초'], [10, '10초'], [20, '20초'], [0, '없음']], on: a.time },
      { label: '입찰 단위', v: s.unit, seg: [[1, '1'], [5, '5'], [10, '10'], [50, '50'], [100, '100']], on: unit => a.set({ unit }) },
      { label: '빈자리마다 1점 남기기', v: s.spare, on: spare => a.set({ spare }) },
      { label: '시간 끝나면 낙찰', v: s.auto, on: auto => a.set({ auto }) },
    ]
    if (s.phase === 'ready') {
      const none = lineup(s, room) === SAMPLE
      return { main: { label: '시작', on: a.start }, left: [{ icon: 'shuffle', tip: '선수 순서 섞기', on: a.mix, off: none }], opts: [{ label: '처음 포인트', v: s.teams[0]?.p ?? 1000, step: { min: 0, max: 9999999, by: 100 }, on: a.points }, ...opts, { btn: '명단으로 채우기', icon: 'people', off: room.people.length < 2, on: a.fill }] }
    }
    if (s.phase === 'end') return {
      main: { label: '새 경매', on: a.again }, opts,
      left: over(s) ? [] : [{ icon: 'back', tip: '이어서', on: a.next }],
      right: [{ word: '대진표', tip: '이 팀으로', on: a.bracket }, s.teams.length < 5 && { word: '점수판', tip: '이 팀으로', on: a.score }],
    }
    const end = [...opts, { btn: '그만', icon: 'flag', on: a.end }]
    if (s.phase !== 'bid') return { main: { label: over(s) ? '팀 보기' : '다음 선수', on: a.next }, opts: end }
    return { main: { label: s.by ? '낙찰' : '유찰', on: a.done }, left: [(s.endsAt > 0 || s.left != null) && { icon: s.left == null ? 'pause' : 'play', tip: s.left == null ? '시간 멈춤' : '이어서', on: a.pause }], opts: end }
  },
  line(v) {
    if (!v.now || v.phase === 'ready' || v.phase === 'end') return [{ t: v.title.trim() || '팀장 경매', v: v.phase === 'ready' && v.count ? v.count + '명' : null }]
    const by = v.teams.find(t => t.id === v.by)
    return [{ v: v.now.t }, v.phase === 'pass' ? { v: '유찰' } : { t: by?.t, v: won(v.bid), p: v.phase === 'sold' ? 1 : burnt(v), on: !!by }]
  },

  Stage({ v, act }) {
    const S = useStage()
    const title = html`<${Field} v=${v} act=${act} k=title def="팀장 경매" max=${30} cls="cut" />`
    if (v.phase === 'ready') return html`<${Ready} v=${v} act=${act} title=${title} />`
    if (v.phase === 'end') return html`<${Teams} v=${v} title=${title} />`
    if (v.phase !== 'bid') return html`<${Sold} v=${v} title=${title} />`
    return html`<${Frame} area cls="t-auction" title=${title} side=${v.endsAt > 0 ? html`<${Remain} at=${v.endsAt} />` : v.left != null && html`<span class="d3">${clock(v.left)}</span>`} right=${'남은 선수 ' + v.rest}>
      <${Split} at=${S.tall ? .46 : v.teams.length > 5 ? .5 : .6} a=${(w, h) => html`<${Lot} v=${v} act=${act} w=${w} h=${h} />`} b=${!S.mini && ((w, h) => html`<${Bench} v=${v} act=${act} w=${w} h=${h} />`)} />
    <//>`
  },

  side: { icon: 'list', tip: '선수와 팀장' },
  Side({ s, act, close }) {
    const [tab, setTab] = useState('list')
    const sold = new Set(s.sold.map(x => x.id))
    const own = tab === 'list'
    return html`<${Panel} title=${html`<div class="tabs"><${Seg} v=${tab} items=${[['list', '선수'], ['teams', '팀장']]} on=${setTab} /></div>`} n=${own ? s.list.length : s.teams.length} close=${close}
      acts=${[own && s.phase === 'ready' && { icon: 'trash', tip: '모두 지우기', off: !s.list.length, on: () => act.list([]) }]}
      foot=${html`<div style="width:100%"><${Opt} o=${{ label: '한 팀 인원', v: s.size, step: { min: 2, max: 10 }, on: size => act.set({ size }) }} /></div>`}>
      ${own ? html`<${Listing} key="list" list=${s.list} on=${act.list} hint="이름 | 포지션" sub=${{ k: 'pos', hint: '포지션' }} pick=${x => act.pick(x.id)} tip="지금 올리기" cur=${s.phase === 'bid' && s.at} done=${x => sold.has(x.id)} />`
        : html`<${Listing} key="teams" list=${s.teams} on=${act.teams} hint="이름 | 포인트" sub=${{ k: 'p', hint: '포인트' }} max=${10} />`}
    <//>`
  },
  css: px(`
.side .tabs { font-size: 16px; }
.t-auction .lot { position: absolute; inset: 0; display: grid; align-content: end; }
.t-auction .lot > p { color: var(--fg2); height: 1.35em; white-space: nowrap; }
/* 부른 팀장과 값이 놓인 띠. 화면 왼쪽 끝에서 시작하고 남은 시간만큼만 뒤집혀 있음 */
.t-auction .bid { margin-left: calc(var(--pad) * -1); background: var(--fill); }
.t-auction .bid .f0, .t-auction .bid .f1 { display: flex; justify-content: space-between; align-items: center; gap: 48u; padding: 0 36u 0 var(--pad); line-height: 1; }
.t-auction .bid .f1 { transition: none; }
.t-auction .bid b { font-weight: 600; letter-spacing: -.045em; }
.mini .t-auction .bid, .tall .t-auction .bid { margin-right: calc(var(--pad) * -1); }
.mini .t-auction .bid { margin-bottom: -40u; }
.t-auction .num { position: relative; display: inline-block; min-width: .5em; }
.t-auction .num i { font-style: normal; white-space: pre; }
.t-auction .num .ed { position: absolute; inset: 0 -.12em 0 0; width: calc(100% + .12em); max-width: none; min-width: 0; padding: 0; margin: 0; text-overflow: clip; color: transparent; caret-color: var(--fg); }
.t-auction .tms { position: absolute; inset: 0; display: grid; grid-auto-rows: minmax(0, 1fr); }
.t-auction .tm { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); align-content: center; min-width: 0; padding: 0 var(--bl); }
.t-auction .tm::after { content: ""; position: absolute; left: var(--bl); right: var(--bl); bottom: 0; height: var(--hair); background: var(--line); }
.t-auction .tm.now { background: var(--fill); }
.t-auction .tm.now::after, .t-auction .tm:has(+ .now)::after { opacity: 0; }
.t-auction .who { display: flex; letter-spacing: -.03em; justify-content: space-between; align-items: baseline; gap: 24u; width: 100%; text-align: left; line-height: 1.2; }
.t-auction button.who { cursor: pointer; }
.t-auction button.who::after { content: ""; position: absolute; inset: 0; }
.t-auction .who span { flex: 0 1 auto; min-width: 0; }
.t-auction .who b { flex: none; font-weight: 600; color: var(--fg2); }
.t-auction .d3 .who b, .t-auction .d3 .ros { color: inherit; }
.t-auction .ros, .t-auction .ups { grid-area: 2 / 1; line-height: 1.25; letter-spacing: -.03em; color: var(--fg2); }
.t-auction .ros { display: flex; flex-wrap: wrap; align-content: flex-start; column-gap: .5em; overflow: hidden; }
.t-auction .ros i { width: 1em; height: 1.25em; background: linear-gradient(var(--fg3), var(--fg3)) 0 72% / 100% var(--hair) no-repeat; }
.t-auction .ups { position: relative; display: flex; justify-content: space-between; align-self: start; opacity: 0; }
.t-auction .ups button { padding: .2em .1em; margin: -.2em 0; }
.t-auction .ups button:hover:not(:disabled) { color: var(--fg); }
.t-auction .tm:hover .ups, .t-auction .ups:focus-within { opacity: 1; }
.t-auction .tm:has(.ups):hover .ros, .t-auction .tm:has(.ups:focus-within) .ros { opacity: 0; }
.t-auction .rws b { color: var(--fg2); }
/* 줄 빼기. 줄 끝에 두면 옆 선수 목록에 붙어 어느 쪽 것인지 헷갈려 포인트 왼쪽에 둠 */
.t-auction .rws b { position: relative; }
.t-auction .rws .out { position: absolute; right: 100%; top: 0; bottom: 0; display: grid; place-items: center; font-size: .62em; padding: 0 .4em; background: var(--bg); opacity: 0; }
.t-auction .rws li:hover .out, .t-auction .rws .out:focus-visible { opacity: 1; }
.t-auction .rws .out:hover { color: var(--fg); }
.t-auction .pool { position: absolute; inset: 0; }
.t-auction .pool .wall { inset: 0 0 auto; }
.t-auction .pool.d3 .wall { color: inherit; }
.t-auction .winr .to { display: flex; justify-content: space-between; align-items: baseline; gap: 48u; letter-spacing: -.045em; line-height: 1.1; }
.t-auction .to b { font-weight: 600; }
.t-auction .cols { position: absolute; inset: 56u 0 -60u; display: grid; align-content: start; row-gap: 40u; }
.t-auction .cols.long { overflow-y: auto; scrollbar-width: none; mask: linear-gradient(#000 calc(100% - 70u), transparent); }
.t-auction .cols > div { min-width: 0; }
.t-auction h2 { font-weight: 600; letter-spacing: -.03em; padding-bottom: .24em; border-bottom: max(2px, 4u) solid var(--fg); line-height: 1.2; }
.t-auction .cols p { display: flex; justify-content: space-between; align-items: center; gap: 16u; letter-spacing: -.03em; }
.t-auction .cols p + p { border-top: var(--hair) solid var(--line); }
.t-auction .cols p b { font-weight: 600; color: var(--fg2); }
.t-auction .cols p .top { background: var(--key); color: var(--on); box-shadow: 0 0 0 .12em var(--key); margin-right: .12em; }
`),
}

const burnt = v => (!v.by ? 0 : !v.secs || (!v.endsAt && v.left == null) ? 1 : Math.min(1, Math.max(0, (v.left ?? v.endsAt - Date.now()) / (v.secs * 1000))))

/** 처음 누르거나 초점이 오면 전부 고름. 바로 치면 새 값이 됨. 누를 때는 손을 뗀 뒤에 골라야 풀리지 않음 */
const whole = { onfocusin: e => { e.target.fresh = true; e.target.select?.() }, onClick: e => { if (e.target.fresh) { e.target.fresh = false; e.target.select() } } }

/** 숫자 고치기. 치는 동안은 그대로 두고 나갈 때 넣음
 *  보이는 글자는 늘 i 이고 입력칸은 투명하게 겹침. 뒤집히는 경계에서 글자가 어긋나지 않고, 자간이 좁은 큰 글자의 끝도 안 잘림 */
function NumEdit({ value, on, label }) {
  const { edit } = useStage()
  const [t, set] = useState(null)
  const done = () => { if (t != null && /\d/.test(t)) on(digits(t)); set(null) }
  const text = t ?? won(value)
  return html`<span class="num" data-over ...${edit ? whole : {}}><i>${text}</i>${edit && html`<${Edit} label=${label} value=${text} on=${set} onBlur=${done} max=${9} />`}</span>`
}

function Ready({ v, act, title }) {
  const S = useStage()
  const L = useList(v.teams, act?.teams, { max: 10, make: t => item(t, { p: v.teams[0]?.p ?? 1000 }) })
  const rows = (act ? v.teams : named(v.teams)).map((t, i) => ({
    id: t.id, t: t.t, hint: HINT[i], bind: act && L.bind(t, i),
    r: act ? html`${v.teams.length > 2 && html`<button type="button" class="out" aria-label="빼기" onClick=${() => L.drop(i)}><${Icon} n="close" /></button>`}<${NumEdit} label="포인트" value=${t.p} on=${p => act.teams(v.teams.map(x => (x.id === t.id ? { ...x, p } : x)))} />` : won(t.p),
  }))
  const add = act && v.teams.length < 10
  const n = rows.length + (add ? 1 : 0)
  const cols = n > 8 && !S.tall ? 2 : 1
  const [big, most] = S.mini ? [54, 46] : [84, 72]
  // 이름 벽의 첫 줄을 왼쪽 첫 줄과 같은 높이에
  const wall = (w, h) => {
    const rowH = S.tall ? 0 : Math.min(big / .58, h / Math.max(1, n / cols))
    const top = Math.max(0, (rowH - fitWall(v.names, w, h - rowH * .2, most) * 1.12) / 2)
    return html`<div class=${'pool' + (v.count ? '' : ' d3')} style=${`top:${u(top)}`}><${Wall} names=${v.names} total=${v.count || v.names.length} w=${w} h=${h - top} max=${most} /></div>`
  }
  return html`<${Frame} area cls="t-auction" title=${title} side=${html`<${TimeEdit} secs=${v.secs} on=${act?.time} />`} right=${v.count > 0 && `선수 ${v.count}명`}>
    <${Split} at=${S.tall ? Math.min(.72, n * .11) : .5} a=${(w, h) => html`<${Rows} rows=${rows} w=${w} h=${h} cols=${cols} gap=${64} max=${big} edit=${{ max: 14 }} add=${add && L.add} />`} b=${cols < 2 && (act || v.count > 0) && wall} />
  <//>`
}

function Lot({ v, act, w, h }) {
  const S = useStage()
  const ref = useRef()
  useFrame(true, () => { ref.current?.firstElementChild.style.setProperty('--p', burnt(v)); return v.endsAt > Date.now() }, [v.endsAt, v.left, v.by, v.secs])
  const by = v.teams.find(t => t.id === v.by)
  const H = S.mini ? 150 : h * .27
  const fs = Math.min(H * .78, (w * .5) / wide(won(v.bid)))
  const box = w - wide(won(v.bid)) * fs - (S.mini || S.tall ? 60 : 120)
  return html`<div class="lot">
    <p style=${`font-size:${u(S.mini ? 44 : 60)}`}>${v.now?.pos}</p>
    <${Big} box=${w} max=${(h - H) * .58}>${v.now?.t ?? ''}<//>
    <div ref=${ref} class="bid" style=${`height:${u(H)};margin-top:${u(h * .045)}`}><${Fill} on p=${0}>
      <span class="cut" style=${`font-size:${u(fit(by?.t, box, H * .46, S.mini ? 34 : 48))}`}>${by?.t}</span>
      <b class=${by ? '' : 'd3'} style=${`font-size:${u(fs)}`}>${act ? html`<${NumEdit} value=${v.bid} on=${act.value} label=${by ? '지금 값' : '시작가'} />` : html`<${Num} v=${v.bid} f=${n => won(Math.round(n))} />`}</b><//></div></div>`
}

/** 경매 중 옆에 놓는 팀들. 줄을 누르면 부르고, 마우스를 올리면 값 단추. 팀이나 인원이 많아 뽑은 이름을 읽을 크기로 못 쓰면 사람 수만 */
function Bench({ v, act, w, h }) {
  const cols = v.teams.length > 5 ? 2 : 1
  const ch = h / Math.ceil(v.teams.length / cols)
  const box = (w - (cols - 1) * 64) / cols
  const lines = t => { let [n, x] = [1, 0]; for (const k of [...t.got.map(y => wide(y.t, -.03)), ...Array(t.seats).fill(1)]) { if (x && (x + k) * rs > box) { n++; x = 0 } x += k + .5 } return n }
  const rs = 48
  const rows = Math.max(...v.teams.map(lines))
  const brief = cols > 1 || rows * rs * 1.25 + 58 * 1.2 > ch
  const sub = (brief ? 1 : rows) * rs * 1.25
  const fs = Math.max(54, Math.min(92, ch * .36, (ch - sub - 16) / 1.2))
  // 마우스로 누른 뒤 초점이 남으면 스페이스가 낙찰 대신 그 단추를 또 누름
  const tap = f => e => { if (e.detail) e.currentTarget.blur(); f() }
  return html`<div class="tms" style=${`--bl:${u(28)};margin:0 ${u(-28)};grid-template-columns:repeat(${cols},minmax(0,1fr));column-gap:${u(8)}`}>${v.teams.map((t, i) => {
    const own = t.id === v.by
    const live = own || t.cap > v.bid || (!v.by && t.cap >= v.bid)
    const base = own ? v.turn ?? 0 : v.bid
    const pts = won(t.left)
    return html`<div key=${t.id} class=${'tm' + (own ? ' now' : live ? '' : ' d3')}>
      <${act ? 'button' : 'div'} type=${act && 'button'} class="who" title=${act && i < 10 ? `숫자 키 ${(i + 1) % 10}` : undefined} style=${`font-size:${u(fs)}`} onClick=${act && tap(() => act.call(t.id))}><span class="cut" style=${`font-size:${u(fit(t.t, box - wide(pts, -.03) * fs - 28, fs, 48, 600, -.03))}`}>${t.t}</span><b>${pts}</b><//>
      <div class="ros" title=${brief ? t.got.map(x => x.t).join(', ') : undefined} style=${`font-size:${u(rs)};height:${u(sub)}`}>${brief ? `선수 ${t.got.length} / ${t.got.length + t.seats}` : html`${t.got.map(x => html`<span key=${x.id}>${x.t}</span>`)}${Array.from({ length: t.seats }, (_, k) => html`<i key=${k} />`)}`}</div>
      ${act && live && html`<div class="ups" style=${`font-size:${u(Math.min(48, sub / 1.25, box / (adds(v.unit).reduce((a, n) => a + wide('+' + won(n), -.03), 0) + 2.6)))}`}>${adds(v.unit).map((n, k) => html`<button type="button" key=${k} disabled=${base + n > t.cap} title=${'QWER'[k]} onClick=${tap(() => act.call(t.id, n))}>+${won(n)}</button>`)}<button type="button" key="all" title="Shift 와 숫자 키" onClick=${tap(() => act.call(t.id, Infinity))}>올인</button></div>`}
    </div>`
  })}</div>`
}

/** 낙찰은 화면이 통째로 뒤집히고, 유찰은 이름이 흐려짐 */
function Sold({ v, title }) {
  const S = useStage()
  const by = v.phase === 'sold' && v.teams.find(t => t.id === v.by)
  const fs = S.h * (S.mini ? .18 : S.tall ? .08 : .16)
  const box = S.bw - wide(won(v.bid)) * fs - 60
  return html`<${Frame} flip=${!!by} cls="t-auction" title=${title} right=${'남은 선수 ' + v.rest}><div class="winr">
    <${Big} max=${S.h * .38} cls=${by ? '' : 'd3'}>${v.now?.t ?? ''}<//>
    <p class="to" style=${`font-size:${u(fs)}`}>${by ? html`<span class="cut" style=${`font-size:${u(fit(by.t, box, fs, S.mini ? 34 : 48))}`}>${by.t}</span><b>${won(v.bid)}</b>` : html`<span>유찰</span>`}</p></div><//>`
}

/** 끝난 뒤 팀마다 한 칸. 가장 비싼 값만 뒤집힘. 칸이 좁으면 값을 빼고 이름을 크게 */
function Teams({ v, title }) {
  const S = useStage()
  const n = v.teams.length
  const cols = S.tall ? 2 : n < 6 ? n : Math.ceil(n / 2)
  const lines = Math.ceil(n / cols)
  const gap = S.mini ? 36 : n < 4 ? 96 : 48
  const box = (S.bw - (cols - 1) * gap) / cols
  const most = Math.max(1, ...v.teams.map(t => t.got.length))
  const lo = S.mini ? 34 : 48
  const top = S.mini ? 24 : 56
  const room = (S.bh - top + (S.mini ? 0 : 60) - (lines - 1) * 40) / lines
  const head = Math.max(lo, Math.min(84, box * .24, room * .18))
  const rowH = Math.max(lo * 1.15, Math.min(S.mini ? 72 : 128, (room - head * 1.5) / most))
  const show = Math.max(1, Math.floor((room - head * 1.5) / rowH + .01))
  const fs = Math.max(lo, Math.min(rowH * .58, S.mini ? 46 : 72, box / 7.2))
  const cost = box > lo * 7.2
  const best = Math.max(...v.teams.flatMap(t => t.got.map(x => x.n)))
  return html`<${Frame} cls="t-auction" title=${title}><div class=${'cols' + (S.edit && most > show ? ' long' : '')} style=${`top:${u(top)};grid-template-columns:repeat(${cols},minmax(0,1fr));column-gap:${u(gap)}`}>${v.teams.map(t => {
    // 방송 화면은 굴릴 수 없으니 다 못 놓으면 마지막 자리는 남은 수
    const some = S.edit || t.got.length <= show ? t.got : t.got.slice(0, show - 1)
    return html`<div key=${t.id}>
    <h2 style=${`font-size:${u(head)}`}><div class="cut" style=${`font-size:${u(fit(t.t, box, head, lo, 600, -.03))}`}>${t.t}</div></h2>
    ${some.map(x => html`<p key=${x.id} style=${`height:${u(rowH)};font-size:${u(fs)}`}><span class="cut" style=${`font-size:${u(fit(x.t, box - (cost ? wide(won(x.n), -.03) * fs + 28 : 0), fs, lo, 600, -.03))}`}>${x.t}</span>${cost && html`<b class=${x.n === best ? 'top' : ''}>${won(x.n)}</b>`}</p>`)}
    ${some !== t.got && html`<p key="more" class="d2" style=${`height:${u(rowH)};font-size:${u(fs)}`}>외 ${t.got.length - some.length}명</p>`}
  </div>` })}</div><//>`
}
