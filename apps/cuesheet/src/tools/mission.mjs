// 미션. 지금 하는 것이 화면 가득, 끝나면 성공과 실패
import { html, Only, Frame, Field, Text, Rows, Win, Remain, TimeEdit, Panel, Listing, IcBtn, useStage, item, clock, px } from '../kit/ui.mjs'
import { cmd } from '../lib/words.mjs'
import { fits } from '../lib/crop.mjs'

const make = (t, m) => item(t, { bet: '', st: '', ...m })
const HINT = ['맨손으로 보스 잡기', '한 판 동안 말 안 하기', '다음 판 1등 하기']
const WORD = '!미션'
const wordOf = s => s.word.trim() || WORD
const nextOf = s => s.list.find(x => !x.st && x.t.trim())
const won = n => n.toLocaleString('ko-KR') + '원'
/** 걸린 것과 신청한 사람. 이름표와 함께 적어 무엇인지 알게 */
const Meta = ({ x }) => html`<span class="meta">${x.bet && html`<span><i>걸린 것</i>${x.bet}</span>`}${x.by && html`<span><i>신청</i>${x.by}</span>`}</span>`

export default {
  id: 'mission',
  save: ['list', 'secs', 'word'],
  // phase list 목록 | run 하는 중 | end 결과. cur 지금 미션, box 채팅이 신청한 것
  init: () => ({ list: [], phase: 'list', cur: null, secs: 0, endsAt: 0, word: WORD, take: false, box: [] }),
  demo: () => { const list = [make('맨손으로 보스 잡기', { bet: '치킨 두 마리' }), make('다음 판 1등 하기', { bet: '3만원' }), make('한 판 동안 말 안 하기', { bet: '노래 한 곡', st: 'ok' })]; return { list, phase: 'run', cur: list[0].id, secs: 1200, endsAt: Date.now() + 754e3, word: WORD, take: false, box: [] } },
  view: s => ({ list: s.list.filter(x => x.t.trim()), phase: s.phase, cur: s.cur, secs: s.secs, endsAt: s.endsAt, word: s.word, take: s.take }),
  open: s => s.take,
  chat(s, m) {
    if (!s.take) return s
    const t = cmd(m.text, wordOf(s))
    if (!t || s.box.filter(x => x.uid === m.id).length >= 3) return s
    return { ...s, box: [...s.box, { id: s.box.length ? s.box.at(-1).id + 1 : 1, uid: m.id, by: m.name, t: t.slice(0, 60), pay: m.pay }].slice(-200) }
  },
  say: (s, rnd) => (rnd() < .1 ? wordOf(s) + ' ' + ['물 한 컵 원샷', '사투리로 5분', '점프 금지', '웃으면 노래', '왼손으로 한 판', '존댓말만 쓰기'][Math.floor(rnd() * 6)] : null),
  rate: 4,
  tick: (s, now, room, act) => { if (s.phase !== 'run' || !s.endsAt || now < s.endsAt) return s; act.sfx.end(); return { ...s, phase: 'end', endsAt: 0, list: s.list.map(x => (x.id === s.cur ? { ...x, st: 'no' } : x)) } },
  acts: ({ get, set, sfx }) => ({
    list: list => set({ list }),
    start(id) {
      const s = get()
      const list = s.list.some(x => x.t.trim()) ? s.list : HINT.map(t => make(t))
      const x = list.find(y => y.id === id) ?? nextOf({ list })
      if (!x) return
      set({ list: list.map(y => (y === x ? { ...y, st: '' } : y)), phase: 'run', cur: x.id, endsAt: s.secs ? Date.now() + s.secs * 1000 : 0 })
    },
    end(st) { set(s => ({ ...s, phase: 'end', endsAt: 0, list: s.list.map(x => (x.id === s.cur ? { ...x, st } : x)) })); st === 'ok' ? sfx.hit() : sfx.end() },
    back: () => set({ phase: 'list', cur: null, endsAt: 0 }),
    again: () => set(s => ({ ...s, phase: 'list', cur: null, list: s.list.map(x => ({ ...x, st: '' })) })),
    take: x => set(s => ({ ...s, box: s.box.filter(y => y.id !== x.id), list: [...s.list, make(x.t, { bet: x.pay ? won(x.pay) : '', by: x.by })] })),
    drop: id => set(s => ({ ...s, box: s.box.filter(y => y.id !== id) })),
  }),
  side: { icon: 'flag', tip: '미션 목록' },
  Side: ({ s, act, close }) => html`<${Panel} title="미션" n=${s.list.length} close=${close} acts=${[{ icon: 'chat', tip: `채팅 신청 받기 (${wordOf(s)})`, on: () => act.set({ take: !s.take }), hot: s.take }]}>
    ${s.box.length > 0 && html`<ul class="lst box">${s.box.map(x => html`<li key=${x.id}><div><span>${x.t}</span><span class="sub">${x.by}${x.pay > 0 && ` ${won(x.pay)}`}</span></div><${IcBtn} n="close" tip="빼기" on=${() => act.drop(x.id)} /><${IcBtn} n="check" tip="받기" on=${() => act.take(x)} /></li>`)}</ul>`}
    <${Listing} list=${s.list} on=${act.list} hint="미션" make=${make} sub=${{ k: 'bet', hint: '걸린 것' }} cur=${s.cur} done=${x => !!x.st} pick=${x => act.start(x.id)} tip="시작" /><//>`,
  bar(s, a) {
    const opts = [{ label: '채팅 신청 받기', v: s.take, on: take => a.set({ take }) }]
    const back = { icon: 'back', tip: '목록으로', on: a.back }
    if (s.phase === 'run') return { left: [back], main: [{ label: '성공', on: () => a.end('ok') }, { label: '실패', on: () => a.end('no') }], opts }
    const more = nextOf(s)
    const st = s.list.find(x => x.id === s.cur)?.st
    return {
      left: s.phase === 'end' ? [back] : [{ icon: 'reset', tip: '처음으로', on: a.again, off: s.list.every(x => !x.st) }],
      main: more || !s.list.some(x => x.t.trim()) ? { label: s.phase === 'end' ? '다음 미션' : '시작', on: () => a.start() } : { label: '처음부터', on: a.again },
      // 시간이 다 돼 실패로 넘어간 것도 바로잡게
      right: s.phase === 'end' ? [{ word: st === 'ok' ? '실패로' : '성공으로', tip: '결과 바꾸기', on: () => a.end(st === 'ok' ? 'no' : 'ok') }] : [],
      opts,
    }
  },
  line(v) {
    const x = v.list.find(y => y.id === v.cur)
    if (v.phase === 'run' && x) return [{ t: x.t, v: v.endsAt ? clock(Math.max(0, v.endsAt - Date.now())) : x.bet }]
    if (v.phase === 'end' && x) return [{ t: x.t, v: x.st === 'ok' ? '성공' : '실패', on: x.st === 'ok' }]
    return [v.list.length ? { t: '미션', v: v.list.filter(y => !y.st).length + '개' } : { v: '미션' }, v.take && { t: `채팅에 ${wordOf(v)}` }]
  },
  Stage({ v, act }) {
    const S = useStage()
    const x = v.list.find(y => y.id === v.cur)
    const say = html`채팅에 <${Field} v=${v} act=${act} k="word" def=${WORD} max=${10} />`
    const meta = x && (x.bet || x.by) && html`<${Meta} x=${x} />`
    if (v.phase === 'end' && x) return html`<${Win} cls="t-mission" title="미션" side=${S.open && html`<span class="say">채팅에 ${wordOf(v)}</span>`} t=${x.st === 'ok' ? '성공' : '실패'} sub=${html`${x.t}${meta}`} />`
    if (v.phase === 'run' && x) {
      const foot = !meta ? 0 : S.mini ? 84 : S.tall && x.bet && x.by ? 222 : 132
      return html`<${Frame} area cls="t-mission" title="미션" say=${say} side=${v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`}>
        <div class="now"><${Text} value=${x.t} w=${S.bw} h=${S.ah - foot} max=${S.mini ? 150 : 300} lh=${1.12} />${meta}</div><//>`
    }
    if (!act && !v.list.length) return html`<${Only} t=${v.take ? wordOf(v) : '미션'} pre=${v.take && '채팅에'} />`
    const time = html`<span class="d2"><${TimeEdit} secs=${v.secs} on=${act && (secs => act.set({ secs }))} none="제한 없음" /></span>`
    // 넘치면 아직 안 한 것부터
    const all = v.list.length || !act ? v.list : HINT.map((t, i) => ({ id: 'h' + i, t, dim: true }))
    const rows = all.map(y => ({ id: y.id, t: y.t, sub: y.bet, st: y.st, dim: y.dim || y.st === 'no', r: y.st === 'ok' ? '성공' : y.st === 'no' ? '실패' : null, click: act && !y.dim && (() => act.start(y.id)) }))
    const show = act || rows.length <= fits(S.ah, S.mini ? 34 : 48) ? rows : [...rows.filter(r => !r.st), ...rows.filter(r => r.st)]
    return html`<${Frame} area cls="t-mission" title="미션" say=${say} side=${(act || v.secs > 0) && time}><${Rows} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 104} rows=${show} /><//>`
  },
  css: px(`
.t-mission .now { position: absolute; inset: 0; display: grid; align-content: end; }
.t-mission .now { grid-template-columns: minmax(0, 1fr); }
.t-mission .meta { display: flex; gap: .9em; font-size: 72u; line-height: 1.2; letter-spacing: -.03em; white-space: nowrap; margin-top: 44u; }
.mini .t-mission .meta { font-size: 46u; margin-top: 28u; }
.tall .t-mission .meta { display: grid; gap: .06em; }
.t-mission .meta > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
/* 좁으면 신청한 이름을 줄이고, 걸린 것은 아주 길 때만 */
.t-mission .meta > span:not(:last-child) { flex: none; max-width: 62%; }
.tall .t-mission .meta > span:not(:last-child) { max-width: none; }
.t-mission .meta i { font-style: normal; color: var(--fg2); margin-right: .4em; }
/* 신청이 몇이든 미션 목록은 바로 아래에 붙음 */
.side:has(> .lst.box) { grid-template-rows: auto auto minmax(0, 1fr); }
.lst.box { max-height: 50vh; border-bottom: 1px solid var(--line); }
.lst.box div > span { display: block; }
.side .lst.box .ic { opacity: 1; }
`),
}
