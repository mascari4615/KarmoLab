// 리그전. 서로 한 번씩 (두 번씩) 붙는 차례를 만들고, 점수를 넣으면 순위가 바뀜
import { html, Frame, Split, Rows, Win, Field, Edit, Panel, IcBtn, Icon, u, fit, useStage, useRef, useList, useFlip, item, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { shuffle } from '../lib/rand.mjs'
import { plain } from '../lib/words.mjs'
import { fixtures, standings } from '../lib/league.mjs'

const HINT = ['새벽팀', '노을팀', '구름팀', '겨울팀', '바다팀', '여름팀', '달빛팀', '바람팀', '숲속팀', '햇살팀']
const named = a => a.filter(x => x.t.trim())
/** 나올 팀. 셋도 안 쓰고 시작하면 흐리게 보이던 이름이 그대로 들어감 */
function sides(s) {
  if (named(s.teams).length > 2) return named(s.teams)
  const used = new Set(named(s.teams).map(t => plain(t.t)))
  const all = [...s.teams]
  while (all.length < 3) all.push(item())
  const free = HINT.filter(t => !used.has(t))
  return all.map((x, i) => (x.t.trim() ? x : { ...x, t: free.includes(HINT[i]) ? free.splice(free.indexOf(HINT[i]), 1)[0] : free.pop() }))
}
/** 경기 중에는 이름을 비운 팀도 그대로 있음 */
const playing = s => (s.phase === 'edit' ? sides(s) : s.teams.map((x, i) => (x.t.trim() ? x : { ...x, t: HINT[i] })))
const make = s => fixtures(sides(s).map(t => t.id), s.twice).map((g, i) => ({ id: 'g' + i, ...g, x: 0, y: 0, over: false }))
const num = t => Math.min(999, +String(t).replace(/\D/g, '') || 0)
/** 지금 경기가 끝나면 다음에 할 경기. 뒤에 없으면 앞에 남겨 둔 것 */
const after = (games, id) => { const k = games.findIndex(g => g.id === id); return (games.slice(k + 1).find(g => !g.over) ?? games.find(g => !g.over))?.id ?? null }
const TEAMS = HINT.slice(0, 5).map((t, i) => ({ id: 't' + i, t }))

export default {
  id: 'league',
  save: ['title', 'teams', 'twice', 'draw'],
  // games { id, r 라운드, a, b, x, y, over }, at 지금 경기, table 끝난 뒤 순위를 보는 중
  init: () => ({ title: '', teams: HINT.slice(0, 4).map(() => item()), twice: false, draw: true, phase: 'edit', games: [], at: null, table: false }),
  demo: () => {
    const score = [[2, 0], [1, 1], [3, 1], [0, 2], [2, 1], [1, 0]]
    const games = make({ teams: TEAMS, twice: false }).map((g, i) => (score[i] ? { ...g, x: score[i][0], y: score[i][1], over: true } : g))
    games[6] = { ...games[6], x: 2, y: 1 }
    return { title: '겨울 내전 리그', teams: TEAMS, twice: false, draw: true, phase: 'play', games, at: 'g6', table: false }
  },
  demoPress: [3000, 5500],
  demoMs: 7500,

  view(s) {
    const teams = s.teams
    const by = Object.fromEntries(playing(s).map(t => [t.id, t.t]))
    const games = s.phase === 'edit' ? make(s) : s.games
    const now = games.find(g => g.id === s.at)
    const k = games.indexOf(now)
    // 다음 경기들은 지금 것 뒤부터, 건너뛴 앞의 경기는 맨 끝에
    const next = [...games.slice(k + 1), ...games.slice(0, Math.max(0, k))].filter(g => !g.over && g !== now)
    const rows = standings(teams.map(t => t.id), s.phase === 'edit' ? [] : games).map(t => ({ ...t, t: by[t.id], own: teams.find(x => x.id === t.id).t }))
    return {
      title: s.title, phase: s.phase, table: s.table, draw: s.draw, teams: s.phase === 'edit' ? s.teams : [], rows, rest: next.length,
      now: now && { a: by[now.a], b: by[now.b], x: now.x, y: now.y },
      next: next.slice(0, 12).map(g => ({ id: g.id, a: by[g.a], b: by[g.b] })),
      // 홀수면 이번 라운드에 쉬는 팀
      off: now && teams.length % 2 ? teams.find(t => !games.some(g => g.r === now.r && (g.a === t.id || g.b === t.id)))?.t.trim() || null : null,
      win: s.phase === 'end' ? rows.filter(t => t.at === 1).map(t => t.t) : [],
    }
  },

  acts: ({ get, set, room, sfx }) => {
    const edit = (id, f) => set(s => ({ ...s, games: s.games.map(g => (g.id === id ? { ...g, ...f(g) } : g)) }))
    return {
      teams: teams => set({ teams: teams.slice(0, 10) }),
      name: (id, t) => set({ teams: get().teams.map(x => (x.id === id ? { ...x, t } : x)) }),
      mix: () => set(s => ({ ...s, teams: shuffle(sides(s)) })),
      fill: () => set(s => ({ ...s, teams: named(room.get().people).slice(0, 10).map(p => item(p.t)) })),
      start() { set(s => { const teams = sides(s); const games = make({ ...s, teams }); return { ...s, teams, games, at: games[0].id, phase: 'play', table: false } }); sfx.pop() },
      /** 지금 경기의 왼쪽 (0) 이나 오른쪽 (1) 점수 */
      add(i, d = 1) {
        const s = get()
        const g = s.games.find(x => x.id === s.at)
        const k = 'xy'[i]
        if (s.phase !== 'play' || !g || g[k] + d < 0 || g[k] + d > 999) return
        edit(g.id, () => ({ [k]: g[k] + d }))
        if (d > 0) sfx.pop()
      },
      score: (id, k, t) => set({ games: get().games.map(g => (g.id === id ? { ...g, [k]: num(t) } : g)) }),
      done() {
        const s = get()
        const g = s.games.find(x => x.id === s.at)
        if (s.phase !== 'play' || !g || (!s.draw && g.x === g.y)) return
        const games = s.games.map(x => (x === g ? { ...x, over: true } : x))
        const at = after(games, g.id)
        set(() => ({ ...s, games, at, phase: at ? 'play' : 'end', table: false }))
        at ? sfx.pop() : sfx.hit()
      },
      /** 이 경기를 지금. 끝난 경기면 다시 열어 고침 */
      pick(id) { if (get().phase !== 'edit') set(s => ({ ...s, phase: 'play', table: false, at: id, games: s.games.map(g => (g.id === id ? { ...g, over: false } : g)) })) },
      again: () => set(s => ({ ...s, phase: 'edit', games: [], at: null, table: false })),
    }
  },
  // 1 과 2 는 점수, Shift 와 함께면 빼기
  key(e, a) { const m = /^(?:Digit|Numpad)([12])$/.exec(e.code); if (m) a.add(m[1] - 1, e.shiftKey ? -1 : 1) },
  bar(s, a, room) {
    if (s.phase === 'edit') return {
      main: { label: '시작', on: a.start },
      left: [{ icon: 'shuffle', tip: '순서 섞기', on: a.mix }],
      opts: [
        { label: '두 번씩', v: s.twice, on: twice => a.set({ twice }) },
        { label: '무승부', v: s.draw, on: draw => a.set({ draw }) },
        { btn: '명단으로 채우기', icon: 'people', off: named(room.people).length < 3 || named(room.people).length > 10, on: a.fill },
      ],
    }
    const left = [{ icon: 'reset', tip: '처음으로', on: a.again }]
    if (s.phase === 'end') return s.table ? { main: { label: '새 리그', on: a.again }, left: [{ icon: 'trophy', tip: '우승', on: () => a.set({ table: false }) }] } : { main: { label: '순위 보기', on: () => a.set({ table: true }) }, left }
    const g = s.games.find(x => x.id === s.at)
    const even = !s.draw && g.x === g.y
    return { left, main: { label: even ? '동점' : '경기 끝', on: a.done, off: even }, opts: [{ label: '무승부', v: s.draw, on: draw => a.set({ draw }) }] }
  },
  line(v) {
    if (v.win.length) return v.win.map(t => ({ t, v: v.win.length > 1 ? '공동 우승' : '우승', on: v.win.length === 1 }))
    if (!v.now) return [{ t: v.title.trim() || '리그전' }]
    return [['a', 'x', 'y'], ['b', 'y', 'x']].map(([t, k, o]) => ({ t: v.now[t], v: v.now[k], on: v.now[k] > v.now[o] }))
  },

  Stage({ v, act }) {
    const S = useStage()
    const title = html`<${Field} v=${v} act=${act} k=title def="리그전" max=${30} cls="cut" />`
    if (v.phase === 'edit') return html`<${Ready} v=${v} act=${act} title=${title} />`
    if (v.phase === 'end' && !v.table) return html`<${Win} title=${title} t=${v.win.join(', ').length > 26 ? `${v.win[0]} 외 ${v.win.length - 1}팀` : v.win.join(', ')} sub=${v.win.length > 1 ? '공동 우승' : '우승'} />`
    if (v.phase === 'end') return html`<${Frame} area cls="t-league" title=${title}><${Table} v=${v} act=${act} w=${S.bw} h=${S.ah} /><//>`
    const now = (w, h) => html`<${Now} v=${v} act=${act} w=${w} h=${h} />`
    return html`<${Frame} area cls="t-league" title=${title} side=${v.rest > 0 && `남은 경기 ${v.rest}`} right=${v.off && `쉬는 팀 ${v.off}`}>
      ${S.mini ? now(S.bw, S.ah) : S.tall ? html`<${Split} at=${.42} a=${now} b=${(w, h) => html`<${Table} v=${v} act=${act} w=${w} h=${h} />`} />`
        : html`<${Split} at=${Math.max(...v.rows.map(t => em(t.t))) > 7 ? .54 : .57} a=${(w, h) => html`<${Table} v=${v} act=${act} w=${w} h=${h} />`} b=${now} />`}<//>`
  },

  side: { icon: 'list', tip: '모든 경기' },
  Side({ s, act, close }) {
    const by = Object.fromEntries(playing(s).map(t => [t.id, t.t]))
    const games = s.phase === 'edit' ? make(s) : s.games
    const cell = (g, k) => (s.phase === 'edit' ? null : html`<input class="sc" inputmode="numeric" value=${g.over || g.id === s.at ? g[k] : ''} disabled=${!g.over && g.id !== s.at} aria-label=${`${by[g[k === 'x' ? 'a' : 'b']]} 점수`} ...${whole} onInput=${e => act.score(g.id, k, e.target.value)} />`)
    return html`<${Panel} title="경기" n=${games.length} close=${close}><ul class=${'lg-all' + (s.phase === 'edit' ? ' two' : '')}>${games.map((g, i) => html`<li key=${g.id} class=${(g.id === s.at ? 'cur' : g.over ? 'over' : '') + (i && games[i - 1].r !== g.r ? ' new' : '')}>
      <span class="cut">${by[g.a]}</span>${cell(g, 'x')}${cell(g, 'y')}<span class="cut">${by[g.b]}</span>
      ${s.phase !== 'edit' && html`<${IcBtn} n=${g.over ? 'undo' : 'play'} tip=${g.over ? '다시 열기' : '지금 하기'} off=${g.id === s.at} on=${() => act.pick(g.id)} />`}</li>`)}</ul><//>`
  },
  css: px(`
.lg-all { list-style: none; margin: 0; padding: 0 20px 20px; overflow-y: auto; min-height: 0; }
.side .lg-all li { display: grid; grid-template-columns: minmax(0, 1fr) 36px 36px minmax(0, 1fr) 32px; gap: 8px; border-top: 0; min-height: 40px; color: var(--fg2); font-size: 16px; }
.side .lg-all li > span:first-child { text-align: right; }
.side .lg-all.two li { grid-template-columns: 1fr 1fr; }
.side .lg-all.two li > span:first-child { text-align: left; }
.side .lg-all .cur { color: var(--fg); }
.side .lg-all .new { margin-top: 14px; }
.side .lg-all .sc { height: 34px; width: 36px; text-align: center; flex: none; color: inherit; }
.side .lg-all .cur .sc { color: var(--fg); }
.t-league .tb { position: relative; list-style: none; margin: 0; padding: 0; letter-spacing: -.03em; }
.t-league .tb li { display: grid; grid-template-columns: var(--cols); align-items: center; line-height: 1.15; }
.t-league .tb li:not(:last-child):not(.hd) { border-bottom: var(--hair) solid var(--line); }
.t-league .tb li > * { text-align: right; white-space: nowrap; font-style: normal; font-weight: 600; color: var(--fg2); }
.t-league .tb li > :nth-child(-n+2) { text-align: left; }
.t-league .tb li > .nm, .t-league .tb li > :last-child { color: var(--fg); }
/* 끝난 뒤의 1위. 화면 끝에서 끝까지 */
.t-league .tb .inv { margin: 0 calc(var(--pad) * -1); padding: 0 var(--pad); border-color: transparent; }
.t-league .tb .hd > *, .t-league .tb .hd > :last-child { color: var(--fg3); font-size: 48u; justify-self: end; }
/* 지금 경기. 화면 오른쪽 끝까지 */
.t-league .now { display: grid; grid-template-rows: 1fr 1fr; margin-left: -48u; margin-right: calc(var(--pad) * -1); }
.t-league .now > * { display: flex; align-items: center; justify-content: space-between; gap: 40u; padding: 0 var(--pad) 0 48u; min-width: 0; text-align: left; opacity: 1; letter-spacing: -.045em; }
.t-league .now > * + * { border-top: max(2px, 4u) solid var(--line); }
.t-league .now b { font-weight: 600; line-height: 1; }
.t-league .now .low b { color: var(--fg3); }
.tall .t-league .now, .mini .t-league .now { margin-left: calc(var(--pad) * -1); }
.tall .t-league .now > *, .mini .t-league .now > * { padding-left: var(--pad); }
.mini .t-league .now { margin-bottom: -40u; }
.t-league .nx { list-style: none; margin: 0; padding: 0; overflow: hidden; color: var(--fg2); letter-spacing: -.03em; }
.t-league .nx li { display: grid; align-items: center; }
`),
}

/** 처음 누르거나 초점이 오면 전부 고름. 바로 치면 새 값이 됨. 누를 때는 손을 뗀 뒤에 골라야 풀리지 않음 */
const whole = { onfocusin: e => { e.target.fresh = true; e.target.select?.() }, onClick: e => { if (e.target.fresh) { e.target.fresh = false; e.target.select() } } }

/** 팀 적는 화면. 오른쪽에 만들어질 차례 */
function Ready({ v, act, title }) {
  const S = useStage()
  const L = useList(v.teams, act?.teams, { max: 10 })
  const rows = v.teams.map((t, i) => ({ id: t.id, t: t.t || (act ? '' : HINT[i]), dim: !act && !t.t, hint: HINT[i], bind: act && L.bind(t, i), end: act && v.teams.length > 3 && html`<button type="button" aria-label="빼기" onClick=${() => L.drop(i)}><${Icon} n="close" /></button>` }))
  const many = v.teams.length > 6
  return html`<${Frame} area cls="t-league" title=${title} right=${`${v.rest}경기`}>
    <${Split} at=${S.tall ? .6 : .5} a=${(w, h) => html`<${Rows} rows=${rows} w=${w} h=${h} cols=${many && !S.tall ? 2 : 1} gap=${64} max=${S.mini ? 54 : 104} edit=${{ max: 12 }} add=${act && v.teams.length < 10 && L.add} />`}
      b=${(w, h) => html`<${Next} v=${v} w=${w} h=${h} max=${72} />`} /><//>`
}

/** 순위. 점수를 넣고 경기를 끝내면 줄이 미끄러져 자리를 바꿈. 좁으면 승 무 패를 뺌 */
function Table({ v, act, w, h }) {
  const S = useStage()
  const ref = useRef()
  useFlip(ref, v.rows.map(t => t.id).join())
  const top = 66
  const rowH = Math.min(150, (h - top) / v.rows.length)
  const long = Math.max(3.4, ...v.rows.map(t => em(t.t)))
  const no = v.rows.length > 9 ? 1.6 : 1.15
  const all = [['승', 'w', 1.2], v.draw && ['무', 'd', 1.2], ['패', 'l', 1.2], ['득실', 'diff', 2.1], ['승점', 'pts', 1.9]].filter(Boolean)
  const need = a => no + a.reduce((n, x) => n + x[2], .4)
  const col = (need(all) + long) * 48 > w ? all.slice(-2) : all
  const fs = Math.max(48, Math.min(88, rowH * .6, w / (need(col) + long)))
  const k = Math.max(1, Math.min(1.7, (w / fs - no - long) / (need(col) - no)))
  const style = `font-size:${u(fs)};width:${u(w)};--cols:${no}em minmax(0,1fr) ${col.map(x => (x[2] * k).toFixed(2) + 'em').join(' ')}`
  return html`<ul ref=${ref} class="tb" style=${style}>
    <li class="hd" style=${`height:${u(top)}`}><i /><i />${col.map(x => html`<i key=${x[1]}>${x[0]}</i>`)}</li>
    ${v.rows.map(t => html`<li key=${t.id} data-k=${t.id} class=${v.phase === 'end' && t.at === 1 ? 'inv' : ''} style=${`height:${u(rowH)}`}><i>${t.at}</i>
      <${Edit} value=${t.own} def=${t.t} on=${act && (x => act.name(t.id, x))} label="팀 이름" max=${12} cls="cut nm" style=${`font-size:${u(fit(t.t, w - (need(col) - no) * k * fs - no * fs - 10, fs, 48, 600, -.03))}`} />
      ${col.map(([, x]) => html`<i key=${x}>${x === 'diff' && t.diff > 0 ? '+' : ''}${t[x]}</i>`)}</li>`)}</ul>`
}
const em = t => width100(t, 600, -.03) / 100

/** 지금 경기와 다음 경기들. 줄을 누르면 1점, 오른쪽 단추로 누르면 빼기 */
function Now({ v, act, w, h }) {
  const S = useStage()
  const n = v.now
  const H = S.mini ? h : Math.min(h * (v.next.length ? .56 : .7), 420)
  // 두 점수는 늘 같은 크기. 한쪽만 세 자리여도 이긴 쪽이 더 작아 보이지 않게
  const fs = H * .5 * .74 * (Math.max(n.x, n.y) > 99 ? .62 : 1)
  const name = Math.min(...[n.a, n.b].map(t => fit(t, w - fs * (Math.max(n.x, n.y) > 99 ? 1.9 : 1.25) - 40, H * .21, S.mini ? 34 : 48)))
  const one = (t, x, y, i) => html`<${act ? 'button' : 'div'} type=${act && 'button'} class=${x < y ? 'low' : ''} aria-label=${act && `${t} 1점`} onClick=${act && (e => { if (e.detail) e.currentTarget.blur(); act.add(i) })} onContextMenu=${act && (e => { e.preventDefault(); act.add(i, -1) })}>
    <span class="cut" style=${`font-size:${u(name)}`}>${t}</span><b style=${`font-size:${u(fs)}`}><span key=${x} class=${S.still ? '' : 'pin'} style="display:inline-block">${x}</span></b><//>`
  const gap = 44
  return html`<div class="now inv" style=${`height:${u(H + (S.mini ? 40 : 0))}`}>${one(n.a, n.x, n.y, 0)}${one(n.b, n.y, n.x, 1)}</div>
    ${!S.mini && html`<div style=${`margin-top:${u(gap)}`}><${Next} v=${v} w=${w} h=${h - H - gap} max=${56} /></div>`}`
}

/** 다음 경기들. 넘치면 온 줄까지만. 몇 경기 남았는지는 위에 있음 */
function Next({ v, w, h, max }) {
  const S = useStage()
  const n = v.next.length
  const [a, b] = ['a', 'b'].map(k => Math.max(3, ...v.next.map(g => em(g[k]))))
  const fs = Math.max(S.mini ? 34 : 48, Math.min(max, (h / Math.max(1, n)) * .66, w / (a + b + 1)))
  const rowH = fs * 1.4
  const one = Math.max(w / 2, Math.min(w - (b + .2) * fs, (a + .8) * fs))
  return html`<ul class="nx" style=${`font-size:${u(fs)}`}>${v.next.slice(0, Math.max(1, Math.floor((h + 2) / rowH))).map(g => html`<li key=${g.id} style=${`height:${u(rowH)};grid-template-columns:${u(one)} minmax(0,1fr)`}>${[g.a, g.b].map((t, i) => html`<span key=${i} class="cut" style=${`font-size:${u(fit(t, (i ? w - one : one) - fs * .2, fs, S.mini ? 34 : 48, 600, -.03))}`}>${t}</span>`)}</li>`)}</ul>`
}
