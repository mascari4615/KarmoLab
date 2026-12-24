// 동전. 두 면의 이름을 고쳐서 둘 중 하나를 정함
import { html, Frame, Field, Win, u, fit, useStage, useFrame, useRef, px, ease } from '../kit/ui.mjs'
import { randInt } from '../lib/rand.mjs'

const MS = 1700
const name = (s, k) => s[k].trim() || (k === 'a' ? '앞' : '뒤')
const need = s => Math.ceil(s.best / 2)

export default {
  id: 'coin',
  save: ['a', 'b', 'best'],
  // res 나온 면들. best 판 가운데 먼저 절반을 넘긴 쪽이 이김
  init: () => ({ a: '', b: '', best: 1, res: [], at: 0, phase: 'idle' }),
  demo: () => ({ a: '치킨', b: '피자', best: 1, res: [], at: 0, phase: 'idle' }),
  demoPress: [900], demoMs: 5200,
  tick: (s, now, room, act) => {
    if (s.phase !== 'flip' || now < s.at + MS) return s
    const won = s.res.filter(x => x === s.res.at(-1)).length >= need(s)
    won ? act.sfx.hit() : act.sfx.pop()
    return { ...s, phase: 'land' }
  },
  acts: ({ get, set, sfx }) => ({
    flip() { const s = get(); const over = s.phase === 'land' && ['a', 'b'].some(k => s.res.filter(x => x === k).length >= need(s)); sfx.count(); set({ res: [...(over ? [] : s.res), randInt(2) ? 'a' : 'b'], at: Date.now(), phase: 'flip' }) },
    reset: () => set({ res: [], phase: 'idle' }),
  }),
  bar: (s, a) => ({
    left: [{ icon: 'reset', tip: '처음으로', on: a.reset, off: s.phase === 'idle' }],
    main: { label: s.phase === 'idle' ? '던지기' : s.best > 1 && !['a', 'b'].some(k => s.res.filter(x => x === k).length >= need(s)) ? '다음' : '다시 던지기', on: a.flip, off: s.phase === 'flip' },
    opts: [{ label: '승부', v: s.best, seg: [[1, '한 번'], [3, '3판 2승'], [5, '5판 3승']], on: best => a.set({ best, res: [], phase: 'idle' }) }],
  }),
  line: v => (v.phase === 'land' ? [{ v: name(v, v.res.at(-1)), on: true }] : v.phase === 'flip' ? [{ v: '던지는 중' }] : ['a', 'b'].map(k => ({ v: name(v, k) }))),
  Stage({ v, act }) {
    const S = useStage()
    const ref = useRef()
    const k = v.res.at(-1)
    const n = x => v.res.filter((y, i) => y === x && (v.phase !== 'flip' || i < v.res.length - 1)).length
    const D = Math.min(S.bw * (v.phase === 'idle' && !S.tall ? .46 : .9), S.h * (S.mini ? .8 : .78), v.phase === 'idle' && S.tall ? S.h * .4 : 1e9)
    const text = t => `font-size:${u(fit(t, D * .74, D * .5))}`
    useFrame(v.phase === 'flip', () => {
      const p = Math.min(1, (Date.now() - v.at) / MS)
      const e = ease.out(p)
      // 여섯 바퀴 돌고 나온 면이 앞으로. 떴다가 한 번 살짝 튐
      const y = p < .8 ? Math.sin((p / .8) * Math.PI) * -.34 : Math.sin(((p - .8) / .2) * Math.PI) * -.03
      ref.current.style.transform = `translateY(${y * 100}%) rotateX(${(1 - e) * -2160 + (k === 'b' ? 180 : 0)}deg)`
      return p < 1
    }, [v.at])
    const side = v.best > 1 && v.phase !== 'idle' && html`${n('a')} : ${n('b')}`
    const over = v.best > 1 && v.phase === 'land' && ['a', 'b'].find(x => n(x) >= need(v))
    if (over || (v.phase === 'land' && v.best === 1)) return html`<${Win} t=${name(v, over || k)} side=${side} />`
    if (v.phase === 'idle') return html`<${Frame} cls="t-coin"><div class="two">${['a', 'b'].map(x => html`<div key=${x} class="disk" style=${`width:${u(D)};height:${u(D)}`}><${Field} v=${v} act=${act} k=${x} hint=${x === 'a' ? '앞' : '뒤'} max=${12} style=${text(name(v, x)) + ';text-align:center'} />${!act && !v[x].trim() && html`<b style=${text(name(v, x))}>${name(v, x)}</b>`}</div>`)}</div><//>`
    if (v.phase === 'land') return html`<${Frame} cls="t-coin" side=${side}><div class="two"><div class="disk inv" style=${`width:${u(D)};height:${u(D)}`}><b style=${text(name(v, k))}>${name(v, k)}</b></div></div><//>`
    return html`<${Frame} cls="t-coin" side=${side}><div class="two"><div class="toss" style=${`width:${u(D)};height:${u(D)}`}><div ref=${ref} class="spin">
      <div class="disk"><b style=${text(name(v, 'a'))}>${name(v, 'a')}</b></div><div class="disk back"><b style=${text(name(v, 'b'))}>${name(v, 'b')}</b></div></div></div></div><//>`
  },
  css: px(`
.t-coin .two { position: absolute; inset: -60u 0 -50u; display: flex; align-items: center; justify-content: center; gap: 5%; }
.mini .t-coin .two { inset: -40u 0 0; }
.tall .t-coin .two { flex-direction: column; }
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
