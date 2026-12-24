// 캠 테두리. 가운데는 언제나 비어 있고 테두리와 이름표만 나감
import { html, Edit, useStage, fit, u, px } from '../kit/ui.mjs'

const RATIO = { wide: 16 / 9, four: 4 / 3, one: 1, tall: 3 / 4 }
const PLACE = [['bl', '왼쪽 아래'], ['b', '아래 전체'], ['tl', '왼쪽 위'], ['', '없음']]

export default {
  id: 'frame',
  clear: true,
  save: ['name', 'say', 'ratio', 'line', 'place'],
  init: () => ({ name: '', say: '', ratio: 'wide', line: 12, place: 'bl' }),
  demo: () => ({ name: '연', say: '오늘은 3승까지', ratio: 'wide', line: 14, place: 'bl' }),
  bar: (s, a) => ({
    left: [['wide', '16:9'], ['four', '4:3'], ['one', '1:1'], ['tall', '3:4']].map(([k, word]) => ({ word, tip: '캠 비율', hot: s.ratio === k, on: () => a.set({ ratio: k }) })),
    opts: [
      { label: '이름표', v: s.place, seg: PLACE, on: place => a.set({ place }) },
      { label: '테두리 굵기', v: s.line, range: { min: 0, max: 48, step: 2 }, on: line => a.set({ line }) },
    ],
  }),
  Stage({ v, act }) {
    const S = useStage()
    // 방송 화면에서는 창에 꽉 차게, 진행 화면과 첫 화면에서는 둘레를 조금 비우고. 창 비율이 거의 같으면 가장자리에 틈이 남지 않게 창 그대로
    const own = S.clear && !S.edit
    const near = Math.abs(S.w / S.h / RATIO[v.ratio] - 1) < .04
    const r = own && near ? S.w / S.h : RATIO[v.ratio]
    const k0 = own ? 1 : .86
    const h = Math.min(S.h * k0, (S.w * k0) / r)
    const w = h * r
    const k = Math.min(w, h * 1.4) / (S.mini ? 960 : 1920)
    const fs = Math.max(S.mini ? 48 : 68, (S.mini ? 64 : 118) * k)
    const wide = v.place === 'b'
    const room = w * (wide ? .5 : v.say || act ? .52 : .8)
    const tag = (v.name || v.say || act) && v.place && html`<div class=${`tag inv at-${v.place}`} style=${`font-size:${u(fs)}`}>
      ${(v.name || act) && html`<${Edit} value=${v.name} on=${act && (name => act.set({ name }))} hint="이름" max=${20} cls="cut" style=${`font-size:${u(fit(v.name || '이름', room, fs, S.mini ? 34 : 48))}`} />`}
      ${(v.say || act) && html`<${Edit} value=${v.say} on=${act && (say => act.set({ say }))} hint="한마디" max=${30} cls="cut d2" style=${`font-size:${u(Math.max(S.mini ? 34 : 48, fs * .62))}`} />`}</div>`
    return html`<div class="t-frame"><div class="hole" style=${`width:${u(w)};height:${u(h)};--ln:${u(v.line * (S.mini ? .6 : 1))}`}>
      ${!own && html`<svg class="me" viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><circle cx="50" cy="42" r="17" /><path d="M14 100a36 34 0 0 1 72 0z" /></svg>`}
      ${v.line > 0 && html`<i class="ln0" />`}${tag}</div></div>`
  },
  css: px(`
.t-frame { position: absolute; inset: 0; display: grid; place-items: center; }
.t-frame .hole { position: relative; overflow: hidden; }
.t-frame .me { position: absolute; inset: 0; width: 100%; height: 100%; background: var(--w1); }
.t-frame .me * { fill: var(--w2); }
.t-frame .ln0 { position: absolute; inset: 0; border: var(--ln) solid var(--ink); }
.t-frame .tag { position: absolute; display: flex; align-items: baseline; gap: .5em; padding: .24em .5em .28em; max-width: 100%; white-space: nowrap; letter-spacing: -.045em; line-height: 1.15; }
.t-frame .tag > * { min-width: 0; }
.t-frame .tag .d2 { letter-spacing: -.02em; }
.t-frame .at-bl { left: 0; bottom: 0; }
.t-frame .at-tl { left: 0; top: 0; }
.t-frame .at-b { left: 0; right: 0; bottom: 0; justify-content: space-between; }
`),
}
