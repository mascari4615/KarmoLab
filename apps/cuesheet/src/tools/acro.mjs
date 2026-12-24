// N행시. 첫 글자에 맞춰 채팅이 지은 줄 가운데 하나를 골라 한 줄씩 채움
import { html, Frame, Field, Rows, Panel, useStage, px } from '../kit/ui.mjs'
import { randInt } from '../lib/rand.mjs'
import { norm } from '../lib/tally.mjs'

const HINT = '스트리머'
const LINES = { 스: ['스물네 시간 방송한다더니', '스스로도 못 믿을 실력으로', '스읍 이건 좀 아닌데'], 트: ['트집 잡는 채팅만 보다가', '트로피 하나 없이', '트림하고 모른 척함'], 리: ['리모컨을 던지고', '리스폰만 서른 번째', '리액션은 또 큼'], 머: ['머리 감으러 갔다', '머쓱하게 웃는 중', '머리는 장식임'] }
const letters = s => [...(s.word.trim() || HINT).replace(/\s/g, '')].slice(0, 8)
/** 지금 글자로 시작하는 한 줄. "스) 스물네 시간" 처럼 앞에 글자를 한 번 더 붙인 것도 받음 */
export function fits(text, c) {
  const t = norm(text).replace(/\s+/g, ' ').replace(new RegExp(`^${/[a-z0-9가-힣]/i.test(c) ? c : '\\' + c}\\s*[):.\\-]\\s*`), '')
  return t[0]?.toLowerCase() === c.toLowerCase() && [...t].length > 1 ? t.slice(0, 40) : null
}

export default {
  id: 'acro',
  // lines 고른 줄 { t, who }, cand 지금 글자에 들어온 줄
  init: () => ({ word: '', phase: 'idle', lines: [], cand: [], no: 0 }),
  demo: () => ({ word: HINT, phase: 'open', lines: [{ t: '스물네 시간 방송한다더니', who: '새벽고래' }, { t: '트집 잡는 채팅만 보다가', who: '구름감자' }], cand: [{ id: 1, uid: 'a', t: '리모컨을 던지고', who: '겨울딸기' }], no: 1 }),
  demoPress: [2400, 5200],
  view: s => ({ word: s.word, phase: s.phase, lines: s.lines, n: s.cand.length }),
  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    const t = fits(m.text, letters(s)[s.lines.length])
    if (!t || s.cand.some(c => c.t === t)) return s
    return { ...s, no: s.no + 1, cand: [{ id: s.no + 1, uid: m.id, t, who: m.name }, ...s.cand.filter(c => c.uid !== m.id)].slice(0, 200) }
  },
  say(s, rnd) { const c = letters(s)[s.lines.length]; const l = LINES[c] ?? [`${c}... 여기서 막힘`, `${c}로 시작하는 말이 없음`]; return rnd() < .4 ? l[Math.floor(rnd() * l.length)] : null },
  rate: 4,
  acts: ({ get, set, sfx }) => ({
    start: () => set(s => ({ ...s, word: letters(s).join(''), phase: 'open', lines: [], cand: [], no: 0 })),
    pick(id) {
      const s = get()
      const c = id ? s.cand.find(x => x.id === id) : s.cand[randInt(s.cand.length)]
      if (!c || s.phase !== 'open') return
      const lines = [...s.lines, { t: c.t, who: c.who }]
      const done = lines.length >= letters(s).length
      set({ lines, cand: [], phase: done ? 'done' : 'open' })
      sfx[done ? 'hit' : 'pop']()
    },
    back: () => set(s => ({ ...s, lines: s.lines.slice(0, -1), cand: [], phase: 'open' })),
    again: () => set({ phase: 'idle', lines: [], cand: [], word: '' }),
    drop: id => set(s => ({ ...s, cand: s.cand.filter(c => c.id !== id) })),
  }),
  bar: (s, a) => ({
    left: s.lines.length > 0 ? [{ icon: 'back', tip: '앞 줄 다시', on: a.back }] : [],
    main: s.phase === 'open' ? { label: '아무거나 하나', on: () => a.pick(), off: !s.cand.length } : s.phase === 'done' ? { label: '새 낱말', on: a.again } : { label: '시작', on: a.start },
    right: s.phase === 'open' ? [{ icon: 'reset', tip: '낱말 바꾸기', on: a.again }] : [],
  }),
  line(v) { const l = [...(v.word || HINT)]; const x = v.lines.at(-1); return v.phase === 'open' ? [x && { v: x.t }, { t: '다음 글자', v: l[v.lines.length], on: true }] : [{ v: v.word || HINT }, x && { v: x.t }] },
  side: { icon: 'list', tip: '들어온 줄' },
  Side: ({ s, act, close }) => html`<${Panel} title=${s.phase === 'open' ? `'${letters(s)[s.lines.length]}' 로 시작하는 줄` : '들어온 줄'} n=${s.cand.length} close=${close}><ul class="lst">
    ${s.cand.slice(0, 100).map(c => html`<li key=${c.id}><button type="button" class="txtb" onClick=${() => act.pick(c.id)}>${c.t}<small>${c.who}</small></button></li>`)}</ul><//>`,

  Stage({ v, act }) {
    const S = useStage()
    const l = [...(v.word.trim() || HINT).replace(/\s/g, '')].slice(0, 8)
    if (v.phase === 'idle') return html`<${Frame} area cls="t-acro" title="N행시"><div class="w"><${Field} v=${v} act=${act} k=word hint=${HINT} max=${8} /></div><//>`
    const at = v.lines.length
    const seen = S.mini && l.length > 4 ? Math.max(0, Math.min(l.length - 4, at - 2)) : 0
    return html`<${Frame} area flip=${v.phase === 'done'} cls="t-acro" title=${html`<span class="cut">${v.word}</span>`} side=${v.phase === 'open' && (v.n ? v.n + '줄' : '')} right=${v.phase === 'done' && !S.mini && html`<span class="cut">${[...new Set(v.lines.map(x => x.who))].slice(0, 5).join(' ')}</span>`}>
      <${Rows} w=${S.bw} h=${S.ah} nw=${1.4} max=${S.mini ? 64 : S.tall ? 92 : 124} rows=${l.map((c, i) => ({ id: i, n: c, t: v.lines[i] ? v.lines[i].t : i === at && v.phase === 'open' ? '채팅이 짓는 중' : '', on: v.phase === 'open' && i === at, dim: i > at })).slice(seen, S.mini ? seen + 4 : 8)} /><//>`
  },
  css: px(`
.t-acro .w { position: absolute; left: 0; bottom: 0; font-size: 340u; letter-spacing: -.045em; line-height: 1.1; }
.mini .t-acro .w { font-size: 170u; }
.tall .t-acro .w { font-size: 200u; }
`),
}
