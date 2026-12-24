// 미션. 지금 하는 것이 화면 가득, 끝나면 성공과 실패
import { html, Frame, Field, Text, Rows, Win, Remain, TimeEdit, Panel, Listing, IcBtn, useStage, item, clock } from '../kit/ui.mjs'
import { cmd } from '../lib/words.mjs'

const make = (t, m) => item(t, { bet: '', st: '', ...m })
const HINT = ['맨손으로 보스 잡기', '한 판 동안 말 안 하기', '다음 판 1등 하기']
const nextOf = s => s.list.find(x => !x.st && x.t.trim())

export default {
  id: 'mission',
  save: ['list', 'secs', 'word'],
  // phase list 목록 | run 하는 중 | end 결과. cur 지금 미션, box 채팅이 신청한 것
  init: () => ({ list: [], phase: 'list', cur: null, secs: 0, endsAt: 0, word: '!미션', take: false, box: [] }),
  demo: () => { const list = [make('맨손으로 보스 잡기', { bet: '치킨 두 마리' }), make('다음 판 1등 하기', { bet: '3만원' }), make('한 판 동안 말 안 하기', { bet: '노래 한 곡', st: 'ok' })]; return { list, phase: 'run', cur: list[0].id, secs: 1200, endsAt: Date.now() + 754e3, word: '!미션', take: false, box: [] } },
  view: s => ({ list: s.list.filter(x => x.t.trim()), phase: s.phase, cur: s.cur, secs: s.secs, endsAt: s.endsAt, word: s.word, take: s.take }),
  open: s => s.take,
  chat(s, m) {
    if (!s.take) return s
    const t = cmd(m.text, s.word)
    if (!t || s.box.filter(x => x.uid === m.id).length >= 3) return s
    return { ...s, box: [...s.box, { id: s.box.length ? s.box.at(-1).id + 1 : 1, uid: m.id, by: m.name, t: t.slice(0, 60), pay: m.pay }].slice(-200) }
  },
  say: (s, rnd) => (rnd() < .1 ? s.word + ' ' + ['물 한 컵 원샷', '사투리로 5분', '점프 금지', '웃으면 노래', '왼손으로 한 판', '존댓말만 쓰기'][Math.floor(rnd() * 6)] : null),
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
    again: () => set(s => ({ ...s, list: s.list.map(x => ({ ...x, st: '' })) })),
    take: x => set(s => ({ ...s, box: s.box.filter(y => y.id !== x.id), list: [...s.list, make(x.t, { bet: x.pay ? x.pay.toLocaleString('ko-KR') + '원' : '', by: x.by })] })),
    drop: id => set(s => ({ ...s, box: s.box.filter(y => y.id !== id) })),
  }),
  side: { icon: 'flag', tip: '미션 목록' },
  Side: ({ s, act, close }) => html`<${Panel} title="미션" n=${s.list.length} close=${close} acts=${[{ icon: 'chat', tip: `채팅 신청 받기 (${s.word})`, on: () => act.set({ take: !s.take }), hot: s.take }]}>
    ${s.box.length > 0 && html`<ul class="lst box">${s.box.map(x => html`<li key=${x.id}><div><span>${x.t}</span><span class="sub">${x.by}</span></div><${IcBtn} n="close" tip="빼기" on=${() => act.drop(x.id)} /><${IcBtn} n="check" tip="받기" on=${() => act.take(x)} /></li>`)}</ul>`}
    <${Listing} list=${s.list} on=${act.list} hint="미션" make=${make} sub=${{ k: 'bet', hint: '걸린 것' }} cur=${s.cur} done=${x => !!x.st} pick=${x => act.start(x.id)} tip="시작" /><//>`,
  bar(s, a) {
    const more = nextOf(s)
    if (s.phase === 'run') return { left: [{ icon: 'back', tip: '목록으로', on: a.back }], main: [{ label: '성공', on: () => a.end('ok') }, { label: '실패', on: () => a.end('no') }] }
    return {
      left: s.phase === 'end' ? [{ icon: 'list', tip: '목록', on: a.back }] : [{ icon: 'reset', tip: '결과 지우기', on: a.again, off: s.list.every(x => !x.st) }],
      main: more || !s.list.length ? { label: s.phase === 'end' ? '다음 미션' : '시작', on: () => a.start() } : s.phase === 'end' ? { label: '목록', on: a.back } : { label: '처음부터', on: a.again },
      opts: [{ label: '채팅 신청', v: s.take, on: take => a.set({ take }) }],
    }
  },
  line(v) {
    const x = v.list.find(y => y.id === v.cur)
    if (v.phase === 'run' && x) return [{ t: x.t, v: v.endsAt ? clock(Math.max(0, v.endsAt - Date.now())) : x.bet }]
    if (v.phase === 'end' && x) return [{ t: x.t, v: x.st === 'ok' ? '성공' : '실패', on: x.st === 'ok' }]
    return v.take ? [{ t: '채팅에', v: v.word, on: true }] : [{ t: '미션', v: v.list.filter(y => !y.st).length + '개' }]
  },
  Stage({ v, act }) {
    const S = useStage()
    const x = v.list.find(y => y.id === v.cur)
    if (v.phase === 'end' && x) return html`<${Win} t=${x.st === 'ok' ? '성공' : '실패'} sub=${x.t} title=${x.bet} />`
    if (v.phase === 'run' && x) return html`<${Frame} area title=${html`<span class="cut ${x.bet ? 'k' : ''}">${x.bet || '미션'}</span>`} side=${v.endsAt > 0 && html`<${Remain} at=${v.endsAt} />`} left=${x.by}>
      <div style="position:absolute;inset:0;display:grid;align-content:end"><${Text} value=${x.t} w=${S.bw} h=${S.ah} max=${S.mini ? 150 : 300} lh=${1.12} /></div><//>`
    const time = html`<span class="d2"><${TimeEdit} secs=${v.secs} on=${act && (secs => act.set({ secs }))} none="시간 없음" /></span>`
    const list = v.list.length ? v.list : act ? HINT.map((t, i) => ({ id: 'h' + i, t, dim: true })) : []
    return html`<${Frame} area title=${v.take ? html`<span class="cut">채팅에 <${Field} v=${v} act=${act} k="word" cls="k" max=${10} /></span>` : '미션'} side=${(act || v.secs > 0) && time}>
      <${Rows} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 104} rows=${list.map(y => ({ id: y.id, t: y.t, sub: y.bet, dim: y.dim || y.st === 'no', r: y.st === 'ok' ? '성공' : y.st === 'no' ? '실패' : null, click: act && !y.dim && (() => act.start(y.id)) }))} /><//>`
  },
  css: '.lst.box { flex: none; max-height: 45%; border-bottom: 1px solid var(--line); } .lst.box .sub { color: var(--fg2); font-size: .86em; } .lst.box div > span { display: block; }',
}
