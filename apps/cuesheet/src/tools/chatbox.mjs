// 채팅창. 게임 위에 얹는 채팅. 새 글이 아래로 들어오고 방금 온 후원 하나만 뒤집힘
import { html, Icon, useStage, useNow, useRef, useLayoutEffect, u, px } from '../kit/ui.mjs'
import SAY from '../data/say.mjs'

const KEEP = 60
let no = 0

export default {
  id: 'chatbox',
  save: ['size', 'names', 'cmds', 'fade', 'rows', 'mute'],
  // size 글자 크기, names 이름 보이기, cmds 느낌표로 시작하는 명령어도, fade 사라지는 초 (0 은 그대로), rows 최대 줄 수 (0 은 화면만큼), mute 안 보일 사람
  init: () => ({ list: [], size: 1, names: true, cmds: false, fade: 0, rows: 0, mute: [] }),
  demo: () => ({ list: [['새벽고래', '오늘 방송 레전드네'], ['구름감자', '아니 그게 왜 되는데'], ['겨울딸기', '첫 채팅 남겨 봅니다'], ['라면참새', '노래 한 곡만', 5000], ['노을젤리', '방금 표정 진짜'], ['민트수달', '이걸 이기네']].map(([name, t, pay = 0], i) => ({ id: 'd' + i, uid: 'd' + i, name, t, pay, at: Date.now() })), size: 1, names: true, cmds: false, fade: 0, rows: 0, mute: [] }),
  sig: false,
  open: () => true,
  view: s => ({ list: (s.rows ? s.list.slice(-s.rows) : s.list).map(({ id, name, t, pay, at }) => ({ id, name: s.names ? name : '', t, pay, at })), size: s.size, names: s.names, fade: s.fade }),
  chat(s, m) {
    const t = String(m.text ?? '').trim().slice(0, 200)
    if ((!t && !m.pay) || (!s.cmds && t.startsWith('!')) || s.mute.some(x => x.id === m.id)) return s
    return { ...s, list: [...s.list, { id: `${m.at}.${no++}`, uid: m.id, name: m.name, t, pay: m.pay || 0, at: m.at }].slice(-KEEP) }
  },
  say: (s, rnd) => (rnd() < .06 ? { text: SAY[Math.floor(rnd() * SAY.length)], pay: 1000 * (1 + Math.floor(rnd() * 5)) } : SAY[Math.floor(rnd() * SAY.length)]),
  rate: 1.1,
  acts: ({ set }) => ({
    drop: id => set(s => ({ ...s, list: s.list.filter(x => x.id !== id) })),
    mute: x => set(s => ({ ...s, mute: [...s.mute, { id: x.uid, t: x.name }], list: s.list.filter(y => y.uid !== x.uid) })),
    clear: () => set({ list: [] }),
  }),
  bar: (s, a) => ({
    left: [{ icon: 'trash', tip: '모두 지우기', on: a.clear, off: !s.list.length }],
    opts: [
      { label: '글자 크기', v: s.size, seg: [[0, '작게'], [1, '보통'], [2, '크게']], on: size => a.set({ size }) },
      { label: '이름 보이기', v: s.names, on: names => a.set({ names }) },
      { label: '명령어 보이기 (!참가)', v: s.cmds, on: cmds => a.set({ cmds }) },
      { label: '사라지는 시간', v: s.fade, seg: [[0, '안 사라짐'], [30, '30초'], [60, '1분']], on: fade => a.set({ fade }) },
      { label: '최대 줄 수', v: s.rows, seg: [[0, '화면만큼'], [3, '3'], [5, '5'], [8, '8']], on: rows => a.set({ rows }) },
      s.mute.length > 0 && { btn: `가린 사람 ${s.mute.length}명 다시 보기`, icon: 'show', on: () => a.set({ mute: [] }) },
    ].filter(Boolean),
  }),
  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.fade > 0, 500)
    // 길쭉한 창은 폭이 좁아 글자를 한 단 키움
    const fs = (S.mini && S.h < S.w ? [34, 42, 54] : S.mini || S.tall ? [52, 66, 84] : [52, 72, 96])[v.size]
    const list = v.list.slice(-Math.ceil(S.h / (fs * 1.5)) - 1)
    const paid = list.findLast(x => x.pay)?.id
    const box = useRef()
    const last = useRef(null)
    // 새 글만큼 아래에서 밀려 올라옴. 위로 반쯤 걸친 줄은 잘린 채 두지 않고 감춤
    useLayoutEffect(() => {
      const lis = [...box.current.children]
      const was = lis.findIndex(x => x.dataset.id === last.current)
      const h = was < 0 ? 0 : lis.slice(was + 1).reduce((n, x) => n + x.offsetHeight, 0)
      if (h && !S.still) box.current.animate([{ transform: `translateY(${h}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' })
      last.current = list.at(-1)?.id ?? null
      for (const x of lis) x.style.opacity = box.current.offsetTop + x.offsetTop < 0 && x !== lis.at(-1) ? 0 : ''
    })
    return html`<div class="t-chatbox" data-bleed style=${`font-size:${u(fs)}`}><ul ref=${box}>${list.map(x => html`<li key=${x.id} data-id=${x.id} class=${(x.id === paid ? 'inv' : x.pay ? 'paid' : '') + (v.fade && now - x.at > v.fade * 1000 ? ' gone' : '') + (/\S{25}/.test(x.t) ? ' run-on' : '')}>
      <p>${v.names && html`<b>${x.name}</b> `}${x.pay > 0 && html`<span class="pay">${x.pay.toLocaleString('ko-KR')}원</span> `}${x.t}</p>
      ${act && html`<span class="end"><button type="button" aria-label="이 글 빼기" title="이 글 빼기" onClick=${() => act.drop(x.id)}><${Icon} n="close" /></button><button type="button" aria-label="이 사람 가리기" title="이 사람 가리기" onClick=${() => act.mute(x)}><${Icon} n="hide" /></button></span>`}</li>`)}</ul>
      ${!list.length && act && html`<p class="none">채팅이 여기 쌓임</p>`}</div>`
  },
  css: px(`
.t-chatbox { position: absolute; inset: 0; overflow: hidden; line-height: 1.34; letter-spacing: -.03em; }
.t-chatbox ul { list-style: none; margin: 0; padding: 0 0 48u; position: absolute; left: 0; right: 0; bottom: 0; }
.mini .t-chatbox ul { padding-bottom: 24u; }
.t-chatbox li { position: relative; padding: .16em 96u; transition: opacity .3s; }
.mini .t-chatbox li { padding-inline: 44u; }
.tall .t-chatbox li { padding-inline: 60u; }
.t-chatbox li.inv, .t-chatbox li.paid { padding-block: .3em; margin-block: .2em; }
.t-chatbox li.paid { background: var(--w2); }
.t-chatbox p { margin: 0; word-break: keep-all; overflow-wrap: anywhere; }
.t-chatbox .run-on p { word-break: break-all; }
.t-chatbox b { font-weight: 600; color: var(--fg2); margin-right: .28em; }
.t-chatbox .pay { margin-right: .2em; }
.t-chatbox .gone { opacity: 0; transition-duration: .8s; }
.t-chatbox .end { position: absolute; right: 60u; top: 50%; transform: translateY(-50%); display: flex; gap: .2em; font-size: .7em; opacity: 0; background: var(--bg); }
.t-chatbox li:hover .end, .t-chatbox .end:focus-within { opacity: 1; }
.t-chatbox .end button { width: 1.8em; height: 1.8em; display: grid; place-items: center; color: var(--fg2); }
.t-chatbox .end button:hover { color: var(--fg); }
.t-chatbox .none { position: absolute; left: 96u; bottom: 60u; color: var(--fg3); }
`),
}
