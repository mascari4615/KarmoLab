// 노래책. 신청을 받아 줄을 세우고, 부른 곡은 셋리스트로
import { html, Frame, Field, Rows, Split, Call, Panel, Seg, Icon, IcBtn, useStage, useState, item, fitPara, u, px } from '../kit/ui.mjs'
import { cmd, plain } from '../lib/words.mjs'
import { find, readSong } from '../lib/songs.mjs'
import { shuffle, randInt } from '../lib/rand.mjs'
import { copyText } from '../lib/clip.mjs'

const BOOK = [['밤 산책', '가로등'], ['첫눈 오는 정류장', '우체통'], ['파도 소리', '여름방학'], ['여섯 시 반', '느린 우편'], ['고양이 세수', '골목길'], ['막차', '가로등'], ['별 헤는 옥상', '느린 우편'], ['비 오는 화요일', '우체통']]
const WORD = '!신청'
/** 부른 차례대로 한 줄에 하나 */
export const setlist = s => [...s.sung, s.now].filter(Boolean).map((x, i) => `${i + 1}. ${x.t}${x.a ? ' - ' + x.a : ''}`).join('\n')
const btn = (tip, icon, on) => html`<button type="button" aria-label=${tip} title=${tip} onClick=${e => { e.stopPropagation(); on() }}><${Icon} n=${icon} /></button>`

export default {
  id: 'songs',
  save: ['word', 'book', 'only', 'one', 'max'],
  // book 노래책 { id, t, a }, now 지금 곡, wait 신청 줄 { id, t, a, who, uid }, sung 부른 곡, only 책에 있는 곡만, one 한 사람 한 곡, max 줄 길이
  init: () => ({ word: WORD, phase: 'idle', book: [], now: null, wait: [], sung: [], only: false, one: true, max: 20 }),
  demo() {
    const book = BOOK.map(([t, a], i) => ({ id: 'b' + i, t, a }))
    const at = (i, who) => ({ ...book[i], id: 's' + i, who, uid: 'u' + i })
    return { word: WORD, phase: 'open', book, now: at(1, '새벽고래'), wait: [at(4, '구름감자'), at(0, '겨울딸기'), at(6, '라면참새'), at(2, '노을젤리')], sung: [], only: true, one: true, max: 20 }
  },
  demoPress: [4000, 7000],
  view: s => ({ word: s.word, phase: s.phase, now: s.now && { id: s.now.id, t: s.now.t, a: s.now.a, who: s.now.who }, wait: s.wait.slice(0, 12).map(x => ({ id: x.id, t: x.t, who: x.who })), count: s.wait.length, no: s.sung.length + 1 }),
  open: s => s.phase === 'open',
  chat(s, m) {
    if (s.phase !== 'open' || !String(m.name ?? '').trim()) return s
    if (cmd(m.text, '!취소') === '') return s.wait.some(x => x.uid === m.id) ? { ...s, wait: s.wait.filter(x => x.uid !== m.id) } : s
    const t = cmd(m.text, s.word.trim() || WORD)?.slice(0, 60)
    if (!t || s.wait.length >= s.max || (s.one && s.wait.some(x => x.uid === m.id))) return s
    const hit = find(s.book, t)[0]
    if (!hit && s.only) return s
    const song = hit ? { t: hit.t, a: hit.a } : readSong(t)
    if ([s.now, ...s.wait].some(x => x && plain(x.t) === plain(song.t) && plain(x.a) === plain(song.a))) return s
    return { ...s, wait: [...s.wait, item(song.t, { a: song.a, who: m.name, uid: m.id })] }
  },
  say(s, rnd) { const l = s.book.length ? s.book : s.only ? [] : BOOK.map(([t]) => ({ t })); return rnd() < .12 && l.length ? `${s.word} ${l[Math.floor(rnd() * l.length)].t}` : null },
  rate: 3,

  acts: ({ get, set, go, sfx, room }) => ({
    open: on => set(s => ({ ...s, phase: on ? 'open' : 'idle', word: s.word.trim() || WORD })),
    next() { set(s => ({ ...s, now: s.wait[0] ?? null, wait: s.wait.slice(1), sung: s.now ? [...s.sung, { id: s.now.id, t: s.now.t, a: s.now.a }] : s.sung })); sfx.hit() },
    take: x => set(s => ({ ...s, wait: [...s.wait, item(x.t, { a: x.a, who: '', uid: '' })] })),
    drop: id => set(s => ({ ...s, wait: s.wait.filter(x => x.id !== id) })),
    first: id => set(s => ({ ...s, wait: [s.wait.find(x => x.id === id), ...s.wait.filter(x => x.id !== id)] })),
    now: p => { const s = get(); if (s.now) set({ now: { ...s.now, ...p } }) },
    forget: id => set(s => ({ ...s, sung: s.sung.filter(x => x.id !== id) })),
    any() { const l = get().book; if (l.length) this.take(l[randInt(l.length)]) },
    /** 줄에 있는 곡, 모자라면 노래책에서 넷을 골라 투표로 */
    vote() {
      const s = get()
      const l = (s.wait.length > 1 ? s.wait : shuffle(s.book)).slice(0, 4)
      go('vote')
      room.setTool('vote', { title: '다음 곡', opts: l.map(x => item(x.t)), votes: {}, names: {}, phase: 'edit' }, true)
    },
    clear: () => set({ now: null, wait: [], sung: [] }),
  }),
  bar: (s, a) => ({
    main: !s.now && !s.wait.length && s.phase !== 'open' ? { label: '신청 받기', on: () => a.open(true) } : { label: s.now && !s.wait.length ? '곡 끝' : '다음 곡', on: a.next, off: !s.wait.length && !s.now },
    left: [(s.phase === 'open' || s.now || s.wait.length > 0) && { icon: s.phase === 'open' ? 'lock' : 'inbox', tip: s.phase === 'open' ? '그만 받기' : '신청 받기', on: () => a.open(s.phase !== 'open') }],
    right: [{ word: '투표로', tip: '곡 넷을 투표로', on: a.vote, off: s.wait.length < 2 && s.book.length < 2 }],
    opts: [
      { label: '노래책에 있는 곡만', v: s.only, on: only => a.set({ only }) },
      { label: '한 사람 한 곡', v: s.one, on: one => a.set({ one }) },
      { label: '줄 길이', v: s.max, step: { min: 1, max: 100, unit: '곡' }, on: max => a.set({ max }) },
      { btn: '노래책에서 아무거나', icon: 'shuffle', off: !s.book.length, on: () => a.any() },
      { btn: `셋리스트 복사 (${s.sung.length + (s.now ? 1 : 0)}곡)`, icon: 'copy', off: !s.sung.length && !s.now, on: () => copyText(setlist(s)) },
      { btn: '줄과 부른 곡 비우기', icon: 'trash', off: !s.wait.length && !s.now && !s.sung.length, on: a.clear },
    ],
  }),
  line: v => (v.now ? [{ t: v.now.a || '지금', v: v.now.t, on: true }, v.wait[0] && { t: '다음', v: v.wait[0].t }] : [{ t: '채팅에', v: `${v.word} 제목`, on: true }]),

  Stage({ v, act }) {
    const S = useStage()
    if (!v.now && !v.wait.length) return html`<${Frame}><${Call} v=${v} act=${act} hint=${WORD} pre="채팅에 제목과 함께" /><//>`
    const title = v.phase === 'open' ? html`<span class="cut"><span class="d2">채팅에</span> <${Field} v=${v} act=${act} k="word" hint=${WORD} max=${12} /> <span class="d2">제목</span></span>` : v.now && html`<span class="d2">${v.no}번째 곡</span>`
    const tools = (x, i) => act && html`${i > 0 && btn('맨 앞으로', 'up', () => act.first(x.id))}${btn('빼기', 'close', () => act.drop(x.id))}`
    const side = v.count > 0 && `${v.count}곡 대기`
    // 아직 부르는 곡이 없으면 기다리는 곡이 화면을 다 씀
    if (!v.now) return html`<${Frame} area cls="t-songs" title=${title} side=${side}><${Rows} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 150} rows=${v.wait.slice(0, 4).map((x, i) => ({ id: x.id, t: x.t, sub: x.who, end: tools(x, i) }))} /><//>`
    const low = S.mini ? 40 : 72
    const now = (w, h) => html`<div class="now" key=${v.now.id}><p class=${'t' + (S.still ? '' : ' pin')} style=${`font-size:${u(fitPara(v.now.t, w * .94, h - low * 2.2, { max: S.h * (!v.wait.length ? .42 : S.mini ? .24 : .27), min: low, tight: -.045, lh: 1.12 }))}`}>${v.now.t}</p><p class="a cut" style=${`font-size:${u(low)}`}>${v.now.a}${v.now.who && html`<i>${v.now.who}</i>`}</p></div>`
    const next = (w, h) => html`<${Rows} w=${w} h=${h} max=${S.mini ? 44 : 76} rows=${v.wait.slice(0, S.mini ? 4 : 7).map((x, i) => ({ id: x.id, t: x.t, sub: S.mini ? '' : x.who, end: tools(x, i) }))} />`
    return html`<${Frame} area cls="t-songs" title=${title} side=${side}><${Split} flip at=${.6} a=${now} b=${v.wait.length > 0 && next} /><//>`
  },
  side: { icon: 'music', tip: '노래책', auto: false },
  Side({ s, act, close }) {
    const [q, setQ] = useState('')
    const [tab, setTab] = useState('book')
    const head = html`<${Seg} v=${tab} items=${[['book', '노래책'], ['sung', '부른 곡']]} on=${setTab} />`
    if (tab === 'sung') return html`<${Panel} title=${head} n=${s.sung.length} close=${close} acts=${[{ icon: 'copy', tip: '차례대로 복사', on: () => copyText(setlist(s)), off: !s.sung.length && !s.now }]}>
      <ul class="lst">${s.sung.map((x, i) => html`<li key=${x.id ?? i}><div class="sung"><span class="cut">${i + 1}. ${x.t}</span><small class="cut">${x.a}</small></div><${IcBtn} n="close" on=${() => act.forget(x.id)} aria-label="빼기" /></li>`)}</ul><//>`
    const list = q.trim() ? find(s.book, q) : s.book
    const push = ts => { const have = new Set(s.book.map(x => plain(x.t) + '|' + plain(x.a))); const more = ts.map(readSong).filter(x => x.t && !have.has(plain(x.t) + '|' + plain(x.a)) && have.add(plain(x.t) + '|' + plain(x.a))); if (more.length) act.set({ book: [...more.map(x => item(x.t, { a: x.a })), ...s.book].slice(0, 3000) }) }
    const add = () => { if (q.trim()) { push([q]); setQ('') } }
    return html`<${Panel} title=${head} n=${s.book.length} close=${close} acts=${[{ icon: 'trash', tip: '모두 지우기', on: () => act.set({ book: [] }), off: !s.book.length }]}>
      <ul class="lst"><li><input value=${q} placeholder="찾거나 더하기 (제목 - 가수)" aria-label="찾거나 더하기" onInput=${e => setQ(e.target.value)} onKeyDown=${e => e.key === 'Enter' && !e.isComposing && add()}
        onPaste=${e => { const ts = e.clipboardData.getData('text').split(/\r?\n/).filter(x => x.trim()); if (ts.length > 1) { e.preventDefault(); push(ts) } }} />${q.trim() && html`<${IcBtn} n="plus" tip="노래책에 넣기" on=${add} />`}</li>
      ${list.slice(0, 200).map(x => html`<li key=${x.id}><div><input value=${x.t} aria-label="제목" onInput=${e => act.set({ book: s.book.map(y => (y.id === x.id ? { ...y, t: e.target.value } : y)) })} /><input class="sub" value=${x.a} placeholder="가수" aria-label="가수" onInput=${e => act.set({ book: s.book.map(y => (y.id === x.id ? { ...y, a: e.target.value } : y)) })} /></div>
        <${IcBtn} n="close" on=${() => act.set({ book: s.book.filter(y => y.id !== x.id) })} aria-label="빼기" /><${IcBtn} n="next" tip="부를 줄에" on=${() => act.take(x)} /></li>`)}</ul><//>`
  },
  css: px(`
.t-songs .now { height: 100%; display: grid; align-content: space-between; min-width: 0; }
.t-songs .now .t { margin: 0; line-height: 1.12; letter-spacing: -.045em; word-break: keep-all; overflow-wrap: anywhere; }
.t-songs .now .a { margin: 0; line-height: 1.2; }
.t-songs .now .a i { font-style: normal; color: var(--fg2); margin-left: .8em; }
`) + `
.lst .sung { padding: 9px 0; }
.lst .sung small { font-size: 15px; color: var(--fg2); min-height: 0; }
`,
}
