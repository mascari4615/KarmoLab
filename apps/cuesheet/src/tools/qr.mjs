// 링크 QR. 주소를 넣으면 바로 QR 이 됨
import { html, Edit, Text, Panel, Listing, useStage, useState, useRef, useEffect, useMemo, item, fit, u, px } from '../kit/ui.mjs'
import { qr, qrPath } from '../lib/qr.mjs'

/** 주소 앞을 안 쓰면 붙임. 글이면 그대로 */
export const full = t => { const x = t.trim(); return /^[a-z][a-z0-9+.-]*:/i.test(x) || !/^[^\s/]+\.[^\s/.]{2,}(\/|$|\?|#)/.test(x) ? x : 'https://' + x }
export const short = t => t.trim().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
/** 화면에 적을 주소. 길어서 따라 칠 수 없는 것은 어디인지만 */
export const brief = t => { const x = short(t); return x.length > 32 && /^[^\s/]+\.[^\s/]+\//.test(x) ? x.split(/[/?#]/)[0] : x }
const now = s => s.list.find(x => x.id === s.cur) ?? s.list[0]

export default {
  id: 'qr',
  save: ['list', 'cur', 'show'],
  // list { id, t 이름, u 주소 }, show 주소 글자도 보이기
  init: () => { const x = item('', { u: '' }); return { list: [x], cur: x.id, show: true } },
  demo: () => { const list = [['시청자 채팅방', 'talk.example.com/yon'], ['팬카페', 'cafe.example.com/yon'], ['노래 신청', 'example.com/song']].map(([t, a]) => item(t, { u: a })); return { list, cur: list[0].id, show: true } },
  demoPress: [3000, 5500],
  view: s => ({ now: now(s) ?? null, n: s.list.length, show: s.show }),
  acts: ({ get, set }) => ({
    to: cur => set({ cur }),
    next() { const { list, ...s } = get(); if (list.length) set({ cur: list[(list.indexOf(now({ list, ...s })) + 1) % list.length].id }) },
    put: p => { const s = get(); const x = now(s); if (x) set({ list: s.list.map(y => (y.id === x.id ? { ...y, ...p } : y)) }) },
    add: () => { const x = item('', { u: '' }); set(s => ({ ...s, list: [...s.list, x], cur: x.id })) },
  }),
  key(e, a) { if (e.code === 'ArrowRight') a.next() },
  bar: (s, a) => ({
    main: s.list.length > 1 ? { label: '다음', on: a.next } : { label: '링크 더하기', on: a.add },
    right: s.list.length > 1 ? [{ icon: 'plus', tip: '링크 더하기', on: a.add }] : [],
    opts: [{ label: '주소 글자', v: s.show, on: show => a.set({ show }) }],
  }),
  line: v => [{ t: v.now?.t, v: v.now?.u ? short(v.now.u) : '' }],

  Stage({ v, act }) {
    const S = useStage()
    const x = v.now ?? { t: '', u: '' }
    const g = useMemo(() => (x.u.trim() ? qr(full(x.u)) : null), [x.u])
    const n = g ? g.length + 8 : 33
    // 세로 화면은 위에 글, 아래에 QR
    const side = S.tall ? Math.min(S.w, S.h * .66) : S.h
    const w = S.tall ? S.bw : S.w - side - S.pad - (S.mini ? 24 : 60)
    const small = S.mini ? 38 : 64
    const url = brief(x.u)
    // 고칠 때만 주소 전부, 바로 붙여넣게 골라 둠
    const [on, setOn] = useState(false)
    const box = useRef()
    useEffect(() => { if (on) box.current?.querySelector('input')?.select() }, [on])
    return html`<div class="t-qr" style=${S.tall ? `grid-template-rows:minmax(0,1fr) ${u(side)}` : `grid-template-columns:minmax(0,1fr) ${u(side)}`}>
      <div class="say" style=${`padding:${u(S.mini ? 40 : 84)} 0 ${u(S.mini ? 36 : 76)} ${u(S.pad)}`}>
        <div class="nm"><${Text} value=${x.t} on=${act && (t => act.put({ t }))} hint="이름" w=${w} h=${(S.tall ? S.h - side : S.h) - (S.mini ? 160 : 300)} max=${S.mini ? 150 : 330} tight=${-.02} lh=${1.1} len=${20} /></div>
        ${(act || (v.show && url)) && html`<div class="ad" ref=${box} onFocusCapture=${() => setOn(true)} onBlurCapture=${() => setOn(false)}><${Edit} value=${act && on ? x.u : url} on=${act && (t => act.put({ u: t }))} hint="주소 붙여넣기" max=${600} cls=${v.show ? 'cut' : 'cut d3'} style=${`font-size:${u(fit(url || '주소 붙여넣기', w, small, small * .75, 600, -.03))}`} /></div>`}
      </div>
      <div class="code" style=${S.tall ? `width:${u(side)}` : ''}>${g ? html`<svg key=${x.u} viewBox=${`0 0 ${n} ${n}`} shape-rendering="crispEdges" role="img" aria-label=${`${x.t || url} QR`}><path d=${qrPath(g)} /></svg>` : x.u.trim() ? html`<p>주소가 너무 김</p>` : html`<svg viewBox="0 0 33 33" class="no" aria-hidden="true"><path d=${CORNERS} /></svg>`}</div>
    </div>`
  },
  side: { icon: 'list', tip: '링크', auto: false },
  Side: ({ s, act, close }) => html`<${Panel} title="링크" n=${s.list.length} close=${close}><${Listing} list=${s.list} on=${list => act.set({ list })} hint="이름" sub=${{ k: 'u', hint: '주소' }} pick=${x => act.to(x.id)} cur=${now(s)?.id} /><//>`,
  css: px(`
.t-qr { position: absolute; inset: 0; display: grid; }
.t-qr .say { display: flex; flex-direction: column; justify-content: space-between; min-width: 0; }
.t-qr .nm { min-width: 0; }
.t-qr .ad { color: var(--fg2); min-width: 0; letter-spacing: -.03em; }
.t-qr .code { background: #ebebed; color: #131416; position: relative; height: 100%; min-height: 0; }
.tall .t-qr .code { margin: auto; }
.t-qr .code svg { width: 100%; height: 100%; filter: none; }
.t-qr .code path { fill: #131416; }
.t-qr .code .no path { opacity: .12; }
.t-qr .code p { position: absolute; inset: 0; display: grid; place-content: center; font-size: 56u; }
`),
}
const CORNERS = [[4, 4], [22, 4], [4, 22]].map(([x, y]) => `M${x} ${y}h7v7h-7zm1 1v5h5v-5zm1 1h3v3h-3z`).join('')
