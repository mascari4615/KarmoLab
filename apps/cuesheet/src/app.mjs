// 틀: 길 찾기, 위 줄, 무대, 조작 줄, 명단, 방송 화면
import { html, render, useState, useEffect, useRef, useMemo, Icon, IcBtn, Stage, Band, Opt, Panel, Listing, savePic } from './kit/ui.mjs'
import { stageCss } from './kit/stage-css.mjs'
import { createRoom, actsFor } from './lib/store.mjs'
import { createChat, practice } from './lib/chat.mjs'
import { sift, extra } from './lib/sift.mjs'
import { here, go, watch, link, href, query, byHash } from './lib/route.mjs'
import { beat } from './lib/beat.mjs'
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
const channel = may(() => new BroadcastChannel('cue'))
const room = createRoom({ defs, storage: LIVE ? null : may(() => localStorage), channel, role: LIVE ? 'view' : 'host' })
let more = [null, []]
const chat = createChat(t => { const { sift: on, bad } = room.get().look; if (more[0] !== bad) more = [bad, extra(bad)]; return on === false ? t : sift(t, more[1]) })

const useRoom = () => {
  const [, up] = useState(0)
  useEffect(() => { let id = 0; const off = room.sub(() => { id ||= requestAnimationFrame(() => { id = 0; up(x => x + 1) }) }); return () => { off(); cancelAnimationFrame(id) } }, [])
  return room.get()
}
const useHere = () => { const [p, set] = useState(here()); useEffect(() => watch(() => set(here())), []); return p }
const useDef = id => { const [d, set] = useState(defs[id]); useEffect(() => { let on = true; set(defs[id]); load(id).then(x => on && set(x)); return () => { on = false } }, [id]); return d?.id === id ? d : defs[id] }

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const lum = c => c.map(x => x / 255).map(x => (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)).reduce((a, x, i) => a + x * [.2126, .7152, .0722][i], 0)
function paint(look) {
  root.dataset.theme = look.theme
  const c = look.key && rgb(look.key)
  for (const [k, v] of [['--ink', c ? look.key : ''], ['--ink-on', c ? (lum(c) > .19 ? '#131416' : '#fff') : '']]) v ? root.style.setProperty(k, v) : root.style.removeProperty(k)
  setVolume(look.sound)
}

// 방송 화면 -------------------------------------------------------------
/** 도구 하나를 정한 크기로. size: full 전체, mini 구석, band 한 줄 */
const Show = ({ d, v, s, size, clear, ...rest }) => (size === 'band' && !d.line ? null : html`<${Stage} live mini=${size === 'mini'} band=${size === 'band'} cam=${s.look.cam} open=${room.taking(d.id)} trial=${s.look.practice && !!d.chat && (d.sig !== false || !!d.open?.(room.tool(d.id)))} plate=${clear ? 'clear' : 'solid'} ...${rest}>${size === 'band' ? html`<${Band} line=${d.line} v=${v} room=${s} />` : html`<${d.Stage} v=${v} />`}<//>`)
// 물음표 뒤로 정함. mini 구석, band 한 줄, clear 배경 없음, on=timer 그 도구만. 없으면 지금 하는 도구를 따라감
function Live() {
  const s = useRoom()
  const q = useMemo(query, [])
  const id = q.get('on') || s.on
  const d = useDef(id)
  const clear = q.has('clear') || !!d?.clear
  paint(s.look)
  useEffect(() => { if (clear) root.style.background = document.body.style.background = 'transparent' }, [clear])
  const v = s.tools[id]
  return html`<div class="hold">${d && v && !s.look.off && html`<${Show} key=${id} d=${d} v=${v} s=${s} size=${q.has('band') ? 'band' : q.has('mini') ? 'mini' : 'full'} clear=${clear} />`}</div>`
}

// 진행 화면 -------------------------------------------------------------
const actsOf = {}
const of = id => (defs[id] && room.get().tools[id] ? acts(id) : null)
const owe = rows => load('owe').then(d => d && acts('owe').add(rows))
const acts = id => (actsOf[id] ??= actsFor(id, defs[id], room, { go, sfx, of, owe }))
/** 시작한 도구는 모두 같이 돌아감. 투표를 받으면서 룰렛을 열어도 투표는 계속 */
const each = f => { for (const id in room.get().tools) if (defs[id]) f(id, defs[id]) }
function engine() {
  const tick = () => each((id, d) => d.tick && room.setTool(id, x => d.tick(x, Date.now(), room.get(), acts(id))))
  for (const id in room.get().tools) load(id)
  chat.on(m => { each((id, d) => d.chat && room.feed(id, m)); tick() })
  beat(tick)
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
  const [idle, setIdle] = useState(false)
  paint(s.look)
  const ts = d && room.tool(id)
  const act = d && acts(id)
  const bar = d?.bar?.(ts, act, s) ?? {}

  // 준비물이 있는 도구는 넓은 화면에서 옆 판을 연 채로
  useEffect(() => { setPop(null); setSide(d?.Side && d.side?.auto !== false && innerWidth > 900 ? 'tool' : null); document.title = byId[id] ? byId[id].name + ' | 큐시트' : '큐시트' }, [id, d])
  useEffect(() => { if (d) room.set({ on: id, cues: s.cues.includes(id) ? s.cues : [...s.cues, id], recent: [id, ...(s.recent ?? []).filter(x => x !== id)].slice(0, 3) }) }, [id, d])
  const on = opened().join()
  useEffect(() => (on && s.look.practice ? practice(chat, { say: (rnd, uid) => { const ids = opened(); const k = ids.includes(here()) && rnd() < .8 ? here() : ids[Math.floor(rnd() * ids.length)]; return k ? defs[k].say?.(room.tool(k), rnd, uid) : null }, rate: Math.max(...on.split(',').map(k => defs[k].rate ?? 9)), seed: Date.now() % 1e6 }) : undefined), [on, s.look.practice])
  // 단축키
  const main = useRef()
  main.current = [bar.main].flat()[0]
  useEffect(() => {
    const f = e => {
      const typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName)
      const tool = () => defs[here()]?.key?.(e, acts(here()), room.tool(here())) === true
      if (e.key === 'Escape') { if (!typing && tool()) return; setPop(null); setSide(null); setAir(false); return }
      if (typing || e.isComposing) return
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); room.undo(here()); return }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      // 도구가 쓴 글쇠면 공통 단축키는 쉼
      if (tool()) return
      if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (main.current && !main.current.off) main.current.on() }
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
  if (!byId[id]) return html`<${Home} s=${s} />`
  return html`
    <${Top} s=${s} id=${id} pop=${pop} setPop=${setPop} side=${side} setSide=${setSide} />
    <main class="hold" onPointerDown=${() => pop && setPop(null)}>
      ${d && html`<${Stage} edit cam=${s.look.cam} open=${room.taking(id)} key=${id}><${d.Stage} v=${room.view(id)} act=${act} s=${ts} room=${s} /><//>`}
      ${side === 'tool' && d?.Side && html`<${d.Side} v=${room.view(id)} s=${ts} act=${act} room=${s} close=${() => setSide(null)} />`}
      ${side === 'people' && html`<${People} s=${s} close=${() => setSide(null)} />`}
      ${pop === 'opts' && html`<div class="pop" style="left:50%;margin-left:-170px;bottom:4px" onPointerDown=${e => e.stopPropagation()}>${bar.opts.filter(Boolean).map((o, i) => html`<${Opt} key=${i} o=${o} />`)}</div>`}
      ${pop === 'kept' && html`<${Kept} s=${s} id=${id} ts=${ts} done=${() => setPop(null)} />`}
      ${side === 'chat' && html`<${Chat} s=${s} close=${() => setSide(null)} />`}
      ${pop === 'look' && html`<${Look} s=${s} />`}
      ${pop === 'cast' && html`<${Cast} s=${s} id=${id} d=${d} />`}
    </main>
    <footer class="bar">
      <div>${d?.Side && html`<${IcBtn} n=${d.side?.icon ?? 'list'} tip=${d.side?.tip ?? '목록'} on=${() => setSide(side === 'tool' ? null : 'tool')} open=${side === 'tool'} />`}${d?.save && html`<${IcBtn} n="folder" tip="보관함" on=${() => setPop(pop === 'kept' ? null : 'kept')} open=${pop === 'kept'} />`}${bar.left?.filter(Boolean).map(b => html`<${IcBtn} key=${b.tip} n=${b.icon} tip=${b.tip} on=${b.on} word=${b.word} hot=${b.hot} off=${b.off} />`)}
        <${IcBtn} n="undo" tip="되돌리기" on=${() => room.undo(id)} off=${!room.canUndo(id)} /></div>
      <div class="gos">${[bar.main].flat().filter(Boolean).map((m, i) => html`<button type="button" class="go" key=${i} onClick=${m.on} disabled=${m.off}>${m.label}</button>`)}</div>
      <div>${bar.opts && html`<${IcBtn} n="opts" tip="설정" on=${() => setPop(pop === 'opts' ? null : 'opts')} open=${pop === 'opts'} />`}
        ${bar.right?.filter(Boolean).map(b => html`<${IcBtn} key=${b.tip} n=${b.icon} tip=${b.tip} on=${b.on} word=${b.word} hot=${b.hot} off=${b.off} />`)}</div>
    </footer>`
}

const Mark = () => html`<a class="mark" ...${link('')}>큐시트</a>`
/** 연 도구가 차례대로. 그대로 오늘 방송 순서 */
function Cues({ s, id }) {
  const list = (s.cues.length || !id ? s.cues : [id]).filter(c => byId[c])
  const drop = c => { const left = s.cues.filter(x => x !== c); if (c === id) go(left[Math.max(0, s.cues.indexOf(c) - 1)] ?? ''); room.set({ cues: left }) }
  const box = useRef()
  useEffect(() => { box.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [id])
  return html`<nav class="cues" ref=${box}>${list.map(c => html`<span key=${c}><a ...${link(c)} aria-current=${c === id ? 'page' : undefined}>${byId[c].name}</a><button type="button" aria-label=${byId[c].name + ' 빼기'} onClick=${() => drop(c)}><${Icon} n="close" /></button></span>`)}</nav>`
}
function Top({ s, id, pop, setPop, side, setSide }) {
  const flip = (v, set, k) => () => set(v === k ? null : k)
  return html`<header class="top"><${Mark} /><${Cues} s=${s} id=${id} />
    <${IcBtn} n="people" tip="명단" on=${flip(side, setSide, 'people')} open=${side === 'people'}>${s.people.length || ''}<//>
    <${IcBtn} n="chat" tip="채팅" on=${flip(side, setSide, 'chat')} open=${side === 'chat'} />
    <${IcBtn} n="look" tip="모양" on=${flip(pop, setPop, 'look')} open=${pop === 'look'} />
    <${IcBtn} n=${s.look.off ? 'hide' : 'live'} hot=${s.look.off || undefined} tip=${s.look.off ? '방송 화면 가림' : '방송 화면'} on=${flip(pop, setPop, 'cast')} open=${pop === 'cast'} />
    <${IcBtn} n="full" tip="화면만 보기 (F)" data-key="full" on=${() => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }))} />
  </header>`
}

/** 이름 붙여 둔 것. 매번 쓰는 룰렛, 투표를 다시 꺼냄 */
function Kept({ s, id, ts, done }) {
  const list = s.kept[id] ?? []
  const [name, setName] = useState(ts.title?.trim() || byId[id].name + ' ' + (list.length + 1))
  const put = () => name.trim() && room.keep(id, name.trim())
  return html`<div class="pop kept" style="left:50%;margin-left:-170px;bottom:4px" onPointerDown=${e => e.stopPropagation()}>
    <div class="opt"><input value=${name} maxlength="40" aria-label="이름" onInput=${e => setName(e.target.value)} onKeyDown=${e => e.key === 'Enter' && !e.isComposing && put()} /><button type="button" onClick=${put}>저장</button></div>
    <ul>${list.map(x => html`<li key=${x.name}><button type="button" class="txtb" onClick=${() => { room.take(id, x.name); done() }}>${x.name}</button><${IcBtn} n="close" on=${() => room.unkeep(id, x.name)} aria-label=${x.name + ' 빼기'} /></li>`)}</ul></div>`
}

const SIZE = { full: 'width=1280,height=720', mini: 'width=960,height=540', band: 'width=960,height=96' }
/** 방송에 띄울 화면 고르기. 위에 있는 그림이 그대로 나감 */
function Cast({ s, id, d }) {
  const [size, setSize] = useState('mini')
  const [bare, setClear] = useState(false)
  const clear = bare || !!d?.clear
  const [only, setOnly] = useState(false)
  const at = size === 'band' && !d?.line ? 'mini' : size
  const url = href('live') + '?' + [at !== 'full' && at, clear && 'clear', only && 'on=' + id].filter(Boolean).join('&')
  const look = p => room.set({ look: { ...room.get().look, ...p } })
  const cam = s.look.cam
  return html`<div class="pop cast" style="right:20px;top:4px" onPointerDown=${e => e.stopPropagation()}>
    <div class=${'game' + (cam < 0 ? ' flip' : '')}>
      <div class=${'at ' + at}>${d && !s.look.off && html`<${Show} key=${at} d=${d} v=${room.view(id)} s=${s} size=${at} clear=${clear} />`}</div>
      <svg class="me" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="32" r="21" /><path d="M8 100a42 40 0 0 1 84 0z" /></svg></div>
    <${Opt} o=${{ label: '크기', v: at, seg: [['full', '전체'], ['mini', '구석'], d?.line && ['band', '한 줄']].filter(Boolean), on: setSize }} />
    ${at === 'full' && html`<${Opt} o=${{ label: '캠 자리', v: Math.sign(cam), seg: [[0, '없음'], [-1, '왼쪽'], [1, '오른쪽']], on: k => look({ cam: k * (Math.abs(cam) || 480) }) }} />
      ${!!cam && html`<${Opt} o=${{ label: '캠 폭', v: Math.abs(cam), range: { min: 320, max: 720, step: 20 }, on: w => look({ cam: Math.sign(cam) * w }) }} />`}`}
    ${!d?.clear && html`<${Opt} o=${{ label: '배경', v: clear, seg: [[false, '있음'], [true, '없음']], on: setClear }} />`}
    <${Opt} o=${{ label: '도구를 바꾸면', v: only, seg: [[false, '따라감'], [true, '그대로']], on: setOnly }} />
    <${Opt} o=${{ label: '잠깐 가리기 (B)', v: s.look.off, on: off => look({ off }) }} />
    ${!byHash() && html`<${Opt} o=${{ btn: '창으로 열기', icon: 'live', on: () => open(url, 'cue' + url.replace(/\W/g, ''), SIZE[at]) }} />`}
    <${Opt} o=${{ btn: '그림으로 저장', icon: 'image', on: () => savePic(d.Stage, room.view(id), { name: byId[id].name, plate: clear ? 'clear' : 'solid' }) }} />
  </div>`
}

const said = []
const saidSubs = new Set()
chat.on(m => { said.push(m); if (said.length > 80) said.shift(); for (const f of saidSubs) f() })
const PLATFORMS = ['치지직', 'SOOP', '유튜브', '씨미']
/** 채팅 연결과 지금 들어오는 채팅 */
function Chat({ s, close }) {
  const look = p => room.set({ look: { ...room.get().look, ...p } })
  const [, up] = useState(0)
  useEffect(() => { let id = 0; const f = () => { id ||= setTimeout(() => { id = 0; up(x => x + 1) }, 120) }; saidSubs.add(f); return () => { saidSubs.delete(f); clearTimeout(id) } }, [])
  return html`<aside class="side">
    <header>채팅<b></b><${IcBtn} n="close" tip="닫기" on=${close} /></header>
    <div class="feed"><div>${said.map(m => html`<p key=${m.at + m.id}><b>${m.name}</b>${m.text}</p>`)}</div></div>
    <footer class="plat">${PLATFORMS.map(t => html`<div class="opt" key=${t}><span>${t}</span><button type="button" disabled>연결</button></div>`)}
      <${Opt} o=${{ label: '연습 채팅', v: s.look.practice, on: practice => look({ practice }) }} />
      <${Opt} o=${{ label: '욕설, 링크, 번호 가리기', v: s.look.sift !== false, on: sift => look({ sift }) }} />
      ${s.look.sift !== false && html`<input class="bad" value=${s.look.bad ?? ''} placeholder="더 가릴 말, 쉼표로" aria-label="더 가릴 말" onInput=${e => look({ bad: e.target.value })} />`}</footer></aside>`
}

const KEYS = ['', '#f2561d', '#ffd21f', '#3ddc84', '#35c2ff', '#8b7bff', '#ff5c93']
function Look({ s }) {
  const set = p => room.set({ look: { ...room.get().look, ...p } })
  const L = s.look
  return html`<div class="pop" style="right:20px;top:4px" onPointerDown=${e => e.stopPropagation()}>
    <${Opt} o=${{ label: '판', v: L.theme, seg: [['dark', '어둡게'], ['light', '밝게']], on: theme => set({ theme }) }} />
    <${Opt} o=${{ label: '띠 색', el: html`<div class="dots">${KEYS.map(k => html`<button type="button" key=${k} style=${`--c:${k || 'linear-gradient(90deg, #131416 50%, #ebebed 50%)'}`} aria-label=${k || '흑백'} aria-pressed=${L.key === k} onClick=${() => set({ key: k })} />`)}</div>` }} />
    <${Opt} o=${{ label: '소리', v: L.sound, range: { min: 0, max: 1, step: .05 }, on: sound => { set({ sound }); setVolume(sound); sfx.pop() } }} />
    <div class="opt"><span>모든 설정</span><button type="button" onClick=${async () => download(await pack(room.get()), '큐시트.json')}>내려받기</button><button type="button" onClick=${async () => { const f = await pickFile('.json,application/json'); const x = f && (await restore(f)); if (x) { for (const id in x.tools ?? {}) await load(id); room.load(x) } }}>불러오기</button></div>
  </div>`
}

const People = ({ s, close }) => html`<${Panel} title="명단" n=${s.people.length} close=${close} acts=${[{ icon: 'trash', tip: '비우기', off: !s.people.length, on: () => room.set({ people: [] }) }]}>
  <${Listing} list=${s.people} on=${people => room.set({ people })} hint="이름을 쓰거나 붙여넣기" /><//>`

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

function Home({ s }) {
  const [q, setQ] = useState('')
  const [over, setOver] = useState(null)
  const [turn, setTurn] = useState(0)
  const [pop, setPop] = useState(null)
  const box = useRef()
  const key = t => t.replace(/\s/g, '').toLowerCase()
  const hit = t => !q || key(t.name + ' ' + (t.alias ?? '')).includes(key(q))
  const found = q ? TOOLS.filter(hit).sort((a, b) => key(b.name).includes(key(q)) - key(a.name).includes(key(q))) : []
  // 큰 줄 셋은 최근에 쓴 것. 찾는 동안에는 찾은 것
  const big = found.length ? found.slice(0, 3).map(t => t.id) : [...new Set([...(s.recent ?? []), 'wheel', 'vote', 'draw'])].filter(x => byId[x]).slice(0, 3)
  const lit = over ?? [found[0]?.id ?? big[turn % 3]]
  const cur = lit[0]
  useEffect(() => { if (over || q) return; const t = setTimeout(() => setTurn(x => x + 1), defs[cur]?.demoMs ?? 7000); return () => clearTimeout(t) }, [turn, over, q])
  useEffect(() => {
    const f = e => { if (e.ctrlKey || e.metaKey || e.altKey || e.target === box.current) return; if (e.key.length === 1 && e.key !== ' ' || e.keyCode === 229) box.current?.focus() }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])
  const open = ids => { room.set({ cues: ids }); go(ids[0]) }
  const see = ids => ({ onPointerEnter: () => setOver(ids), onFocus: () => setOver(ids) })
  const leave = () => setOver(null)
  return html`<header class="top"><${Mark} /><${Cues} s=${s} />
      <label class="find"><${Icon} n="search" /><input ref=${box} value=${q} placeholder="찾기" aria-label="도구 찾기" onInput=${e => { setQ(e.target.value); setOver(null) }} onKeyDown=${e => { if (e.isComposing) return; if (e.key === 'Enter' && found[0]) go(found[0].id); if (e.key === 'Escape') { setQ(''); e.target.blur() } }} /></label>
      <${IcBtn} n="look" tip="모양" on=${() => setPop(pop ? null : 'look')} open=${!!pop} /></header>
    <main class="home" onPointerDown=${() => pop && setPop(null)}>
      <nav class="big3" onPointerLeave=${leave}>${big.map(x => html`<a key=${x} ...${link(x)} ...${see([x])} class=${cur === x ? 'inv' : ''}>${byId[x].name}</a>`)}</nav>
      <a class="peek" ...${link(cur)} tabindex="-1" aria-hidden="true"><${Preview} key=${cur} id=${cur} /></a>
      <nav class="index" onPointerLeave=${leave}>${GROUPS.map(([g, label]) => html`<section key=${g}><h2>${label}</h2>${TOOLS.filter(t => t.group === g).map(t => html`<a key=${t.id} ...${link(t.id)} ...${see([t.id])} class=${(over && lit.includes(t.id) ? 'cur' : '') + (hit(t) ? '' : ' off')}>${t.name}</a>`)}
        ${g === GROUPS[0][0] && html`<h2 class="more">한 번에</h2>${FLOWS.map(([name, ids]) => html`<a key=${name} href=${href(ids[0])} ...${see(ids)} class=${q ? 'off' : ''} onClick=${e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); open(ids) }}>${name}</a>`)}`}</section>`)}</nav>
      ${pop && html`<${Look} s=${s} />`}
    </main>`
}

if (LIVE) document.getElementById('app').className = 'live'
else engine()
// 마우스로 누른 단추에 초점이 남으면 Space 가 주 버튼 대신 그 단추를 다시 누름
addEventListener('click', e => { if (e.detail) e.target.closest?.('button')?.blur() })
render(html`<${LIVE ? Live : App} />`, document.getElementById('app'))
globalThis.cue = { room, chat, defs, load, go, savePic }
