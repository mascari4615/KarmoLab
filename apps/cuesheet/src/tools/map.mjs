// 시청자 지도. 사는 곳을 치면 우리나라 모양대로 놓인 이름이 사람 수만큼 커짐
import { html, Frame, Rows, Split, Num, u, useStage, useMemo, px } from '../kit/ui.mjs'
import { leaders } from '../lib/tally.mjs'
import { shares } from '../lib/share.mjs'
import { place, readPlace } from '../lib/map.mjs'
import { PLACES } from '../data/map.mjs'

const WIDE = 1.36   // 지도의 가로와 세로
const name = i => PLACES[i][0]
/** 연습 채팅이 치는 말. 사람 많은 곳일수록 자주 */
const SAY = [
  [19, ['서울', '서울 강남', '마포구', '서울이요', '노원', '관악구']], [6, ['인천', '송도', '인천 부평']], [26, ['경기', '경기 수원', '분당', '일산', '부천이요', '용인', '경기도 광주']],
  [3, ['강원', '춘천', '원주']], [3, ['청주', '충북']], [4, ['천안', '충남 아산']], [1, ['세종']], [3, ['대전', '대전 유성구']], [3, ['전주', '전북']], [3, ['여수', '전남 순천']], [3, ['광주', '광주 북구']],
  [5, ['포항', '경북 구미', '경주']], [6, ['창원', '김해', '경남 진주']], [5, ['대구', '대구 수성구']], [2, ['울산']], [8, ['부산', '부산 해운대', '!지역 부산']], [2, ['제주', '서귀포']], [2, ['일본', '캐나다', '해외']],
]
const ALL = SAY.reduce((a, [n]) => a + n, 0)
const order = counts => counts.map((n, i) => ({ i, n })).filter(x => x.n).sort((a, b) => b.n - a.n || a.i - b.i)

export default {
  id: 'map',
  // at { 사람: 시도 번호 }. 마지막에 친 곳 하나만
  init: () => ({ at: {}, phase: 'edit' }),
  demo() {
    const at = {}
    let k = 0
    ;[38, 10, 51, 5, 5, 7, 1, 6, 6, 5, 6, 9, 12, 11, 4, 19, 3, 4].forEach((n, i) => { for (let j = 0; j < n; j++) at['x' + k++] = i })
    return { at, phase: 'open' }
  },
  view(s) { const counts = Array(PLACES.length).fill(0); for (const id in s.at) counts[s.at[id]]++; return { phase: s.phase, counts, size: counts.reduce((a, b) => a + b, 0) } },
  demoMs: 8000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const i = readPlace(m.text)
    return i < 0 || s.at[m.id] === i ? s : { ...s, at: { ...s.at, [m.id]: i } }
  },
  say(s, rnd) {
    if (rnd() > .8) return null
    let k = rnd() * ALL
    const [, ws] = SAY.find(([n]) => (k -= n) < 0) ?? SAY[0]
    return ws[Math.floor(rnd() ** 1.6 * ws.length)]
  },
  rate: 12,
  line(v) { const pct = shares(v.counts); const list = order(v.counts).slice(0, 2); return list.length ? list.map((x, k) => ({ t: name(x.i), v: pct[x.i] + '%', on: !k })) : [{ t: '시청자 지도' }, v.phase === 'open' && { v: '채팅에 내 지역' }] },

  acts: ({ get, set, sfx }) => ({
    start: () => set({ at: {}, phase: 'open' }),
    close() { const any = Object.keys(get().at).length > 0; set(s => ({ ...s, phase: any ? 'done' : 'edit' })); if (any) sfx.hit() },
    more: () => set(s => ({ ...s, phase: 'open' })),
    again: () => set({ at: {}, phase: 'edit' }),
  }),
  bar: (s, a) => ({
    main: s.phase === 'edit' ? { label: '시작', on: a.start } : s.phase === 'open' ? { label: '마감', on: a.close } : { label: '새 지도', on: a.again },
    right: [s.phase === 'done' && { word: '이어 받기', tip: '지금 지도에 더하기', on: a.more }],
  }),

  Stage({ v }) {
    const S = useStage()
    const pct = shares(v.counts)
    const tops = leaders(v.counts)
    const best = tops.length > 3 ? [] : tops
    const list = order(v.counts).filter(x => pct[x.i]).slice(0, 5)
    // 폭이 넓어도 지도는 우리나라 비율까지만
    const land = Math.min(.62, (S.ah * WIDE) / (S.bw - (S.mini ? 50 : 120)))
    const rows = v.size ? list.map(x => ({ id: name(x.i), t: name(x.i), r: pct[x.i] + '%' })) : ['부산', '경기 수원', '강릉', '제주', '해외'].map(t => ({ id: t, t, r: '', dim: true }))
    const map = (w, h) => html`<${Land} counts=${v.counts} best=${best} w=${w} h=${h} />`
    return html`<${Frame} area flip=${v.phase === 'done'} cls="t-map" title="시청자 지도" say="채팅에 내 지역" right=${v.size > 0 && html`<${Num} v=${v.size} />명`}>
      <${Split} at=${S.tall ? .62 : land} a=${map} b=${(w, h) => html`<${Rows} w=${w} h=${h} max=${Math.min(S.h * .085, w * .13)} rows=${rows} />`} />
    <//>`
  },
  css: px(`
:where(.t-map .rws *) { letter-spacing: -.03em; }
.t-map .land { position: absolute; left: 0; top: 0; }
.t-map .land b { position: absolute; transform: translate(-50%, -50%); font-weight: 600; letter-spacing: -.045em; line-height: 1; white-space: nowrap; transition: left .6s var(--ease), top .6s var(--ease), font-size .6s var(--ease), color .3s; }
.t-map .land .k { background: var(--key); color: var(--on); text-shadow: none; box-shadow: 0 0 0 .07em var(--key); z-index: 1; }
`),
}

/** 이름으로 된 지도 */
function Land({ counts, best, w, h }) {
  const S = useStage()
  const W = Math.min(w, h * WIDE)
  const H = Math.min(h, w * 1.15)
  const at = useMemo(() => place(counts, W, H, { lo: Math.max(S.mini ? 34 : 48, H * .08), hi: H * .25, same: H * .096 }), [counts.join(), W, H])
  return html`<div class="land" style=${`width:${u(W)};height:${u(H)}`}>${at.map((p, i) => html`<b key=${i} class=${best.includes(i) ? 'k' : counts[i] ? '' : 'd3'} style=${`left:${u(p.x)};top:${u(p.y)};font-size:${u(p.fs)}`}>${name(i)}</b>`)}</div>`
}
