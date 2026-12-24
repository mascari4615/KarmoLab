// 밴픽. 차례대로 이름을 치거나 눌러 밴과 픽. 롤 대회 순서, 발로란트 맵, 직접 정한 순서
import { html, Frame, Fill, Edit, Field, TimeEdit, Rows, Win, Remain, Panel, Listing, Seg, Icon, IcBtn, u, fit, fitWall, clock, useStage, useState, useRef, useFrame, item, items, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'
import { plain } from '../lib/words.mjs'
import { LOL, mapSteps, flip, find } from '../lib/banpick.mjs'
import { lastTeams } from '../lib/match.mjs'
import { CHAMPS, MAPS, ALL } from '../data/banpick.mjs'

/** 이름을 비워 둔 편의 이름. 방금 두 팀으로 나누고 이름을 지었으면 그 이름 */
const hints = (s, state) => {
  const t = s.a.trim() || s.b.trim() ? null : lastTeams(state)
  return t?.own && t.names.length === 2 ? t.names : s.mode === 'lol' ? ['블루', '레드'] : ['1팀', '2팀']
}
const uniq = a => { const seen = new Set(); return a.filter(x => { const k = plain(x.t); return k && !seen.has(k) && seen.add(k) }) }
/** 고를 수 있는 이름 전부. 직접 정한 순서에서 이름을 안 적었으면 비어 있고, 그때는 친 글이 그대로 들어감 */
const pool = s => (s.mode === 'lol' ? CHAMPS : uniq(s.mode === 'map' ? s.maps : s.names))
const plan = s => (s.mode === 'free' ? s.order : flip(s.mode === 'lol' ? LOL : mapSteps(pool(s).length, s.best), s.first))
/** 이미 나온 이름. 피어리스면 앞 세트에서 고른 것까지 */
const gone = s => new Set([...s.done, ...(s.past ?? []).flat()].filter(Boolean).map(plain))
const rest = s => { const no = gone(s); return pool(s).filter(x => !no.has(plain(x.t))) }
export const ban = c => c >= 'a'
export const side = c => (c === 'a' || c === 'A' ? 0 : 1)
const over = s => s.done.length >= s.steps.length || (pool(s).length > 0 && !rest(s).length)

/** 친 글에 맞는 것들. 목록에 없는 이름은 친 글 그대로 하나 */
export function hits(s) {
  if (s.phase !== 'draft' || !s.q.trim()) return []
  const no = gone(s)
  const all = find(s.q, pool(s)).slice(0, 12).map(x => ({ t: x.t, off: no.has(plain(x.t)) }))
  if (all.length || s.mode === 'map' || /^[ㄱ-ㅎㅏ-ㅣ\s]+$/.test(s.q)) return all
  return [{ t: s.q.trim(), off: no.has(plain(s.q)) }]
}
const aim = s => { const ok = hits(s).filter(x => !x.off); return ok[Math.min(s.i, ok.length - 1)]?.t ?? null }
const fresh = { done: [], endsAt: 0, left: null, q: '', i: 0 }

export default {
  id: 'banpick',
  save: ['mode', 'a', 'b', 'first', 'secs', 'fearless', 'best', 'maps', 'order', 'names'],
  // steps 이번 세트의 차례, done 차례대로 고른 이름 (건너뛰면 null), past 앞 세트마다 고른 이름들. q 와 i 는 치는 글과 고른 후보
  // first 먼저 하는 쪽 (0 왼쪽, 1 오른쪽) / auto 비워 두어 시작할 때 채운 두 이름. 처음으로 돌아가면 다시 비움
  init: () => ({ mode: 'lol', a: '', b: '', first: 0, auto: null, secs: 30, fearless: false, best: 3, maps: items(...MAPS), order: 'abABBAAB', names: [], phase: 'ready', steps: LOL, no: 1, past: [], ...fresh }),
  demo: () => ({
    mode: 'lol', a: '새벽팀', b: '노을팀', first: 0, auto: null, secs: 30, fearless: true, best: 3, maps: items(...MAPS), order: 'abABBAAB', names: [], phase: 'draft', steps: LOL, no: 2,
    past: [['크산테', '바이', '아리', '징크스', '노틸러스', '나르', '세주아니', '탈리야', '카이사', '렐']],
    done: ['칼리스타', '스카너', '요네', '아지르', '럼블', '레나타 글라스크', '오로라', '제이스', '마오카이', '이즈리얼'], endsAt: Date.now() + 21e3, left: null, q: '블츠', i: 0,
  }),
  demoPress: [3500],
  demoMs: 7000,

  view(s, room) {
    const steps = s.phase === 'ready' ? plan(s) : s.steps
    const left = s.mode === 'lol' ? [] : rest(s).map(x => x.t)
    const [a, b] = hints(s, room)
    return {
      mode: s.mode, a: s.a, b: s.b, ha: a, hb: b, secs: s.secs, phase: s.phase, steps, done: s.done, no: s.no, endsAt: s.endsAt, left: s.left,
      past: s.fearless ? [...s.past].reverse().flat().filter(Boolean) : [], rest: left.length > 24 ? [] : left,
      // 맵은 고른 차례대로 1세트부터. 남은 하나가 마지막 세트
      sets: s.mode === 'map' && s.phase === 'done' ? [...[...steps].map((c, i) => !ban(c) && s.done[i] && { t: s.done[i], by: side(c) }).filter(Boolean), ...left.slice(0, 1).map(t => ({ t }))] : [],
    }
  },

  tick(s, now, room, act) {
    if (s.phase !== 'draft' || !s.endsAt) return s
    // 되돌리거나 새로고침하면 끝나는 시각이 옛것. 남은 시간을 처음부터 다시
    if (act.old(s.endsAt)) return { ...s, endsAt: act.until() }
    act.count(s.endsAt - now)
    return s
  },

  acts: ({ get, set, room, sfx }) => {
    let mine = 0
    let beep = 0
    const until = () => (mine = get().secs ? Date.now() + get().secs * 1000 : 0)
    /** 치던 글은 되돌리기에 남기지 않음 */
    const push = f => { mine = 0; if (get().q) set({ q: '', i: 0 }, false); set(f) }
    const put = t => push(s => { const n = { ...s, done: [...s.done, t] }; return over(n) ? { ...n, phase: 'done', endsAt: 0, left: null } : { ...n, endsAt: until(), left: null } })
    /** 이 이름으로. 이미 나온 이름은 안 받음 */
    const choose = x => {
      const s = get()
      const t = String(x ?? '').trim()
      if (s.phase !== 'draft' || !t || gone(s).has(plain(t))) return
      put(pool(s).find(y => plain(y.t) === plain(t))?.t ?? t)
      sfx.hit()
    }
    const clean = s => ({ ...s, ...fresh, a: s.a === s.auto?.[0] ? '' : s.a, b: s.b === s.auto?.[1] ? '' : s.b, auto: null, phase: 'ready', no: 1, past: [] })
    return {
      until, old: at => at !== mine,
      count(ms) { const n = Math.ceil(ms / 1000); if (n !== beep) { beep = n; if (n > 0 && n < 6) sfx.tick() } },
      mode: mode => push(s => ({ ...clean(s), mode })),
      time(secs) { const on = get().endsAt > 0 || get().left != null; set({ secs }); if (on) set({ endsAt: until(), left: null }, false) },
      swap: () => set(s => { const [a, b] = hints(s, room.get()); return s.a.trim() || s.b.trim() ? { ...s, a: s.b, b: s.a, auto: s.auto && [s.auto[1], s.auto[0]] } : { ...s, a: b, b: a, auto: [b, a] } }),
      start() {
        push(s => {
          const [a, b] = hints(s, room.get())
          const n = { ...s, ...fresh, a: s.a.trim() || a, b: s.b.trim() || b, auto: s.auto ?? [s.a.trim() ? null : a, s.b.trim() ? null : b], steps: plan(s), phase: 'draft', past: s.fearless ? s.past : [] }
          return over(n) ? { ...n, phase: 'done' } : { ...n, endsAt: until() }
        })
        sfx.pop()
      },
      type: q => set({ q: q.trimStart(), i: 0 }, false),
      /** 후보를 옆으로 옮김 */
      move(d) { const s = get(); const n = hits(s).filter(x => !x.off).length; if (n) set({ i: (Math.min(s.i, n - 1) + d + n) % n }, false) },
      choose,
      enter: () => choose(aim(get())),
      skip() { if (get().phase === 'draft') { put(null); sfx.pop() } },
      back: () => room.undo('banpick'),
      pause: () => (get().left == null ? push(s => ({ ...s, left: Math.max(0, s.endsAt - Date.now()), endsAt: 0 })) : set(s => ({ ...s, left: null, endsAt: (mine = Date.now() + s.left) }))),
      /** 다음 세트. 이번에 고른 이름은 앞 세트로 */
      next: () => push(s => (s.phase === 'done' ? { ...s, ...fresh, phase: 'ready', no: s.no + 1, past: [...s.past, [...s.steps].map((c, i) => !ban(c) && s.done[i]).filter(Boolean)].slice(-9) } : s)),
      zero: () => push(clean),
      order: order => set(s => ({ ...s, order: order.slice(0, 40) })),
    }
  },
  // 글을 치기 시작하면 지금 칸으로 초점이 감
  key(e, a, s) {
    if (s.phase !== 'draft' || e.key.length > 1) return
    document.querySelector('.t-banpick .slot input')?.focus({ preventScroll: true })
  },
  bar(s, a, room) {
    const c = s.steps[s.done.length]
    const time = { label: '제한 시간', v: s.secs, seg: [[20, '20초'], [30, '30초'], [60, '1분'], [0, '없음']], on: a.time }
    const less = s.mode !== 'map' && { label: '피어리스', v: s.fearless, on: fearless => a.set({ fearless }) }
    const zero = { icon: 'reset', tip: '처음으로', on: a.zero }
    if (s.phase === 'draft') return {
      main: { label: ban(c) ? '밴' : '픽', on: a.enter, off: !aim(s) },
      left: [(s.endsAt > 0 || s.left != null) && { icon: s.left == null ? 'pause' : 'play', tip: s.left == null ? '시간 멈춤' : '이어서', on: a.pause }, { icon: 'skip', tip: '건너뛰기', on: a.skip }],
      opts: [time, less, { btn: '처음으로', icon: 'reset', on: a.zero }].filter(Boolean),
    }
    if (s.phase === 'done') return { main: s.mode === 'map' ? { label: '새 밴픽', on: a.zero } : { label: '다음 세트', on: a.next }, left: s.mode === 'map' ? [] : [zero], opts: [time, less].filter(Boolean) }
    return {
      main: { label: '시작', on: a.start, off: !plan(s) },
      left: [s.no > 1 && zero, { icon: 'swap', tip: '자리 바꾸기', on: a.swap }],
      opts: [
        { label: '종류', v: s.mode, seg: [['lol', '롤'], ['map', '발로란트 맵'], ['free', '직접']], on: a.mode },
        s.mode === 'map' && { label: '세트 수', v: s.best, seg: [[1, '1세트'], [3, '3세트'], [5, '5세트']], on: best => a.set({ best }) },
        s.mode !== 'free' && { label: s.mode === 'lol' ? '첫 픽' : '첫 밴', v: s.first, seg: [0, 1].map(i => [i, [s.a, s.b][i].trim() || hints(s, room)[i]]), on: first => a.set({ first }) },
        less, time,
      ].filter(Boolean),
    }
  },
  line(v) {
    if (v.sets.length) return v.sets.map(x => ({ v: x.t }))
    const c = v.phase === 'draft' ? v.steps[v.done.length] : null
    const last = i => [...v.steps].map((x, k) => side(x) === i && !ban(x) && v.done[k]).filter(Boolean).at(-1)
    return [0, 1].map(i => ({ t: [v.a || v.ha, v.b || v.hb][i], v: last(i), on: !!c && side(c) === i, p: burnt(v) }))
  },

  Stage({ v, act, s }) {
    const S = useStage()
    const mid = S.mini ? 150 : S.tall ? 200 : 280
    const cw = (S.bw - mid) / 2
    const live = v.phase === 'draft'
    const names = [[v.a, 'a', v.ha], [v.b, 'b', v.hb]].map(([t, k, hint]) => html`<${Field} v=${v} act=${act} k=${k} def=${hint} max=${16} cls="cut" style=${`font-size:${u(fit(t || hint, cw, S.mini ? 52 : 72, S.mini ? 34 : 48, 600, -.03))}`} />`)
    const time = v.phase === 'ready' ? html`<${TimeEdit} secs=${v.secs} on=${act?.time} />` : !live ? null : v.endsAt > 0 ? html`<${Remain} at=${v.endsAt} />` : v.left != null && html`<span class="d3">${clock(v.left)}</span>`
    const title = html`<div class="two" style=${`grid-template-columns:${u(cw)} ${u(mid)} ${u(cw)}`}>${names[0]}<p>${time}</p>${names[1]}</div>`
    const no = v.no > 1 && v.no + '세트'
    if (v.sets.length === 1) return html`<${Win} cls="t-banpick" title=${title} t=${v.sets[0].t} />`
    if (v.sets.length) return html`<${Frame} flip area cls="t-banpick" title=${title}><${Rows} w=${S.bw} h=${S.ah} max=${200} rows=${v.sets.map((x, i) => ({ id: i, n: i + 1, t: x.t, r: x.by == null ? '' : [v.a, v.b][x.by] }))} /><//>`
    return html`<${Frame} area flip=${v.phase === 'done'} cls="t-banpick" title=${title} left=${live && act && html`<${Hits} s=${s} act=${act} />`} right=${no}><${Board} v=${v} act=${act} s=${s} cw=${cw} mid=${mid} /><//>`
  },

  side: { icon: 'list', tip: '이름 목록' },
  Side({ s, act, close }) {
    const [tab, setTab] = useState('order')
    const no = gone(s)
    if (s.mode === 'lol') {
      const list = s.phase === 'draft' && s.q.trim() ? find(s.q, CHAMPS) : CHAMPS
      return html`<${Panel} title="챔피언" n=${CHAMPS.length} close=${close}><div class="bp-all">${list.map(x => html`<button type="button" key=${x.t} disabled=${s.phase !== 'draft' || no.has(plain(x.t))} class=${no.has(plain(x.t)) ? 'no' : ''} onClick=${() => act.choose(x.t)}>${x.t}</button>`)}</div><//>`
    }
    const pick = s.phase === 'draft' && (x => act.choose(x.t))
    const done = x => no.has(plain(x.t))
    const out = ALL.filter(t => !s.maps.some(x => plain(x.t) === plain(t)))
    if (s.mode === 'map') return html`<${Panel} title="맵" n=${s.maps.length} close=${close}><${Listing} list=${s.maps} on=${maps => act.set({ maps })} hint="맵 이름" max=${15} pick=${pick} tip="고르기" done=${done} />
      ${out.length > 0 && s.phase === 'ready' && html`<div class="bp-out"><p>빠진 맵</p><div class="bp-all">${out.map(t => html`<button type="button" key=${t} onClick=${() => act.set({ maps: [...s.maps, item(t)] })}>${t}</button>`)}</div></div>`}<//>`
    const order = [...s.order]
    const put = (i, c) => act.order(order.map((x, k) => (k === i ? c : x)).join(''))
    return html`<${Panel} title=${html`<div class="tabs"><${Seg} v=${tab} items=${[['order', '차례'], ['names', '이름']]} on=${setTab} /></div>`} n=${tab === 'order' ? order.length : s.names.length} close=${close}>
      ${tab === 'names' ? html`<${Listing} list=${s.names} on=${names => act.set({ names })} hint="이름" max=${300} pick=${pick} tip="고르기" done=${done} />`
        : html`<ul class="bp-ord">${order.map((c, i) => html`<li key=${i}><${Seg} v=${side(c)} items=${[[0, s.a.trim() || '1팀'], [1, s.b.trim() || '2팀']]} on=${k => put(i, ban(c) ? 'ab'[k] : 'AB'[k])} /><${Seg} v=${ban(c)} items=${[[true, '밴'], [false, '픽']]} on=${b => put(i, b ? c.toLowerCase() : c.toUpperCase())} /><${IcBtn} n="close" aria-label="빼기" on=${() => act.order(order.filter((_, k) => k !== i).join(''))} /></li>`)}
          <li><button type="button" class="add" aria-label="차례 더하기" onClick=${() => act.order(s.order + ({ a: 'b', b: 'a', A: 'B', B: 'A' }[order.at(-1)] ?? 'a'))}><${Icon} n="plus" /></button></li></ul>`}
    <//>`
  },
  css: px(`
.side .tabs { font-size: 16px; }
.bp-all { display: grid; grid-auto-rows: max-content; grid-template-columns: repeat(3, minmax(0, 1fr)); align-content: start; overflow-y: auto; min-height: 0; padding: 8px 14px 20px; }
.bp-all button { text-align: left; font-size: 15px; padding: 9px 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--fg2); opacity: 1; }
.bp-all button:hover:not(:disabled) { background: var(--w2, rgb(127 127 127 / .16)); color: var(--fg); }
.bp-all .no { text-decoration: line-through; color: var(--fg3); }
.bp-out { padding: 10px 0 0; }
.bp-out p { font-size: 14px; color: var(--fg2); padding: 0 20px; }
.bp-ord { list-style: none; margin: 0; padding: 8px 20px 20px; overflow-y: auto; min-height: 0; }
.bp-ord li { display: flex; gap: 10px; align-items: center; padding: 6px 0; font-size: 15px; }
.bp-ord li > :last-child { margin-left: auto; }
.bp-ord .add { width: 100%; padding: 10px 0; display: grid; justify-content: start; color: var(--fg2); font-size: 20px; }
.bp-ord .add:hover { color: var(--fg); }
.t-banpick .two { display: grid; align-items: baseline; white-space: nowrap; }
.t-banpick .two > * { letter-spacing: -.03em; }
.t-banpick .two p { text-align: center; }
.t-banpick .two .ed { width: 100%; text-align: inherit; }
.t-banpick .cols { position: absolute; inset: 0; display: grid; }
.t-banpick .side0, .t-banpick .side1 { min-width: 0; }
.t-banpick .side1, .t-banpick .two > :last-child { text-align: right; }
.t-banpick .side1 .pk, .t-banpick .side1 .f0, .t-banpick .side1 .f1 { justify-content: flex-end; }
.t-banpick .bans { letter-spacing: -.03em; color: var(--fg2); }
.t-banpick .bans > div { display: flex; flex-wrap: wrap; column-gap: .5em; }
.t-banpick .side1 .bans > div { flex-direction: row-reverse; }
.t-banpick .bans > div > * { position: relative; height: var(--h); white-space: nowrap; line-height: var(--h); }
/* 빈 칸만 네 글자 폭을 잡아 둠. 이름이 들어온 칸까지 잡으면 이름 사이가 들쭉날쭉함 */
.t-banpick .bans > div > .nil, .t-banpick .bans > div > .slot { min-width: var(--c); }
.t-banpick .bans s { text-decoration-thickness: .07em; }
.t-banpick .pk { position: relative; display: flex; align-items: center; white-space: nowrap; letter-spacing: -.045em; }
.t-banpick .nil::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: var(--hair); background: var(--line); }
.t-banpick .pk::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: var(--hair); background: var(--line); }
/* 지금 칸. 남은 시간만큼만 뒤집혀 있음. 픽은 화면 옆 끝까지 */
.t-banpick .slot > .band { position: absolute; inset: 0 -14u; background: var(--fill); }
.t-banpick .side0 .pk.slot > .band { left: calc(var(--pad) * -1); }
.t-banpick .side1 .pk.slot > .band { right: calc(var(--pad) * -1); }
.t-banpick .slot::after { opacity: 0; }
.t-banpick .slot .f0, .t-banpick .slot .f1 { display: flex; align-items: center; padding: 0 14u; overflow: hidden; }
.t-banpick .side0 .pk.slot .f0, .t-banpick .side0 .pk.slot .f1 { padding-left: var(--pad); }
.t-banpick .side1 .pk.slot .f0, .t-banpick .side1 .pk.slot .f1 { padding-right: var(--pad); }
.t-banpick .slot .f1 { transition: none; }
/* 보이는 글자는 띠가 그리고 입력칸은 투명하게 겹침. 뒤집히는 경계에서 글자가 어긋나지 않음 */
.t-banpick .slot .ed { position: absolute; inset: 0; width: 100%; max-width: none; height: 100%; padding: 0; text-align: inherit; margin: 0; color: transparent; caret-color: var(--fg3); background: none; field-sizing: fixed; }
.t-banpick .rest { position: absolute; left: 0; right: 0; bottom: 0; display: flex; flex-wrap: wrap; align-content: flex-end; gap: .42em .85em; line-height: 1.12; letter-spacing: -.03em; }
.t-banpick .rest button:hover { background: var(--key); color: var(--on); box-shadow: 0 0 0 .14em var(--key); }
.t-banpick .past { position: absolute; left: 0; right: 0; bottom: 0; }
.t-banpick .past .wall { inset: 0; color: var(--fg3); gap: .13em .7em; }
.t-banpick .past s { text-decoration-thickness: .07em; }
.t-banpick .past p { color: var(--fg2); margin-right: .3em; }
.t-banpick .hits { display: flex; gap: 48u; }
.t-banpick .hits button { color: var(--fg3); opacity: 1; white-space: nowrap; }
.t-banpick .hits .on, .t-banpick .hits button:hover:not(:disabled) { color: var(--fg); }
.t-banpick .hits :disabled { text-decoration: line-through; }
`),
}

const burnt = v => (!v.secs || (!v.endsAt && v.left == null) ? 1 : Math.min(1, Math.max(0, (v.left ?? v.endsAt - Date.now()) / (v.secs * 1000))))
const wide = t => width100(t, 600, -.03) / 100

/** 친 글에 맞는 이름들. 밝은 것이 Enter 로 들어감 */
function Hits({ s, act }) {
  const S = useStage()
  const list = hits(s)
  const at = aim(s)
  let x = 0
  const fits = list.filter(y => (x += wide(y.t) * 52 + 48) < S.bw * (S.tall ? 1 : .86))
  return fits.length > 0 && html`<div class="hits">${fits.map(y => html`<button type="button" key=${y.t} disabled=${y.off} class=${y.t === at ? 'on' : ''} onClick=${() => act.choose(y.t)}>${y.t}</button>`)}</div>`
}

/** 지금 채울 칸 */
function Slot({ v, act, s, cls, style }) {
  const ref = useRef()
  useFrame(true, () => { ref.current?.querySelector('.fl')?.style.setProperty('--p', burnt(v)); return v.endsAt > Date.now() }, [v.endsAt, v.left, v.secs])
  const word = cls === 'pk' ? '픽' : '밴'
  const move = d => e => { e.preventDefault(); act.move(d) }
  const on = { Enter: () => act.enter(), ArrowRight: move(1), ArrowDown: move(1), Tab: move(1), ArrowLeft: move(-1), ArrowUp: move(-1) }
  const key = e => {
    if ((e.key === 'Backspace' || (e.ctrlKey || e.metaKey) && e.code === 'KeyZ') && !s.q) { e.preventDefault(); act.back() }
    else if (s.q && on[e.key]) on[e.key](e)
  }
  return html`<div ref=${ref} data-over class=${cls + ' slot'} style=${style}><div class="band"><${Fill} on p=${0}><span>${(act && s.q) || word}</span><//></div>
    ${act && html`<${Edit} auto value=${s.q} on=${act.type} label=${word} max=${20} onKey=${key} />`}</div>`
}

/** 두 팀의 밴과 픽. 아래에는 남은 맵, 피어리스면 앞 세트에서 고른 이름 */
function Board({ v, act, s, cw, mid }) {
  const S = useStage()
  const at = v.phase === 'draft' ? v.done.length : -1
  const all = [0, 1].map(k => [...v.steps].map((c, i) => ({ i, c, t: v.done[i], now: i === at })).filter(x => side(x.c) === k))
  // 작은 판에는 지금 하는 쪽만
  const kind = S.mini && Math.max(...all.map(x => x.length)) > 5 ? ban(v.steps[at] ?? 'A') : null
  const of = (k, b) => (kind == null || kind === b ? all[k].filter(x => ban(x.c) === b) : [])
  const nb = Math.max(of(0, true).length, of(1, true).length)
  const np = Math.max(of(0, false).length, of(1, false).length)
  const lo = S.mini ? 34 : 48

  // 밴. 한 줄에 셋씩. 이름이 길어 넘치면 줄이 늘고, 두 팀 가운데 줄이 많은 쪽에 맞춰 자리를 잡음
  const per = nb > 6 ? 5 : 3
  const bf = S.mini ? 46 : v.mode === 'map' ? Math.min(np ? 64 : 84, cw / (nb > 2 ? 10.8 : 7)) : 48
  const rows = k => { const a = of(k, true); return Array.from({ length: Math.ceil(a.length / per) }, (_, n) => a.slice(n * per, (n + 1) * per)) }
  const line = (a, c) => flow(a.map(x => Math.max(c, wide(x.t ?? ''))), cw / bf, .5)
  // 이름이 들어와도 옆 칸이 안 밀리게 네 글자 폭을 잡아 둠. 긴 이름이 있는 줄은 좁힘
  const cell = a => { const c = v.mode === 'map' ? [3.2] : [4.1, 3.4, 2.8]; return c.find(x => line(a, x) === 1) ?? c[0] }
  const tall = k => rows(k).reduce((n, a) => n + line(a, cell(a)), 0)
  const bh = bf * (S.mini ? 1.5 : 1.4)
  const banH = nb ? Math.max(tall(0), tall(1)) * bh + (np && !S.mini ? 28 : 0) : 0

  // 아래 칸
  const H = S.ah
  const foot = S.mini ? 0 : v.rest.length ? Math.max(H * .3, H - banH - np * 130 - 70) : v.past.length && v.phase !== 'done' ? Math.max(66, Math.min(H - banH - np * 62 - 30, pastH(v.past, S.bw))) : 0
  const rowH = Math.min(S.mini ? 84 : 150, (H - banH - (foot ? foot + 30 : 0)) / Math.max(1, np))
  const long = Math.max(3, ...all.flat().filter(x => !ban(x.c)).map(x => width100(x.t ?? '', 600, -.045) / 100))
  const pf = Math.max(lo, Math.min(rowH * .66, S.mini ? 52 : 96, cw / long))
  const rf = foot && v.rest.length ? fitWall(v.rest, S.bw, foot, 112) : 0

  return html`<div class="cols" style=${`grid-template-columns:${u(cw)} ${u(cw)};column-gap:${u(mid)}`}>${[0, 1].map(k => html`<div key=${k} class=${'side' + k}>
      ${nb > 0 && html`<div class="bans" style=${`font-size:${u(bf)};height:${u(banH)};--h:${u(bh)}`}>${rows(k).map((a, n) => html`<div key=${n} style=${`--c:${cell(a)}em`}>${a.map(x => (x.now ? html`<${Slot} key=${x.i} v=${v} act=${act} s=${s} cls="bn" />` : html`<p key=${x.i} class=${x.t ? '' : 'nil'}>${x.t && html`<s class="cut">${x.t}</s>`}</p>`))}</div>`)}</div>`}
      ${of(k, false).map(x => { const style = `height:${u(rowH)};font-size:${u(pf)}`; return x.now ? html`<${Slot} key=${x.i} v=${v} act=${act} s=${s} cls="pk" style=${style} />` : html`<div key=${x.i} class="pk" style=${style}>${x.t && html`<span class=${'cut' + (S.still ? '' : ' pin')}>${x.t}</span>`}</div>` })}
    </div>`)}</div>
    ${rf > 0 && html`<div class="rest" style=${`font-size:${u(rf)}`}>${v.rest.map(t => (act && at >= 0 ? html`<button type="button" key=${t} onClick=${() => act.choose(t)}>${t}</button>` : html`<span key=${t}>${t}</span>`))}</div>`}
    ${foot > 0 && !rf && html`<div class="past" style=${`height:${u(foot)}`}><${Wall48} names=${v.past} w=${S.bw} h=${foot} /></div>`}`
}
/** 폭 (글자 크기의 배수) 들을 늘어놓을 때 몇 줄인지 */
const flow = (list, w, gap) => { let [n, x] = [1, 0]; for (const k of list) { if (x && x + k > w) { n++; x = 0 } x += k + gap } return n }
/** 앞 세트 이름들이 읽을 수 있는 가장 작은 글자로 차지하는 높이. 맨 앞은 이름표 */
const USED = '앞 세트에서 씀'
const pastH = (names, w) => flow([wide(USED) + .3, ...names.map(wide)], w / 48, .7) * 60
/** 자리가 모자라면 온 줄까지만 놓고 나머지는 수로 */
function Wall48({ names, w, h }) {
  let some = names
  while (some.length && pastH(some.length < names.length ? [...some, '외 00'] : some, w) > h + 2) some = some.slice(0, -1)
  return html`<div class="wall" style=${`font-size:${u(48)}`}><p>${USED}</p>${some.map(t => html`<s key=${t}>${t}</s>`)}${some.length < names.length && html`<span>외 ${names.length - some.length}</span>`}</div>`
}
