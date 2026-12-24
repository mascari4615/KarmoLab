// 이미지 넘기기. 팬아트나 참고 이미지를 한 장씩 화면 가득. 만든 사람 이름과 함께
import { html, Edit, Field, Pic, Panel, Icon, IcBtn, useStage, useState, useEffect, useRef, item, u, px } from '../kit/ui.mjs'
import { fitSize } from '../lib/fit.mjs'
import { putPic, choosePics } from '../lib/pics.mjs'
import { useDrop } from '../kit/drop.mjs'
import { shuffle, randInt } from '../lib/rand.mjs'
import { ART } from '../data/art.mjs'

const MAX = 200

export default {
  id: 'gallery',
  save: ['title', 'list'],
  // list { id, pic 이미지 번호, t 만든 사람 } / at 지금 장 / secs 자동으로 넘기는 시간 / next 다음에 넘어갈 때, 0 이면 손으로
  init: () => ({ title: '', list: [], at: 0, secs: 0, next: 0 }),
  demo: () => ({ title: '팬아트', list: ART.map(([t, pic], i) => ({ id: 'g' + i, pic, t: ['구름감자', '노을젤리', '민트수달'][i] })), at: 0, secs: 3, next: Date.now() + 3000 }),
  demoMs: 9000,
  view: s => ({ title: s.title, at: s.at, n: s.list.length, auto: !!s.next, now: s.list[s.at] ?? null, soon: s.list[(s.at + 1) % (s.list.length || 1)]?.pic ?? null }),
  tick: (s, now) => (s.next && now >= s.next && s.list.length > 1 ? { ...s, at: (s.at + 1) % s.list.length, next: now + s.secs * 1000 } : s),
  acts: ({ get, set }) => ({
    async pics(files) {
      const fs = files.slice(0, MAX - get().list.length)
      for (const f of fs) { const pic = await putPic(f, 1920); if (pic) set(s => ({ ...s, list: [...s.list, item('', { pic })] })) }
    },
    to(at) { const s = get(); if (s.list.length) set({ at: (at + s.list.length) % s.list.length, next: s.next ? Date.now() + s.secs * 1000 : 0 }) },
    step(d) { this.to(get().at + d) },
    name: (id, t) => set(s => ({ ...s, list: s.list.map(x => (x.id === id ? { ...x, t } : x)) })),
    // 앞 장을 빼도 지금 장은 그대로
    drop(id) { const s = get(); const list = s.list.filter(x => x.id !== id); const at = list.findIndex(x => x.id === s.list[s.at]?.id); set({ list, at: at < 0 ? Math.min(s.at, Math.max(0, list.length - 1)) : at }) },
    /** 옷장 룰렛처럼 아무 장이나. 지금 장은 빼고 */
    any() { const s = get(); const n = s.list.length; if (n > 1) this.to((s.at + 1 + randInt(n - 1)) % n) },
    mix: () => set(s => ({ ...s, list: shuffle(s.list), at: 0 })),
    play: () => set(s => ({ ...s, secs: s.secs || 8, next: s.next ? 0 : Date.now() + (s.secs || 8) * 1000 })),
  }),
  bar(s, a) {
    const add = { label: s.list.length ? '이미지 더 넣기' : '이미지 고르기', on: () => choose(a) }
    if (!s.list.length) return { main: add }
    return {
      left: [{ icon: 'back', tip: '이전', on: () => a.step(-1), off: s.list.length < 2 }],
      main: s.list.length < 2 ? add : { label: '다음', on: () => a.step(1) },
      right: [{ icon: 'shuffle', tip: '아무거나', on: () => a.any(), off: s.list.length < 3 }, { icon: s.next ? 'pause' : 'play', tip: s.next ? '멈춤' : '자동으로 넘기기', on: a.play, off: s.list.length < 2 }],
      opts: [{ label: '넘기는 시간', v: s.secs || 8, step: { min: 3, max: 120, unit: '초' }, on: secs => a.set({ secs, next: s.next ? Date.now() + secs * 1000 : 0 }) }, { btn: '섞기', icon: 'shuffle', off: s.list.length < 2, on: a.mix }],
    }
  },
  key(e, a) { if (e.code === 'ArrowRight') a.step(1); if (e.code === 'ArrowLeft') a.step(-1) },
  line: v => [{ t: v.title || '이미지', v: v.now?.t || `${v.n ? v.at + 1 : 0} / ${v.n}`, on: true }],

  Stage({ v, act }) {
    const S = useStage()
    const over = useDrop(act?.pics)
    const name = v.now?.t || ''
    // 새 이미지가 뜰 때까지 앞 장을 밑에 깔아 둠. 넘어가는 사이 화면이 비지 않게
    const last = useRef(null)
    const [under, setUnder] = useState(null)
    useEffect(() => {
      setUnder(last.current)
      last.current = v.now
      const t = setTimeout(() => setUnder(null), 600)
      return () => clearTimeout(t)
    }, [v.now?.id])
    // 넘어간 바로 그 그리기에서도 앞 장이 남아 있어야 함
    const old = last.current && last.current.id !== v.now?.id ? last.current : under
    const pics = v.now ? [old?.id !== v.now.id && old, v.now].filter(Boolean) : []
    // 안 쓴 칸의 예시는 손으로 넘기는 동안만
    const hint = act && !v.auto
    const [title, by] = [v.title || (hint ? '제목' : ''), name || (hint ? '만든 사람' : '')]
    // 한 줄에 안 들어가면 제목과 이름을 두 줄로
    const fit = t => fitSize(t, S.w * (S.mini || S.tall ? .94 : .78) - S.pad * 1.6, S.mini ? 48 : 72, 0, 600)
    const lo = S.mini ? 34 : 48
    const one = fit([title, by].filter(Boolean).join('   '))
    const fs = one >= lo ? one : Math.max(lo, Math.min(fit(title), fit(by)))
    return html`<div class="t-gallery">
      ${v.now ? pics.map(x => html`<div class="pics" key=${x.id}><${Pic} id=${x.pic} cls="back" /><${Pic} id=${x.pic} cls="front" alt=${x === v.now ? name : ''} /></div>`) : act && html`<button type="button" class="none" onClick=${() => choose(act)}><${Icon} n="image" />이미지를 끌어 놓거나 붙여넣기</button>`}
      ${v.soon && html`<div class="soon"><${Pic} id=${v.soon} /></div>`}
      ${v.now && (title || by) && html`<div class=${'tag inv' + (one < lo ? ' two' : '')} style=${`font-size:${u(fs)}`}>${title && html`<${Field} v=${v} act=${act} k=title hint="제목" max=${20} cls="cut d2" />`}${by && html`<${Edit} value=${name} on=${act && (t => act.name(v.now.id, t))} hint="만든 사람" max=${20} cls="cut" />`}</div>`}
      ${v.n > 1 && !S.mini && !S.tall && html`<div class="no">${v.at + 1}<i> / ${v.n}</i></div>`}
      ${over && html`<div class="over inv">여기에 놓기</div>`}</div>`
  },
  side: { icon: 'image', tip: '이미지', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="이미지" n=${s.list.length} close=${close} foot=${html`<button type="button" class="wide" onClick=${() => choose(act)}><${Icon} n="plus" />이미지 더 넣기</button>`}>
    <ul class="lst pick">${s.list.map((x, i) => html`<li key=${x.id} class=${i === s.at ? 'cur' : ''}><button type="button" class="th" aria-label=${`${i + 1}번째 이미지 보이기`} onClick=${() => act.to(i)}><${Pic} id=${x.pic} /></button><div><input value=${x.t} placeholder="만든 사람" aria-label="만든 사람" onInput=${e => act.name(x.id, e.target.value)} /></div><${IcBtn} n="close" aria-label="빼기" on=${() => act.drop(x.id)} /></li>`)}</ul><//>`,
  css: px(`
.t-gallery, .t-gallery .pics, .t-gallery .over { position: absolute; inset: 0; overflow: hidden; }
.t-gallery .pic { position: absolute; inset: 0; width: 100%; height: 100%; }
.t-gallery .front { object-fit: contain; animation: pin .4s var(--ease); }
/* 흐린 만큼 가장자리로 바탕이 비치므로 넉넉히 키움 */
.t-gallery .back { object-fit: cover; filter: blur(60u) brightness(.45); transform: scale(1.3); }
.mini .t-gallery .back { filter: blur(30u) brightness(.45); }
.stage[data-plate=clear] .t-gallery .back { display: none; }
.t-gallery .soon { position: absolute; width: 1px; height: 1px; opacity: 0; overflow: hidden; }
.t-gallery .tag { position: absolute; left: 0; bottom: 0; display: flex; gap: .5em; align-items: baseline; padding: 30u 48u 30u 96u; line-height: 1.1; letter-spacing: -.035em; white-space: nowrap; max-width: 78%; }
.t-gallery .tag > * { min-width: 0; }
.t-gallery .two { flex-direction: column; gap: 0; }
.mini .t-gallery .tag { padding: 18u 30u 18u 44u; }
.mini .t-gallery .tag, .tall .t-gallery .tag { max-width: 94%; }
.t-gallery .no { position: absolute; right: 0; bottom: 0; padding: 30u 96u 30u 48u; font-size: 72u; line-height: 1.1; background: var(--bg); }
.t-gallery .no i { font-style: normal; color: var(--fg2); }
.t-gallery .none { position: absolute; inset: 0; width: 100%; display: grid; place-content: center; justify-items: center; gap: 40u; font-size: 72u; color: var(--fg2); opacity: 1; }
.t-gallery .none svg.i { width: 200u; height: 200u; stroke-width: 1.2; color: var(--fg3); }
.t-gallery .over { display: grid; place-content: center; font-size: 160u; letter-spacing: -.045em; }
.pick .th { width: 72px; height: 46px; flex: none; overflow: hidden; background: var(--fill); }
.pick .th img { width: 100%; height: 100%; object-fit: cover; display: block; }
.pick li { min-height: 62px; }
`),
}
const choose = async act => { const f = await choosePics(); if (f.length) act.pics(f) }
