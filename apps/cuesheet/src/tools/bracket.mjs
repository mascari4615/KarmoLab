// 대진표. 이긴 이름을 누르면 다음 칸으로
import { html, Frame, Edit, Field, Win, u, fit, useStage, item, px } from '../kit/ui.mjs'
import { shuffle } from '../lib/rand.mjs'
import { SIZES, place, rounds, current } from '../lib/bracket.mjs'
import { lastTeams, filled, toScore } from '../lib/match.mjs'
import { short } from '../lib/crop.mjs'

const HINT = ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄', '졸린너구리', '민트수달']
const MOST = SIZES.at(-1)
const GROUP = 8
const named = a => a.filter(x => x?.t?.trim())
/** 시작했는지. 결과가 하나라도 있으면 시작한 것 (보관함에서 꺼낸 것) */
const going = s => s.on || s.wins.flat().some(x => x != null)
/** 시작한 뒤에는 이름 없는 자리가 부전승 */
const table = s => rounds(s.slots.map(x => (x?.t?.trim() || !going(s) ? x : null)), s.wins)
const ROUND = n => (n === 2 ? '결승' : n + '강')
/** 넘겨 볼 수 있는 장 수. 첫 라운드를 여덟 자리씩, 시작한 뒤에는 마지막에 8강부터 */
const pages = s => (s.slots.length > GROUP ? s.slots.length / GROUP + (going(s) ? 1 : 0) : 1)

export default {
  id: 'bracket',
  save: ['title', 'slots', 'wins'],
  // on 시작함, page 보는 묶음 (null 이면 지금 경기를 따라감), end 우승자를 크게
  init: () => ({ title: '', slots: Array.from({ length: 8 }, () => item()), wins: [], on: false, page: null, end: false }),
  demo: () => ({ on: true, page: null, end: false, title: '8강 토너먼트', slots: HINT.map(t => item(t)), wins: [[0, 1, 0, 1], [0, 1]] }),
  acts: ({ get, set, room, go, sfx }) => {
    const fresh = { wins: [], on: false, end: false, page: null }
    return {
      slot: (i, t) => set({ slots: get().slots.map((x, j) => (j === i ? { ...(x ?? item()), t } : x)) }),
      size: n => set(s => ({ ...s, ...filled(named(s.slots).map(x => x.t), n) })),
      fill: () => set(s => ({ ...s, ...filled(shuffle(room.get().people.filter(x => x.t.trim())).slice(0, MOST).map(x => x.t)) })),
      teams() { const r = lastTeams(room.get()); if (r) set(s => ({ ...s, ...filled(r.names) })) },
      mix: () => set(s => ({ ...s, ...filled(shuffle(named(s.slots).map(x => x.t)), s.slots.length) })),
      /** 둘도 안 쓰고 시작하면 예시 이름이 들어감. 아래 절반이 비었으면 그만큼 줄여 네 명이 8강을 하지 않게 */
      start() {
        set(s => {
          const own = named(s.slots).map(x => x.t)
          let { slots } = own.length > 1 ? s : filled([...own, ...HINT.filter(t => !own.includes(t))].slice(0, Math.min(GROUP, s.slots.length)), s.slots.length)
          while (slots.length > SIZES[0] && !named(slots.slice(slots.length / 2)).length) slots = slots.slice(0, slots.length / 2)
          return { ...s, slots, wins: [], on: true, end: false, page: null }
        })
        sfx.pop()
      },
      win(r, m, side) {
        const s = get()
        const wins = Array.from({ length: Math.log2(s.slots.length) }, (_, i) => [...(s.wins[i] ?? [])])
        const same = wins[r][m] === side
        wins[r][m] = same ? null : side
        // 앞 경기가 바뀌면 그 뒤 결과는 지움
        for (let k = r + 1, q = m >> 1; k < wins.length; k++, q >>= 1) wins[k][q] = null
        // 부전승이 있으면 결승이 아닌 경기로도 우승이 정해짐
        const end = !same && !!table({ ...s, on: true, wins }).at(-1)[0]
        set({ wins, on: true, end, page: null })
        if (!same) end ? sfx.hit() : sfx.pop()
      },
      page: page => set({ page }, false),
      clear: () => set(fresh),
      score() {
        const s = get()
        const R = table(s)
        const c = current(R)
        if (!c) return
        const two = [0, 1].map(k => R[c.r][c.m * 2 + k])
        toScore({ room, go }, two.map(x => x.t), 'bracket:' + c.r + ':' + two.map(x => x.id).join(), [s.title.trim(), ROUND(R[c.r].length)].filter(Boolean).join(' '))
      },
    }
  },
  bar(s, a, room) {
    const names = named(s.slots).length
    const people = room.people.filter(x => x.t.trim()).length
    const teams = lastTeams(room)
    const on = going(s)
    const R = table(s)
    const c = on ? current(R) : null
    const last = pages(s) - 1
    // 따라가는 중이면 지금 보이는 장에서부터 넘김
    const at = s.page ?? (!on ? 0 : c && c.r === 0 ? Math.floor((c.m * 2) / GROUP) : last)
    const fills = [teams && { btn: '팀으로 채우기', icon: 'people', on: a.teams }, { btn: people > MOST ? `명단에서 ${MOST}명 뽑아 채우기` : '명단으로 채우기', icon: 'people', off: people < 2, on: a.fill }].filter(Boolean)
    const back = { icon: 'reset', tip: '처음으로', on: a.clear, off: !on }
    const turn = last > 0 && !s.end ? [{ icon: 'left', tip: '앞 묶음', on: () => a.page(at - 1), off: at < 1 }, { icon: 'right', tip: '다음 묶음', on: () => a.page(at + 1), off: at >= last }] : []
    const opts = [{ label: '크기', v: s.slots.length, seg: SIZES.map(n => [n, n + '강']), on: a.size }, ...fills]
    if (s.end) return { main: { label: '대진표 보기', on: () => a.set({ end: false }) }, left: [back], opts }
    if (c) return { main: [0, 1].map(k => ({ label: short(R[c.r][c.m * 2 + k].t, 12) + ' 승', on: () => a.win(c.r, c.m, k) })), left: [back], right: [...turn, { word: '점수판', tip: '이 경기로', on: a.score }], opts }
    if (on) return { main: { label: '새 대진표', on: a.clear }, left: [{ icon: 'trophy', tip: '우승', on: () => a.set({ end: true }), off: !R.at(-1)[0] }], right: turn, opts }
    const main = names ? null : teams ? { label: '팀으로 채우기', on: a.teams } : people > 1 ? { label: people > MOST ? `명단에서 ${MOST}명 뽑기` : '명단으로 채우기', on: a.fill } : null
    return { main: main ?? { label: '시작', on: a.start }, left: [{ icon: 'shuffle', tip: '섞기', on: a.mix, off: names < 2 }], right: turn, opts }
  },
  line(v) {
    const R = table(v)
    const champ = R.at(-1)[0]
    const c = current(R)
    if (champ?.t?.trim() && going(v)) return [{ t: '우승', v: champ.t, on: true }]
    return c && going(v) ? [{ v: R[c.r][c.m * 2].t }, { v: 'VS', on: true }, { v: R[c.r][c.m * 2 + 1].t }] : [{ t: v.title.trim() || '대진표', v: ROUND(v.slots.length) }]
  },
  Stage({ v, act }) {
    const S = useStage()
    const R = table(v)
    const last = R.length - 1
    const on = going(v)
    const cur = on ? current(R) : null
    const champ = R[last][0]
    const title = html`<${Field} v=${v} act=${act} k=title def="대진표" max=${30} cls="cut" />`
    if (v.end && champ) return html`<${Win} t=${champ.t} title=${title} sub="우승" />`
    // 글자가 읽히도록 여덟 자리씩만. 따로 넘겨 보지 않으면 지금 경기가 있는 묶음을 따라감
    const show = S.mini || S.tall ? 4 : GROUP
    const whole = R.findIndex(col => col.length <= show)
    let [from, sec] = [whole, 0]
    const page = on ? v.page : v.page ?? 0
    if (page != null && page < v.slots.length / GROUP) { from = 0; sec = Math.min(page * (GROUP / show), Math.max(0, v.slots.length / show - 1)) }
    else if (page == null && cur && cur.r < whole) { from = cur.r; sec = Math.floor((cur.m * 2) / show) }
    const n = Math.min(show, R[from].length)
    const cols = R.slice(from, from + Math.log2(n) + 1).map((col, k) => { const len = n >> k; return col.slice(sec * len, sec * len + len) })
    const W = S.bw
    const H = S.bh - 24
    const gapX = Math.min(96, W / cols.length * (S.tall ? .1 : .2))
    const cw = (W - gapX * (cols.length - 1)) / cols.length
    const rh = H / n
    const bh = Math.min(rh * .8, S.mini ? 80 : 128)
    const lo = S.mini ? 34 : 48
    const fs = Math.min(S.mini ? 56 : 68, bh * .62)
    const pad = S.mini || S.tall ? 18 : 28
    const mid = (k, i) => (k === 0 ? rh * (i + .5) : (mid(k - 1, i * 2) + mid(k - 1, i * 2 + 1)) / 2)
    const X = k => k * (cw + gapX)
    const inPair = (k, i) => cur && from + k === cur.r && (sec * (n >> k) + i) >> 1 === cur.m
    const many = v.slots.length > GROUP
    const side = v.page != null || !on ? many && `${(v.page ?? 0) + 1} / ${pages(v)}` : cur && ROUND(R[cur.r].length)
    return html`<${Frame} cls="t-bracket" title=${title} side=${side}>
      <svg viewBox=${`0 0 ${W} ${H}`} style=${`width:${u(W)};height:${u(H)}`}>${cols.slice(0, -1).flatMap((col, k) => col.map((x, i) => x !== null && html`<path key=${k + '-' + i} d=${`M${X(k) + cw} ${mid(k, i)}h${gapX / 2}V${mid(k + 1, i >> 1)}h${gapX / 2}`} />`))}</svg>
      ${cols.flatMap((col, k) => col.map((x, i) => {
        const at = sec * n + i
        const name = from + k === 0 && act
        // 올 사람이 없는 자리는 비움. 진행 화면에서는 늦게 온 사람을 적을 수 있음
        if (x === null && !name) return null
        const next = cols[k + 1]?.[i >> 1]
        const out = x === null || (next && next.id !== x?.id)
        const can = act && k < cols.length - 1 && x?.t?.trim() && col[i ^ 1]?.t?.trim()
        const now = on && (inPair(k, i) || (from + k === last && !!x?.t))
        const t = name ? v.slots[at]?.t ?? '' : x?.t ?? ''
        return html`<div key=${from + k + '.' + sec + '.' + i} class=${'s' + (now ? ' inv' : out ? ' out' : '')} style=${`left:${u(X(k))};top:${u(mid(k, i) - bh / 2)};width:${u(cw)};height:${u(bh)};padding:0 ${u(pad)};font-size:${u(fit(t, cw - pad * 2, fs, lo, 600, -.03))}`}>
          ${name ? html`<${Edit} value=${t} on=${t => act.slot(at, t)} hint=${on ? '' : String(at + 1)} label=${`${at + 1}번 이름`} max=${16} cls="cut" />` : html`<span class="cut">${t}</span>`}
          ${can && html`<button type="button" aria-label=${x.t + ' 승'} onClick=${() => act.win(from + k, (sec * (n >> k) + i) >> 1, i & 1)}>승</button>`}</div>`
      }))}
    <//>`
  },
  css: px(`
.t-bracket .fr-b { margin-top: 24u; }
.t-bracket svg { position: absolute; left: 0; top: 0; }
.t-bracket path { stroke: var(--line); stroke-width: 5; fill: none; }
.t-bracket .s { position: absolute; display: flex; align-items: center; justify-content: space-between; background: var(--w1); letter-spacing: -.03em; }
.t-bracket .s.inv { background: var(--bg); }
.t-bracket .out { background: none; color: var(--fg3); }
.t-bracket .s > :first-child { flex: 1; min-width: 0; }
.t-bracket button { position: absolute; right: 0; top: 0; bottom: 0; background: inherit; color: var(--fg2); font-size: .8em; padding: 0 .5em; opacity: 0; }
.t-bracket .s:hover button, .t-bracket button:focus-visible { opacity: 1; }
.t-bracket button:hover { color: var(--fg); }
`),
}
