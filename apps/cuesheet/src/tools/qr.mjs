// 링크 QR. 주소를 넣으면 바로 QR 이 됨
import { html, Edit, Text, Panel, Listing, useStage, useState, useRef, useEffect, useMemo, item, fit, u, px } from '../kit/ui.mjs'
import { qr, qrPath } from '../lib/qr.mjs'

/** 주소 앞을 안 쓰면 붙임. 글이면 그대로 */
export const full = t => { const x = t.trim(); return /^[a-z][a-z0-9+.-]*:/i.test(x) || !/^[^\s/]+\.[^\s/.]{2,}(\/|$|\?|#)/.test(x) ? x : 'https://' + x }
export const short = t => t.trim().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
/** 화면에 적을 주소. 길어서 따라 칠 수 없는 것은 어디인지만 */
export const brief = t => { const x = short(t); return x.length > 32 && /^[^\s/]+\.[^\s/]+\//.test(x) ? x.split(/[/?#]/)[0] : x }
const now = s => s.list.find(x => x.id === s.cur) ?? s.list[0]
const has = x => !!x?.u.trim()
const isUrl = t => /^[a-z][a-z0-9+.-]*:\S+$/i.test(full(t))

export default {
  id: 'qr',
  save: ['list', 'cur', 'show'],
  // list { id, t 이름, u 주소 }, show 주소도 글자로 보이기, was 새 링크를 쓰는 동안 방송에 남겨 둘 앞의 링크
  init: () => { const x = item('', { u: '' }); return { list: [x], cur: x.id, was: null, show: true } },
  demo: () => { const list = [['시청자 채팅방', 'talk.example.com/yon'], ['팬카페', 'cafe.example.com/yon'], ['노래 신청', 'example.com/song']].map(([t, a]) => item(t, { u: a })); return { list, cur: list[0].id, was: null, show: true } },
  demoPress: [3000, 5500],
  view: s => { const x = now(s); return { now: x ?? null, air: has(x) ? null : s.list.find(y => y.id === s.was && has(y)) ?? null, show: s.show } },
  acts: ({ get, set }) => ({
    to: cur => set({ cur }),
    /** 주소가 있는 것끼리 앞뒤로 */
    step(d) {
      const s = get()
      const l = s.list.filter(y => has(y) || y === now(s))
      const x = l[(l.indexOf(now(s)) + d + l.length) % l.length]
      if (x && has(x)) set({ cur: x.id })
    },
    // 옆 판에서 링크를 다 뺀 뒤에도 무대에 쓰면 새 링크가 됨
    put: p => { const s = get(); const x = now(s) ?? item('', { u: '' }); set({ list: (s.list.length ? s.list : [x]).map(y => (y.id === x.id ? { ...y, ...p } : y)), cur: x.id }) },
    // 아직 빈 링크가 있으면 그것부터
    add: () => set(s => { const old = s.list.find(y => !has(y) && !y.t.trim()); const x = old ?? item('', { u: '' }); return { ...s, list: old ? s.list : [...s.list, x], cur: x.id, was: has(now(s)) ? now(s).id : s.was } }),
    /** 복사해 둔 주소가 있으면 바로 넣고, 못 읽으면 주소 칸에 커서 */
    async paste() {
      if (!now(get())) this.add()
      const el = globalThis.document?.querySelector('.t-qr .ad input')
      el?.focus()
      const t = String(await navigator.clipboard?.readText?.().catch(() => '') ?? '').trim()
      if (isUrl(t) && !has(now(get()))) { this.put({ u: t.slice(0, 600) }); el?.blur() }
    },
  }),
  key(e, a) { if (e.code === 'ArrowRight') a.step(1); if (e.code === 'ArrowLeft') a.step(-1) },
  bar(s, a) {
    const n = s.list.filter(has).length
    const empty = !has(now(s))
    return {
      main: empty ? { label: '주소 붙여넣기', on: () => a.paste() } : n > 1 ? { label: '다음', on: () => a.step(1) } : { label: '링크 더하기', on: a.add },
      left: n > 1 || (n && empty) ? [{ icon: 'back', tip: '이전', on: () => a.step(-1) }] : [],
      right: n > 1 && !empty ? [{ icon: 'plus', tip: '링크 더하기', on: a.add }] : [],
      opts: [{ label: '주소 보이기', v: s.show, on: show => a.set({ show }) }],
    }
  },
  line(v) { const x = v.air ?? v.now; return [{ t: x?.t.trim() || '링크', v: has(x) ? short(x.u) : '' }] },

  Stage({ v, act }) {
    const S = useStage()
    const x = (!act && v.air) || (v.now ?? { t: '', u: '' })
    const ok = has(x)
    const g = useMemo(() => (ok ? qr(full(x.u)) : null), [x.u])
    const n = g ? g.length + 8 : 33
    // 세로 화면은 위에 글, 아래에 QR
    const side = S.tall ? Math.min(S.w, S.h * .66) : S.h
    const w = S.tall ? S.bw : S.w - side - S.pad * 2
    const small = S.mini ? 38 : 64
    const url = brief(x.u)
    const ads = `font-size:${u(fit(url || '주소 붙여넣기', w, small, S.mini ? 34 : 48, 600, -.03))}`
    // 고칠 때만 주소 전부, 바로 붙여넣게 골라 둠
    const [on, setOn] = useState(false)
    const box = useRef()
    useEffect(() => { if (on) box.current?.querySelector('input')?.select() }, [on])
    // 쓴 것이 없으면 방송에는 아무것도 안 나감
    if (!act && !ok && !x.t.trim()) return null
    return html`<div class="t-qr" style=${S.tall ? `grid-template-rows:minmax(0,1fr) ${u(side)}` : `grid-template-columns:minmax(0,1fr) ${u(side)}`}>
      <div class="say" style=${`padding:${u(S.mini ? 40 : 84)} ${u(S.pad)} ${u(S.mini ? 36 : 76)} ${u(S.pad)}`}>
        <div class="nm"><${Text} value=${act ? x.t : x.t.trim() || '링크'} on=${act && (t => act.put({ t }))} hint=${ok ? '링크' : '이름'} cls=${ok ? 'def' : ''} w=${w} h=${(S.tall ? S.h - side : S.h) - (S.mini ? 160 : 300)} max=${S.mini ? 150 : 330} tight=${-.02} lh=${1.1} len=${20} /></div>
        ${(act || (v.show && url)) && html`<div class="ad" ref=${box} onFocusCapture=${() => setOn(true)} onBlurCapture=${() => setOn(false)}>${act ? html`<${Edit} value=${on ? x.u : url} on=${t => act.put({ u: t })} hint="주소 붙여넣기" max=${600} cls=${v.show ? 'cut' : 'cut d3'} style=${ads} />` : html`<span style=${ads}>${url.split(/(?=\.)|(?<=\/)/).map(t => html`${t}<wbr />`)}</span>`}</div>`}
      </div>
      <div class=${'code' + (ok || act ? '' : ' off')} style=${S.tall ? `width:${u(side)}` : ''}>${g ? html`<svg key=${x.u} viewBox=${`0 0 ${n} ${n}`} shape-rendering="crispEdges" role="img" aria-label=${`${x.t || url} QR`}><path d=${qrPath(g)} /></svg>` : ok ? html`<p>주소가 너무 김</p>` : act && html`<svg viewBox="0 0 33 33" class="no" aria-hidden="true"><path d=${CORNERS} /></svg>`}</div>
    </div>`
  },
  side: { icon: 'list', tip: '링크', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="링크" n=${s.list.length} close=${close}><${Listing} list=${s.list} on=${list => act.set({ list })} hint="이름" sub=${{ k: 'u', hint: '주소' }} pick=${x => act.to(x.id)} cur=${now(s)?.id} /><//>`,
  css: px(`
.t-qr { position: absolute; inset: 0; display: grid; }
.t-qr .say { display: flex; flex-direction: column; justify-content: space-between; min-width: 0; }
.t-qr .nm { min-width: 0; }
.t-qr .ad { color: var(--fg2); min-width: 0; letter-spacing: -.03em; line-height: 1.15; }
.t-qr .ad span { overflow-wrap: anywhere; }
.t-qr .code { background: #ebebed; color: #131416; position: relative; height: 100%; min-height: 0; }
.tall .t-qr .code { margin: auto; }
.t-qr .off { background: none; }
.t-qr .code svg { width: 100%; height: 100%; filter: none; }
.t-qr .code path { fill: #131416; }
.t-qr .code .no path { opacity: .12; }
.t-qr .code p { position: absolute; inset: 0; display: grid; place-content: center; font-size: 56u; }
`),
}
const CORNERS = [[4, 4], [22, 4], [4, 22]].map(([x, y]) => `M${x} ${y}h7v7h-7zm1 1v5h5v-5zm1 1h3v3h-3z`).join('')
