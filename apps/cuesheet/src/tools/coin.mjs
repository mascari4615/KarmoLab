// 동전. 두 면의 이름을 고쳐서 둘 중 하나를 정함
import { html, Frame, Field, Win, u, fit, useStage, useFrame, useRef, px, ease } from '../kit/ui.mjs'
import { randInt } from '../lib/rand.mjs'

const MS = 1700
const SIDE = { a: '앞', b: '뒤' }
const name = (s, k) => s[k].trim() || SIDE[k]
const need = s => Math.ceil(s.best / 2)
const count = (res, k) => res.filter(x => x === k).length
/** 먼저 필요한 만큼 이긴 쪽. 아직이면 undefined */
const winner = s => ['a', 'b'].find(k => count(s.res, k) >= need(s))

export default {
  id: 'coin',
  save: ['title', 'a', 'b', 'best'],
  // res 나온 면들. best 판 가운데 먼저 절반을 넘긴 쪽이 이김. near 내려오는 중이라 면을 알려도 되는 때
  init: () => ({ title: '', a: '', b: '', best: 1, res: [], at: 0, near: false, phase: 'idle' }),
  demo: () => ({ title: '오늘 저녁', a: '치킨', b: '피자', best: 1, res: [], at: 0, near: false, phase: 'idle' }),
  // 높이 뜬 동안에는 어느 면인지 보내지 않음
  view: s => (s.phase === 'flip' && !s.near ? { ...s, res: [...s.res.slice(0, -1), null] } : s),
  demoPress: [900], demoMs: 5200,
  tick: (s, now, room, act) => {
    if (s.phase !== 'flip' || now < s.at + MS * .5) return s
    if (now < s.at + MS) return s.near ? s : { ...s, near: true }
    winner(s) ? act.sfx.hit() : act.sfx.pop()
    return { ...s, phase: 'land' }
  },
  acts: ({ get, set, sfx }) => ({
    flip() { const s = get(); sfx.count(); set({ res: [...(winner(s) ? [] : s.res), randInt(2) ? 'a' : 'b'], at: Date.now(), near: false, phase: 'flip' }) },
    reset: () => set({ res: [], phase: 'idle' }),
  }),
  bar: (s, a) => ({
    left: [{ icon: 'reset', tip: '처음으로', on: a.reset, off: s.phase === 'idle' }],
    main: { label: s.phase === 'idle' ? '던지기' : winner(s) ? '다시 던지기' : '다음 판', on: a.flip, off: s.phase === 'flip' },
    opts: [{ label: '승부', v: s.best, seg: [[1, '한 번'], [3, '3판 2선승'], [5, '5판 3선승']], on: best => a.set({ best, res: [], phase: 'idle' }) }],
  }),
  line: v => (v.phase === 'land' ? [{ t: v.best > 1 ? `${count(v.res, 'a')} : ${count(v.res, 'b')}` : null, v: name(v, winner(v) ?? v.res.at(-1)), on: true }] : v.phase === 'flip' ? [{ v: '던지는 중' }] : ['a', 'b'].map(k => ({ v: name(v, k) }))),
  Stage({ v, act }) {
    const S = useStage()
    const ref = useRef()
    const k = v.res.at(-1)
    const seen = v.phase === 'flip' ? v.res.slice(0, -1) : v.res
    const idle = v.phase === 'idle'
    // 던진 동전은 바닥에 놓이고, 뜨는 높이는 제목 아래까지
    const D = idle ? (S.tall ? S.bh * .47 : Math.min(S.bw * .47, S.bh)) : Math.min(S.bw * .9, S.bh * .76)
    const jump = Math.min(.34, (S.bh - D) / D)
    const size = `width:${u(D)};height:${u(D)}`
    const text = t => `font-size:${u(fit(t, D * .74, D * .5))}`
    useFrame(v.phase === 'flip', () => {
      const p = Math.min(1, (Date.now() - v.at) / MS)
      const e = ease.out(p)
      // 여섯 바퀴 돌고, 내려오면서 나온 면이 앞으로. 떴다가 한 번 살짝 튐
      const half = k === 'b' ? 180 * ease.inOut(Math.max(0, (p - .62) / .38)) : 0
      const y = p < .8 ? Math.sin((p / .8) * Math.PI) * -jump : Math.sin(((p - .8) / .2) * Math.PI) * -.03
      ref.current.style.transform = `translateY(${y * 100}%) rotateX(${(1 - e) * -2160 + half}deg)`
      return p < 1
    }, [v.at, jump, k])
    const title = html`<${Field} v=${v} act=${act} k=title def="동전 던지기" max=${30} cls="cut" />`
    // 어느 쪽이 몇 번인지. 이름이 길어 줄을 넘으면 작게
    const score = `${name(v, 'a')} ${count(seen, 'a')} : ${count(seen, 'b')} ${name(v, 'b')}`
    const tally = v.best > 1 && !idle && html`<span style=${`font-size:min(1em,${u(fit(score, S.bw * .96, 200))})`}>${score}</span>`
    const won = v.phase === 'land' && winner(v)
    if (won) return html`<${Win} t=${name(v, won)} title=${title} sub=${tally} />`
    if (idle) return html`<${Frame} cls="t-coin" title=${title} side=${v.best > 1 && `${v.best}판 ${need(v)}선승`}><div class="two">${['a', 'b'].map(x => html`<div key=${x} class="disk" style=${size}><${Field} v=${v} act=${act} k=${x} def=${SIDE[x]} max=${8} style=${text(name(v, x)) + ';text-align:center'} /></div>`)}</div><//>`
    // 작은 판은 제목 자리에 몇 대 몇
    const head = S.mini && tally ? { title: tally } : { title, side: tally }
    if (v.phase === 'land') return html`<${Frame} cls="t-coin" ...${head}><div class="two low"><div class="disk inv" style=${size}><b style=${text(name(v, k))}>${name(v, k)}</b></div></div><//>`
    return html`<${Frame} cls="t-coin" ...${head}><div class="two low"><div class="toss" style=${size}><div ref=${ref} class="spin" data-over>
      <div class="disk"><b style=${text(name(v, 'a'))}>${name(v, 'a')}</b></div><div class="disk back"><b style=${text(name(v, 'b'))}>${name(v, 'b')}</b></div></div></div></div><//>`
  },
  css: px(`
.t-coin .two { position: absolute; inset: 20u 0 0; display: flex; align-items: center; justify-content: space-between; }
.t-coin .low { justify-content: center; align-items: flex-end; }
.tall .t-coin .two { flex-direction: column; align-items: center; }
.tall .t-coin .low { justify-content: center; }
.t-coin .two > * { flex: none; }
.t-coin .disk { border-radius: 50%; background: var(--w2); display: grid; place-items: center; letter-spacing: -.045em; }
.t-coin .toss { perspective: 2600u; }
.t-coin .spin { position: relative; width: 100%; height: 100%; transform-style: preserve-3d; }
.t-coin .spin .disk { position: absolute; inset: 0; backface-visibility: hidden; }
.t-coin .back { transform: rotateX(180deg); background: var(--w1); }
.t-coin .inv { background: var(--bg); }
.t-coin b { font-weight: 600; white-space: nowrap; }
`),
}
