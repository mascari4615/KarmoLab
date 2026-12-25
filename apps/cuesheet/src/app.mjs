// 틀: 길 찾기, 위 줄, 무대, 조작 줄, 명단, 방송 화면
import { html, render, Component, useState, useEffect, useLayoutEffect, useRef, useMemo, Icon, IcBtn, Stage, Band, Opt, Panel, Listing, savePic } from './kit/ui.mjs'
import { stageCss } from './kit/stage-css.mjs'
import { createRoom, actsFor } from './lib/store.mjs'
import { createChat, practice } from './lib/chat.mjs'
import { chzzkLink } from './lib/chzzk.mjs'
import { sift, extra } from './lib/sift.mjs'
import { here, go, watch, link, href, query, byHash } from './lib/route.mjs'
import { beat } from './lib/beat.mjs'
import { claim } from './lib/host.mjs'
import { airHost, airView, join } from './lib/air.mjs'
import { ID, KEY, newKey, idOf } from './lib/room-id.mjs'
import { farPics, picData } from './lib/pics.mjs'
import { copyText } from './lib/clip.mjs'
import { find } from './lib/find.mjs'
import { sfx, setVolume } from './lib/sfx.mjs'
import { pack, restore, pickFile } from './lib/backup.mjs'
import { download } from './lib/shot.mjs'
import { TOOLS, GROUPS, FLOWS, byId } from './tools/index.mjs'

const root = document.documentElement
const defs = {}
const sheet = document.head.appendChild(document.createElement('style'))
sheet.textContent = stageCss
async function load(id) {
  if (defs[id] || !byId[id]) return defs[id]
  try {
    const { default: d } = await byId[id].load()
    if (!defs[id]) { defs[id] = d; if (d.css) sheet.textContent += d.css }
  } catch (e) { console.error(id, e) }   // 하나가 안 열려도 나머지는 그대로
  return defs[id]
}

const LIVE = here() === 'live'
// 저장이나 창끼리 잇기를 막아 둔 브라우저에서도 화면은 열림
const may = f => { try { return f() } catch { return null } }
const near = may(() => new BroadcastChannel('cue'))
// 주소에 방 번호가 있으면 서버를 거쳐 받음. 저장소가 갈라진 OBS 나 다른 컴퓨터
const ROOM = LIVE && query().get('r')
const channel = ROOM ? may(() => farView(ROOM)) : join(near)
function farView(id) {
  if (!ID.test(id)) return null
  const c = airView({ base: location.origin, id, got: (k, url) => pics.got(k, url) })
  const pics = farPics(c.ask)
  setInterval(() => { c.beat(); pics.again() }, 3000)
  return c
}
const host = LIVE ? null : await claim('cue.host', () => channel?.postMessage({ kind: 'save' }))
const room = createRoom({ defs, storage: LIVE ? null : may(() => localStorage), channel, role: LIVE ? 'view' : 'host' })
// OBS 로 보내는 길. 방송 화면 판을 한 번 연 뒤부터 이음. 열쇠는 이 브라우저에만 있고 방송 화면 주소에는 볼 수만 있는 번호가 들어감
const feed = { key: null, id: null, n: 0, line: null, subs: new Set() }
async function feedOn(make) {
  if (feed.line || LIVE || byHash()) return feed.id
  feed.key ??= may(() => localStorage['cue.air'])
  if (!KEY.test(feed.key ?? '')) { if (!make) return null; feed.key = newKey(); may(() => { localStorage['cue.air'] = feed.key }) }
  feed.id = await idOf(feed.key)
  if (feed.line) return feed.id
  feed.line = airHost({ base: location.origin, id: feed.id, key: feed.key, pic: picData, seen: n => { feed.n = n; for (const f of feed.subs) f() } })
  channel.add(feed.line)
  return feed.id
}
/** 새 주소로. 방송에 비친 옛 주소로는 더 볼 수 없음 */
function feedNew() {
  if (feed.line) { channel.drop(feed.line); feed.line.close(); feed.line = null }
  feed.key = newKey()
  may(() => { localStorage['cue.air'] = feed.key })
  return feedOn(true)
}
let more = [null, []]
const chat = createChat(t => { const { sift: on, bad } = room.get().look; if (more[0] !== bad) more = [bad, extra(bad)]; return on === false ? t : sift(t, more[1]) })
// 진짜 채팅이 이어지면 연습 채팅은 꺼짐. 섞이면 방송 중 결과가 틀림
const real = { subs: new Set() }
const chzzk = LIVE || byHash() ? null : chzzkLink({ got: m => chat.emit(m), seen: () => {
  if (chzzk.state === 'on' && room.get().look.practice) room.set({ look: { ...room.get().look, practice: false } })
  for (const f of real.subs) f()
} })
if (chzzk) may(() => { new BroadcastChannel('cue.chzzk').onmessage = () => { if (!rest) chzzk.open() } })

const useRoom = () => {
  const [, up] = useState(0)
  // 처음 그린 뒤 듣기 시작하기 전에 온 것도 놓치지 않게 한 번 더 그림. 멈춰 있는 도구는 다음 소식이 없어 방송 화면이 빈 채로 남음
  useEffect(() => { let id = 0; const f = () => { id ||= requestAnimationFrame(() => { id = 0; up(x => x + 1) }) }; const off = room.sub(f); f(); return () => { off(); cancelAnimationFrame(id) } }, [])
  return room.get()
}
const useHere = () => { const [p, set] = useState(here()); useEffect(() => watch(() => set(here())), []); return p }
const useDef = id => { const [d, set] = useState(defs[id]); useEffect(() => { let on = true; set(defs[id]); load(id).then(x => on && set(x)); return () => { on = false } }, [id]); return d?.id === id ? d : defs[id] }

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const lum = c => c.map(x => x / 255).map(x => (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)).reduce((a, x, i) => a + x * [.2126, .7152, .0722][i], 0)
function paint(look) {
  root.dataset.theme = look.theme
  const c = look.key && rgb(look.key)
  // --pick 은 판 없이 띄울 때도 고른 색을 쓰게 하는 같은 값
  for (const k of ['--ink', '--pick']) for (const [n, v] of [['', c && look.key], ['-on', c && (lum(c) > .19 ? '#131416' : '#fff')]]) v ? root.style.setProperty(k + n, v) : root.style.removeProperty(k + n)
  setVolume(look.sound)
}

/** 도구 하나가 그리다 멈춰도 나머지는 그대로. 다른 도구로 가면 다시 그림 */
class Safe extends Component {
  componentDidCatch(e) { console.error(e); this.setState({ bad: true }) }
  render({ children }, { bad }) { return bad ? null : children }
}

// 방송 화면 -------------------------------------------------------------
/** 도구 하나를 정한 크기로. size: full 전체, mini 구석, band 한 줄 */
const Show = ({ d, v, s, size, clear, ...rest }) => (size === 'band' && !d.line ? null : html`<${Stage} live mini=${size === 'mini'} band=${size === 'band'} cam=${s.look.cam} open=${room.taking(d.id)} trial=${room.faking(d.id)} plate=${clear ? 'clear' : 'solid'} ...${rest}><${Safe}>${size === 'band' ? html`<${Band} line=${d.line} v=${v} room=${s} />` : html`<${d.Stage} v=${v} />`}<//><//>`)
// 물음표 뒤로 정함. mini 구석, band 한 줄, clear 배경 없음, green 초록 바탕, on=timer 그 도구만. 없으면 지금 하는 도구를 따라감
function Live() {
  const s = useRoom()
  const q = useMemo(query, [])
  const id = q.get('on') || s.on
  const d = useDef(id)
  const green = q.has('green')
  const clear = green || q.has('clear') || !!d?.clear
  paint(s.look)
  const v = s.tools[id]
  const size = q.has('band') ? 'band' : q.has('mini') ? 'mini' : 'full'
  const on = d && v && !s.look.off
  // 가렸거나 그릴 것이 없으면 바탕도 비움. 게임 위에 빈 네모가 남지 않게
  useEffect(() => { root.style.background = document.body.style.background = green ? '#00b140' : clear || !on ? 'transparent' : ''; root.classList.toggle('green', green) }, [clear, on])
  useEffect(() => { document.title = `방송 화면 ${{ full: '전체', mini: '구석', band: '한 줄' }[size]}${q.get('on') && byId[id] ? ' ' + byId[id].name : ''} | 큐시트` }, [])
  return html`<div class="hold">${on && html`<${Show} key=${id} d=${d} v=${v} s=${s} size=${size} clear=${clear} />`}</div>`
}

// 진행 화면 -------------------------------------------------------------
const actsOf = {}
const of = id => (defs[id] && room.get().tools[id] ? acts(id) : null)
const owe = rows => load('owe').then(d => d && acts('owe').add(rows))
const acts = id => (actsOf[id] ??= actsFor(id, defs[id], room, { go, sfx, of, owe }))
let rest = false
/** 위 줄에 있는 도구는 모두 같이 돌아감. 투표를 받으면서 룰렛을 열어도 투표는 계속. 위 줄에서 빼면 멈춤 */
const each = f => { const { tools, cues, on } = room.get(); if (!rest) for (const id in tools) if (defs[id] && (id === on || cues.includes(id))) f(id, defs[id]) }
const DIGITS = /^!?\s*\d{1,3}\s*번?$/
function engine() {
  const tick = () => each((id, d) => d.tick && room.setTool(id, x => d.tick(x, Date.now(), room.get(), acts(id))))
  // 다 불러오면 한 번 알림. 진행 화면보다 먼저 켜 둔 방송 화면도 바로 채워짐
  Promise.all(Object.keys(room.get().tools).map(load)).then(() => room.set({}))
  chat.on(m => {
    // 번호로 답하는 도구가 둘 열려 있으면 지금 보는 것만 번호를 셈
    const { on } = room.get()
    const mine = defs[on]?.digits && defs[on].open?.(room.tool(on)) && DIGITS.test(m.text)
    each((id, d) => d.chat && !(mine && id !== on && d.digits) && room.feed(id, m))
    tick()
  })
  beat(() => { tick(); room.pump(); feed.line?.pump(); chzzk?.beat() })
  feedOn()
  chzzk?.open()
}
/** 지금 채팅을 받는 도구들 */
const opened = () => { const r = []; each((id, d) => d.open?.(room.tool(id)) && r.push(id)); return r }

function App() {
  const s = useRoom()
  const id = useHere()
  const d = useDef(id)
  const [pop, setPop] = useState(null)
  const [side, setSide] = useState(null)
  const [air, setAir] = useState(false)
  const [off, setOff] = useState(false)
  useEffect(() => { host?.lost.then(() => { rest = true; room.rest(); feed.line?.close(); chzzk?.stop(); setVolume(0); setOff(true) }) }, [])
  const [idle, setIdle] = useState(false)
  paint(s.look)
  const ts = d && room.tool(id)
  const act = d && acts(id)
  const bar = d?.bar?.(ts, act, s) ?? {}
  // 명단이 있어야 하는 도구인데 비었으면 명단부터
  const none = !!d?.needs?.(ts) && !s.people.length
  const mains = none ? [{ label: '명단 쓰기', on: () => { setAir(false); setSide('people'); document.querySelector('.side[data-k=people] li input')?.focus() } }] : [bar.main].flat().filter(Boolean)

  // 옆 판에 지금 적을 것이 없으면 단추도 꺼짐
  const bare = !!d?.side?.off?.(ts)
  // 준비물이 있는 도구는 넓은 화면에서 옆 판을 연 채로. 첫 화면으로 나가면 목록을 가리므로 닫음
  useEffect(() => { setPop(null); setSide(x => (!byId[id] ? null : x === 'chat' || x === 'people' ? x : d?.Side && d.side?.auto !== false && innerWidth > 900 ? 'tool' : null)); document.title = byId[id] ? byId[id].name + ' | 큐시트' : '큐시트' }, [id, d])
  useEffect(() => { if (d) room.set({ on: id, cues: s.cues.includes(id) ? s.cues : [...s.cues, id], recent: [id, ...(s.recent ?? []).filter(x => x !== id)].slice(0, 3) }) }, [id, d])
  const on = opened().join()
  useEffect(() => (on && s.look.practice ? practice(chat, { say: (rnd, uid) => { const ids = opened(); const k = ids.includes(here()) && rnd() < .8 ? here() : ids[Math.floor(rnd() * ids.length)]; return k ? defs[k].say?.(room.tool(k), rnd, uid) : null }, rate: Math.max(...on.split(',').map(k => defs[k].rate ?? 9)), seed: Date.now() % 1e6 }) : undefined), [on, s.look.practice])
  // 단축키
  // 두 번 눌리거나 누른 사이에 버튼이 바뀌면 (시작 -> 마감) 뒤엣것은 받지 않음. 여럿이거나 +1 이면 빠르게 눌러도 됨
  const hit = useRef({ t: 0 })
  const press = m => {
    const now = Date.now()
    if (!m || m.off || (mains.length < 2 && !/^\+/.test(m.label) && now - hit.current.t < (hit.current.id === id && hit.current.label !== m.label ? 450 : 250))) return
    hit.current = { t: now, label: m.label, id }
    m.on()
  }
  const main = useRef()
  main.current = () => press(mains[0])
  useEffect(() => {
    const f = e => {
      const typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName)
      const tool = () => defs[here()]?.key?.(e, acts(here()), room.tool(here())) === true
      if (e.keyCode === 229) return
      if (e.key === 'Escape') { if (!typing && tool()) return; setPop(null); setSide(null); setAir(false); return }
      // 첫 화면의 글쇠는 모두 찾기로
      if (!byId[here()] || typing || e.isComposing) return
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); room.undo(document.querySelector('.side[data-k=people]') ? 'people' : here()); return }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      // 도구가 쓴 글쇠면 공통 단축키는 쉼
      if (tool()) return
      if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (!e.repeat) main.current() }
      if (e.repeat) return
      if (e.code === 'KeyF') setAir(x => !x)
      if (e.code === 'KeyB') room.set({ look: { ...room.get().look, off: !room.get().look.off } })
      if (e.code === 'PageDown' || e.code === 'PageUp') { const c = room.get().cues; const to = c[c.indexOf(here()) + (e.code === 'PageDown' ? 1 : -1)]; if (to) go(to) }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])
  useEffect(() => {
    if (!air) return setIdle(false)
    let t
    const f = () => { setIdle(false); clearTimeout(t); t = setTimeout(() => setIdle(true), 2200) }
    f()
    addEventListener('pointermove', f)
    return () => { clearTimeout(t); removeEventListener('pointermove', f) }
  }, [air])

  useEffect(() => { document.getElementById('app').className = (air ? 'air' : '') + (idle ? ' idle' : '') })
  // 판 밖을 누르면 닫힘. 판을 여는 단추는 스스로 여닫음
  useEffect(() => {
    if (!pop) return
    const f = e => { if (!e.target.closest('.pop, [aria-expanded=true]')) setPop(null) }
    addEventListener('pointerdown', f)
    return () => removeEventListener('pointerdown', f)
  }, [pop])
  if (off) return html`<header class="top"><${Mark} /></header><main class="gone"><p>다른 창에서 진행 중</p><button type="button" class="go" onClick=${() => location.reload()}>여기서 진행</button></main>`
  const top = html`<${Top} s=${s} id=${id} pop=${pop} setPop=${setPop} side=${side} setSide=${setSide} />`
  const common = html`${side === 'people' && html`<${People} s=${s} close=${() => setSide(null)} />`}${side === 'chat' && html`<${Chat} s=${s} close=${() => setSide(null)} />`}${pop === 'look' && html`<${Look} s=${s} />`}`
  if (!byId[id]) return html`<${Home} s=${s} pop=${pop} setPop=${setPop} side=${side} setSide=${setSide}>${common}<//>`
  return html`
    ${top}
    <main class="hold">
      ${d && html`<${Stage} edit cam=${s.look.cam} open=${room.taking(id)} key=${id}><${Safe}><${d.Stage} v=${room.view(id)} act=${act} s=${ts} room=${s} /><//><//>`}
      ${side === 'tool' && d?.Side && !bare && html`<${d.Side} v=${room.view(id)} s=${ts} act=${act} room=${s} close=${() => setSide(null)} />`}
      ${common}
      ${pop === 'opts' && bar.opts && html`<${Low}>${bar.opts.filter(Boolean).map((o, i) => html`<${Opt} key=${i} o=${o} />`)}<//>`}
      ${pop === 'kept' && html`<${Kept} s=${s} id=${id} ts=${ts} done=${() => setPop(null)} />`}
      ${pop === 'cast' && html`<${Cast} s=${s} id=${id} d=${d} />`}
    </main>
    <footer class="bar">
      <div>${d?.Side && html`<${IcBtn} n=${d.side?.icon ?? 'list'} tip=${d.side?.tip ?? '목록'} on=${() => setSide(side === 'tool' ? null : 'tool')} open=${side === 'tool' && !bare} off=${bare} />`}${d?.save && html`<${IcBtn} n="folder" tip="보관함" on=${() => setPop(pop === 'kept' ? null : 'kept')} open=${pop === 'kept'} />`}${bar.left?.filter(Boolean).map(Btn)}
        <${IcBtn} n="undo" tip="되돌리기" on=${() => room.undo(id)} off=${!room.canUndo(id)} /></div>
      <div class="gos">${mains.map((m, i) => html`<button type="button" class="go" key=${i} onClick=${() => press(m)} disabled=${m.off}>${m.label}</button>`)}</div>
      <div>${bar.opts && html`<${IcBtn} n="opts" tip="설정" on=${() => setPop(pop === 'opts' ? null : 'opts')} open=${pop === 'opts'} />`}
        ${bar.right?.filter(Boolean).map(Btn)}</div>
    </footer>`
}

/** 조작 줄 단추. set 은 하나만 고르는 단추들이라 좁은 화면에서도 갈라지지 않음 */
const Btn = b => (b.set ? html`<span class="set" key="set">${b.set.map(Btn)}</span>` : html`<${IcBtn} key=${b.tip} n=${b.icon} tip=${b.tip} on=${b.on} word=${b.word} hot=${b.hot} off=${b.off} />`)
const Mark = () => html`<a class="mark" ...${link('')}><${Icon} n="grid" />큐시트</a>`
/** 연 도구가 차례대로. 그대로 오늘 방송 순서 */
function Cues({ s, id }) {
  const list = (s.cues.length || !id ? s.cues : [id]).filter(c => byId[c])
  const drop = c => { const left = s.cues.filter(x => x !== c); const to = c === id && left[Math.max(0, s.cues.indexOf(c) - 1)]; if (c === id) go(to ?? ''); room.set({ cues: left, on: c === s.on ? to || null : s.on }) }
  const box = useRef()
  // 새 탭이 붙거나 줄이 좁아져도 지금 탭이 보이게
  useEffect(() => {
    const f = () => box.current.querySelector('span:has([aria-current])')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const ro = new ResizeObserver(f)
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [id, list.length])
  return html`<nav class="cues" ref=${box}>${list.map(c => html`<span key=${c}><a ...${link(c)} aria-current=${c === id ? 'page' : undefined}>${byId[c].name}</a><button type="button" aria-label=${byId[c].name + ' 빼기'} onClick=${() => drop(c)}><${Icon} n="close" /></button></span>`)}</nav>`
}
function Top({ s, id, pop, setPop, side, setSide, children }) {
  const flip = (v, set, k) => () => set(v === k ? null : k)
  return html`<header class="top"><${Mark} /><${Cues} s=${s} id=${id} />${children}
    <${IcBtn} n="people" tip="명단" on=${flip(side, setSide, 'people')} open=${side === 'people'}>${s.people.length || ''}<//>
    <${IcBtn} n="chat" tip="채팅" on=${flip(side, setSide, 'chat')} open=${side === 'chat'} />
    <${IcBtn} n="look" tip="모양" on=${flip(pop, setPop, 'look')} open=${pop === 'look'} />
    ${id && html`<${IcBtn} n=${s.look.off ? 'hide' : 'live'} tip="방송 화면" class=${'ic' + (s.look.off ? ' inv' : '')} on=${flip(pop, setPop, 'cast')} open=${pop === 'cast'}>${s.look.off ? '가림' : ''}<//>
    <${IcBtn} n="full" tip="화면만 보기 (F)" data-key="full" on=${() => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }))} />`}
  </header>`
}

/** 아래 조작 줄에서 뜨는 판. 누른 단추 위에 뜸. 글쇠로 열면 첫 칸으로 초점 */
function Low({ cls = '', children }) {
  const ref = useRef()
  useLayoutEffect(() => {
    const by = document.querySelector('footer.bar [aria-expanded=true]')
    const el = ref.current
    if (!by || innerWidth <= 720) return
    const [r, box] = [by.getBoundingClientRect(), el.parentElement.getBoundingClientRect()]
    el.style.left = Math.max(8, Math.min(box.width - el.offsetWidth - 8, r.left + r.width / 2 - box.left - el.offsetWidth / 2)) + 'px'
    if (by === document.activeElement) el.querySelector('button, input')?.focus()
  }, [])
  return html`<div class=${'pop low ' + cls} ref=${ref}>${children}</div>`
}
/** 이름 붙여 둔 것. 매번 쓰는 룰렛, 투표를 다시 꺼냄 */
function Kept({ s, id, ts, done }) {
  const list = s.kept[id] ?? []
  const has = t => list.some(x => x.name === t.trim())
  // 제목이 없으면 안 쓴 번호를 붙임. 앞에 둔 것을 말없이 덮지 않게
  const [name, setName] = useState(() => { let n = 1; while (has(byId[id].name + ' ' + n)) n++; return ts.title?.trim() || byId[id].name + ' ' + n })
  const [sure, setSure] = useState(null)
  const put = () => name.trim() && room.keep(id, name.trim())
  return html`<${Low} cls="kept">
    <div class="opt"><input value=${name} maxlength="40" aria-label="이름" onInput=${e => setName(e.target.value)} onKeyDown=${e => e.key === 'Enter' && !e.isComposing && put()} /><button type="button" onClick=${put}>${has(name) ? '바꾸기' : '저장'}</button></div>
    <ul>${list.map(x => html`<li key=${x.name}><button type="button" class="txtb" onClick=${() => { room.take(id, x.name); done() }}>${x.name}</button>${sure === x.name ? html`<button type="button" class="yes" onClick=${() => { room.unkeep(id, x.name); setSure(null) }}>지우기</button>` : html`<${IcBtn} n="trash" on=${() => setSure(x.name)} aria-label=${x.name + ' 지우기'} />`}</li>`)}</ul><//>`
}

const SIZE = { full: 'width=1280,height=720', mini: 'width=960,height=540', band: 'width=960,height=96' }
/** 방송에 띄울 화면 고르기. 위에 있는 그림이 그대로 나감 */
function Cast({ s, id, d }) {
  const [size, setSize] = useState('mini')
  const [bg, setBg] = useState('')
  const clear = !!bg || !!d?.clear
  const [only, setOnly] = useState(false)
  const at = size === 'band' && !d?.line ? 'mini' : size
  const url = href('live') + '?' + [at !== 'full' && at, bg || (clear && 'clear'), only && 'on=' + id].filter(Boolean).join('&')
  const look = p => room.set({ look: { ...room.get().look, ...p } })
  const cam = s.look.cam
  const [done, setDone] = useState(false)
  const [renew, setRenew] = useState(false)
  useEffect(() => { if (!renew) return; const t = setTimeout(() => setRenew(false), 5000); return () => clearTimeout(t) }, [renew])
  const [, up] = useState(0)
  useEffect(() => { const f = () => up(x => x + 1); feed.subs.add(f); return () => feed.subs.delete(f) }, [])
  // 주소가 보이는 순간 이음. 오른쪽 단추로 복사하거나 새 탭으로 열어도 이어져 있게
  useEffect(() => { feedOn(true).then(() => up(x => x + 1)) }, [])
  const box = at === 'full' ? [1920, 1080] : at === 'mini' ? [960, 540] : [1920, 96]
  const obs = location.origin + url + (url.endsWith('?') ? '' : '&') + 'r=' + feed.id
  const copy = async e => { e.preventDefault(); setDone(await copyText(obs)); setTimeout(() => setDone(false), 2500) }
  // OBS 는 끌어다 놓은 주소에서 소스 이름과 크기를 읽음
  const drag = e => { const to = `${obs}&layer-name=${encodeURIComponent('큐시트')}&layer-width=${box[0]}&layer-height=${box[1]}`; e.dataTransfer.setData('text/uri-list', to); e.dataTransfer.setData('text/plain', to) }
  return html`<div class="pop cast up">
    <div class=${'game' + (cam < 0 ? ' left' : '') + (bg === 'green' ? ' green' : '')}>
      <div class=${'at ' + at}>${d && !s.look.off && html`<${Show} key=${at} d=${d} v=${room.view(id)} s=${s} size=${at} clear=${clear} />`}</div>
      ${(at !== 'full' || !!cam) && html`<svg class="me" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="32" r="21" /><path d="M8 100a42 40 0 0 1 84 0z" /></svg>`}</div>
    <${Opt} o=${{ label: '크기', v: at, seg: [['full', '전체'], ['mini', '구석'], d?.line && ['band', '한 줄']].filter(Boolean), on: setSize }} />
    ${at === 'full' && html`<${Opt} o=${{ label: '캠 자리', v: Math.sign(cam), seg: [[0, '없음'], [-1, '왼쪽'], [1, '오른쪽']], on: k => look({ cam: k * (Math.abs(cam) || 480) }) }} />
      ${!!cam && html`<${Opt} o=${{ label: '캠 폭', v: Math.abs(cam), range: { min: 320, max: 720, step: 20 }, on: w => look({ cam: Math.sign(cam) * w }) }} />`}`}
    ${!d?.clear && html`<${Opt} o=${{ label: '배경', v: bg, seg: [['', '있음'], ['clear', '없음'], ['green', '초록']], on: setBg }} />`}
    <${Opt} o=${{ label: '도구를 바꾸면', v: only, seg: [[false, '따라감'], [true, '그대로']], on: setOnly }} />
    <${Opt} o=${{ label: '잠깐 가리기 (B)', v: s.look.off, on: off => look({ off }) }} />
    ${!byHash() && feed.id && html`<div class="opt obs"><span>OBS ${box.join(' x ')}</span><i class=${feed.n ? 'on' : ''}>${feed.n ? '연결됨' : ''}</i>
      ${renew ? html`<button type="button" class="wide" onClick=${() => { setRenew(false); feedNew().then(() => up(x => x + 1)) }}>옛 주소 끊기</button>` : html`<${IcBtn} n="refresh" tip="새 주소로 바꾸기" on=${() => setRenew(true)} /><a class="wide" href=${obs} draggable="true" onDragStart=${drag} onClick=${copy}>${done ? '복사됨' : '주소 복사'}</a>`}</div>`}
    <div class="opt">${!byHash() && html`<button type="button" class="wide" onClick=${() => open(url, 'cue' + url.replace(/\W/g, ''), SIZE[at])}><${Icon} n="live" />창으로 열기</button>`}
      <button type="button" class="wide" onClick=${() => savePic(d.Stage, room.view(id), { name: byId[id].name, plate: clear ? 'clear' : 'solid', cam, ...(at === 'mini' ? { mini: true } : at === 'band' ? { line: d.line, room: s, w: 1920, h: 192 } : {}) })}><${Icon} n="image" />이미지로 저장</button></div>
  </div>`
}

const said = []
const saidSubs = new Set()
chat.on(m => { said.push(m); if (said.length > 80) said.shift(); for (const f of saidSubs) f() })
const PLATFORMS = ['치지직', 'SOOP', '유튜브', '씨미']
/** 치지직 한 줄. 서버에 앱이 없으면 준비 중 목록에 남음 */
function Chzzk() {
  const [, up] = useState(0)
  useEffect(() => { const f = () => up(x => x + 1); real.subs.add(f); return () => real.subs.delete(f) }, [])
  const { state, name } = chzzk ?? { state: 'off' }
  const off = state === 'off' || !state
  // 새 창은 누른 순간에만 열 수 있음. 막혔으면 이 창에서
  const login = () => { if (!open('/api/chzzk/login', 'chzzk', 'width=520,height=760')) location.href = '/api/chzzk/login?here' }
  return html`${!off && html`<div class="opt link"><span>치지직</span><i>${{ on: name, wait: '잇는 중', no: '채팅 읽기 권한 없음' }[state]}</i>${state === 'login' ? html`<button type="button" class="wide" onClick=${login}>연결</button>` : html`<button type="button" class="wide" onClick=${() => chzzk.out()}>끊기</button>`}</div>`}
    <div class="opt"><span>연결 준비 중</span><div class="soon">${PLATFORMS.slice(off ? 0 : 1).map(t => html`<span key=${t}>${t}</span>`)}</div></div>`
}
/** 채팅 연결과 지금 들어오는 채팅 */
function Chat({ s, close }) {
  const look = p => room.set({ look: { ...room.get().look, ...p } })
  const [, up] = useState(0)
  useEffect(() => { let id = 0; const f = () => { id ||= setTimeout(() => { id = 0; up(x => x + 1) }, 120) }; saidSubs.add(f); return () => { saidSubs.delete(f); clearTimeout(id) } }, [])
  return html`<aside class="side">
    <header>채팅<b></b><${IcBtn} n="close" tip="닫기" on=${close} /></header>
    <div class="feed"><div>${said.map(m => html`<p key=${m.at + m.id}><b>${m.name}</b>${m.text}</p>`)}</div></div>
    <footer class="plat"><${Chzzk} />
      <${Opt} o=${{ label: '연습 채팅', v: s.look.practice, on: practice => look({ practice }) }} />
      <${Opt} o=${{ label: '욕설, 링크, 번호 가리기', v: s.look.sift !== false, on: sift => look({ sift }) }} />
      ${s.look.sift !== false && html`<input class="bad" value=${s.look.bad ?? ''} placeholder="더 가릴 말, 쉼표로" aria-label="더 가릴 말" onInput=${e => look({ bad: e.target.value })} />`}</footer></aside>`
}

// 주황은 채팅을 받는 중이라는 표시라 띠 색에는 없음
const KEYS = ['', '#ffd21f', '#3ddc84', '#35c2ff', '#8b7bff', '#ff5c93']
function Look({ s }) {
  const set = p => room.set({ look: { ...room.get().look, ...p } })
  const L = s.look
  const [bad, setBad] = useState(false)
  return html`<div class="pop up">
    <${Opt} o=${{ label: '화면', v: L.theme, seg: [['dark', '어둡게'], ['light', '밝게']], on: theme => set({ theme }) }} />
    <${Opt} o=${{ label: '강조 색', el: html`<div class="dots">${KEYS.map(k => html`<button type="button" key=${k} style=${`--c:${k || 'linear-gradient(90deg, #131416 50%, #ebebed 50%)'}`} aria-label=${k || '흑백'} aria-pressed=${L.key === k} onClick=${() => set({ key: k })} />`)}</div>` }} />
    <${Opt} o=${{ label: '소리', v: L.sound, range: { min: 0, max: 1, step: .05 }, on: sound => { set({ sound }); setVolume(sound); sfx.pop() } }} />
    <div class="opt"><span>모든 설정</span><button type="button" onClick=${async () => download(await pack(room.get()), '큐시트.json')}>내려받기</button><button type="button" onClick=${async () => { const f = await pickFile('.json,application/json'); const x = f && (await restore(f)); setBad(!!f && !x); if (x) { for (const id in x.tools ?? {}) await load(id); room.load(x) } }}>불러오기</button></div>
    ${bad && html`<p class="note">큐시트에서 내려받은 파일이 아님</p>`}
  </div>`
}

const setPeople = people => room.within('people', () => room.set({ people }))
const People = ({ s, close }) => { useEffect(() => { if (innerWidth > 720) document.querySelector('.side[data-k=people] li input')?.focus() }, []); return html`<${Panel} k="people" title="명단" n=${s.people.length} close=${close} acts=${[{ icon: 'undo', tip: '되돌리기', off: !room.canUndo('people'), on: () => room.undo('people') }, { icon: 'trash', tip: '모두 지우기', off: !s.people.length, on: () => setPeople([]) }]}>
  <${Listing} split max=${5000} list=${s.people} on=${setPeople} hint="이름을 쓰거나 붙여넣기" /><//>` }

// 첫 화면 ---------------------------------------------------------------
const quiet = new Proxy({}, { get: () => () => {} })
/** 도구 하나를 가짜 방에서 저 혼자 돌려 보임. 진행 중인 방과 섞이지 않음 */
function Preview({ id, plate }) {
  const d = useDef(id)
  const [, up] = useState(0)
  const own = useMemo(() => {
    if (!d) return null
    const r = createRoom({ defs })
    r.set({ people: d.demoPeople?.() ?? DEMO.slice(0, 10).map((t, i) => ({ id: 'd' + i, t })) })
    r.setTool(id, d.demo())
    return r
  }, [d])
  useEffect(() => {
    if (!own) return
    const act = actsFor(id, d, own, { go() {}, sfx: quiet })
    const bus = createChat()
    const offs = [own.sub(() => up(x => x + 1)), d.chat && bus.on(m => own.setTool(id, x => d.chat(x, m, own.get(), own)))]
    const say = d.chat && practice(bus, { say: (rnd, uid) => (d.open?.(own.tool(id)) ? d.say?.(own.tool(id), rnd, uid) : null), rate: d.rate ?? 9, seed: 11 })
    const ts = [setInterval(() => d.tick && own.setTool(id, x => d.tick(x, Date.now(), own.get(), act)), 100), ...(d.demoPress ?? []).map(ms => setTimeout(() => { const m = [d.bar?.(own.tool(id), act, own.get())?.main].flat()[0]; if (m && !m.off) m.on() }, ms))]
    return () => { offs.forEach(f => f?.()); say?.(); ts.forEach(clearTimeout) }
  }, [own])
  return html`<div class="shot">${own && html`<${Stage} key=${id} plate=${plate} open=${own.taking(id)}><${d.Stage} v=${own.view(id)} /><//>`}</div>`
}
const DEMO = ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리', '고요한펭귄', '졸린너구리', '민트수달', '반숙호두', '우주만두', '바삭한식빵', '비오는여우', '작은해달', '느긋한오리', '하얀토끼', '숨은두더지']

function Home({ s, pop, setPop, side, setSide, children }) {
  const [q, setQ] = useState('')
  const [over, setOver] = useState(null)
  const [turn, setTurn] = useState(0)
  const box = useRef()
  const found = q.trim() ? find(TOOLS, q) : []
  const none = !!q.trim() && !found.length
  const hit = t => !q.trim() || found.includes(t)
  // 큰 줄 셋은 최근에 쓴 것. 찾는 동안에는 찾은 것
  const big = found.length ? found.slice(0, 3).map(t => t.id) : [...new Set([...(s.recent ?? []), 'wheel', 'vote', 'draw'])].filter(x => byId[x]).slice(0, 3)
  const lit = over ?? [found[0]?.id ?? big[turn % 3]]
  const cur = lit[0]
  useEffect(() => { if (over || q) return; const t = setTimeout(() => setTurn(x => x + 1), defs[cur]?.demoMs ?? 7000); return () => clearTimeout(t) }, [turn, over, q])
  useEffect(() => {
    const f = e => { if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; if (e.key.length === 1 && e.key !== ' ' || e.keyCode === 229) box.current?.focus() }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])
  // 오늘 순서 뒤에 붙임. 뒤 도구까지 미리 불러와 앞 도구의 결과가 갈 곳이 있게
  const open = ids => { room.set({ cues: [...s.cues.filter(x => !ids.includes(x)), ...ids] }); for (const x of ids) load(x).then(() => room.tool(x)); go(ids[0]) }
  const see = ids => ({ onPointerEnter: () => setOver(ids), onFocus: () => setOver(ids) })
  const leave = () => setOver(null)
  return html`<${Top} s=${s} pop=${pop} setPop=${setPop} side=${side} setSide=${setSide}><label class="find"><${Icon} n="search" /><input ref=${box} value=${q} placeholder="찾기" aria-label="도구 찾기" onInput=${e => { setQ(e.target.value); setOver(null) }} onKeyDown=${e => { if (e.isComposing) return; if (e.key === 'Enter' && found[0]) go(found[0].id); if (e.key === 'Escape') { setQ(''); e.target.blur() } }} /></label><//>
    <main class=${'home' + (q.trim() ? ' q' : '')}>
      <nav class="big3" onPointerLeave=${leave}>${none ? html`<p>${q.trim()} 없음</p>` : big.map(x => html`<a key=${x} ...${link(x)} ...${see([x])} class=${cur === x ? 'inv' : ''}>${byId[x].name}</a>`)}</nav>
      <a class="peek" ...${link(cur)} tabindex="-1" aria-hidden="true"><${Preview} key=${cur} id=${cur} /></a>
      <nav class="index" onPointerLeave=${leave}>${GROUPS.map(([g, label]) => html`<section key=${g}><h2>${label}</h2>${TOOLS.filter(t => t.group === g).map(t => html`<a key=${t.id} ...${link(t.id)} ...${see([t.id])} class=${(over && lit.includes(t.id) ? 'cur' : '') + (hit(t) ? '' : ' off')}>${t.name}</a>`)}
        ${g === 'dare' && html`<h2 class="more">묶음으로 열기</h2>${FLOWS.map(([name, ids]) => html`<a key=${name} href=${href(ids[0])} ...${see(ids)} class=${q ? 'off' : ''} onClick=${e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); open(ids) }}>${name}</a>`)}`}</section>`)}</nav>
    </main><div class="lay">${children}</div>`
}

// 나머지 도구도 한가할 때 받아 둠. 방송 중에 인터넷이 끊기거나 새 판이 배포돼도 이미 연 창은 옛 판 한 벌로 끝까지 돎
setTimeout(async () => { for (let i = 0; i < TOOLS.length; i += 4) await Promise.all(TOOLS.slice(i, i + 4).map(t => t.load().catch(() => {}))) }, 4000)
if (LIVE) document.getElementById('app').className = 'live'
else engine()
// 마우스로 누른 단추에 초점이 남으면 Space 가 주 버튼 대신 그 단추를 다시 누름. 판이 열려 초점을 옮기기 전에 뗌
addEventListener('click', e => { if (e.detail) e.target.closest?.('button, input[type=range]')?.blur() }, true)
render(html`<${LIVE ? Live : App} />`, document.getElementById('app'))
globalThis.cue = { room, chat, defs, load, go, savePic }
