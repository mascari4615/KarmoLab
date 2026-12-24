// 시청자 참여 대기열. 명령을 치면 줄을 서고, 부르면 앞에서부터 들어감
import { html, Frame, Field, Rows, Split, Call, Icon, Panel, useStage, px } from '../kit/ui.mjs'
import { cmd } from '../lib/words.mjs'
import { copyText } from '../lib/clip.mjs'

const end = (label, icon, on) => html`<button type="button" aria-label=${label} title=${label} onClick=${e => { e.stopPropagation(); on() }}><${Icon} n=${icon} /></button>`

export default {
  id: 'queue',
  // now 지금 같이 하는 사람, wait 기다리는 사람 { id, t, g 게임 이름 }, done 이미 한 판 수 { id: 횟수 }
  init: () => ({ word: '!시참', phase: 'idle', size: 4, now: [], wait: [], done: {}, again: true }),
  demo: () => ({
    word: '!시참', phase: 'open', size: 4, again: true, done: {},
    now: ['새벽고래', '구름감자', '겨울딸기', '라면참새'].map((t, i) => ({ id: 'n' + i, t, g: ['고래등#0042', '감자밭#1201', 'dalgi#7720', '참새방앗간#3310'][i] })),
    wait: ['노을젤리', '고요한펭귄', '졸린너구리', '민트수달', '반숙호두'].map((t, i) => ({ id: 'w' + i, t })),
  }),
  // 게임 이름은 친구 신청에 쓰는 것이라 방송 화면에 안 보냄
  view: s => { const bare = ps => ps.map(({ g, ...p }) => p); return { word: s.word, phase: s.phase, now: bare(s.now), wait: bare(s.wait.slice(0, 30)), count: s.wait.length } },
  demoPress: [3000],

  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open') return s
    if (cmd(m.text, '!취소') === '') return s.wait.some(p => p.id === m.id) ? { ...s, wait: s.wait.filter(p => p.id !== m.id) } : s
    const g = cmd(m.text, s.word)?.trim().slice(0, 32)
    if (g == null || s.now.some(p => p.id === m.id) || s.wait.some(p => p.id === m.id)) return s
    if (s.done[m.id] && !s.again) return s
    // 이미 한 사람은 처음 온 사람들 뒤로
    const at = s.done[m.id] ? s.wait.length : s.wait.findLastIndex(p => !s.done[p.id]) + 1
    return { ...s, wait: s.wait.toSpliced(at, 0, { id: m.id, t: m.name, ...(g && { g }) }) }
  },
  say: (s, rnd) => (rnd() < .3 ? s.word + (rnd() < .7 ? ' ' + ['감자밭', 'moon', '고래등', 'dudu', '새벽반'][Math.floor(rnd() * 5)] + '#' + (1000 + Math.floor(rnd() * 9000)) : '') : null),
  rate: 4,

  acts: ({ get, set, room, go, sfx }) => ({
    open: () => set({ phase: 'open' }),
    stop: () => set({ phase: 'idle' }),
    next() {
      const s = get()
      const done = { ...s.done }
      for (const p of s.now) done[p.id] = (done[p.id] ?? 0) + 1
      set({ now: s.wait.slice(0, s.size), wait: s.wait.slice(s.size), done })
      sfx.hit()
    },
    // 안 온 사람 자리에 다음 사람
    skip: id => set(s => ({ ...s, now: [...s.now.filter(p => p.id !== id), ...s.wait.slice(0, 1)], wait: s.wait.slice(1) })),
    drop: id => set(s => ({ ...s, wait: s.wait.filter(p => p.id !== id) })),
    first: id => set(s => ({ ...s, wait: [s.wait.find(p => p.id === id), ...s.wait.filter(p => p.id !== id)] })),
    clear: () => set({ now: [], wait: [], done: {} }),
    team: () => { room.set({ people: get().now }); go('team') },
  }),
  bar(s, a) {
    const n = Math.min(s.size, s.wait.length)
    return {
      main: s.phase === 'idle' && !s.wait.length ? { label: '모집 시작', on: a.open, off: !s.word.trim() } : { label: n ? `다음 ${n}명` : '다음', on: a.next, off: !n && !s.now.length },
      left: [s.phase === 'open' ? { icon: 'lock', tip: '그만 받기', on: a.stop } : s.wait.length > 0 && { icon: 'people', tip: '다시 받기', on: a.open }],
      right: s.now.length > 1 ? [{ word: '팀 나누기', tip: '지금 사람으로', on: a.team }] : [],
      opts: [
        { label: '한 판 인원', v: s.size, step: { min: 1, max: 20 }, on: size => a.set({ size }) },
        { label: '한 번 한 사람도 받기', v: s.again, on: again => a.set({ again }) },
        { btn: '비우기', icon: 'trash', off: !s.wait.length && !s.now.length, on: a.clear },
      ],
    }
  },
  line: v => (v.now.length ? [{ t: '지금', v: v.now.map(p => p.t).join(' ') }, v.count > 0 && { t: '다음', v: v.wait[0].t + (v.count > 1 ? ` 외 ${v.count - 1}` : '') }] : [{ t: '채팅에', v: v.word, on: true }, v.count > 0 && { t: '대기', v: v.count + '명' }]),

  side: { icon: 'user', tip: '초대할 이름', auto: false },
  Side: ({ s, close }) => html`<${Panel} title="초대할 이름" close=${close}>
    <ul class="l-queue">${[['지금', s.now], ['다음', s.wait.slice(0, s.size)]].map(([t, ps]) => ps.length > 0 && html`<li class="hd" key=${t}>${t}</li>${ps.map(p => html`<li key=${p.id}><button type="button" title="복사" disabled=${!p.g} onClick=${() => copyText(p.g)}><span class="cut">${p.t}</span><b class="cut">${p.g ?? s.word + ' 게임이름'}</b></button></li>`)}`)}</ul><//>`,

  Stage({ v, act }) {
    const S = useStage()
    if (!v.now.length && !v.wait.length) return html`<${Frame}><${Call} v=${v} act=${act} hint="!시참" /><//>`
    return html`<${Frame} area cls="t-queue" title=${html`<span class="cut"><span class="d2">채팅에</span> <${Field} v=${v} act=${act} k="word" hint="!시참" max=${12} /></span>`} side=${v.count > 0 && `${v.count}명 대기`}>
      <${Split} flip=${v.now.length > 0} a=${(w, h) => html`<${Rows} rows=${v.now.map(p => ({ id: p.id, t: p.t, end: act && end('안 옴, 다음 사람', 'skip', () => act.skip(p.id)) }))} w=${w} h=${h} cols=${v.now.length > 5 && !S.tall ? 2 : 1} gap=${60} max=${S.mini ? 60 : 124} />`}
      b=${v.wait.length > 0 && ((w, h) => html`<${Rows} rows=${v.wait.map((p, i) => ({ id: p.id, n: i + 1, t: p.t, end: act && html`${i > 0 && end('맨 앞으로', 'up', () => act.first(p.id))}${end('빼기', 'close', () => act.drop(p.id))}` }))} w=${w} h=${h} max=${S.mini ? 40 : 68} min=${S.mini ? 34 : 48} />`)} />
    <//>`
  },
  css: px(`
.l-queue .hd { color: var(--fg2); font-size: 13px; padding-top: 14px; }
.l-queue button { width: 100%; display: flex; justify-content: space-between; gap: 16px; font-size: 15px; line-height: 1.5; text-align: left; opacity: 1; }
.l-queue b { font-weight: 600; }
.l-queue button:disabled b { color: var(--fg3); font-weight: 500; }
.l-queue button:hover:not(:disabled) b { text-decoration: underline; text-underline-offset: 3px; }
`),
}
