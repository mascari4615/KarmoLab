// OX 서바이벌. 첫 문제에 답한 사람이 참가자, 틀리거나 안 내면 탈락
import { html, Frame, Fill, Text, Num, Remain, Win, Panel, Listing, clock, u, fit, fitWall, useStage, useNow, item, px } from '../kit/ui.mjs'
import { readOX, look, put, sift, flat } from '../lib/ox.mjs'
import { fakeName } from '../lib/chat.mjs'
import { shuffle } from '../lib/rand.mjs'
import DATA from '../data/ox.mjs'
import { LATE, retime } from '../lib/late.mjs'
import { toDraw } from '../lib/hand.mjs'

const HOLD = 2600   // 한 사람만 남으면 정답을 이만큼 보이고 이름으로
const FEW = 10      // 이만큼 남으면 사람 수 대신 이름
const base = () => shuffle(DATA).map(([t, a]) => item(t, { a }))
const nextOf = s => s.qs.find(x => x.t.trim() && !s.used[x.id])

/** 정답을 열고 맞은 사람만 남김 */
const settle = (s, ans, now) => ({ ...s, phase: 'done', ans, doneAt: now, alive: sift(s.now, p => (p.a === ans ? p.t : undefined)), left: s.n[ans], all: Math.max(s.all, s.n[0] + s.n[1]) })
/** 답을 안 적은 문제는 스트리머가 그 자리에서 O 와 X 를 고름 */
const shut = (s, now) => { const ans = readOX(s.q.a); return ans < 0 ? { ...s, phase: 'judge', endsAt: 0 } : settle(s, ans, now) }
/** 답한 사람이 적으면 이름. [O 쪽, X 쪽], 아직 많은 쪽은 null */
function names(s) {
  const was = s.wasFew
  if (!was && !(s.phase === 'done' && s.left <= FEW)) return null
  const r = [[], []]
  for (const [, p] of flat(s.now)) if (was || p.a === s.ans) r[p.a].push(p.t)
  return r.map((x, i) => (was || i === s.ans ? x : null))
}

export default {
  id: 'ox',
  save: ['qs', 'secs'],
  // now 이번 문제에 낸 답 { t 이름, a 0|1 }, n 낸 수 [O, X], alive 남은 사람 (null 이면 누구나), all 첫 문제 참가자
  init: () => ({ qs: base(), used: {}, q: null, no: 0, phase: 'ready', secs: 10, endsAt: 0, now: {}, n: [0, 0], ans: -1, doneAt: 0, alive: null, wasFew: false, left: 0, all: 0 }),
  demo: () => {
    let [alive, now, n, left] = [{}, {}, [0, 0], 0]
    for (let k = 0; k < 380; k++) if ((k * 7) % 10 < 4) {
      const id = 'demo:demo' + k
      const t = fakeName((k * 37) % 400)
      alive = put(alive, id, t)
      left++
      if ((k * 7) % 10 < 2) { const a = +(k % 5 > 2); now = put(now, id, { t, a }); n[a]++ }
    }
    const q = item('북극곰은 펭귄을 잡아먹고 산다', { a: 'X' })
    return { qs: [q, ...base()], used: { [q.id]: 1 }, q, no: 4, phase: 'open', secs: 10, endsAt: Date.now() + 7e3, now, n, ans: -1, doneAt: 0, alive, wasFew: false, left, all: 312 }
  },
  // 정답은 연 뒤에만, 이름은 열 명 아래로 남았을 때만
  view: s => ({ t: s.q?.t ?? '', no: s.no, phase: s.phase, secs: s.secs, endsAt: s.endsAt, n: s.n, left: s.alive && s.all ? s.left : null, all: s.all, ans: s.phase === 'done' ? s.ans : -1, names: s.q && names(s), who: s.phase === 'win' ? flat(s.alive)[0]?.[1] : '' }),
  demoPress: [5200],
  demoMs: 9000,

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open' || (s.alive && !look(s.alive, m.id))) return s
    const a = readOX(m.text)
    const was = look(s.now, m.id)
    if (a < 0 || was?.a === a) return s
    const n = [...s.n]
    n[a]++
    if (was) n[was.a]--
    return { ...s, n, now: put(s.now, m.id, { t: m.name?.trim() || '익명', a }) }
  },
  // 연습 채팅: 셋 중 둘쯤 맞힘. 아직 답 안 한 사람만
  say(s, rnd, uid) {
    if (s.phase !== 'open') return null
    const id = 'demo:demo' + uid
    if ((s.alive && !look(s.alive, id)) || look(s.now, id) || rnd() < .1) return null
    const a = Math.max(0, readOX(s.q.a))
    return ['O', 'X'][rnd() < .68 ? a : 1 - a]
  },
  rate: 44,
  tick(s, now, room, act) {
    if (s.phase === 'open' && s.endsAt && now >= s.endsAt + LATE) { act.sfx.hit(); return shut(s, now) }
    if (s.phase === 'done' && s.left === 1 && s.all > 1 && now >= s.doneAt + HOLD) return { ...s, phase: 'win' }
    return s
  },

  acts: ({ get, set, room, go, sfx }) => {
    const ask = (q, alive) => {
      let s = get()
      // 문제를 다 지웠으면 기본 문제로
      if (!q && !s.qs.some(x => x.t.trim())) s = { ...s, qs: base(), used: {} }
      const fresh = q ?? nextOf(s) ?? s.qs.find(x => x.t.trim())
      // 다 냈으면 처음 문제부터 다시
      const used = q || nextOf(s) ? s.used : {}
      set({ qs: s.qs, q: fresh, used: { ...used, [fresh.id]: 1 }, no: s.no + 1, phase: 'open', endsAt: s.secs ? Date.now() + s.secs * 1000 : 0, now: {}, n: [0, 0], ans: -1, alive, wasFew: !!alive && s.left <= FEW })
    }
    const zero = { phase: 'ready', q: null, no: 0, alive: null, wasFew: false, left: 0, all: 0, now: {}, n: [0, 0], ans: -1, endsAt: 0 }
    return {
      next: () => ask(null, get().phase === 'done' && get().left ? get().alive : null),
      pick: q => { const s = get(); ask(q, s.phase === 'done' && s.left ? s.alive : s.phase === 'win' ? null : s.alive) },
      revive: () => ask(null, null),
      close() { set(shut(get(), Date.now())); if (get().phase === 'done') sfx.hit() },
      judge(ans) { set(settle(get(), ans, Date.now())); sfx.hit() },
      again: () => set(zero),
      // 새로 넣은 문제가 먼저 나오게 앞으로
      list(list) {
        const s = get()
        const had = new Set(s.qs.map(x => x.id))
        const qs = [...list.filter(x => !had.has(x.id)), ...list.filter(x => had.has(x.id))]
        set({ qs, q: s.q && (qs.find(x => x.id === s.q.id) ?? s.q) })
      },
      mix: () => set({ qs: shuffle(get().qs) }),
      base: () => set({ qs: base(), used: {} }),
      toDraw() { toDraw({ room, go }, flat(get().alive).map(([id, t]) => ({ id, t }))) },
    }
  },
  side: { icon: 'list', tip: '문제' },
  Side: ({ s, act, close }) => html`<${Panel} title="문제" n=${s.qs.length} close=${close} acts=${[
    s.qs.length ? { icon: 'shuffle', tip: '섞기', on: act.mix } : { icon: 'book', tip: '기본 문제', on: act.base },
    { icon: 'trash', tip: '모두 지우기', on: () => act.list([]), off: !s.qs.length },
  ]}><${Listing} list=${s.qs} on=${act.list} hint="문제 | 답" sub=${{ k: 'a', hint: 'O X', secret: true }} cur=${s.q?.id} done=${x => !!s.used[x.id]} pick=${act.pick} tip="이 문제 내기" /><//>`,
  bar(s, a) {
    const opts = [{ label: '제한 시간', v: s.secs, seg: [[5, '5초'], [10, '10초'], [20, '20초'], [0, '없음']], on: secs => a.set(retime(s.phase === 'open', secs)) }]
    const back = { icon: 'reset', tip: '처음으로', on: a.again }
    if (s.phase === 'ready') return { main: { label: '시작', on: a.next }, opts }
    if (s.phase === 'open') return { left: [back], main: { label: '마감', on: a.close }, opts }
    if (s.phase === 'judge') return { left: [back], main: [{ label: 'O', on: () => a.judge(0) }, { label: 'X', on: () => a.judge(1) }], opts }
    if (s.phase === 'win') return { main: { label: '새 게임', on: a.again }, opts }
    return {
      left: [back, s.left > 0 && { icon: 'heart', tip: '모두 부활', on: a.revive }],
      // 아무도 답하지 않은 문제 뒤에는 부활할 사람도 없음
      main: s.left || !s.all ? { label: nextOf(s) || !s.qs.some(x => x.t.trim()) ? '다음 문제' : '처음 문제부터', on: a.next } : { label: '모두 부활', on: a.revive },
      right: s.left > 1 ? [{ word: '추첨', tip: '남은 사람 중에서', on: a.toDraw }] : [],
      opts,
    }
  },
  line: v => (v.phase === 'win' ? [{ t: v.who, on: true }] : v.phase === 'ready' ? [{ t: 'OX 서바이벌' }] : [{ t: v.t, v: v.ans < 0 ? (v.endsAt ? clock(Math.max(0, v.endsAt - Date.now())) : '') : 'OX'[v.ans], on: v.ans >= 0 }]),

  Stage({ v }) {
    const S = useStage()
    const now = useNow(v.phase === 'open' && v.endsAt > 0, 100)
    if (v.phase === 'win') return html`<${Win} title="OX 서바이벌" t=${v.who} sub=${`${v.all.toLocaleString('ko-KR')}명 중 마지막`} />`
    const ready = v.phase === 'ready'
    // 위가 문제, 줄어드는 띠, 아래가 O 와 X. 띠와 두 칸은 화면 끝까지
    const top = ready ? 0 : S.ah * (S.tall ? (v.names ? .34 : .4) : .5)
    const pad = ready ? 0 : S.mini ? 34 : 70
    const low = S.ah - top - pad
    const cw = S.w / 2 - S.pad * 1.5
    // 이름이 나오면 이름이 주인공이라 표시를 줄임
    const m = Math.min(low, cw * (ready ? .82 : v.names ? (S.tall ? .32 : .22) : S.tall ? .7 : .42))
    const by = S.mini ? 26 : 56
    const box = S.tall ? { w: cw, h: low - m - by } : { w: cw - m - by, h: low }
    // 두 쪽 이름의 글자 크기를 같게, 긴 이름도 한 칸 안에
    const lo = S.mini ? 34 : 48
    const fs = v.names && Math.min(...v.names.filter(x => x?.length).map(x => Math.min(fitWall(x, box.w * .99, box.h, S.mini ? 64 : 120, lo), ...x.map(t => fit(t, box.w * .99, 120, lo, 600, -.03)))))
    const wide = v.n.map(n => n.toLocaleString('ko-KR').replace(/\d/g, '0')).sort((a, b) => b.length - a.length)[0]
    const sum = v.n[0] + v.n[1]
    return html`<${Frame} area cls="t-ox" title=${ready ? 'OX 서바이벌' : html`문제 ${v.no}${v.left != null && html`<span class="d2 left"><${Num} v=${v.left} />명 남음</span>`}`} say="채팅에 O나 X" side=${v.phase === 'open' && v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`}>
      ${!ready && html`<div class="q" style=${`height:${u(top - (S.mini ? 30 : 56))}`}><${Text} value=${v.t} w=${S.bw} h=${top - (S.mini ? 30 : 56)} max=${S.h * .24} lh=${1.16} /></div>`}
      ${v.phase === 'open' && v.endsAt > 0 && html`<i class="ln on time" style=${`top:${u(top)};--p:${Math.max(0, v.endsAt - now) / (v.secs * 1000)}`} />`}
      <div class="cells" style=${`top:${u(top)}`}>${[0, 1].map(i => {
        const [win, lost] = [v.ans === i, v.ans >= 0 && v.ans !== i]
        const list = v.names?.[i]
        return html`<div key=${i} class=${(win ? 'won ' : '') + (lost ? 'd3' : '')}><${Fill} by="y" p=${win ? 1 : lost || !sum ? 0 : v.n[i] / sum} on=${win}>
          <div class=${'in1' + (ready ? ' mid' : '')} style=${`gap:${u(by)};height:${u(low + pad)};padding-top:${u(pad)}`}><${Mark} x=${i === 1} m=${m} />
          ${ready ? null : list?.length ? html`<div class="wall" style=${`font-size:${u(fs)}`}>${list.map((t, k) => html`<span key=${k + t} class="cut">${t}</span>`)}</div>`
          : html`<b style=${`font-size:${u(fit(wide, box.w, Math.min(box.h * 1.1, S.h * .26)))}`}><${Num} v=${v.n[i]} /></b>`}</div><//></div>`
      })}</div>
    <//>`
  },
  css: px(`
.t-ox .mk { fill: none; stroke: currentColor; stroke-width: 17; flex: none; }
.t-ox .left { margin-left: .5em; }
.t-ox .q { position: absolute; inset: 0 0 auto; display: grid; align-content: center; }
.t-ox .time { position: absolute; z-index: 1; left: calc(var(--pad) * -1); right: calc(var(--pad) * -1); }
.t-ox .time::after { transition: transform .12s linear; }
.t-ox .cells { position: absolute; inset: 0 calc(var(--pad) * -1) -140u; display: grid; grid-template-columns: 1fr 1fr; gap: 8u; }
.mini .t-ox .cells { bottom: -40u; gap: 6u; }
.t-ox .cells > div { min-width: 0; min-height: 0; transition: color .3s; }
.t-ox .cells .f0, .t-ox .cells .f1 { padding: 0 calc(var(--pad) * .5) 0 var(--pad); }
.t-ox .cells .won .f1 { animation: oxup .5s cubic-bezier(.6, 0, .1, 1); }
@keyframes oxup { from { clip-path: inset(100% 0 0); } to { clip-path: inset(0); } }
.t-ox .in1 { display: flex; align-items: center; min-width: 0; }
.t-ox .cells b { font-weight: 600; line-height: .76; letter-spacing: -.045em; }
.t-ox .wall { position: static; color: inherit; letter-spacing: -.03em; align-content: center; min-width: 0; flex: 1; }
.tall .t-ox .in1 { flex-direction: column; align-items: flex-start; }
.t-ox .cells b { margin-left: -.04em; }
.tall .t-ox .wall { flex: none; width: calc(100% + .28em); }
@media (prefers-reduced-motion: reduce) { .t-ox .cells .won .f1 { animation: none; } }
`),
}

/** 무대에 그리는 O 와 X. 글꼴의 글자보다 굵고 크기가 서로 같음 */
const Mark = ({ x, m }) => html`<svg class="mk" viewBox="0 0 100 100" role="img" aria-label=${x ? 'X' : 'O'} style=${`width:${u(m)};height:${u(m)}`}>${x ? html`<path d="M10 10 90 90M90 10 10 90" />` : html`<circle cx="50" cy="50" r="41.5" />`}</svg>`
