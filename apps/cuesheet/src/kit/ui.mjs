// 도구가 가져다 쓰는 부품 한 벌
import { goods } from '../lib/sift.mjs'
import { html, render, h, Component, createContext, useState, useEffect, useLayoutEffect, useRef, useMemo, useContext, useCallback } from '../vendor/preact.mjs'
import ICONS from './icons.mjs'
import { px } from './stage-css.mjs'
import { width100, clearFit, FONT } from '../lib/fit.mjs'
import { clock } from '../lib/time.mjs'
import { picUrl, picNow } from '../lib/pics.mjs'
import { crop, fitCount } from '../lib/crop.mjs'
import { readNumber } from '../lib/closest.mjs'
import { shot, download } from '../lib/shot.mjs'

export { clock, html, render, h, Component, useState, useEffect, useLayoutEffect, useRef, useMemo, useContext, useCallback, px }

export const Icon = ({ n }) => html`<svg class="i" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICONS[n] }} />`

// 무대 ------------------------------------------------------------------
const Stg = createContext({ w: 1920, h: 1080, u: 1, live: true })
/** 무대 크기 (u 단위) 와 상태
 *  w, h 무대 전체 / pad 옆 여백 / bw, bh 제목과 바닥 줄을 뺀 몸 / ah <Frame area> 안에서 쓸 수 있는 높이 / tall 세로로 긴 화면 / mini 게임 구석에 얹는 작은 화면
 *  live 방송 화면 / edit 고칠 수 있는 진행 화면 / still 움직임 없이
 *  캠 자리를 비우면 (Stage 의 cam) w, bw 가 그만큼 줄고 도구는 남은 칸 안에서만 그림
 *  clear 배경 없음 / open 지금 채팅을 받는 중. 제목 줄 오른쪽에 주황 네모가 켜짐 / trial 연습 채팅이 섞인 방송 화면. 아래에 연습이라고 남음 */
export const useStage = () => useContext(Stg)

export function Stage({ children, live = false, edit = false, plate = 'solid', still = false, mini = false, band = false, cam = 0, open = false, trial = false }) {
  const ref = useRef()
  const [box, setBox] = useState(null)
  useLayoutEffect(() => {
    const el = ref.current
    const read = () => {
      const W = el.clientWidth || 1
      const H = el.clientHeight || 1
      const tall = !mini && !band && W / H < 1
      const u = band ? H / 96 : mini ? Math.min(W / 960, H / 540) : tall ? Math.min(W / 1080, H / 1500) : Math.min(W / 1920, H / 1080)
      setBox(b => (b && b.W === W && b.H === H ? b : { W, H, u, w: W / u, h: H / u, tall }))
    }
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [mini, band])
  const fonts = useFonts()
  // 캠과 채팅이 놓일 칸. 음수면 왼쪽
  const gap = mini || band || box?.tall ? 0 : Math.abs(cam)
  const ctx = useMemo(() => box && { ...box, w: box.w - gap, cam: gap > 0, pad: mini ? 44 : 96, bw: box.w - gap - (mini ? 88 : 192), bh: box.h - (mini ? 126 : box.tall ? 340 : 260), ah: box.h - (mini ? 166 : box.tall ? 424 : 344), live, edit, still, mini, open, fonts, clear: plate === 'clear' }, [box, live, edit, still, fonts, mini, gap, open, plate])
  return html`<div class=${'stage' + (mini ? ' mini' : band ? ' band' : box?.tall ? ' tall' : '')} ref=${ref} data-plate=${plate} style=${box && `--u:${box.u}px`}>${ctx && html`<${Stg.Provider} value=${ctx}><div class="in" style=${gap ? `${cam < 0 ? 'left' : 'right'}:${u(gap)}` : ''}>${children}</div><//>`}${trial && html`<i class="trial">연습</i>`}${gap > 0 && edit && html`<div class="cam" style=${`${cam < 0 ? 'left' : 'right'}:0;width:${u(gap)}`}><${Icon} n="user" /></div>`}</div>`
}

let fontsReady = false
const fontSubs = new Set()
if (typeof document !== 'undefined') document.fonts?.load(`600 40px ${FONT}`, '가a1').then(() => { fontsReady = true; clearFit(); fontSubs.forEach(f => f()) })
/** 글꼴이 온 뒤에 한 번 더 그리기. 글자 폭 계산용 */
function useFonts() {
  const [ok, set] = useState(fontsReady)
  useEffect(() => { const f = () => set(true); fontSubs.add(f); if (fontsReady) f(); return () => fontSubs.delete(f) }, [])
  return ok
}

/** 무대 한 장: 제목 줄, 몸, 바닥 줄. 자리는 모든 도구가 같음
 *  title 무엇을 하는지 / say 시청자가 칠 말 ("채팅에 번호"). 채팅을 받는 동안에만 오른쪽 위 주황 네모 옆에 나옴. 모든 도구, 모든 크기에서 이 자리 하나 / side 남은 시간이나 수
 *  area 를 주면 몸이 제목과 바닥 줄에서 알맞게 떨어진 S.bw x S.ah 칸이 됨. flip 이면 화면이 통째로 뒤집힘 (결과) */
export function Frame({ title, say, side, left, right, children, cls = '', area, flip }) {
  const { open } = useStage()
  const has = side != null && side !== false
  const head = useTitle()
  return html`<div class=${'fr ' + (flip ? 'inv flip ' : '') + cls}>
  <div class="fr-h"><div ref=${head}>${title}</div>${(open || has) && html`<div class="sd">${open && html`<i class="sig" />`}${open && say && html`<span class="say">${say}</span>`}${has && html`<span>${side}</span>`}</div>`}</div>
  <div class="fr-b">${area ? html`<div class="ar">${children}</div>` : children}</div>
  <div class="fr-f">${left && html`<div class="l">${left}</div>`}${right != null && right !== false && html`<div class="r">${right}</div>`}</div>
</div>`
}

/** 긴 제목은 오른쪽 글 (칠 말, 시간) 을 뺀 자리에 맞춰 줄임. 하한까지 줄여도 넘치면 말줄임 */
function useTitle() {
  const S = useStage()
  const ref = useRef()
  const was = useRef('')
  useLayoutEffect(() => {
    const el = ref.current
    const all = [el, ...el.querySelectorAll('.cut, .ed')]
    const k = [S.bw, el.clientWidth, S.fonts, ...all.map(x => (x.value ?? x.textContent) + x.style.maxWidth)].join('|')
    if (k === was.current) return
    was.current = k
    el.style.fontSize = ''
    const part = Math.min(...all.map(x => (x.clientWidth && x.scrollWidth > x.clientWidth + (x.value == null ? 0 : 1) ? x.clientWidth / x.scrollWidth : 1)))
    // 반올림으로 1px 모자라 말줄임이 되지 않게 조금 남김
    if (part < 1) el.style.fontSize = Math.max(S.mini ? 34 / 52 : 48 / 72, part * .98) + 'em'
  })
  return ref
}

/** 게임 위에 얹는 한 줄. line 은 도구가 view 에서 뽑아 주는 칸들 [{ t 이름, v 값, p 찬 만큼 (0~1), on 이면 칸이 뒤집힘 }] */
export function Band({ line, v, room }) {
  const S = useStage()
  useNow(true, 250)
  const wide = (t, fs, tight) => (t || t === 0 ? (width100(String(t), 600, tight) * fs) / 100 : 0)
  let cells = line(v, room).filter(Boolean).slice(0, 5).map(c => ({ ...c, a: wide(c.t, 44, -.03), b: wide(c.v, 58, -.04) }))
  // 칸 폭은 글 길이대로. 다 못 들어가면 글자를 함께 줄이고, 그래도 넘치면 이름부터 줄임
  const need = c => c.a + c.b + (c.a && c.b ? 24 : 0)
  // 반올림으로 1px 모자라 말줄임이 되지 않게 조금 남김. 8 은 칸 사이
  const free = l => (S.w - l.length * 64 - (l.length - 1) * 8) * .98
  const sum = l => l.reduce((n, c) => n + need(c), 0) || 1
  // 가장 작게 (이름 34) 해도 다 못 들어가면 뒤 칸부터 뺌. 뒤집힌 칸은 남김
  const least = .78
  while (cells.length > 1 && sum(cells) * least > free(cells)) { const i = cells.findLastIndex((c, i) => i > 0 && !c.on); cells = cells.filter((_, j) => j !== (i < 0 ? cells.length - 1 : i)) }
  const room0 = free(cells)
  const all = sum(cells)
  const k = Math.min(1, Math.max(least, room0 / all))
  const more = Math.max(0, room0 - all * k) / (cells.length || 1)
  // 찬 만큼의 띠는 오른쪽 값 앞에서 멈춤. 띠 끝이 숫자를 가르지 않게
  return html`<div class="bnd" style=${`--k:${k};grid-template-columns:${cells.map(c => `minmax(0,${Math.round(need(c) * k + more + 64)}fr)`).join(' ')}`}>${cells.map((c, i) => html`<${Fill} key=${i} p=${c.p == null ? +!!c.on : c.p * (c.a && c.b ? 1 - (c.b * k + 48) / (need(c) * k + more + 64) : 1)} on=${!!c.on} cls=${c.a && c.b ? '' : 'one'}>
    ${c.a > 0 && html`<span class="cut" style=${`font-size:${u(44 * k)};min-width:${u(Math.min(c.a, 110) * k)}`}>${c.t}</span>`}${c.b > 0 && html`<b style=${`font-size:${u(58 * k)}`}>${c.v}</b>`}<//>`)}
    ${S.open && html`<i class="sig" />`}</div>`
}

/** 찬 만큼 판이 뒤집히는 칸. p 0~1, on 이면 반전 아니면 옅은 칸, by 는 x 왼쪽부터 / y 아래부터. 글자도 경계에서 같이 뒤집힘
 *  sweep 이면 다 찰 때도 차오르는 움직임을 보임. 안의 것을 두 번 그리므로 ref 를 쓰는 것은 넣지 않음 */
export function Fill({ p = 1, on, by = 'x', cls = '', sweep, children }) {
  const S = useStage()
  const copy = useMemo(() => ({ ...S, edit: false }), [S])
  const full = on && p >= .999 && !sweep
  return html`<div class=${`fl ${by} ${cls}`} style=${`--p:${Math.max(0, Math.min(1, p || 0))}`}>${on ? null : html`<i class="f2" />`}<div class=${'f0' + (full ? ' inv' : '')}>${children}</div>${on && !full && html`<div class="f1 inv" aria-hidden="true" inert><${Stg.Provider} value=${copy}>${children}<//></div>`}</div>`
}

/** 나란한 큰 수. 화면을 칸으로 갈라 끝에서 끝까지. Frame 에 area 없이 넣음
 *  list: [{ id, t (이름 자리에 그릴 것), v 큰 수, p 찬 만큼, on, note (이름 옆 작은 글), click, alt (오른쪽 단추), label }] */
export function Blocks({ list, cols = list.length }) {
  const S = useStage()
  const rows = Math.ceil(list.length / cols)
  const gap = S.mini ? 6 : 8
  const cw = (S.w - gap * (cols - 1)) / cols
  const ch = (S.bh + (S.mini ? 18 : 84) - gap * (rows - 1)) / rows
  const pad = i => (i % cols ? Math.min(S.pad, cw * .1) : S.pad)
  const name = Math.max(S.mini ? 38 : 56, Math.min(S.mini ? 56 : 88, ch * .15))
  const top = Math.min(ch * .09, S.mini ? 24 : 56)
  const text = x => (typeof x.v === 'number' ? x.v.toLocaleString('ko-KR') : String(x.v))
  const fs = Math.min(...list.map((x, i) => fit(text(x).replace(/\d/g, '0'), cw - pad(i) - pad(1), (ch - top * 2 - name * 1.3) / .86)))
  return html`<div class="blks" style=${`grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${u(gap)};font-size:${u(name)}`}>${list.map((x, i) => html`<div key=${x.id} style=${`--l:${u(pad(i))};--t:${u(top)}`}><${Fill} by="y" p=${x.p ?? 0} on=${!!x.on}>
    <p>${x.t}${x.note && html`<small>${x.note}</small>`}</p>
    <button type="button" disabled=${!x.click} aria-label=${x.label} style=${`font-size:${u(fs)}`} onClick=${x.click} onContextMenu=${x.alt && (e => { e.preventDefault(); x.alt() })}><span key=${x.v} class=${S.still ? '' : 'pin'}>${text(x)}</span></button><//></div>`)}</div>`
}

/** 폭 (u) 에 맞춘 글자 크기 (u) */
export function fit(text, box, max, min = 0, weight = 600, tight = -.045) {
  return Math.max(min, Math.min(max, (box / (width100(text || ' ', weight, tight) || 1)) * 98)) || 1
}
/** 이름을 줄바꿈하며 늘어놓을 때 W x H (u) 에 다 들어가는 가장 큰 글자. Wall 부품과 짝 */
export function fitWall(names, W, H, max = 108, min = 48) {
  const w = names.map(t => width100(t, 600, -.03) / 100)
  // 아주 긴 이름 하나도 한 줄에 들어가게
  max = Math.min(max, (W * .98) / Math.max(1, ...w))
  for (let fs = max; fs > min; fs *= .94) {
    let x = 0
    let n = 1
    for (const k of w) { if (x && x + k * fs > W) { n++; x = 0 } x += (k + .85) * fs }
    if (n * 1.54 * fs - .42 * fs <= H) return fs
  }
  return min
}
/** 아직 채운 것이 없는데 방송에 띄운 화면. 제목만 구석에 남아 고장 난 것처럼 보이지 않게 크게. pre 는 그 위의 작은 글 */
export function Only({ t, pre }) {
  const S = useStage()
  return html`<${Frame}><div class="only">${pre && html`<p>${pre}</p>`}<${Text} value=${t} w=${S.bw} h=${S.bh * .8} max=${S.h * .4} tight=${-.05} lh=${1.08} /></div><//>`
}
/** 이름 벽. first 는 지금 막 들어온 이름. 넘치면 온 줄까지만 보이고 끝에 "외 12명". names 가 이미 잘린 목록이면 total 에 모두 몇 명 */
export function Wall({ names, first, w, h, max, total = names.length, unit = '명' }) {
  const lo = useStage().mini ? 34 : 48
  const fs = fitWall(names, w, h, max, lo)
  const n = fs > lo && total <= names.length ? total : fitCount(names.map(t => width100(t, 600, -.03) / 100), w, h, fs, total)
  const list = n < total ? [...names.slice(0, n), `외 ${(total - n).toLocaleString('ko-KR')}${unit}`] : names
  return html`<div class="wall" style=${`height:${u(h + fs * .28)};font-size:${u(fs)}`}>${list.map((t, i) => html`<span key=${t + (names.length - i)} class=${i === 0 && first ? 'k' : ''}>${t}</span>`)}</div>`
}
/** 여러 줄 글이 W x H (u) 에 들어가는 가장 큰 글자. 띄어쓰기에서만 줄을 바꿈 */
export function fitPara(text, W, H, { max = 200, min = 48, weight = 600, tight = -.04, lh = 1.2 } = {}) {
  const gap = (width100('가 가', weight, tight) - width100('가가', weight, tight)) / 100
  const paras = String(text || ' ').split('\n').map(p => p.trim().split(/\s+/).map(w => width100(w, weight, tight) / 100))
  // 짧은 한 낱말은 가르지 않고 글자를 줄임
  const whole = paras.length * paras[0].length > 1 || [...String(text)].length <= 12
  const ok = fs => {
    let n = 0
    for (const p of paras) {
      let x = 0
      n++
      for (const k of p) {
        const w = (k * fs) / .98
        if (x && x + gap * fs + w > W) { n++; x = 0 }
        if (w > W) { if (whole && fs > min * 1.2) return false; n += Math.floor(w / W); x = w % W } else x += (x ? gap * fs : 0) + w
      }
    }
    return n * lh * fs <= H
  }
  let [a, b] = [min, max]
  if (ok(b)) return b
  while (b - a > .5) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m }
  return a
}
export const u = n => `calc(${Math.round(n * 100) / 100} * var(--u))`

/** 결과 한 마디를 폭에 꽉 차게 */
export function Big({ children, box, max = 460, cls = '', tight = -.045, anim = true }) {
  const s = useStage()
  const t = String(children)
  return html`<span key=${t} class=${`big ${anim && !s.still ? 'pin' : ''} ${cls}`} style=${`font-size:${u(fit(t, box ?? s.bw, max, 40, 600, tight))}`}>${t}</span>`
}

/** 보관한 그림. 없으면 빈 칸 */
export function Pic({ id, cls = '', style, alt = '' }) {
  const [src, set] = useState(() => picNow(id))
  useEffect(() => { let on = true; const now = picNow(id); if (now) { set(now); return } picUrl(id).then(x => on && set(x)); return () => { on = false } }, [id])
  return src ? html`<img class=${'pic ' + cls} style=${style} src=${src} alt=${alt} draggable=${false} />` : null
}

/** 도구의 무대를 정해진 크기의 PNG 로. Stg 는 도구의 Stage, v 는 view 가 준 것. copy 면 저장 대신 복사 */
export async function savePic(Stg, v, { w = 1920, h = 1080, name = '큐시트', copy = false, plate, mini, cam = 0, line, room } = {}) {
  const box = document.body.appendChild(document.createElement('div'))
  box.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;opacity:0;pointer-events:none;z-index:-1`
  render(html`<${Stage} live still plate=${plate} mini=${mini} band=${!!line} cam=${cam}>${line ? html`<${Band} line=${line} v=${v} room=${room} />` : html`<${Stg} v=${v} />`}<//>`, box)
  await new Promise(ok => setTimeout(ok, 250))   // 크기 재기, 보관한 그림 꺼내기
  await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => {})))
  const blob = await shot(box.firstElementChild)
  render(null, box)
  box.remove()
  if (copy) await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
  else download(blob, name + '.png')
  return blob
}

// 자주 쓰는 배치 ---------------------------------------------------------
/** 칠 말을 화면 가득. 아직 아무도 안 왔을 때의 화면. Frame 에 area 없이 넣음. def 는 비워 두면 그대로 나가는 말 */
export function Call({ v, act, k = 'word', pre = '채팅에', def, hint = def ?? '!참가', max = 12 }) {
  const S = useStage()
  return html`<div class="call"><p>${pre}</p><${Field} v=${v} act=${act} k=${k} cls="k" def=${def} hint=${hint} max=${max} style=${`font-size:${u(fit(v[k] || hint, S.bw, S.bh * .62))};letter-spacing:-.045em;line-height:1.1`} /></div>`
}

/** 결과. 띠가 들어와 화면 전체가 뒤집힘. sub 는 근거 한 줄, band 는 가운데 띠가 이미 보이던 도구 */
export function Win({ t, sub, title, side, left, right, band, cls = '' }) {
  const S = useStage()
  return html`<${Frame} flip cls=${(band ? 'grow ' : '') + cls} title=${title} side=${side} left=${left} right=${right}><div class="winr"><${Big} max=${S.h * (sub ? .38 : .45)}>${t}<//>${sub && html`<p>${sub}</p>`}</div><//>`
}

/** 화면을 채우는 시각이나 수. 자릿수가 같으면 크기가 흔들리지 않음
 *  foot 화면 바닥을 따라 차는 띠. secs 와 on 을 주면 진행 화면에서 그 자리에서 시간을 고침 */
export function Huge({ t, cls = '', foot, secs, on, tall = .82 }) {
  const S = useStage()
  const fs = fit(t.replace(/\d/g, '0'), S.bw, S.bh * tall, 0, 600, -.045)
  // 흐르는 시각만 폭이 같은 숫자. 그 1 은 왼쪽이 비어 제목보다 안으로 들어가 보이므로 당김
  const look = !/\d:\d/.test(t) ? ' own' : t[0] === '1' ? ' one' : ''
  return html`<div class="huge"><div class=${cls + look} style=${`font-size:${u(fs)}`}>${on && S.edit ? html`<${TimeEdit} secs=${secs} on=${on} none="0:00" style=${`field-sizing:fixed;width:${u(((width100(t.replace(/\d/g, '0'), 600, -.045) + 14) * fs) / 100)}`} />` : t}</div>${foot}</div>`
}
/** 여러 토막으로 나눈 선. n 토막 가운데 at 개가 참. p 는 다음 토막이 찬 만큼 */
export const Segs = ({ n, at, p = 0, on = true }) => html`<div class="segs">${Array.from({ length: n }, (_, i) => html`<i key=${i} class=${'ln' + (on && i <= at ? ' on' : '') + (i === at ? ' now' : '')} style=${`--p:${i < at ? 1 : i === at ? p : 0}`} />`)}</div>`

/** 늘어선 막대. 오른쪽이 새것. list: [{ id, p (0~1), on }], most 한 줄에 놓을 수 */
export const Bars = ({ list, most = 40, h }) => html`<div class="bars" style=${`height:${u(h)};--n:${most}`}>${list.slice(-most).map((x, i) => html`<i key=${x.id ?? i} class=${x.on ? 'on' : ''} style=${`height:${Math.max(2, Math.min(1, x.p) * 100)}%`} />`)}</div>`

/** 큰 수와 그 아래 지나온 막대. side 는 오른쪽 아래에 붙는 작은 수들 [[값, 이름, 흐리게]] */
export function Tall({ t, unit = '', list, most, side = [], room = 1 }) {
  const S = useStage()
  const n = most ?? (S.mini ? 24 : S.tall ? 30 : 50)
  const barH = S.bh * (S.mini ? .22 : S.tall ? .2 : .27)
  const fs = Math.min(fit(String(t).replace(/\d/g, '0') + unit, S.tall || S.mini ? S.bw : S.bw * .68, 1000, 0, 600, -.045) * (unit ? 1.18 : 1), (S.bh - barH) * (S.tall ? .5 : .84 * room))
  return html`<div class="tl" style=${`grid-template-rows:minmax(0,1fr) ${u(barH)}`}>
    <div class="hd"><div class="n" style=${`font-size:${u(fs)}`}>${t}${unit && html`<i>${unit}</i>`}</div>
      ${side.some(Boolean) && html`<div class="t">${side.filter(Boolean).map(([v, k, dim]) => html`<p key=${k} class=${dim ? 'd2' : ''}><span class="cut">${v}</span>${k && html`<i>${k}</i>`}</p>`)}</div>`}</div>
    <${Bars} list=${list} most=${n} h=${barH} /></div>`
}

/** 남은 시간 */
export function Remain({ at, on = true }) {
  return html`<span>${clock(Math.max(0, at - useNow(on, 100)))}</span>`
}

/** 두 칸. 왼쪽이 주인공. flip 이면 왼쪽 칸이 화면 끝까지 뒤집힘 (지금 차례, 지금 하는 것). 세로로 긴 화면에서는 위아래. a, b 는 칸 크기 (w, h) 를 받아 그리는 함수, b 가 없으면 a 가 다 씀 */
export function Split({ a, b, at = .56, h, flip }) {
  const S = useStage()
  const H = h ?? S.ah
  if (!b) return flip ? html`<div class="spl"><div class="slab all"><i class="inv" /><div class="inv">${a(S.bw, H)}</div></div></div>` : a(S.bw, H)
  const gap = S.mini ? 50 : S.tall ? 70 : flip ? 88 : 120
  const one = ((S.tall ? H : S.bw) - gap) * at
  const two = (S.tall ? H : S.bw) - gap - one
  return html`<div class="spl" style=${S.tall ? `grid-template-rows:${u(one)} ${u(two)};row-gap:${u(gap)}` : `grid-template-columns:${u(one)} ${u(two)};column-gap:${u(gap)}`}>
    <div class=${flip ? 'slab' : ''}>${flip && html`<i class="inv" />`}<div class=${flip ? 'inv' : ''}>${S.tall ? a(S.bw, one) : a(one - (flip ? S.pad * (S.mini ? .6 : 1) : 0), H)}</div></div><div>${S.tall ? b(S.bw, two) : b(two, H)}</div></div>`
}

/** 줄 목록. 줄 높이와 글자는 칸 (w x h, u) 에 맞춰 저절로 커짐. 넘치면 진행 화면에서는 굴려 보고, 방송 화면에서는 온 줄까지만 보이고 끝에 "외 3개"
 *  at 지금 줄의 차례 (그 줄이 늘 보이게), most 방송 화면에서 많아도 이만큼, total 은 rows 가 이미 잘린 목록일 때 모두 몇 개, unit 남은 수의 단위
 *  rows: [{ id, n, t, r, sub, on, dim, click, bind, end, p }]
 *  short 면 가장 긴 띠도 오른쪽 값 앞에서 멈춤 (득표처럼 길이를 견주는 목록). 진행률처럼 다 차는 띠에는 주지 않음
 *  n 앞 번호 / t 글 / r 오른쪽 값 / sub 글 뒤 작은 글 / on 이면 줄이 뒤집힘 / dim 흐리게 / bind 고치기 (useList) / end 줄 끝에 마우스를 올리면 나올 것 / p (0~1) 를 주면 띠가 그만큼 참 */
export function Rows({ rows, w, h, nw, cols = 1, gap = 96, max = 104, min, hint = '', add, edit = {}, cls = '', short, at: cur = 0, most, total, unit }) {
  const S = useStage()
  const ref = useRef()
  const lo = min ?? (S.mini ? 34 : 48)
  const now = rows[cur]?.id
  if (!S.edit) rows = crop(rows, h, lo, { at: cur, most, total, unit, cols })
  useFlip(ref, rows.map(r => r.id).join())
  useEffect(() => { if (S.edit && cur > 0) bring(ref.current, ref.current?.children[cur]) }, [now])
  const all = rows.length + (add ? 1 : 0)
  const n = Math.max(1, Math.ceil(all / cols))
  const long = n * lo * 1.35 > h + 2
  // 넘칠 때는 온 줄만 보이게 줄 높이를 나눔
  const vis = long ? Math.max(1, Math.floor((h + 2) / (lo / .56))) : n
  const rowH = long ? h / vis : Math.min(max / .58, h / n)
  const cw = (w - (cols - 1) * gap) / cols
  const nk = rows.some(r => r.n != null) ? nw ?? [1.05, 1.05, 1.6, 2.2][Math.min(3, Math.max(...rows.map(r => String(r.n ?? '').length)))] : 0
  const aside = (r, fs) => (r.r == null ? 0 : typeof r.r === 'object' ? fs * 2.4 : (width100(String(r.r), 600, -.03) * fs) / 100 + fs * .5)
  const room = (r, fs, small) => cw - nk * fs - aside(r, fs) - (r.sub ? (width100(r.sub, 600, -.02) * small) / 100 + fs * .4 : 0) - (r.bind ? fs * .2 : 0)
  // 한 목록의 글자는 모두 같은 크기. 긴 줄이 있으면 다 같이 .68 까지 줄이고, 그래도 긴 줄만 따로 더 줄임
  const top = Math.max(lo, Math.min(max, rowH * .56))
  const same = Math.min(1, ...rows.map(r => { const s = Math.max(lo, top * .5); return room(r, top, s) / ((width100(r.t || ' ', 600, -.03) * top) / 98) }))
  const fs = Math.max(lo, top * Math.max(.68, same))
  const small = Math.max(lo, fs * .5)
  // 화면 폭을 다 쓰는 목록은 띠가 화면 끝에서 끝까지
  const bleed = cols === 1 && w > S.bw - 2 ? S.pad : Math.min(28, gap * .35)
  const rule = rows.some(r => r.r != null) && !rows.some(r => r.p != null)
  // short: 가장 긴 띠도 오른쪽 값 앞에서 멈춤 (띠 끝이 숫자를 가르지 않게)
  const reach = short ? 1 - (Math.max(...rows.map(r => aside(r, fs))) + bleed) / (cw + bleed * 2) : 1
  // 위에서 아래로 채우고 옆 칸으로. 넘치는 목록은 보이는 만큼 먼저 채운 뒤 그 아래를 가로로 이어 감
  const at = i => (i < vis * cols ? [(i % vis) + 1, Math.floor(i / vis) + 1] : [vis + Math.floor((i - vis * cols) / cols) + 1, ((i - vis * cols) % cols) + 1]).join('/')
  const cell = r => {
    const style = `font-size:${u(fit(r.t, room(r, fs, small), fs, Math.min(lo, fs), 600, -.03))}`
    return html`${nk > 0 && html`<em style=${`width:${u(nk * fs)}`}>${r.n}</em>`}
        <span class="t">${r.bind ? html`<${Edit} ...${r.bind} hint=${r.hint ?? hint} cls="cut" ...${edit} style=${style} />` : html`<span class="cut" style=${style}>${r.t}</span>`}${r.sub && html`<small style=${`font-size:${u(small)}`}>${r.sub}</small>`}</span>
        ${r.r != null && html`<b>${r.r}</b>`}${r.end && html`<span class="end">${r.end}</span>`}`
  }
  return html`<ul ref=${ref} class=${'rws ' + cls + (long ? ' long' : '') + (rule ? ' rule' : '')} style=${`--bl:${u(bleed)};width:${u(w + bleed * 2)};margin-left:${u(-bleed)};height:${u(h)};font-size:${u(fs)};column-gap:${u(gap - bleed * 2)};grid-template-columns:repeat(${cols},minmax(0,1fr));grid-auto-rows:${u(rowH)}`}>
    ${rows.map((r, i) => html`<li key=${r.id} data-k=${r.id} style=${cols > 1 && `grid-area:${at(i)}`} class=${(r.on ? 'k' : r.dim ? 'd3' : '') + (r.click ? ' tap' : '') + (r.p == null ? '' : ' lvl')} onClick=${r.click}><${Fill} p=${(r.p ?? (r.on ? 1 : 0)) * (r.p == null ? 1 : reach)} on=${!!r.on}>${cell(r)}<//></li>`)}
    ${add && html`<li key="add" style=${cols > 1 && `grid-area:${at(rows.length)}`}><button type="button" class="plus" onClick=${add} aria-label="줄 더하기">+</button></li>`}</ul>`
}

/** 굴릴 수 있는 목록에서 지금 줄을 가운데쯤으로. 맨 위 줄이 잘리지 않게 줄 높이로 끊음. scrollIntoView 는 바깥 칸까지 굴려서 안 씀 */
function bring(list, li) {
  if (!list || !li) return
  const one = li.offsetHeight || 1
  const top = li.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop
  list.scrollTop = Math.round((top - (list.clientHeight - one) / 2) / one) * one
}

/** 둘 중 하나. 화면을 반으로 가름 (세로로 긴 화면은 위아래). 앞선 쪽 (on) 이 아래부터 차오르며 통째로 뒤집힘. 얼마나 앞섰는지는 아래 큰 수 r
 *  sides: [{ t, r, on, el (글 대신 그릴 것), hint, edit }] */
export function Versus({ sides, h, click }) {
  const S = useStage()
  const cw = S.tall ? S.w - S.pad * 2 : S.w / 2 - S.pad * 2
  const H = S.tall ? (h + 60) / 2 : h
  const foot = sides.some(x => x.r != null) ? H * (S.tall ? .26 : .2) : 0
  const box = H - foot - (S.mini ? 56 : 96)
  // 두 글은 같은 크기
  const max = Math.min(S.h * .22, ...sides.map(x => (x.el ? S.h : fitPara(x.t || x.hint, cw, box, { max: S.h * .22, min: S.mini ? 34 : 48 }))))
  return html`<div class="vs">${sides.map((x, i) => html`<div key=${i} class=${click ? 'tap' : ''} onClick=${click && (e => e.target.tagName !== 'TEXTAREA' && click(i))}><${Fill} by="y" p=${x.on ? 1 : 0} on sweep>
    <div class="w">${x.el ?? html`<${Text} value=${x.t} on=${x.edit} hint=${x.hint} w=${cw} h=${box} max=${max} />`}</div>
    ${foot > 0 && html`<b style=${`font-size:${u(foot)}`}>${x.r}</b>`}<//></div>`)}</div>`
}

/** 여러 줄 글을 칸에 꽉 차게. 진행 화면에서는 그 자리에서 고침 */
export function Text({ value = '', on, hint = '', w, h, max = 200, min, weight = 600, tight = -.04, lh = 1.2, cls = '', len = 300 }) {
  const { edit, mini } = useStage()
  const [t, input] = useOwn(value, on)
  const lo = min ?? (mini ? 34 : 48)
  const fs = fitPara(value || hint, w, h, { max, min: lo, weight, tight, lh })
  const style = `font-size:${u(fs)};line-height:${lh};letter-spacing:${tight}em;font-weight:${weight};width:${u(w)};max-height:${u(h + fs * .2)}`
  if (!edit || !on) return html`<p class=${'txt ' + cls} style=${style}>${value}</p>`
  return html`<textarea class=${'ed txt ' + cls} style=${style} value=${t} placeholder=${hint} aria-label=${hint} rows="1" maxlength=${len} spellcheck=${false} onInput=${input} onKeyDown=${e => { if (e.key === 'Escape') e.target.blur() }} />`
}

/** 방송에 보이면 안 되는 글 (정답). 진행 화면에서도 점으로만 보이고, 눈 단추를 누르는 동안만 보임. 방송 화면에는 view() 가 아예 보내지 않음 */
export function Secret({ value, on, hint = '정답', max = 30, style, cls = '' }) {
  const [see, set] = useState(false)
  return html`<span class=${'sec' + (see ? '' : ' hid')} style=${style}><${Edit} value=${value} on=${on} hint=${hint} max=${max} cls=${'cut ' + cls} /><button type="button" aria-label="누르는 동안 보기" onPointerDown=${() => set(true)} onPointerUp=${() => set(false)} onPointerLeave=${() => set(false)}><${Icon} n=${see ? 'show' : 'hide'} /></button></span>`
}

// 고치기 ----------------------------------------------------------------
/** 치는 중인 글자를 저장된 값이 따라올 때까지 들고 있음. 상태는 다음 그리기 때 알려지는데
 *  그 사이 시계가 다시 그리면 옛 값이 입력 칸을 덮어 글자가 사라짐 */
function useOwn(value, on) {
  const [own, set] = useState(null)
  useEffect(() => {
    if (!own) return
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => set(null)) })
    return () => cancelAnimationFrame(id)
  }, [own])
  return [own && own.from === value ? own.t : value, e => { const t = e.target.value; set({ t, from: value }); on(t) }]
}
/** 무대 위 글자. 진행 화면에서는 그 자리에서 고치고 방송 화면에서는 글자만
 *  hint 는 진행 화면에만 흐리게 보이는 예시. def 는 비워 두면 방송에도 그대로 나가는 기본 글 */
export function Edit({ value, on, def, hint = def ?? '', max = 60, onKey, onPaste, onBlur, cls = '', auto, label, style, lock }) {
  const { edit } = useStage()
  const ref = useRef()
  const [t, input] = useOwn(value, on)
  useEffect(() => { if (auto && edit) ref.current?.focus({ preventScroll: true }) }, [auto])
  if (!edit || !on || lock) return html`<span class=${cls} style=${style}>${value || def}</span>`
  return html`<input ref=${ref} class=${'ed ' + (def ? 'def ' : '') + cls} style=${style} value=${t} placeholder=${hint} maxlength=${max} aria-label=${label || hint} size=${Math.max(2, [...(t || hint)].length)} autocomplete="off" spellcheck=${false}
    onInput=${input} onPaste=${onPaste} onBlur=${onBlur} onKeyDown=${e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter' && !onKey) { const all = [...document.querySelectorAll('.stage input.ed')]; const to = all.slice(all.indexOf(e.target) + 1).find(x => !x.value); to ? to.focus() : e.target.blur() } if (e.key === 'Escape') e.target.blur(); onKey?.(e) }} />`
}

/** 상태의 칸 하나를 그대로 고치는 글자. <Field v act k="title" /> */
export const Field = ({ v, act, k, ...p }) => html`<${Edit} value=${v[k]} on=${act && (x => act.set({ [k]: x }))} ...${p} />`

/** 수 고치기. 1,234 나 3만 5천 을 모두 받고, 치는 동안은 그대로 둠 */
export function NumEdit({ n, on, top = 1e12, ...p }) {
  const [t, set] = useState(null)
  return html`<${Edit} value=${t ?? n.toLocaleString('ko-KR')} on=${on && set} onBlur=${() => { if (t?.trim()) on(readCount(t, top)); set(null) }} ...${p} />`
}
/** 사람이 친 수. 못 읽으면 숫자만 모음 */
export const readCount = (t, top = 1e12) => Math.max(0, Math.min(top, readNumber(String(t)) ?? (parseInt(String(t).replace(/\D/g, ''), 10) || 0)))

/** 시간 고치기. 1:30, 90, 3분 을 모두 받음. 0 이면 시간 없음 */
export function TimeEdit({ secs, on, none = '', cls, style, lock }) {
  const [t, set] = useState(null)
  const done = () => { if (t != null) { const v = readTime(t); if (v != null) on(v) } set(null) }
  return html`<${Edit} cls=${cls} style=${style} lock=${lock} label="시간" value=${t ?? (secs ? clock(secs * 1000) : none)} on=${on && set} onBlur=${done} max=${8} onKey=${e => { if (e.key === 'Enter') e.target.blur() }} />`
}
export function readTime(t) {
  t = t.trim()
  if (!t) return 0
  let m
  if ((m = /^(?:(\d+)\s*시간)?\s*(?:(\d+)\s*분)?\s*(?:(\d+)\s*초?)?$/.exec(t)) && /시간|분|초/.test(t)) return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)
  if ((m = /^(?:(\d+):)?(\d+):(\d+)$/.exec(t))) return (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3]
  return /^\d+$/.test(t) ? +t : null
}

let idn = 0
export const newId = () => (Date.now().toString(36) + (idn++).toString(36)).slice(-8)
export const item = (t = '', more) => ({ id: newId(), t, ...more })
export const items = (...ts) => ts.map(t => item(t))

/** 목록 고치기 규칙. Enter 는 아래 빈 줄로 가거나 새 줄, 빈 줄에서 Backspace 는 지우기, 여러 줄 붙여넣기는 여러 칸
 *  fixed 면 (표를 받는 중) 글자만 고치고 줄 수는 그대로 */
export function useList(list, set, { max = 60, make = item, fixed } = {}) {
  const [focus, aim] = useState({})
  const setFocus = id => aim(f => ({ id, n: (f.n ?? 0) + 1 }))
  const put = (i, patch) => set(list.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const addAt = (i, ts = ['']) => {
    const fresh = ts.slice(0, Math.max(0, max - list.length)).map(t => make(t))
    if (!fresh.length) return
    set([...list.slice(0, i), ...fresh, ...list.slice(i)])
    setFocus(fresh.at(-1).id)
  }
  const drop = i => { set(list.filter((_, j) => j !== i)); setFocus(list[i - 1]?.id ?? list[i + 1]?.id ?? null) }
  return {
    focus: focus.id, addAt, drop, put,
    add: () => addAt(list.length),
    bind: (x, i) => ({
      value: x.t,
      auto: focus.id === x.id && focus.n,
      on: t => {
        if (fixed || !/\n/.test(t)) return put(i, { t: t.replace(/\s*\n\s*/g, ' ') })
        const ts = t.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
        set([...list.slice(0, i), ...ts.slice(0, max - list.length + 1).map((s, k) => (k ? make(s) : { ...x, t: s })), ...list.slice(i + 1)])
      },
      onKey: e => {
        if (e.key === 'Enter') { e.preventDefault(); if (list[i + 1] && !list[i + 1].t) setFocus(list[i + 1].id); else if (fixed || !e.target.value) e.target.blur(); else addAt(i + 1) }
        else if (e.key === 'Backspace' && !fixed && !e.target.value && list.length > 1) { e.preventDefault(); drop(i) }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          const all = [...document.querySelectorAll('.stage .ed, .side li input')]
          all[all.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
        }
      },
      onPaste: e => !fixed && paste(e, ts => { set([...list.slice(0, i), ...(x.t ? [x] : []), ...ts.slice(0, max - list.length + 1).map(s => make(s)), ...list.slice(i + 1)]) }),
    }),
  }
}
/** 여러 줄이나 쉼표로 나눈 글을 붙이면 목록으로 */
export function paste(e, use) {
  const t = e.clipboardData?.getData('text') || ''
  const ts = lines(t)
  if (ts.length < 2) return
  e.preventDefault()
  use(ts)
}
export const lines = t => (/\n/.test(t.trim()) ? t.split(/\r?\n/) : t.split(/[,\t]/)).map(s => s.trim()).filter(Boolean)

// 움직임 ----------------------------------------------------------------
export function useNow(on = true, ms = 100) {
  const [, tick] = useState(0)
  useEffect(() => { if (!on) return; const t = setInterval(() => tick(x => x + 1), ms); return () => clearInterval(t) }, [on, ms])
  return Date.now()
}
/** 매 화면마다 부르기. f 가 false 를 돌려주면 멈춤 */
export function useFrame(on, f, deps = []) {
  useLayoutEffect(() => {
    if (!on) return
    let id
    const go = () => { if (f() !== false) id = requestAnimationFrame(go) }
    go()
    return () => cancelAnimationFrame(id)
  }, [on, ...deps])
}
/** 숫자가 부드럽게 따라감 */
export function Num({ v, ms = 450, f = n => Math.round(n).toLocaleString('ko-KR') }) {
  const { still } = useStage()
  const ref = useRef()
  const at = useRef(v)
  useLayoutEffect(() => {
    const el = ref.current
    const from = at.current
    if (still || from === v || !Number.isFinite(from)) { at.current = v; el.textContent = f(v); return }
    const t0 = performance.now()
    let id
    const go = t => {
      const k = Math.min(1, (t - t0) / ms)
      at.current = from + (v - from) * (1 - (1 - k) ** 3)
      el.textContent = f(at.current)
      if (k < 1) id = requestAnimationFrame(go)
      else at.current = v
    }
    id = requestAnimationFrame(go)
    return () => cancelAnimationFrame(id)
  }, [v, still])
  return html`<span ref=${ref} />`
}
/** 자리가 바뀐 줄이 미끄러져 감. 줄에는 data-k */
export function useFlip(ref, key) {
  const { still } = useStage()
  const was = useRef(new Map())
  useLayoutEffect(() => {
    const now = new Map()
    for (const el of ref.current?.querySelectorAll('[data-k]') ?? []) {
      const r = { x: el.offsetLeft, y: el.offsetTop }
      now.set(el.dataset.k, r)
      const p = was.current.get(el.dataset.k)
      if (p && !still && (p.x !== r.x || p.y !== r.y)) el.animate([{ transform: `translate(${p.x - r.x}px, ${p.y - r.y}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' })
    }
    was.current = now
  }, [key])
}
export const ease = { out: k => 1 - (1 - k) ** 3, out4: k => 1 - (1 - k) ** 4, inOut: k => (k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2) }

// 옆 판 ----------------------------------------------------------------
// 방송에 안 나가는 준비물 (받은 글, 문제와 답, 노래책). 도구의 Side 가 Panel 을 돌려줌
/** 후원으로 도는 뽑기에 물건을 적었을 때. 막지는 않고 알리기만 */
export const goodsNote = list => { const w = goods(list); return w && html`<p class="note">확률로 물건 (${w}) 을 주면 치지직과 SOOP에서 제재받을 수 있음</p>` }
export const Panel = ({ title, n, acts = [], foot, close, children, k }) => html`<aside class="side" data-k=${k}>
  <header>${title}<b>${n || ''}</b>${acts.filter(Boolean).map(b => html`<${IcBtn} key=${b.tip} n=${b.icon} tip=${b.tip} on=${b.on} off=${b.off} hot=${b.hot} />`)}${close && html`<${IcBtn} n="close" tip="닫기" on=${close} />`}</header>
  ${children}${foot && html`<footer>${foot}</footer>`}</aside>`

/** 옆 판의 고치는 목록. 맨 위 칸에 쓰고 Enter, 여러 줄 붙여넣기도 됨. split 이면 (이름처럼 쉼표가 안 드는 것) 쉼표로도 나눔
 *  sub: { k, hint, secret } 둘째 줄 (답, 가수). 붙여넣을 때는 "글 | 둘째" 나 탭으로 나눔
 *  pick(x) 를 주면 줄마다 띄우기 단추. cur 는 지금 띄운 id, done(x) 는 흐리게 */
export function Listing({ list, on, hint = '쓰거나 붙여넣기', sub, make = item, max = 2000, pick, cur, done, tip = '띄우기', split }) {
  const [fresh, setFresh] = useState('')
  const [see, setSee] = useState(null)
  const read = t => { const [a, ...b] = t.split(/\t|\s*\|\s*/); return sub ? make(a.trim(), { [sub.k]: b.join(' ').trim() }) : make(t.trim()) }
  // 이미 있는 줄은 자르지 않고 새로 더하는 수만 막음
  const push = ts => { on([...list, ...ts.slice(0, Math.max(0, max - list.length)).map(read)]); setFresh('') }
  const put = (x, p) => on(list.map(y => (y.id === x.id ? { ...y, ...p } : y)))
  const box = useRef()
  useEffect(() => { box.current?.querySelector('.cur')?.scrollIntoView({ block: 'nearest' }) }, [cur])
  return html`<ul class="lst" ref=${box}>
    <li><input value=${fresh} placeholder=${hint} aria-label=${hint} onInput=${e => setFresh(e.target.value)} onKeyDown=${e => e.key === 'Enter' && !e.isComposing && fresh.trim() && push(split ? lines(fresh) : [fresh])}
      onPaste=${e => { const t = e.clipboardData.getData('text'); const ts = split ? lines(t) : t.split(/\r?\n/).filter(x => x.trim()); if (ts.length > 1) { e.preventDefault(); push(ts) } }} /></li>
    ${list.map(x => html`<li key=${x.id} class=${(cur === x.id ? 'cur' : '') + (done?.(x) ? ' done' : '')}>
      <div><input value=${x.t} aria-label=${hint} onInput=${e => put(x, { t: e.target.value })} />${sub && html`<input class=${'sub' + (sub.secret && see !== x.id && x[sub.k] ? ' hid' : '')} value=${x[sub.k] ?? ''} placeholder=${sub.hint} aria-label=${sub.hint} onFocus=${() => setSee(x.id)} onBlur=${() => setSee(null)} onInput=${e => put(x, { [sub.k]: e.target.value })} />`}</div>
      <${IcBtn} n="close" on=${() => on(list.filter(y => y.id !== x.id))} aria-label="빼기" />
      ${pick && html`<${IcBtn} n="play" tip=${tip} on=${() => pick(x)} />`}</li>`)}</ul>`
}

// 틀 부품 ---------------------------------------------------------------
export const IcBtn = ({ n, tip, on, word, hot, off, open, children, ...rest }) => html`<button type="button" class=${'ic' + (word ? ' word' : '')} data-tip=${tip} aria-label=${tip} onClick=${on} disabled=${off} aria-pressed=${hot == null ? undefined : !!hot} aria-expanded=${open == null ? undefined : !!open} ...${rest}>${n && html`<${Icon} n=${n} />`}${word}${children}</button>`
export const Seg = ({ v, items, on }) => html`<div class="seg">${items.map(([k, t, tip]) => html`<button type="button" key=${k} aria-pressed=${v === k} aria-label=${tip} title=${tip} onClick=${() => on(k)}>${t}</button>`)}</div>`
/** 수 하나. unit 은 뒤에 붙는 단위, none 은 0 일 때 보일 말 (제한이 없다는 뜻일 때) */
export const Step = ({ v, on, min = 0, max = 999, by = 1, unit = '', none }) => {
  const go = n => on(Math.max(min, Math.min(max, n)))
  return html`<div class="step"><button type="button" aria-label="줄이기" disabled=${v <= min} onClick=${() => go(v - by)}><${Icon} n="minus" /></button><label><input type="number" value=${none && !v ? '' : v} placeholder=${none} min=${min} max=${max} style=${`--n:${String(none && !v ? none + none : v).length}`} onChange=${e => go(Math.round(+e.target.value) || min)} />${unit && !(none && !v) && html`<i>${unit}</i>`}</label><button type="button" aria-label="늘리기" disabled=${v >= max} onClick=${() => go(v + by)}><${Icon} n="plus" /></button></div>`
}
export const Switch = ({ v, on, label }) => html`<button type="button" class="sw" role="switch" aria-checked=${!!v} aria-label=${label} onClick=${() => on(!v)} />`
/** 선택 하나를 줄로. { label, seg|step|sw|range|btn } */
export function Opt({ o }) {
  if (o.btn) return html`<div class="opt"><button type="button" class="wide" onClick=${o.on} disabled=${o.off}>${o.icon && html`<${Icon} n=${o.icon} />`}${o.btn}</button></div>`
  return html`<div class="opt"><span>${o.label}</span>${
    o.seg ? html`<${Seg} v=${o.v} items=${o.seg} on=${o.on} />`
    : o.step ? html`<${Step} v=${o.v} on=${o.on} ...${o.step} />`
    : o.range ? html`<input type="range" value=${o.v} aria-label=${o.label} ...${o.range} onInput=${e => o.on(+e.target.value)} />`
    : o.el ? o.el
    : html`<${Switch} v=${o.v} on=${o.on} label=${o.label} />`}</div>`
}
