// 자막 공지. 게임 위에 얹는 띠. 여러 줄이면 차례로 바뀌거나 이어서 흐름
import { html, Field, Fill, Text, Panel, Listing, useStage, useNow, useMemo, useState, useRef, useEffect, fitPara, item, items, u, px } from '../kit/ui.mjs'
import { width100 } from '../lib/fit.mjs'

const HINT = ['8시부터 시청자 참여', '스포일러 하지 않기', '다시보기는 내일 낮']
/** 1초에 흐르는 폭. 폭 1920 기준 */
const SPEED = [130, 210, 330]
const MOST = 200

const real = s => s.list.filter(x => x.t.trim())
const now = s => { const l = real(s); return l.find(x => x.id === s.cur) ?? l[0] }
/** 다음 줄까지 지난 만큼. 멈췄거나 한 줄뿐이면 다 찬 채로 */
/** 한 줄에 머무는 시간. 긴 글은 흐르며 보이므로 끝까지 지나갈 만큼 (글자 하나가 70쯤) */
export const stay = (t, secs, speed) => { const n = [...t].length; return Math.max(secs, n > 50 ? Math.round((n * 70) / SPEED[speed]) : 0) }
const part = v => (v.phase === 'run' && v.way === 'step' && v.list.length > 1 ? Math.min(1, (Date.now() - v.from) / (v.stay * 1000)) : 1)

export default {
  id: 'notice',
  // 띠 말고는 늘 비어 있어 게임을 안 가림
  clear: true,
  save: ['title', 'list', 'way', 'secs', 'speed', 'place'],
  // cur 지금 줄, from 그 줄이 나온 때, way step 바뀜 / flow 흐름, secs 한 줄에 머무는 시간, speed 흐르는 속도, place b 아래 / t 위
  init: () => ({ title: '', list: [], cur: null, from: 0, way: 'step', secs: 8, speed: 1, place: 'b', phase: 'idle' }),
  demo: () => ({ title: '공지', list: items('8시부터 시청자 참여 내전', '스포일러는 하지 않기', '다시보기는 내일 낮에 올라옴', '후원 룰렛은 9시부터'), cur: null, from: Date.now() - 2600, way: 'step', secs: 5, speed: 1, place: 'b', phase: 'run' }),
  demoMs: 9000,
  view: s => ({ title: s.title, list: real(s).map(x => ({ id: x.id, t: x.t })), cur: now(s)?.id ?? null, from: s.from, way: s.way, stay: stay(now(s)?.t ?? '', s.secs, s.speed), speed: s.speed, place: s.place, phase: s.phase }),
  tick(s, t) {
    if (s.phase !== 'run' || s.way !== 'step' || t < s.from + stay(now(s)?.t ?? '', s.secs, s.speed) * 1000) return s
    const l = real(s)
    if (l.length < 2) return s
    return { ...s, cur: l[(l.findIndex(x => x.id === now(s).id) + 1) % l.length].id, from: t }
  },
  acts: ({ get, set }) => ({
    to: id => set({ cur: id, from: Date.now() }),
    step(d) { const s = get(); const l = real(s); if (l.length) this.to(l[(l.findIndex(x => x.id === now(s).id) + d + l.length) % l.length].id) },
    // 하나도 안 쓰고 누르면 흐리게 보이던 예시가 그대로 들어감
    play: () => set(s => (s.phase === 'run' ? { ...s, phase: 'idle' } : { ...s, list: real(s).length ? s.list : items(...HINT), phase: 'run', from: Date.now() })),
    /** 띠에 바로 쓰기. 아직 줄이 없으면 첫 줄이 됨 */
    write(t) { const s = get(); const x = s.list.find(y => y.id === s.cur) ?? now(s) ?? s.list[0]; if (x) set({ cur: x.id, list: s.list.map(y => (y.id === x.id ? { ...y, t } : y)) }); else { const y = item(t); set({ cur: y.id, list: [y] }) } },
    drop: id => set(s => ({ ...s, list: s.list.filter(x => x.id !== id) })),
  }),
  key(e, a) { if (e.code === 'ArrowRight' || e.code === 'ArrowDown') a.step(1); if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') a.step(-1) },
  bar(s, a) {
    const n = real(s).length
    const flow = s.way === 'flow'
    return {
      // 한 줄뿐이고 안 흐르면 시작할 것이 없음. 띠는 그대로 떠 있음
      main: s.phase === 'run' ? { label: '멈춤', on: a.play } : n === 1 && !flow ? undefined : { label: '시작', on: a.play },
      left: [{ icon: s.place === 'b' ? 'up' : 'down', tip: s.place === 'b' ? '위에 띄우기' : '아래에 띄우기', on: () => a.set({ place: s.place === 'b' ? 't' : 'b' }) }],
      right: [{ icon: 'next', tip: '다음 줄', on: () => a.step(1), off: n < 2 }],
      opts: [
        { label: '여러 줄일 때', v: s.way, seg: [['step', '차례로'], ['flow', '이어서 흐르게']], on: way => a.set({ way, from: Date.now() }) },
        flow ? { label: '속도', v: s.speed, seg: [[0, '느리게'], [1, '보통'], [2, '빠르게']], on: speed => a.set({ speed, from: Date.now() }) }
          : { label: '넘기는 시간', v: s.secs, step: { min: 3, max: 120, unit: '초' }, on: secs => a.set({ secs, from: Date.now() }) },
      ],
    }
  },
  line: v => [{ t: v.title.trim(), v: v.list.find(x => x.id === v.cur)?.t ?? '', p: part(v), on: true }],

  Stage({ v, act }) {
    const S = useStage()
    useNow(v.phase === 'run' && v.way === 'step', 100)
    // 방송 화면에서는 창이 곧 게임 화면. 진행 화면과 첫 화면에서는 16:9 판에 얹어 봄
    const own = S.clear && !S.edit
    const w = own ? S.w : Math.min(S.w * .86, (S.h * .86 * 16) / 9)
    const h = own ? S.h : (w * 9) / 16
    const k = S.mini ? 1 : Math.max(own ? .9 : .82, Math.min(1.15, w / 1920))
    const H = (S.mini ? 92 : 138) * k
    const fs = (S.mini ? 50 : 76) * k
    const pad = (S.mini ? 26 : 44) * k
    const title = v.title.trim()
    const cur = v.list.find(x => x.id === v.cur)
    // 안 쓴 제목 칸은 준비할 때만 보임
    const ti = title || (act && v.phase === 'idle')
    const tw = ti ? Math.min(w * .34, (width100(title || '제목', 600, -.04) * fs * .8) / 100 + pad * 2) : 0
    const lo = S.mini ? 34 : 48
    const [bw, bh] = [w - tw - pad * 2, H * .94]
    // 가장 작은 글자로도 두 줄에 안 들어가는 글은 흐르게. 띠에 바로 쓰는 동안에는 그대로 둠
    const [typing, setTyping] = useState(false)
    const box = useRef()
    useEffect(() => { if (typing) box.current?.querySelector('textarea')?.focus() }, [typing])
    useEffect(() => setTyping(false), [v.from])
    const over = !!cur && fitPara(cur.t, bw, bh, { max: lo, min: lo * .8, lh: 1.16 }) < lo
    const all = v.way === 'flow' && v.phase === 'run' && v.list.length > 0
    // 쓴 것이 없는 띠는 방송에 안 나감
    if (!act && !cur) return null
    return html`<div class="t-notice"><div class=${own ? 'field' : 'field try'} style=${`width:${u(w)};height:${u(h)}`}>
      <div class=${'strip ' + v.place} style=${`height:${u(H)};font-size:${u(fs)}`}>
        ${tw > 0 && html`<div class="ti" style=${`padding:0 ${u(pad)};max-width:${u(w * .34)}`}><${Field} v=${v} act=${act} k="title" hint="제목" max=${16} cls="cut" /></div>`}
        <div class="bd" ref=${box} onFocusCapture=${() => setTyping(true)} onBlurCapture=${() => setTyping(false)} onClick=${act && over && !all && !typing ? () => setTyping(true) : undefined}>${all || (over && !typing) ? html`<${Flow} v=${all ? v : { ...v, list: [cur] }} w=${w - tw} fs=${fs} />` : html`<${Fill} key=${v.from} p=${typing ? 1 : part(v)} on><div class="one" style=${`padding:0 ${u(pad)}`}><${Text} value=${cur?.t ?? ''} on=${act?.write} hint=${HINT[0]} w=${bw} h=${bh} max=${fs} min=${lo} lh=${1.16} len=${120} cls=${S.still ? '' : 'pin'} /></div><//>`}</div>
      </div></div></div>`
  },
  side: { icon: 'list', tip: '공지' },
  Side: ({ s, act, close }) => html`<${Panel} title="공지" n=${real(s).length} close=${close}><${Listing} list=${s.list} on=${list => act.set({ list })} max=${MOST} hint="쓰거나 여러 줄 붙여넣기" pick=${x => act.to(x.id)} cur=${now(s)?.id} /><//>`,
  css: px(`
.t-notice { position: absolute; inset: 0; display: grid; place-items: center; }
.t-notice .field { position: relative; overflow: hidden; }
.t-notice .try { background: var(--w1); }
.t-notice .try .ti, .t-notice .try .bd { background: var(--w2); }
.t-notice .strip { position: absolute; left: 0; right: 0; display: flex; letter-spacing: -.04em; text-shadow: none; }
.t-notice .b { bottom: 0; }
.t-notice .t { top: 0; }
.t-notice .ti { flex: none; display: flex; align-items: center; background: var(--bg); color: var(--fg2); font-size: .8em; white-space: nowrap; min-width: 0; }
.t-notice .bd { flex: 1; min-width: 0; position: relative; overflow: hidden; background: var(--bg); }
.t-notice .one { height: 100%; display: grid; align-content: center; }
.t-notice .flow { position: absolute; inset: 0; background: var(--bg); color: var(--fg); overflow: hidden; }
.t-notice .run { display: flex; width: max-content; height: 100%; animation: ntc linear infinite; will-change: transform; }
.t-notice .run > div { display: flex; flex: none; }
.t-notice .run span { flex: none; display: flex; align-items: center; white-space: nowrap; padding-right: 1.6em; }
@keyframes ntc { to { transform: translateX(var(--to)); } }
`),
}

/** 줄을 이어 붙여 끝없이 흐름. 지금 줄부터 왼쪽에서 시작하고, 한 벌이 다 지나가면 처음과 같은 모습이라 이음매가 없음 */
function Flow({ v, w, fs }) {
  const S = useStage()
  const at = Math.max(0, v.list.findIndex(x => x.id === v.cur))
  const list = [...v.list.slice(at), ...v.list.slice(0, at)]
  const key = list.map(x => x.t).join('\n')
  const wide = useMemo(() => list.reduce((n, x) => n + ((width100(x.t, 600, -.04) + 160) * fs) / 100, 0), [key, fs, S.fonts])
  const n = Math.min(30, Math.ceil(w / wide) + 1)
  const ms = (wide / (SPEED[v.speed] * (fs / 76))) * 1000
  const ago = useMemo(() => v.from - Date.now(), [v.from, v.speed, key])
  return html`<div class="flow inv" data-bleed data-over style=${`padding-left:${u(fs * .58)}`}><div class="run" key=${v.from + key} style=${`--to:${(-100 / n).toFixed(4)}%;animation-duration:${Math.round(ms)}ms;animation-delay:${Math.round(ago % ms)}ms${S.still ? ';animation-play-state:paused' : ''}`}>
    ${Array.from({ length: n }, (_, i) => html`<div key=${i} aria-hidden=${i > 0}>${list.map(x => html`<span key=${x.id}>${x.t}</span>`)}</div>`)}</div></div>`
}
