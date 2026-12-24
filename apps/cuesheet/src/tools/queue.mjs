// 시청자 참여 대기열. 명령을 치면 줄을 서고, 부르면 앞에서부터 들어감
import { html, Frame, Field, Rows, Split, Call, Icon, Panel, useStage, u, px } from '../kit/ui.mjs'
import { cmd } from '../lib/words.mjs'
import { copyText } from '../lib/clip.mjs'
import { toTeam } from '../lib/hand.mjs'
import { cutRows } from '../lib/crowd.mjs'

const WORD = '!시참'

const end = (label, icon, on) => html`<button type="button" aria-label=${label} title=${label} onClick=${e => { e.stopPropagation(); on() }}><${Icon} n=${icon} /></button>`

export default {
  id: 'queue',
  // now 지금 같이 하는 사람, wait 기다리는 사람 { id, t, g 게임 이름 }, done 이미 한 판 수 { id: 횟수 }
  init: () => ({ word: WORD, phase: 'idle', size: 4, now: [], wait: [], done: {}, again: true }),
  demo: () => ({
    word: WORD, phase: 'open', size: 4, again: true, done: {},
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
    const g = cmd(m.text, s.word.trim() || WORD)?.trim().slice(0, 32)
    if (g == null || s.now.some(p => p.id === m.id) || s.wait.some(p => p.id === m.id)) return s
    if (s.done[m.id] && !s.again) return s
    // 이미 한 사람은 처음 온 사람들 뒤로
    const at = s.done[m.id] ? s.wait.length : s.wait.findLastIndex(p => !s.done[p.id]) + 1
    return { ...s, wait: s.wait.toSpliced(at, 0, { id: m.id, t: m.name, ...(g && { g }) }) }
  },
  say: (s, rnd) => (rnd() < .3 ? s.word + (rnd() < .7 ? ' ' + ['감자밭', 'moon', '고래등', 'dudu', '새벽반'][Math.floor(rnd() * 5)] + '#' + (1000 + Math.floor(rnd() * 9000)) : '') : null),
  rate: 4,

  // 되돌려도 그 사이에 줄 선 사람은 남김
  undo(s, now) {
    const had = new Set([...s.now, ...s.wait].map(p => p.id))
    return { ...s, wait: [...s.wait, ...now.wait.filter(p => !had.has(p.id) && !s.done[p.id])] }
  },

  acts: ({ get, set, room, go, sfx }) => ({
    open: () => set(s => ({ ...s, phase: 'open', word: s.word.trim() || WORD })),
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
    team: () => toTeam({ room, go }, get().now),
  }),
  bar(s, a) {
    const n = Math.min(s.size, s.wait.length)
    return {
      main: s.phase === 'idle' && !s.wait.length ? { label: '모집 시작', on: a.open } : { label: n ? `다음 ${n}명` : '다음', on: a.next, off: !n && !s.now.length },
      left: [s.phase === 'open' ? { icon: 'lock', tip: '마감', on: a.stop } : s.wait.length > 0 && { icon: 'people', tip: '다시 받기', on: a.open }],
      right: s.now.length > 1 ? [{ word: '팀 나누기', tip: '지금 사람으로', on: a.team }] : [],
      opts: [
        { label: '한 판 인원', v: s.size, step: { min: 1, max: 20 }, on: size => a.set({ size }) },
        { label: '한 번 한 사람도 받기', v: s.again, on: again => a.set({ again }) },
        { btn: '모두 지우기', icon: 'trash', off: !s.wait.length && !s.now.length, on: a.clear },
      ],
    }
  },
  // 한 줄에 이름을 다 늘어놓으면 글자가 작아져 앞 사람만. 받는 동안에는 지금보다 칠 말이 먼저
  line(v) {
    const open = v.phase === 'open'
    const who = (t, ps, n) => n > 0 && { t, v: n > 1 ? `${ps[0].t} 외 ${n - 1}명` : ps[0].t }
    const now = who('지금', v.now, v.now.length)
    // 마감한 뒤에는 두 칸이 나란해 자리가 좁으므로 다음 한 사람만
    const next = who('다음', v.wait, open ? v.count : Math.min(1, v.count))
    return [open ? { t: `채팅에 ${v.word}`, on: true } : !now && !next && { t: '시청자 참여' }, (!open || !next) && now, next]
  },

  side: { icon: 'user', tip: '초대할 이름', auto: false },
  Side: ({ s, close }) => html`<${Panel} title="초대할 이름" close=${close}>
    <ul class="l-queue">${[['지금', s.now], ['다음', s.wait.slice(0, s.size)]].map(([t, ps]) => ps.length > 0 && html`<li class="hd" key=${t}>${t}</li>${ps.map(p => html`<li key=${p.id}><button type="button" title="복사" disabled=${!p.g} onClick=${() => copyText(p.g)}><span class="cut">${p.t}</span><b class="cut">${p.g ?? s.word + ' 게임이름'}</b></button></li>`)}`)}</ul><//>`,

  Stage({ v, act }) {
    const S = useStage()
    if (!v.now.length && !v.wait.length) return html`<${Frame} title="시청자 참여"><${Call} v=${v} act=${act} pre=${v.phase === 'open' ? '채팅에' : '시작하면 채팅에'} hint=${WORD} /><//>`
    const lo = S.mini ? 34 : 48
    // 두 칸 위에 이름표. 목록은 그 아래부터
    const [fs, top] = S.mini ? [38, 58] : [56, 92]
    const part = (t, h, rows, p) => html`<div class="hd" style=${`font-size:${u(fs)};height:${u(top)}`}>${t}</div><${Rows} rows=${rows} h=${h - top} min=${lo} ...${p} />`
    // 한 판에 여럿이면 왼쪽을 넓혀 다 보이게
    const many = v.now.length > (S.mini ? 8 : 12) && !S.tall
    const cols = many ? 3 : v.now.length > (S.tall ? 6 : S.mini ? 4 : 5) ? 2 : 1
    const now = v.now.map(p => ({ id: p.id, t: p.t, end: act && end('안 옴, 다음 사람', 'skip', () => act.skip(p.id)) }))
    const wait = v.wait.map((p, i) => ({ id: p.id, n: i + 1, t: p.t, end: act && html`${i > 0 && end('맨 앞으로', 'up', () => act.first(p.id))}${end('빼기', 'close', () => act.drop(p.id))}` }))
    return html`<${Frame} area cls="t-queue" title="시청자 참여" say=${html`채팅에 <${Field} v=${v} act=${act} k="word" hint=${WORD} max=${12} />`} side=${v.count > 0 && `${v.count}명 대기`}>
      <${Split} flip=${now.length > 0} at=${many ? .7 : .56} a=${(w, h) => (now.length ? part('지금', h, cutRows(now, h - top, lo, cols), { w, cols, gap: S.mini ? 26 : 56, max: S.mini ? 60 : 124 }) : part('다음', h, act ? wait : cutRows(wait, h - top, lo, 1, v.count), { w, max: S.mini ? 60 : 124 }))}
      b=${now.length > 0 && wait.length > 0 && ((w, h) => part('다음', h, act ? wait : cutRows(wait, h - top, lo, 1, v.count), { w, max: S.mini ? 40 : 68 }))} />
    <//>`
  },
  css: px(`
.t-queue .hd { color: var(--fg2); line-height: 1.1; }
.l-queue .hd { color: var(--fg2); font-size: 13px; padding-top: 14px; }
.l-queue button { width: 100%; display: flex; justify-content: space-between; gap: 16px; font-size: 15px; line-height: 1.5; text-align: left; opacity: 1; }
.l-queue b { font-weight: 600; }
.l-queue button:disabled b { color: var(--fg3); font-weight: 500; }
.l-queue button:hover:not(:disabled) b { text-decoration: underline; text-underline-offset: 3px; }
`),
}
