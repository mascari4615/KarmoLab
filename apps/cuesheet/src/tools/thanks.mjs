// 후원 읽기. 들어온 후원을 줄 세워 하나씩 크게. 읽은 것과 안 읽은 것이 갈려서 빠뜨리지 않음
import { html, Frame, Win, Wall, Panel, useStage, newId, px } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'

const won = n => (n >= 1e4 && n % 1e4 === 0 ? `${(n / 1e4).toLocaleString('ko-KR')}만 원` : `${n.toLocaleString('ko-KR')}원`)
const what = x => (x.sub ? `구독 ${x.sub}개월` : won(x.pay))
const KEEP = 500

export default {
  id: 'thanks',
  // wait 아직 안 읽은 것 (온 차례), cur 지금 읽는 것, past 읽은 것 (새것 먼저) / min 이보다 작으면 줄에 안 넣음
  init: () => ({ wait: [], cur: null, past: [], min: 0, sum: true }),
  demo: () => ({ wait: [{ id: 'w1', who: '라면참새', pay: 1000, sub: 0, t: '저녁 뭐 드셨어요' }, { id: 'w2', who: '민트수달', pay: 0, sub: 6, t: '' }, { id: 'w3', who: '반숙호두', pay: 10000, sub: 0, t: '생일 축하해요' }], cur: { id: 'c', who: '구름감자', pay: 5000, sub: 0, t: '방금 그 판 진짜 잘했어요' }, past: [{ id: 'p1', who: '새벽고래', pay: 1000, sub: 0, t: '' }], min: 0, sum: true }),
  demoPress: [3000, 5600],
  demoMs: 8000,
  view: s => ({ cur: s.cur, left: s.wait.length, names: [...new Set(s.past.map(x => x.who))].slice(0, 80), sum: s.sum }),
  open: () => true,
  sig: false,
  chat(s, m) {
    if (!(m.pay > 0 || m.sub > 0) || (!m.sub && m.pay < s.min)) return s
    return { ...s, wait: [...s.wait, { id: newId(), who: m.name, pay: m.pay, sub: m.sub, t: String(m.text ?? '').trim().slice(0, 200) }].slice(-KEEP) }
  },
  say: (s, rnd) => (rnd() < .06 ? { pay: [1000, 1000, 2000, 5000, 10000][Math.floor(rnd() * 5)], text: ['', '오늘도 재밌어요', '화이팅', '노래 한 곡만', '첫 후원이에요'][Math.floor(rnd() * 5)] } : rnd() < .02 ? { sub: 1 + Math.floor(rnd() * 12) } : null),
  rate: 4,
  acts: ({ get, set, sfx }) => ({
    next() { const s = get(); set({ cur: s.wait[0] ?? null, wait: s.wait.slice(1), past: s.cur ? [s.cur, ...s.past].slice(0, KEEP) : s.past }); if (s.wait[0]) sfx.pop() },
    take(x) { const s = get(); set({ cur: x, wait: s.wait.filter(y => y.id !== x.id), past: [...(s.cur ? [s.cur] : []), ...s.past.filter(y => y.id !== x.id)] }) },
    clear: () => set({ wait: [], cur: null, past: [] }),
    names: () => copyText([...new Set(get().past.map(x => x.who))].reverse().join('\n')),
  }),
  bar: (s, a) => ({
    left: [{ icon: 'trash', tip: '모두 비우기', on: a.clear, off: !s.past.length && !s.wait.length && !s.cur }],
    main: s.wait.length || !s.cur ? { label: `다음${s.wait.length ? ' ' + s.wait.length : ''}`, on: () => a.next(), off: !s.wait.length } : { label: '다 읽음', on: () => a.next() },
    right: [{ icon: 'copy', tip: '읽은 이름 복사', on: a.names, off: !s.past.length }],
    opts: [
      { label: '이만큼부터', v: s.min, step: { min: 0, max: 1e6, by: 1000, unit: '원' }, on: min => a.set({ min }) },
      { label: '금액 보이기', v: s.sum, on: sum => a.set({ sum }) },
    ],
  }),
  line: v => [v.cur ? { t: v.cur.who, v: v.sum || v.cur.sub ? what(v.cur) : '고마워요', on: true } : { t: '오늘 고마운 사람', v: v.names.length + '명' }],
  side: { icon: 'list', tip: '들어온 후원' },
  Side: ({ s, act, close }) => html`<${Panel} title="안 읽음" n=${s.wait.length} close=${close}>
    <ul class="lst">${[...s.wait.map(x => [x, false]), ...s.past.slice(0, 80).map(x => [x, true])].map(([x, old]) => html`<li key=${x.id} class=${old ? 'done' : ''}><button type="button" class=${'txtb' + (old ? ' d3' : '')} onClick=${() => act.take(x)}>${x.who} ${what(x)}${x.t && html`<small>${x.t}</small>`}</button></li>`)}</ul><//>`,
  Stage({ v }) {
    const S = useStage()
    if (v.cur) return html`<${Win} title=${v.cur.sub ? '구독 고마워요' : '후원 고마워요'} side=${(v.sum || v.cur.sub > 0) && what(v.cur)} t=${v.cur.who} sub=${v.cur.t && html`<span class="t-thanks">${v.cur.t}</span>`} right=${v.left > 0 && `다음 ${v.left}`} />`
    return html`<${Frame} title="오늘 고마운 사람" side=${v.names.length > 0 && v.names.length + '명'}>
      <${Wall} names=${v.names.length ? v.names : ['아직 없음']} w=${S.bw} h=${S.ah + (S.mini ? 0 : 60)} max=${S.mini ? 64 : 140} /><//>`
  },
  css: px(`
.t-thanks { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.25; word-break: keep-all; overflow-wrap: anywhere; }
.side .d3 { color: var(--fg3); }
`),
}
