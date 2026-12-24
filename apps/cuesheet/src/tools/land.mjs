// 땅따먹기. 1이나 2로 편을 정하고, 그 뒤로는 아무 말이나 칠 때마다 우리 편 땅이 한 칸 넓어짐
import { html, Frame, Edit, TimeEdit, Remain, Win, Num, item, useStage, useList, u, fit, px } from '../kit/ui.mjs'
import { readChoice } from '../lib/tally.mjs'
import { fresh, take, count, W, H } from '../lib/land.mjs'
import { LATE, retime } from '../lib/late.mjs'

const HINT = ['민초파', '반민초파']
const WAIT = 1000

export default {
  id: 'land',
  digits: true,
  save: ['sides', 'secs'],
  // who { 사람: { s 편, at 마지막으로 친 때 } }, size 편마다 사람 수. 적은 편은 한 번에 더 넓힘 (세 칸까지)
  init: () => ({ sides: [item(), item()], secs: 120, phase: 'idle', endsAt: 0, land: fresh(), who: {}, size: [0, 0], owe: [0, 0] }),
  demo() { let land = fresh(); for (let i = 0; i < 104; i++) land = take(land, i % 9 < 5 ? 0 : 1, () => ((i * 7919) % 101) / 101).land; return { sides: [item('민초파'), item('반민초파')], secs: 120, phase: 'run', endsAt: Date.now() + 37e3, land, who: {}, size: [31, 24], owe: [0, 0] } },
  demoPress: [6500],
  view: s => ({ sides: s.sides, secs: s.secs, phase: s.phase, endsAt: s.endsAt, land: s.land, size: s.size }),
  open: s => s.phase === 'run',
  chat(s, m) {
    if (s.phase !== 'run') return s
    const me = s.who[m.id]
    const c = readChoice(m.text, s.sides.map((x, i) => x.t || HINT[i]))
    if (!me && c < 0) return s
    if (me && m.at - me.at < WAIT) return s
    const side = me ? me.s : c
    const size = me ? s.size : s.size.map((n, i) => n + (i === side))
    const more = Math.min(3, Math.max(1, (size[1 - side] || 1) / size[side])) + s.owe[side]
    let land = s.land
    for (let i = 0; i < Math.floor(more); i++) land = take(land, side).land
    return { ...s, land, size, owe: s.owe.map((x, i) => (i === side ? more % 1 : x)), who: { ...s.who, [m.id]: { s: side, at: m.at } } }
  },
  say: (s, rnd, uid) => (rnd() < .8 ? (uid % 9 < 5 ? '1' : '2') : null),
  rate: 7,
  tick(s, now, room, act) {
    if (s.phase !== 'run') return s
    const [a, b] = count(s.land)
    if ((s.endsAt && now >= s.endsAt + LATE) || !(a && b && s.land.length)) { act.sfx.hit(); return { ...s, phase: 'done', endsAt: 0 } }
    return s
  },
  acts: ({ set, sfx }) => ({
    sides: sides => set({ sides }),
    start: () => set(s => ({ ...s, sides: s.sides.map((x, i) => ({ ...x, t: x.t.trim() || HINT[i] })), phase: 'run', land: fresh(), who: {}, size: [0, 0], owe: [0, 0], endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 })),
    end() { set({ phase: 'done', endsAt: 0 }); sfx.hit() },
    reset: () => set({ phase: 'idle', endsAt: 0, land: fresh(), who: {}, size: [0, 0], owe: [0, 0] }),
  }),
  bar: (s, a) => ({
    main: s.phase === 'run' ? { label: '그만', on: a.end } : { label: s.phase === 'done' ? '한 판 더' : '시작', on: a.start },
    left: s.phase === 'idle' ? [] : [{ icon: 'reset', tip: '처음으로', on: a.reset }],
    opts: [{ label: '제한 시간', v: s.secs, seg: [[60, '1분'], [120, '2분'], [300, '5분'], [0, '없음']], on: secs => a.set(retime(s.phase === 'run', secs)) }],
  }),
  // 승부는 칸 수로. 백분율로 하면 한 칸 앞서도 50 대 50 이 됨
  line(v) { const n = count(v.land); return v.sides.map((x, i) => ({ t: `${i + 1} ${x.t || HINT[i]}`, v: v.phase === 'idle' ? '' : n[i] + '칸', p: v.phase === 'idle' ? 0 : n[i] / (n[0] + n[1] || 1), on: v.phase !== 'idle' && n[i] > n[1 - i] })) },
  Stage({ v, act }) {
    const S = useStage()
    const L = useList(v.sides, act?.sides, { max: 2 })
    const n = count(v.land)
    const name = i => v.sides[i].t || HINT[i]
    if (v.phase === 'done') return html`<${Win} title="땅따먹기" t=${n[0] === n[1] ? '무승부' : name(n[0] > n[1] ? 0 : 1)} sub=${`${Math.max(...n)}칸 대 ${Math.min(...n)}칸`} />`
    const low = S.mini ? 92 : 190
    const fs = Math.min(S.mini ? 60 : 112, ...v.sides.map((x, i) => fit(`${i + 1} ${name(i)} 100칸`, S.bw / 2 - 40, 200, S.mini ? 34 : 48)))
    return html`<${Frame} area cls="t-land" title="땅따먹기" say="채팅에 1이나 2 연타" side=${v.phase === 'run' ? v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />` : html`<${TimeEdit} secs=${v.secs} on=${act && (secs => act.set({ secs }))} none="없음" />`}>
      <div class="map" style=${`bottom:${u(low)}`}>${[...v.land].map((c, i) => html`<i key=${i} class=${c === '0' ? 'a' : c === '1' ? 'b' : ''} />`)}</div>
      <div class="nm" style=${`font-size:${u(fs)}`}>${v.sides.map((x, i) => html`<p key=${x.id}><em>${i + 1}</em><${Edit} ...${act && v.phase === 'idle' ? L.bind(x, i) : { value: name(i) }} hint=${HINT[i]} max=${10} cls="cut" />${v.phase === 'run' && html`<b><${Num} v=${n[i]} />칸</b>`}</p>`)}</div><//>`
  },
  css: px(`
.t-land .map { position: absolute; left: calc(-1 * var(--pad)); right: calc(-1 * var(--pad)); top: 0; display: grid; grid-template: repeat(${H}, minmax(0, 1fr)) / repeat(${W}, minmax(0, 1fr)); background: var(--w1); }
.t-land .map i { margin: 0 -.5px -.5px 0; transition: background .25s; }
.t-land .map .a { background: var(--ink); }
/* 반투명이면 칸이 겹친 자리가 격자로 드러나 두 색을 섞어 불투명하게 */
.t-land .map .b { background: color-mix(in srgb, var(--ink) 46%, var(--ink-on)); }
.t-land .nm { position: absolute; left: 0; right: 0; bottom: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 60u; letter-spacing: -.04em; line-height: 1.15; }
.t-land .nm p { margin: 0; display: flex; align-items: baseline; gap: .3em; min-width: 0; white-space: nowrap; }
.t-land .nm p:last-child { justify-content: flex-end; color: var(--fg2); }
.t-land .nm em { font-style: normal; color: var(--fg); }
.t-land .nm b { font-weight: 600; }
`),
}
