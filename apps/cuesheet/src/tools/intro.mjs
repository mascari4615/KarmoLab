// 대기 화면. 시작 전에는 남은 시간만큼 화면이 왼쪽부터 뒤집힘
import { html, Frame, Fill, Field, Text, Pic, useStage, useNow, clock, u, px } from '../kit/ui.mjs'
import { useDrop } from '../kit/drop.mjs'
import { putPic, choosePics } from '../lib/pics.mjs'
import { nextAt, atText } from '../lib/intro.mjs'

const KINDS = [['start', '시작 전'], ['away', '자리 비움'], ['end', '방송 끝'], ['own', '직접']]
const TEXT = { start: '곧 시작', away: '금방 올게요', end: '오늘은 여기까지', own: '잠깐 쉬는 중' }
const HINT = { start: '오늘 할 것', away: '한마디', end: '다음 방송', own: '한마디' }
const said = v => v.t.trim() || TEXT[v.kind]
/** 카운트다운하는 종류. 자리 비움은 비운 지 얼마인지를 보임 */
const down = kind => kind === 'start' || kind === 'own'

export default {
  id: 'intro',
  save: ['kind', 'words', 'mins', 'at', 'pic'],
  // words 종류마다 { t 큰 글, s 위에 붙는 한 줄 }, at 시작 시각 (비면 mins 분 동안), from 과 to 는 카운트다운의 처음과 끝, pic 배경 이미지
  init: () => ({ kind: 'start', words: Object.fromEntries(Object.entries(TEXT).map(([k, t]) => [k, { t: k === 'own' ? '' : t, s: '' }])), mins: 10, at: '', phase: 'idle', from: 0, to: 0, pic: null }),
  demo: () => ({ kind: 'start', words: { start: { t: '곧 시작', s: '시청자 참여 내전' } }, mins: 10, at: '', phase: 'run', from: Date.now() - 332e3, to: Date.now() + 268e3, pic: null }),
  view: s => ({ kind: s.kind, t: s.words[s.kind]?.t ?? '', s: s.words[s.kind]?.s ?? '', phase: s.phase, from: s.from, to: s.to, pic: s.pic }),
  tick: (s, now) => (s.phase === 'run' && down(s.kind) && now >= s.to ? { ...s, phase: 'done' } : s),
  acts: ({ get, set }) => ({
    // 무대에서 고친 글은 지금 종류의 글로
    set({ t, s: sub, ...rest }) { const s = get(); const w = { t: '', s: '', ...s.words[s.kind] }; set({ ...rest, ...((t ?? sub) != null && { words: { ...s.words, [s.kind]: { t: t ?? w.t, s: sub ?? w.s } } }) }) },
    kind: kind => set(s => ({ ...s, kind, phase: 'idle' })),
    start: () => set(s => { const now = Date.now(); return { ...s, phase: 'run', from: now, to: (down(s.kind) && nextAt(s.at, now)) || now + s.mins * 60e3 } }),
    stop: () => set({ phase: 'idle' }),
    add: n => set(s => ({ ...s, to: Math.max(Date.now() + 1000, s.to + n * 60e3), phase: 'run' })),
    async pics(files) { const pic = files[0] && await putPic(files[0], 1920); if (pic) set({ pic }) },
  }),
  bar(s, a) {
    const run = s.phase !== 'idle'
    const at = down(s.kind) && atText(s.at, Date.now())
    return {
      left: KINDS.map(([k, word]) => ({ word, tip: word, hot: s.kind === k, on: () => a.kind(k) })),
      main: s.kind === 'end' ? undefined : { label: s.phase === 'done' ? '처음으로' : run ? '멈춤' : at ? `${at}까지 카운트다운` : down(s.kind) ? `${s.mins}분 카운트다운` : '시간 표시', on: run ? a.stop : a.start },
      right: down(s.kind) && run ? [{ word: '+1분', tip: '1분 더하기', on: () => a.add(1) }, { word: '+5분', tip: '5분 더하기', on: () => a.add(5) }] : [],
      opts: [
        down(s.kind) && { label: '시작 시각', el: html`<input class="itat" value=${s.at} placeholder="20:00" maxlength="10" aria-label="시작 시각" onInput=${e => a.set({ at: e.target.value })} />` },
        down(s.kind) && !at && { label: '카운트다운', v: s.mins, step: { min: 1, max: 180, unit: '분' }, on: mins => a.set({ mins }) },
        s.pic ? { btn: '배경 이미지 빼기', icon: 'close', on: () => a.set({ pic: null }) } : { btn: '배경 이미지 넣기', icon: 'image', on: async () => a.pics(await choosePics(false)) },
      ].filter(Boolean),
    }
  },
  line: v => [{ t: v.s.trim(), v: said(v) + (left(v) ? ' ' + left(v) : ''), p: part(v), on: true }],

  Stage({ v, act }) {
    const S = useStage()
    useNow(v.phase === 'run', 250)
    const over = useDrop(act?.pics)
    const time = left(v)
    const top = html`<${Field} v=${v} act=${act} k="s" hint=${HINT[v.kind]} max=${40} cls="cut" />`
    const put = act && (t => act.set({ t }))
    const shown = act ? v.t : said(v)
    // 이미지가 있으면 이미지가 화면이고 글은 아래 띠에
    if (v.pic) {
      const h = S.mini ? 120 : 200
      return html`<div class="t-intro"><${Pic} id=${v.pic} /><div class="strip" style=${`height:${u(h)}`}><${Fill} p=${part(v)} on><div class="row"><div class="b"><${Text} value=${shown} on=${put} hint=${TEXT[v.kind]} w=${S.w * (v.s || time || act ? (S.mini ? .62 : .5) : .9) - S.pad} h=${h * .8} max=${h * .5} len=${40} /></div>${(v.s || act) && !(time && S.mini) && html`<span class="s cut">${top}</span>`}${time && html`<b style=${`font-size:${u(h * .5)}`}>${time}</b>`}</div><//></div>
        ${over && html`<div class="over inv">여기에 놓기</div>`}</div>`
    }
    const body = html`<${Frame} title=${top} side=${time}><div class="say"><${Text} value=${shown} on=${put} hint=${TEXT[v.kind]} w=${S.bw} h=${S.bh * (S.mini ? .98 : .94)} max=${S.h * .66} tight=${-.045} lh=${1.08} len=${60} /></div><//>`
    return html`<div class="t-intro">${v.kind === 'end' ? html`<div class="all inv">${body}</div>` : html`<${Fill} p=${part(v)} on>${body}<//>`}${over && html`<div class="over inv">여기에 놓기</div>`}</div>`
  },
  css: px(`
.t-intro, .t-intro .all, .t-intro .over { position: absolute; inset: 0; overflow: hidden; }
.t-intro .f0 { isolation: isolate; }
.t-intro .say { position: absolute; inset: 0; display: grid; align-content: end; }
.tall .t-intro .say { align-content: center; }
.t-intro .say > * { margin-left: -.03em; }
.t-intro > .pic { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.t-intro .strip { position: absolute; left: 0; right: 0; bottom: 0; background: var(--bg); }
.t-intro .row { height: 100%; display: flex; align-items: center; justify-content: space-between; gap: 48u; padding: 0 96u; letter-spacing: -.045em; white-space: nowrap; }
.t-intro .row > * { flex: none; }
.t-intro .row .s { flex: 0 1 auto; margin-left: auto; font-size: 64u; color: var(--fg2); }
.mini .t-intro .row { padding: 0 44u; }
.mini .t-intro .row .s { font-size: 40u; }
.t-intro .over { display: grid; place-content: center; font-size: 160u; letter-spacing: -.045em; }
`) + `
.itat { width: 120px; height: 36px; text-align: right; font-size: 17px; font-weight: 600; }
.itat::placeholder { color: var(--fg3); }
`,
}

const part = v => (v.kind === 'end' ? 1 : !down(v.kind) || v.phase === 'idle' ? 0 : v.phase === 'done' ? 1 : (Date.now() - v.from) / (v.to - v.from || 1))
/** 시작 전에는 남은 시간, 자리 비움에는 지난 시간 */
function left(v) {
  if (v.phase !== 'run') return ''
  return down(v.kind) ? clock(Math.max(0, v.to - Date.now())) : v.kind === 'away' ? clock(Date.now() - v.from, { up: true }) : ''
}
