// 찬반 줄다리기. 채팅이 양쪽에서 매듭을 끌고, 끝에 닿으면 그 자리에서 승리
import { html, Frame, Field, Text, TimeEdit, Remain, Win, Num, u, fitPara, useStage, useNow, px } from '../kit/ui.mjs'
import { percents, readChoice } from '../lib/tally.mjs'
import { toDraw } from '../lib/hand.mjs'
import { LATE } from '../lib/late.mjs'
import { blanks } from '../lib/blank.mjs'
import { titleFit } from '../lib/title.mjs'

const HINT = ['찬성', '반대']
const WARM = 8000   // 이보다 빨리는 안 끝남
const SNAP = 900    // 이긴 쪽으로 다 끌려간 모습을 보이고 결과로

/** 매듭 자리. -1 왼쪽 끝, 1 오른쪽 끝
 *  - 사람이 많을수록 줄이 무거움. 열 명이든 이천 명이든 비슷한 빠르기
 *  - 한 표씩이면 8 대 2 에서 끝에 닿음. 막 시작했을 때는 조금만 움직임 */
export function pull({ n, size, each, at }, now) {
  const need = Math.max(12, size * (each ? 1.2 : .6))
  return Math.max(-1, Math.min(1, (n[1] - n[0]) / need)) * Math.min(1, Math.max(0, (now - at) / WARM))
}
const size = s => Object.keys(s.by).length
const lead = s => Math.sign(s.n[1] - s.n[0])
/** 이긴 쪽 번호. 같으면 -1 */
const end = s => ({ ...s, phase: 'done', side: lead(s) ? (lead(s) + 1) / 2 : -1, doneAt: Date.now() })

export default {
  id: 'tug',
  digits: true,
  save: ['title', 'a', 'b', 'each', 'secs'],
  // n 지금까지 끈 수 [왼쪽, 오른쪽], by { 사람: { t 이름, i 마지막에 끈 쪽 } }, last 연장 (한 칸이라도 앞서면 끝)
  init: () => ({ title: '', a: '', b: '', each: false, n: [0, 0], by: {}, phase: 'ask', secs: 30, at: 0, endsAt: 0, last: false, side: -1, doneAt: 0 }),
  demo: () => {
    const by = Object.fromEntries(Array.from({ length: 48 }, (_, k) => ['x' + k, { t: '', i: +(k > 28) }]))
    return { title: '탕수육', a: '부먹', b: '찍먹', each: false, n: [29, 19], by, phase: 'open', secs: 30, at: Date.now() - 9e3, endsAt: Date.now() + 21e3, last: false, side: -1, doneAt: 0 }
  },
  view: ({ by, ...s }) => ({ ...s, size: size({ by }) }),
  demoPress: [5400],
  demoMs: 9000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const i = readChoice(m.text, [s.a, s.b])
    const had = s.by[m.id]?.i
    if (i < 0 || (!s.each && had === i)) return s
    const n = [...s.n]
    n[i]++
    if (!s.each && had != null) n[had]--
    return { ...s, n, by: had === i ? s.by : { ...s.by, [m.id]: { t: m.name, i } } }
  },
  // 연습 채팅: 힘이 이쪽저쪽으로 오감
  say(s, rnd) { const k = s.n[0] + s.n[1]; return rnd() < .84 ? (rnd() < .5 + .34 * Math.sin(k / 26) ? '1' : '2') : null },
  rate: 14,
  tick(s, now, room, act) {
    if (s.phase !== 'open') return s
    const over = s.last ? lead(s) !== 0 : Math.abs(pull({ ...s, size: size(s) }, now)) >= 1 || (s.endsAt > 0 && now >= s.endsAt + LATE)
    if (!over) return s
    // 시간이 다 됐는데 비기면 먼저 앞서는 쪽이 이김
    if (!lead(s)) return { ...s, last: true, endsAt: 0 }
    act?.sfx.hit()
    return end(s)
  },

  acts: ({ get, set, room, go, sfx }) => ({
    start() {
      const s = get()
      const now = Date.now()
      const eg = blanks([s.a, s.b], HINT)
      set({ a: s.a.trim() || eg[0], b: s.b.trim() || eg[1], n: [0, 0], by: {}, phase: 'open', at: now, endsAt: s.secs ? now + s.secs * 1000 : 0, last: false, side: -1 })
    },
    close() {
      const s = get()
      if (!s.n[0] && !s.n[1]) return set({ phase: 'ask', endsAt: 0, last: false })
      if (!lead(s) && !s.last) return set({ last: true, endsAt: 0 })
      set(end(s))
      sfx.hit()
    },
    more() { set({ endsAt: Math.max(Date.now(), get().endsAt) + 30e3 }) },
    again: () => set({ phase: 'ask', n: [0, 0], by: {}, endsAt: 0, last: false, side: -1 }),
    draw() { const s = get(); toDraw({ room, go }, Object.entries(s.by).filter(([, p]) => p.i === s.side).map(([id, p]) => ({ id, t: p.t }))) },
  }),
  bar: (s, a) => ({
    main: s.phase === 'ask' ? { label: '시작', on: a.start } : s.phase === 'open' ? { label: '마감', on: a.close } : { label: '새 대결', on: a.again },
    right: s.phase === 'open' && s.endsAt ? [{ word: '+30초', tip: '시간 더 주기', on: a.more }] : s.phase === 'done' && s.side >= 0 ? [{ word: '추첨', tip: '이긴 쪽에서', on: a.draw }] : [],
    opts: [
      { label: '당기기', v: s.each, seg: [[false, '한 사람 한 표'], [true, '칠 때마다 한 칸']], on: each => a.set({ each }) },
      { label: '제한 시간', v: s.secs, seg: [[30, '30초'], [60, '1분'], [0, '없음']], on: secs => a.set({ secs }) },
    ],
  }),

  line(v) {
    const p = percents(v.n)
    if (v.phase === 'done' && v.side >= 0) return [{ t: v.title.trim(), v: v.side ? v.b : v.a, on: true }]
    const eg = blanks([v.a, v.b], HINT)
    return [v.a, v.b].map((t, i) => ({ t: `${i + 1} ${t || eg[i]}`, v: v.phase === 'ask' ? null : p[i] + '%', p: v.phase === 'ask' ? null : p[i] / 100, on: v.n[i] > v.n[1 - i] }))
  },

  Stage({ v, act }) {
    const S = useStage()
    const done = v.phase === 'done'
    const won = done && v.side >= 0
    const snap = won && Date.now() < v.doneAt + SNAP
    const now = useNow(v.phase === 'open' || snap, 100)
    const edit = act && v.phase === 'ask'
    const eg = blanks([v.a, v.b], HINT)
    const say = v.each ? '채팅에 1이나 2 연타' : '채팅에 1이나 2'
    const title = html`<${Field} v=${v} act=${act} k=title ...${edit ? { hint: '무엇을 겨룰까' } : { def: '줄다리기' }} max=${40} cls="cut" style=${titleFit(S, v.title.trim() || '무엇을 겨룰까', { say, side: '0:00' })} />`
    if (done && !snap) { const p = percents(v.n); return html`<${Win} title=${title} t=${won ? (v.side ? v.b : v.a) : '무승부'} sub=${won ? `${p[v.side]}% 대 ${p[1 - v.side]}%` : `${v.a} 대 ${v.b}`} right=${`${v.size.toLocaleString('ko-KR')}명`} />` }
    const p = v.phase === 'open' ? pull(v, now) : won ? v.side * 2 - 1 : 0
    const H = S.tall ? Math.min(S.ah, S.bw * 1.15) : S.ah
    const box = { w: (S.bw - (S.mini ? 40 : 80)) / 2.05, h: (H * .63) / 1.25, max: S.h * .27, lh: 1.12 }
    const total = v.n[0] + v.n[1]
    const [from, to] = [Math.min(50, 50 + p * 50), Math.max(50, 50 + p * 50)]
    const ends = html`<b>1</b><b>2</b>`
    return html`<${Frame} area cls="t-tug" title=${title} say=${say}
      side=${v.phase === 'ask' ? html`<${TimeEdit} secs=${v.secs} on=${act && (secs => act.set({ secs }))} />` : v.last ? '연장' : v.endsAt > 0 && !done && html`<${Remain} at=${v.endsAt} />`}
      right=${v.size > 0 && html`<${Num} v=${v.size} />명`}>
      <div class="tug" style=${`height:${u(H)}`}>
        ${[v.a, v.b].map((t, i) => {
          const q = i ? p : -p
          // 커져도 두 이름의 밑줄이 나란하게, 글자 밑을 축으로
          const foot = fitPara(t || eg[i], box.w, box.h, { ...box, min: S.mini ? 34 : 48 }) * .1
          return html`<div key=${i} class=${'n' + (i ? ' r' : '') + (total && q < 0 ? ' d2' : '')} style=${`transform-origin:${i * 100}% calc(100% - ${u(foot)});transform:scale(${q > 0 ? 1 + q * .25 : 1 + q * .2})`}>
            <${Text} value=${t} on=${edit && (x => act.set({ [i ? 'b' : 'a']: x }))} hint=${eg[i]} ...${box} len=${40} /></div>`
        })}
        <div class="rope" style=${`font-size:${u(H * .125)}`}>
          <div>${ends}</div><div class="inv" data-over aria-hidden="true" style=${`clip-path:inset(0 ${100 - to}% 0 ${from}%)`}>${ends}</div>
          <i class="mid" /><i class="knot" style=${`left:${50 + p * 50}%`} />
        </div>
      </div>
    <//>`
  },
  // 줄은 화면 끝에서 끝까지. 가운데에서 매듭까지가 뒤집힘
  css: px(`
.t-tug .tug { position: absolute; inset: 0 0 auto; }
/* 이름과 줄은 이 칸의 아래쪽에 몰려 있어 눈에 보이는 가운데는 위에서 62% */
.tall .t-tug .tug { top: 50%; transform: translateY(-62%); }
.t-tug .n { position: absolute; left: 0; bottom: 33%; transition: transform .5s var(--ease), color .3s; }
.t-tug .r { left: auto; right: 0; text-align: right; }
.t-tug .txt { text-align: inherit; }
.t-tug .rope { position: absolute; left: calc(var(--pad) * -1); right: calc(var(--pad) * -1); bottom: 5%; height: 17%; }
.t-tug .rope > div { position: absolute; inset: 0; background: var(--fill); display: flex; align-items: center; justify-content: space-between; padding: 0 var(--pad); }
.t-tug .rope > .inv { background: var(--bg); transition: clip-path .5s var(--ease); }
.t-tug .rope b { font-weight: 600; line-height: 1; letter-spacing: 0; }
.t-tug .mid { position: absolute; left: 50%; top: 0; bottom: 0; width: var(--hair); margin-left: calc(var(--hair) / -2); background: var(--fg3); }
.t-tug .knot { position: absolute; top: -28%; bottom: -28%; width: 52u; margin-left: -26u; background: var(--key); transition: left .5s var(--ease); }
.mini .t-tug .knot { width: 34u; margin-left: -17u; }
`),
}
