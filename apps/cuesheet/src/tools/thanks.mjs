// 후원 읽기. 들어온 후원을 줄 세워 하나씩 크게. 읽은 것과 안 읽은 것이 갈려서 빠뜨리지 않음
import { html, Frame, Big, Wall, Panel, useStage, newId, fit, fitPara, u } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'
import { crowd } from '../lib/crowd.mjs'

const won = n => (n >= 1e4 && n % 1e4 === 0 ? `${(n / 1e4).toLocaleString('ko-KR')}만 원` : `${n.toLocaleString('ko-KR')}원`)
const what = x => (x.sub ? `구독 ${x.sub}개월` : won(x.pay))
const KEEP = 500
const people = s => [...new Set(s.past.map(x => x.who))]
// 후원이 오기 전에 자리와 크기를 보는 글. 읽은 것에 안 남음
const SAMPLE = { id: 'sample', who: '예시', pay: 1000, sub: 0, t: '후원 글이 여기에 뜸' }

/** 읽던 것까지 읽은 것으로 */
const read = s => (s.cur && s.cur.id !== SAMPLE.id ? [s.cur, ...s.past].slice(0, KEEP) : s.past)

export default {
  id: 'thanks',
  // wait 아직 안 읽은 것 (온 차례), cur 지금 읽는 것, past 읽은 것 (새것 먼저) / min 이보다 작으면 줄에 안 넣음
  init: () => ({ wait: [], cur: null, past: [], min: 0, sum: true }),
  demo: () => ({ wait: [{ id: 'w1', who: '라면참새', pay: 1000, sub: 0, t: '저녁 뭐 드셨어요' }, { id: 'w2', who: '민트수달', pay: 0, sub: 6, t: '' }, { id: 'w3', who: '반숙호두', pay: 10000, sub: 0, t: '생일 축하해요' }], cur: { id: 'c', who: '구름감자', pay: 5000, sub: 0, t: '방금 그 판 진짜 잘했어요' }, past: [{ id: 'p1', who: '새벽고래', pay: 1000, sub: 0, t: '' }], min: 0, sum: true }),
  demoPress: [3000, 5600],
  demoMs: 8000,
  view: s => ({ cur: s.cur, left: s.wait.length, names: people(s).slice(0, 80), n: people(s).length, sum: s.sum }),
  open: () => true,
  sig: false,
  chat(s, m) {
    if (!(m.pay > 0 || m.sub > 0) || (!m.sub && m.pay < s.min)) return s
    return { ...s, wait: [...s.wait, { id: newId(), who: m.name, pay: m.pay, sub: m.sub, t: String(m.text ?? '').trim().slice(0, 200) }].slice(-KEEP) }
  },
  say: (s, rnd) => (rnd() < .06 ? { pay: [1000, 1000, 2000, 5000, 10000][Math.floor(rnd() * 5)], text: ['', '오늘도 재밌어요', '화이팅', '노래 한 곡만', '첫 후원이에요'][Math.floor(rnd() * 5)] } : rnd() < .02 ? { sub: 1 + Math.floor(rnd() * 12) } : null),
  rate: 4,
  // 되돌려도 그 사이에 온 후원은 남김
  undo(s, now) {
    const had = new Set([...s.wait, ...s.past, ...(s.cur ? [s.cur] : [])].map(x => x.id))
    return { ...s, wait: [...s.wait, ...now.wait.filter(x => !had.has(x.id))].slice(-KEEP) }
  },
  acts: ({ get, set, sfx }) => ({
    next() { const s = get(); set({ cur: s.wait[0] ?? null, wait: s.wait.slice(1), past: read(s) }); if (s.wait[0]) sfx.pop() },
    take(x) { const s = get(); set({ cur: x, wait: s.wait.filter(y => y.id !== x.id), past: read(s).filter(y => y.id !== x.id) }) },
    sample: () => set({ cur: SAMPLE }),
    clear: () => set({ wait: [], cur: null, past: [] }),
    names: () => copyText(people(get()).reverse().join('\n')),
  }),
  bar: (s, a) => ({
    left: [{ icon: 'trash', tip: '모두 지우기', on: a.clear, off: !s.past.length && !s.wait.length && !s.cur }],
    main: s.wait.length ? { label: '다음', on: () => a.next() } : s.cur ? { label: '다 읽음', on: () => a.next() } : s.past.length ? { label: '다음', off: true } : { label: '예시 보기', on: a.sample },
    right: [{ icon: 'copy', tip: '읽은 이름 복사', on: a.names, off: !s.past.length }],
    opts: [
      { label: '최소 금액', v: s.min, step: { min: 0, max: 1e6, by: 1000, unit: '원' }, on: min => a.set({ min }) },
      { label: '금액 보이기', v: s.sum, on: sum => a.set({ sum }) },
    ],
  }),
  line: v => [v.cur ? { t: v.cur.who, v: v.sum || v.cur.sub ? what(v.cur) : '고마워요', on: true } : { t: '오늘 고마운 사람', v: v.n > 0 ? v.n + '명' : null }],
  side: { icon: 'list', tip: '들어온 후원' },
  Side: ({ s, act, close }) => html`<${Panel} title="안 읽음" n=${s.wait.length} close=${close}>
    <ul class="lst">${[...s.wait.map(x => [x, false]), ...s.past.slice(0, 80).map(x => [x, true])].map(([x, old]) => html`<li key=${x.id} class=${old ? 'done' : ''}><button type="button" class=${'txtb' + (old ? ' d3' : '')} onClick=${() => act.take(x)}>${x.who} ${what(x)}${x.t && html`<small>${x.t}</small>`}</button></li>`)}</ul><//>`,
  Stage({ v }) {
    const S = useStage()
    if (v.cur) return html`<${One} v=${v} x=${v.cur} />`
    if (!v.n) return html`<${Frame} area title="오늘 고마운 사람"><p class="d3" style=${`font-size:${u(fit('첫 후원을 기다리는 중', S.bw, S.mini ? 60 : 104))}`}>첫 후원을 기다리는 중</p><//>`
    return html`<${Frame} title="오늘 고마운 사람" side=${v.n + '명'}><${Wall} ...${crowd(v.names, S.bw, S.ah + (S.mini ? 0 : 60), { lo: S.mini ? 34 : 48, max: S.mini ? 64 : 140, total: v.n })} /><//>`
  },
}

/** 지금 읽는 후원. 글이 길면 이름을 줄여 글 자리를 냄 */
function One({ v, x }) {
  const S = useStage()
  const [lo, max, gap, top] = S.mini ? [34, 60, 28, 28] : [48, 104, 48, 60]
  let name, h, fs
  for (const k of x.t ? [.38, .28, .18] : [.45]) {
    name = fit(x.who, S.bw, S.h * k)
    h = S.bh - name * 1.08 - gap - top
    fs = fitPara(x.t, S.bw * .98, h, { max: Math.max(lo, Math.min(max, name * .7)), min: lo, lh: 1.25 })
    if (fs > lo) break
  }
  const text = `font-size:${u(fs)};line-height:1.25;word-break:keep-all;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${Math.max(1, Math.floor(h / fs / 1.25))};overflow:hidden`
  return html`<${Frame} flip title=${x.sub ? '구독 고마워요' : '후원 고마워요'} side=${(v.sum || x.sub > 0) && what(x)} right=${v.left > 0 && `${v.left}명 남음`}>
    <div class="winr"><${Big} max=${name}>${x.who}<//>${x.t && html`<p key=${x.id} style=${text}>${x.t}</p>`}</div><//>`
}
