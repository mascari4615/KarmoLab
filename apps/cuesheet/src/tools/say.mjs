// 채팅 띄우기. 흐르는 채팅은 옆 판에만, 고른 한마디만 방송 화면에 크게
import { html, Frame, Text, Panel, useStage, useState, useEffect, useRef, fit, fitPara, u, px } from '../kit/ui.mjs'
import { randInt } from '../lib/rand.mjs'
import LINES from '../data/say.mjs'

const FEED = 120
const PAST = 10
const NEAR = 30e3
const LONG = 300
// 채팅이 아직 없을 때 자리와 크기를 보는 글
const SAMPLE = { id: 0, t: '채팅이 이렇게 뜸', name: '예시' }

/** 아무 말 띄우기에서 고를 만한 말. 명령과 이미 띄운 말은 빼고, 방금 온 것이 없으면 그 앞에서. 다 띄웠으면 지금 것만 빼고 다시 */
function some(s, now) {
  const seen = new Set(s.past.map(x => x.id))
  const all = s.feed.filter(x => !x.t.startsWith('!'))
  const rest = all.filter(x => !seen.has(x.id))
  const l = rest.length ? rest : all.filter(x => x.id !== s.past[0]?.id)
  const near = l.filter(x => now - x.at <= NEAR)
  return near.length ? near : l.slice(-20)
}

export default {
  id: 'say',
  // feed 흐르는 채팅 { id, t, name, at }, no 마지막 번호, cur 띄운 말, past 띄웠던 말, name 이름 보이기, secs 자동으로 내려가는 시간 (0 은 없음)
  init: () => ({ feed: [], no: 0, cur: null, past: [], name: true, secs: 0 }),
  demo() {
    const now = Date.now()
    const feed = ['라면참새', '노을젤리', '고요한펭귄', '구름감자', '졸린너구리', '민트수달', '새벽고래', '겨울딸기', '반숙호두', '우주만두', '라면참새', '바삭한식빵', '구름감자', '작은해달'].map((name, i) => ({ id: i + 1, name, t: LINES[[1, 4, 12, 9, 26, 15, 0, 38, 11, 24, 31, 42, 43, 22][i]], at: now - (15 - i) * 900 }))
    return { feed, no: 14, cur: { ...feed[6], at: now }, past: [feed[6], feed[3], feed[1]], name: true, secs: 0 }
  },
  demoPress: [3200, 4200, 7600],
  demoMs: 10500,
  // 흐르는 채팅과 띄웠던 말은 안 보냄
  view: s => ({ cur: s.cur && { id: s.cur.id, t: s.cur.t, at: s.cur.at, name: s.name ? s.cur.name : '' } }),

  open: () => true,
  sig: false,
  chat(s, m) {
    const t = String(m.text ?? '').replace(/\s+/g, ' ').trim().slice(0, LONG)
    return t ? { ...s, no: s.no + 1, feed: [...s.feed, { id: s.no + 1, t, name: m.name, at: m.at }].slice(-FEED) } : s
  },
  say: (s, rnd) => (rnd() < .8 ? LINES[Math.floor(rnd() * LINES.length)] : null),
  rate: 2.5,
  tick: (s, now) => (s.cur && s.secs && now >= s.cur.at + s.secs * 1000 ? { ...s, cur: null } : s),

  // 채팅이 늘 흐르므로 되돌리기에 안 남김. 다시 띄우기는 옆 판의 띄웠던 말로
  acts: ({ get, set, sfx }) => ({
    show(x) { set(s => ({ ...s, cur: { ...x, at: Date.now() }, past: x.id ? [x, ...s.past.filter(p => p.id !== x.id)].slice(0, PAST) : s.past }), false); sfx.pop() },
    any() { const l = some(get(), Date.now()); this.show(l.length ? l[randInt(l.length)] : get().past[0] ?? SAMPLE) },
    down: () => set({ cur: null }, false),
    pick: p => set(p, false),
  }),
  bar(s, a) {
    const off = !some(s, Date.now()).length
    return {
      main: s.cur ? { label: '내리기', on: a.down } : { label: '아무 말 띄우기', on: () => a.any() },
      right: [s.cur && { icon: 'shuffle', tip: '다른 말 띄우기', on: () => a.any(), off }],
      opts: [
        { label: '이름 보이기', v: s.name, on: name => a.pick({ name }) },
        { label: '자동으로 내리기', v: s.secs, seg: [[0, '없음'], [10, '10초'], [30, '30초']], on: secs => a.pick({ secs }) },
      ],
    }
  },
  line: v => (v.cur ? [{ t: v.cur.name, v: v.cur.t }] : []),

  Stage({ v, act }) {
    const S = useStage()
    // 내린 말은 잠깐 흐려지며 사라짐
    const kept = useRef(null)
    const [, up] = useState(0)
    if (v.cur) kept.current = v.cur
    useEffect(() => { if (v.cur || !kept.current) return; const t = setTimeout(() => { kept.current = null; up(n => n + 1) }, 300); return () => clearTimeout(t) }, [!v.cur])
    const x = kept.current
    // 방송 화면은 비어 있음. 진행 화면에도 떠 있는 말처럼 보이는 큰 글자를 두지 않음
    if (!x) return act ? html`<${Frame} title=${html`<span class="d3">채팅을 누르면 크게 뜸</span>`} />` : html`<div class="say-off" />`
    return html`<${One} key=${x.id + '.' + x.at} S=${S} t=${x.t} name=${x.name} cls=${'inv flip grow' + (v.cur ? '' : ' gone')} />`
  },

  side: { icon: 'chat', tip: '흐르는 채팅' },
  Side({ s, act, close }) {
    const [held, hold] = useState(null)
    const box = useRef()
    const stop = () => hold(h => h ?? s.feed)
    const flow = () => { hold(null); box.current.scrollTop = 0 }
    return html`<${Panel} title="채팅" close=${close}><div class="l-say">
      ${s.past.length > 0 && html`<ul>${s.past.map(x => html`<li key=${x.id} class=${s.cur?.id === x.id ? 'cur' : ''}><button type="button" class="txtb cut" title=${x.name} onClick=${() => act.show(x)}>${x.t}</button></li>`)}</ul>`}
      <div class="flow" ref=${box} onPointerEnter=${stop} onPointerLeave=${flow} onfocusin=${stop} onfocusout=${flow}>${(held ?? s.feed).toReversed().map(x => html`<button type="button" key=${x.id} title="띄우기" onClick=${() => act.show(x)}><b>${x.name}</b>${x.t}</button>`)}</div>
    </div><//>`
  },
  css: px(`
.t-say { position: absolute; inset: 0; padding: 84u 96u; display: grid; grid-template-rows: minmax(0, 1fr) auto; }
.t-say > div { display: grid; align-content: center; min-height: 0; }
.t-say > b { color: var(--fg2); font-weight: 600; line-height: 1.1; padding-top: 52u; }
.mini .t-say { padding: 36u 44u; }
.mini .t-say > b { padding-top: 24u; }
.t-say.gone { opacity: 0; transition: opacity .28s; }
.stage:not(:has(.t-say)):has(.say-off), .stage.band:has(.bnd:empty) { background: none; }
.l-say { min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); }
.l-say ul { max-height: 34vh; padding-bottom: 10px; border-bottom: 1px solid var(--line); }
.l-say li { min-height: 40px; }
.l-say li:first-child { border-top: 0; }
.l-say li .txtb { padding: 9px 0; }
.l-say li .txtb:hover { color: inherit; }
.l-say .cur { background: var(--key); color: var(--on); margin: 0 -24px; padding: 0 24px; }
.l-say li:not(.cur):hover { background: var(--fill); box-shadow: -24px 0 var(--fill), 24px 0 var(--fill); }
.l-say .flow { grid-row: -2; display: flex; flex-direction: column-reverse; overflow-y: auto; scrollbar-width: none; padding: 40px 12px 14px; mask: linear-gradient(transparent, #000 60px); }
.l-say .flow button { flex: none; text-align: left; padding: 6px 12px; border-radius: 8px; font-size: 16px; font-weight: 500; line-height: 1.4; overflow-wrap: anywhere; }
.l-say .flow button:hover { background: var(--fill); }
.l-say .flow b { font-weight: 600; color: var(--fg2); margin-right: 8px; }
`),
}

function One({ S, t, name, cls }) {
  const pad = S.mini ? [88, 72] : [192, 168]
  const w = S.w - pad[0]
  const h = S.h - pad[1] - (name ? (S.mini ? 70 : 132) : 0)
  // 한 줄에 딱 맞춘 글이 반올림 때문에 넘어가지 않게 조금 좁게 잼
  const max = fitPara(t, w * .98, h, { max: S.mini ? 250 : 460, min: S.mini ? 34 : 48, tight: -.045, lh: 1.14 })
  return html`<div class=${'t-say ' + cls}><div class="pin"><${Text} value=${t} w=${w} h=${h} max=${max} min=${S.mini ? 34 : 48} tight=${-.045} lh=${1.14} /></div>${name && html`<b class="cut" style=${`font-size:${u(fit(name, w, S.mini ? 42 : 72, S.mini ? 34 : 48))}`}>${name}</b>`}</div>`
}
