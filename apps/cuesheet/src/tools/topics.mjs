// 토크 주제. 질문 하나를 화면 가득. 한 번 나온 질문은 다시 안 나옴
import { html, Frame, Field, Text, Panel, Listing, fit, useStage, useRef, useEffect, useFlip, item, px, u } from '../kit/ui.mjs'
import { randInt } from '../lib/rand.mjs'
import { norm } from '../lib/tally.mjs'
import { width100 } from '../lib/fit.mjs'
import { titleFit } from '../lib/title.mjs'
import PACKS, { SAY } from '../data/topics.mjs'

const NAME = '토크'
const SAID = '채팅에 답'
const OWN = ['오늘 방송은 어떻게 알고 왔나', '다음에 같이 하고 싶은 것', '스트리머한테 물어보고 싶던 것']
const KEYS = [...Object.keys(PACKS), 'mine']
/** 그 묶음의 질문 [번호, 글]. 직접 쓴 묶음은 번호 대신 id */
const bank = (s, k = s.pack) => (k === 'mine' ? s.mine.filter(x => x.t.trim()).map(x => [x.id, x.t.trim()]) : PACKS[k].list.map((t, i) => [i, t]))
const rest = (s, k = s.pack) => { const had = new Set(s.seen[k]); return bank(s, k).filter(([id]) => !had.has(id)) }
const pose = (s, [id, q]) => ({ ...s, q, cur: id, no: s.no + 1, box: [], seen: { ...s.seen, [s.pack]: [...(s.seen[s.pack] ?? []).filter(x => x !== id), id] } })
/** 다음 질문. 직접 쓴 것은 쓴 차례대로, 나머지는 섞어서 */
const draw = s => { const from = rest(s); return from.length ? pose(s, from[s.pack === 'mine' ? 0 : randInt(from.length)]) : { ...s, q: '', cur: null, no: s.no + 1, box: [] } }
const blank = () => ({ pack: 'light', seen: {}, mine: [], name: '', q: '', cur: null, no: 0, take: false, box: [] })
/** 한 줄에 들어갈 만큼만. 단어 중간에서 안 자름 */
const short = t => (t.length <= 40 ? t : t.slice(0, 41).replace(/\s*\S*$/, '') || t.slice(0, 40))
/** 웃음과 감탄만 있는 줄, 명령은 답이 아님 */
const answer = t => { const x = norm(t).replace(/\s+/g, ' '); const body = x.replace(/[ㄱ-ㅎㅏ-ㅣ\s.,!?~^;:]/g, ''); return x[0] !== '!' && ([...body].length > 1 || /\d/.test(body)) ? short(x) : null }

export default {
  id: 'topics',
  save: ['name', 'mine'],
  // cur 지금 질문의 번호, no 몇 번째로 띄웠나, seen 나온 것 { 묶음: [번호] }, box 최근 답 셋
  init: () => draw(blank()),
  demo: () => {
    const all = PACKS.light.list
    const s = { ...blank(), seen: { light: all.map((_, i) => i).filter(i => !SAY[all[i]]) }, take: true }
    const q = '나만 좋아하는 음식 조합'
    return { ...pose(s, [all.indexOf(q), q]), box: [['라면참새', '수박에 소금'], ['민트수달', '밥에 마요네즈랑 김치'], ['겨울딸기', '감튀를 아이스크림에 찍기']].map(([by, t], i) => ({ k: i, id: 'x' + i, by, t, at: 0 })) }
  },
  demoPress: [5200],
  demoMs: 9000,
  // 묶음 이름은 스트리머가 고르는 데만 씀. 시청자에게는 뜻을 모를 말
  view: s => ({ title: s.pack === 'mine' ? s.name : '', own: s.pack === 'mine', q: s.q, no: s.no, take: s.take, box: s.box.map(({ k, by, t }) => ({ k, by, t })) }),

  // 질문이 비었으면 답을 안 받음
  open: s => s.take && !!s.q.trim(),
  chat(s, m) {
    if (!s.take || !s.q.trim()) return s
    const t = answer(m.text)
    // 채팅이 몰려도 읽을 수 있게 1초에 하나쯤만 올림
    if (!t || m.at - (s.box.at(-1)?.at ?? 0) < 900) return s
    return { ...s, box: [...s.box.filter(x => x.id !== m.id), { k: (s.box.at(-1)?.k ?? 0) + 1, id: m.id, by: m.name, t, at: m.at }].slice(-3) }
  },
  say(s, rnd) { const l = SAY[s.q] ?? PACKS[s.pack]?.say ?? PACKS.light.say; return rnd() < .75 ? l[Math.floor(rnd() * l.length)] : null },
  rate: 1.6,

  acts: ({ get, set, sfx }) => ({
    next() { const s = get(); set(() => draw(s.pack === 'mine' && !bank(s).length ? { ...s, mine: OWN.map(t => item(t)) } : s)); sfx.pop() },
    again() { set(s => draw({ ...s, seen: { ...s.seen, [s.pack]: [] } })); sfx.pop() },
    pack(k) { set(s => (s.pack === k ? s : draw({ ...s, pack: k }))) },
    show(id) { set(s => pose(s, bank(s).find(x => x[0] === id) ?? [id, ''])) },
    take: () => set(s => ({ ...s, take: !s.take, box: [] })),
  }),
  side: { icon: 'list', tip: '질문' },
  Side({ s, act, close }) {
    const box = useRef()
    useEffect(() => { box.current?.querySelector('.cur')?.scrollIntoView({ block: 'nearest' }) }, [s.pack, s.cur])
    const had = new Set(s.seen[s.pack])
    return html`<${Panel} title="질문" close=${close}><div class="t-topics-s">
      <nav>${KEYS.map(k => html`<button type="button" key=${k} aria-pressed=${s.pack === k} onClick=${() => act.pack(k)}>${PACKS[k]?.name ?? '직접'}</button>`)}</nav>
      ${s.pack === 'mine' ? html`<${Listing} list=${s.mine} on=${mine => act.set({ mine })} hint="질문" cur=${s.cur} done=${x => had.has(x.id)} pick=${x => act.show(x.id)} />`
      : html`<ul class="lst" ref=${box} key=${s.pack}>${bank(s).map(([id, t]) => html`<li key=${id} class=${s.cur === id ? 'cur' : had.has(id) ? 'done' : ''}><button type="button" class="txtb" onClick=${() => act.show(id)}>${t}</button></li>`)}</ul>`}
    </div><//>`
  },
  bar: (s, a) => ({
    left: [{ icon: 'chat', tip: s.take ? '마감' : '답 받기', hot: s.take, on: a.take }],
    main: rest(s).length || !bank(s).length ? { label: '다음 질문', on: a.next } : { label: '처음부터', on: a.again },
  }),
  line: v => [{ t: v.q.trim() || v.title.trim() || NAME }],

  Stage({ v, act }) {
    const S = useStage()
    const row = S.mini ? 60 : 100
    const foot = v.take ? row * 3 : 0
    const h = S.ah - foot - (v.take ? (S.mini ? 24 : 56) : 0)
    return html`<${Frame} area cls="t-topics" title=${v.own ? html`<${Field} v=${{ name: v.title }} act=${act} k="name" def=${NAME} max=${20} cls="cut" style=${titleFit(S, v.title.trim() || NAME, { say: SAID })} />` : NAME} say=${SAID}>
      <div class="q pin" key=${v.no} style=${`height:${u(h)}`}><${Text} value=${v.q} on=${act && (q => act.set({ q }))} hint=${OWN[0]} w=${S.bw} h=${h} max=${S.mini ? 128 : S.tall ? 200 : 250} lh=${1.14} len=${120} /></div>
      ${v.take && html`<${Said} list=${v.box} row=${row} />`}
    <//>`
  },
  css: px(`
.t-topics .q { display: grid; align-content: end; }
.tall .t-topics .q { align-content: center; }
.t-topics ul { position: absolute; inset: auto 0 0; list-style: none; padding: 0; }
.t-topics li { display: flex; align-items: baseline; gap: 24u; border-bottom: var(--hair) solid var(--line); animation: pin .4s var(--ease); }
.t-topics li b { font-weight: 600; white-space: nowrap; }
.t-topics li span { font-size: 46u; font-weight: 600; letter-spacing: -.02em; color: var(--fg2); max-width: 34%; flex: none; }
.mini .t-topics li { gap: 14u; }
.mini .t-topics li span { font-size: 32u; }
.t-topics-s { display: grid; grid-template-rows: auto minmax(0, 1fr); min-height: 0; }
.t-topics-s nav { display: flex; flex-wrap: wrap; gap: 0 18px; padding: 0 24px 10px; }
.t-topics-s nav button { font-size: 17px; font-weight: 700; padding: 6px 0; color: var(--fg3); }
.t-topics-s nav button:hover, .t-topics-s nav [aria-pressed=true] { color: var(--fg); }
.t-topics-s .done .txtb:not(:hover) { color: var(--fg3); }
.t-topics-s .cur .txtb { color: var(--fg); }
`),
}

/** 최근 답 세 줄. 새 답은 아래에 */
function Said({ list, row }) {
  const S = useStage()
  const ref = useRef()
  useFlip(ref, list.map(x => x.k).join())
  const [name, gap] = S.mini ? [32, 16] : [46, 26]
  return html`<ul ref=${ref} style=${`height:${u(row * 3)}`}>${list.map(x => {
    const box = S.bw - gap - Math.min(S.bw * .34, width100(x.by, 600, -.02) * name / 100 + name * .2)
    return html`<li key=${x.k} data-k=${x.k} style=${`height:${u(row)};line-height:${u(row)}`}><b style=${`font-size:${u(fit(x.t, box, row * .56, 0, 600, -.04))}`}>${x.t}</b><span class="cut">${x.by}</span></li>`
  })}</ul>`
}
