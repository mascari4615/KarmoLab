// 전적. 구석에 얹어 두고 판마다 누름
import { html, Frame, Field, Segs, u, fit, useStage, px } from '../kit/ui.mjs'

const KIND = { w: '승', l: '패', d: '무' }
/** 마지막부터 이어진 같은 결과. 무승부는 끊지 않음 */
export function streak(log) {
  const l = log.filter(x => x !== 'd')
  const k = l.at(-1)
  let n = 0
  while (n < l.length && l.at(-1 - n) === k) n++
  return { k, n }
}

export default {
  id: 'wins',
  // log 최근 판 (오래된 것부터). w l d 는 따로 두어 어제 것을 이어 쓸 수 있음
  init: () => ({ title: '', w: 0, l: 0, d: 0, tie: false, goal: 0, log: [] }),
  demo: () => ({ title: '오늘 10승 가자', w: 7, l: 3, d: 0, tie: false, goal: 0, log: [...'lwwlwwlwww'] }),
  acts: ({ get, set, sfx }) => ({
    add(k) { const s = get(); set({ [k]: s[k] + 1, log: [...s.log, k].slice(-200) }); k === 'w' && s.goal && s.w + 1 === s.goal ? sfx.hit() : sfx.pop() },
    sub(k) { const s = get(); if (!s[k]) return; const i = s.log.lastIndexOf(k); set({ [k]: s[k] - 1, log: i < 0 ? s.log : s.log.toSpliced(i, 1) }) },
    zero: () => set({ w: 0, l: 0, d: 0, log: [] }),
  }),
  key(e, a, s) { const m = /^(?:Digit|Numpad)([123])$/.exec(e.code); const k = m && ['w', 'l', 'd'][m[1] - 1]; if (k && (k !== 'd' || s.tie)) (e.shiftKey ? a.sub : a.add)(k) },
  bar: (s, a) => ({
    left: [{ icon: 'reset', tip: '0승 0패로', on: a.zero, off: !s.w && !s.l && !s.d }],
    main: (s.tie ? ['w', 'd', 'l'] : ['w', 'l']).map(k => ({ label: KIND[k], on: () => a.add(k) })),
    opts: [
      { label: '몇 승까지', v: s.goal, step: { min: 0, max: 100 }, on: goal => a.set({ goal }) },
      { label: '무승부', v: s.tie, on: tie => a.set({ tie }) },
      { label: '승', v: s.w, step: { min: 0, max: 999 }, on: w => a.set({ w }) },
      { label: '패', v: s.l, step: { min: 0, max: 999 }, on: l => a.set({ l }) },
    ],
  }),
  line(v) { const run = streak(v.log); return [{ t: v.title.trim(), v: (v.tie ? ['w', 'd', 'l'] : ['w', 'l']).map(k => v[k] + KIND[k]).join(' '), p: v.goal ? Math.min(1, v.w / v.goal) : null }, run.n >= 3 && { v: `${run.n}연${KIND[run.k]}`, on: true }] },
  Stage({ v, act }) {
    const S = useStage()
    const kinds = v.tie ? ['w', 'd', 'l'] : ['w', 'l']
    const all = v.w + v.l
    const run = streak(v.log)
    const hot = run.n >= 3
    // 숫자와 승패 글자의 폭을 합쳐서 한 줄에 꽉 차게
    const rate = all > 0 ? Math.round((v.w / all) * 100) + '%' : ''
    const fs = fit(kinds.map(k => String(v[k]).replace(/\d/g, '0')).join('') + '승'.repeat(Math.ceil(kinds.length * .66)) + (rate ? '00' : ''), S.bw, S.bh * (S.mini ? .8 : .84), 0, 600, -.045)
    const last = v.log.slice(S.mini ? -14 : -20)
    return html`<${Frame} title=${html`<${Field} v=${v} act=${act} k=title hint="전적" max=${30} cls="cut" />`} side=${hot && html`<span class="hit">${run.n}연${KIND[run.k]}</span>`}>
      <div class="huge t-wins"><div style=${`font-size:${u(fs)}`}>${kinds.map(k => html`<button type="button" key=${k} disabled=${!act} aria-label=${KIND[k] + ' 더하기'} onClick=${() => act?.add(k)} onContextMenu=${e => { e.preventDefault(); act?.sub(k) }}><b key=${v[k]} class="pin">${v[k]}</b><i>${KIND[k]}</i></button>`)}${rate && html`<em>${rate}</em>`}</div>
        ${v.goal > 0 ? html`<${Segs} n=${Math.min(40, v.goal)} at=${Math.round((Math.min(v.w, v.goal) / v.goal) * Math.min(40, v.goal))} />`
        : html`<div class="segs recent" style=${`--n:${S.mini ? 14 : 20}`}>${last.map((k, i) => html`<i key=${i} class=${k + (hot && i >= last.length - run.n ? ' hot' : '')} />`)}</div>`}</div>
    <//>`
  },
  css: px(`
.t-wins > div:first-child { display: flex; align-items: baseline; }
.t-wins em { font-style: normal; font-size: .36em; color: var(--fg2); margin-left: auto; }
.t-wins button { letter-spacing: inherit; opacity: 1; line-height: .84; margin-right: .16em; }
.t-wins b { display: inline-block; font-weight: 600; }
.t-wins button > i { font-style: normal; font-size: .5em; color: var(--fg2); margin-left: .1em; }
.t-wins .recent { grid-auto-flow: row; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); }
.t-wins .recent i { background: var(--fg); }
.t-wins .recent .l { background: var(--fill); }
.t-wins .recent .d { background: var(--fg3); }
`),
}
