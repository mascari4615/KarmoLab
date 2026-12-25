// N행시. 첫 글자에 맞춰 채팅이 지은 줄 가운데 하나를 골라 한 줄씩 채움
import { html, Frame, Field, Rows, Panel, useStage, px } from '../kit/ui.mjs'
import { randInt } from '../lib/rand.mjs'
import { norm } from '../lib/tally.mjs'
import { josa } from '../lib/words.mjs'

const HINT = '스트리머'
const LINES = {
  '스': ['스물네 시간 방송한다더니', '스트레칭부터 하고', '스읍 이건 좀 아닌데'], '트': ['트집 잡는 채팅만 보다가', '트로피는 다음 기회에', '트림하고 모른 척함'], '리': ['리모컨을 던지고', '리스폰만 서른 번째', '리액션은 또 큼'], '머': ['머리 감으러 갔다', '머쓱하게 웃는 중', '머리까지 감고 켰다'],
  '월': ['월급날만 기다린다', '월세 내고 나니 텅 빔'], '요': ['요즘 잠이 안 온다', '요거트 하나 먹고 잤다'], '일': ['일단 눕고 본다', '일찍 잔다더니 새벽 세 시'],
  '퇴': ['퇴근만 보고 달렸다', '퇴짜 맞고 집에 간다'], '근': ['근데 지하철이 끊겼다', '근처에서 한 잔만'], '길': ['길이 막혀도 좋다', '길고양이랑 인사했다'],
  '고': ['고개만 들이밀고', '고등어 냄새에 눈을 뜬다'], '양': ['양말 위에서 잔다', '양보는 없다'], '이': ['이불은 다 자기 거', '이 집 주인은 고양이'],
  '야': ['야밤에 배달을 시켰다', '야금야금 다 먹었다'], '식': ['식기 전에 먹어야 한다', '식탁이 또 좁다'],
}
const WORDS = [HINT, '월요일', '퇴근길', '고양이', '야식']
const letters = s => [...(s.word.trim() || HINT).replace(/\s/g, '')].slice(0, 8)
const NUM = [...'일이삼사오육칠팔']
const title = l => `${l.join('')} ${NUM[l.length - 1]}행시`
const to = c => `'${c}'${josa(c, '으로/로')} 시작`
/** 지금 글자로 시작하는 한 줄. "스) 스물네 시간" 이나 "스 스물네 시간" 처럼 앞에 글자를 한 번 더 붙인 것도 받음 */
export function fits(text, c) {
  const x = /[a-z0-9가-힣]/i.test(c) ? c : '\\' + c
  const t = norm(text).replace(/\s+/g, ' ').replace(new RegExp(`^${x}(\\s*[):.\\-]\\s*|\\s(?=${x}))`), '')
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
  say(s, rnd) { const c = letters(s)[s.lines.length]; const l = LINES[c] ?? [`${c}... 여기서 막힘`, `${c}${josa(c, '으로/로')} 시작하는 말이 없음`]; return rnd() < .4 ? l[Math.floor(rnd() * l.length)] : null },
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
    again: (word = '') => set({ phase: 'idle', lines: [], cand: [], word }),
    drop: id => set(s => ({ ...s, cand: s.cand.filter(c => c.id !== id) })),
  }),
  bar: (s, a) => ({
    left: s.phase === 'idle' ? [] : [{ icon: 'reset', tip: '처음으로', on: () => a.again(s.word) }, { icon: 'back', tip: '앞 줄 다시', on: a.back, off: !s.lines.length }],
    main: s.phase === 'open' ? { label: '아무거나 하나', on: () => a.pick(), off: !s.cand.length } : s.phase === 'done' ? { label: '새 단어', on: () => a.again() } : { label: '시작', on: a.start },
  }),
  line(v) { const l = letters(v); const x = v.lines.at(-1); return v.phase === 'open' ? [x && { v: x.t }, { v: '채팅에 ' + to(l[v.lines.length]), on: true }] : [{ v: title(l) }, x && { v: x.t }] },
  side: { icon: 'list', tip: '단어와 들어온 줄' },
  Side: ({ s, act, close }) => (s.phase !== 'open' ? html`<${Panel} title="단어" close=${close}><ul class="lst">
    ${WORDS.map(w => html`<li key=${w} class=${letters(s).join('') === w ? 'cur' : ''}><button type="button" class="txtb" onClick=${() => act.again(w)}>${w}</button></li>`)}</ul><//>`
    : html`<${Panel} title=${to(letters(s)[s.lines.length]) + '하는 줄'} n=${s.cand.length} close=${close}><ul class="lst">
    ${s.cand.slice(0, 100).map(c => html`<li key=${c.id}><button type="button" class="txtb" onClick=${() => act.pick(c.id)}>${c.t}<small>${c.who}</small></button></li>`)}</ul><//>`),

  Stage({ v, act }) {
    const S = useStage()
    const l = letters(v)
    if (v.phase === 'idle') return html`<${Frame} area cls="t-acro" title="N행시"><div class="w"><${Field} v=${v} act=${act} k=word def=${HINT} max=${8} /></div><//>`
    const at = v.lines.length
    const open = v.phase === 'open'
    const who = [...new Set(v.lines.map(x => x.who))]
    const top = S.tall ? 3 : 5
    // 작은 판은 다섯 줄까지. 지금 글자가 늘 보이게 따라 내려감
    const from = S.mini && l.length > 5 ? Math.max(0, Math.min(l.length - 5, at - 3)) : 0
    return html`<${Frame} area flip=${!open} cls="t-acro" title=${html`<span class="cut">${S.mini && open ? l.join('') : title(l)}</span>`} say=${open && `채팅에 ${to(l[at])}${S.mini ? '' : '하는 말'}`} right=${!open && html`<span class="cut">${who.slice(0, top).join(' ')}${who.length > top ? ` 외 ${who.length - top}명` : ''}</span>`}>
      <${Rows} w=${S.bw} h=${S.ah} nw=${1.4} max=${S.mini ? 64 : S.tall ? 92 : 124} rows=${l.map((c, i) => { const on = open && i === at; return { id: i, n: c, t: v.lines[i]?.t ?? (on ? '채팅이 짓는 중' : ''), r: on && v.n > 0 ? v.n + '개' : null, on, p: +on, dim: i > at } }).slice(from, S.mini ? from + 5 : 8)} /><//>`
  },
  css: px(`
.t-acro .w { position: absolute; left: 0; bottom: 0; font-size: 340u; letter-spacing: -.045em; line-height: 1.1; }
.mini .t-acro .w { font-size: 170u; }
.tall .t-acro .w { font-size: 200u; }
`),
}
