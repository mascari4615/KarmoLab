// 화면을 채우는 시각. 타이머, 시계, 노방종, 뽀모도로, 같이보기가 같이 씀
// 폭이 좁은 세로 화면에서는 한 줄로 두면 글자가 작아지므로 시, 분, 초를 줄로 쌓음
import { html, Huge, Edit, useStage, useState, useRef, useEffect, u, fit, readTime, clock, px } from './ui.mjs'

const UNIT = ['시간', '분', '초']
/** t 는 1:02:03 꼴의 글. pre 앞에 붙는 작은 글 (오전, 오후), units 쌓을 때 줄마다 붙는 말
 *  min 이면 숫자만 친 것을 분으로 읽음. 나머지는 Huge 와 같음 */
export function BigTime({ t, pre = '', units = UNIT, min, cls = '', secs, on, foot, tall = .82 }) {
  const S = useStage()
  const [open, set] = useState(false)
  const box = useRef()
  const fix = on && S.edit
  useEffect(() => { if (open) box.current?.querySelector('input')?.focus({ preventScroll: true }) }, [open])
  // 폭이 같은 숫자의 1 은 왼쪽이 비어 제목보다 안으로 들어가 보임
  const one = t[0] === '1' ? ' one' : ''
  // 쌓인 글은 누르면 한 줄 입력 칸으로 바뀜
  if (S.tall && !(fix && open)) {
    const row = t.split(':')
    const unit = units.slice(3 - row.length)
    const wide = (x, k) => 1 / fit('0'.repeat(Math.max(2, x.length)), 1, 9) + .36 * k.length + .12
    const fs = Math.min(...row.map((x, i) => S.bw / wide(x, unit[i])), (S.bh - 60 - (pre ? 140 : 0)) / row.length / .96)
    return html`<div class="huge"><div class=${'stk ' + cls} style=${`font-size:${u(fs)}`} onClick=${fix && (() => set(true))}>${pre && html`<i class="pre">${pre}</i>`}${row.map((x, i) => html`<p key=${unit[i]} class=${x[0] === '1' ? 'one' : ''}>${x}<i>${unit[i]}</i></p>`)}</div>${foot}</div>`
  }
  if (fix) {
    const fs = fit(t.replace(/\d/g, '0'), S.bw, S.bh * tall, 0, 600, -.045)
    const body = min ? html`<div class="huge"><div class=${cls + one} style=${`font-size:${u(fs)}`}><${Minutes} secs=${secs} on=${on} style=${`field-sizing:fixed;width:${u(S.bw)}`} /></div>${foot}</div>`
      : html`<${Huge} t=${t} cls=${cls} secs=${secs} on=${on} foot=${foot} tall=${tall} />`
    // 대문자로 적으면 이벤트 이름이 FocusOut 이 되어 안 불림
    return html`<div class="bt" ref=${box} onfocusout=${() => set(false)}>${body}</div>`
  }
  if (!pre) return html`<${Huge} t=${t} cls=${cls} foot=${foot} tall=${tall} />`
  const fs = fit(t.replace(/\d/g, '0') + '0', S.bw, S.bh * tall, 0, 600, -.045)
  return html`<div class="huge"><div class=${cls} style=${`font-size:${u(fs)}`}><i class="pre">${pre}</i>${t}</div>${foot}</div>`
}
/** 숫자만 치면 분. 50 은 50분, 1:30 은 1분 30초 */
function Minutes({ secs, on, style }) {
  const [t, set] = useState(null)
  const done = () => { if (t != null) { const v = readTime(minutes(t)); if (v) on(v) } set(null) }
  return html`<${Edit} style=${style} label="시간" value=${t ?? clock(secs * 1000)} on=${set} onBlur=${done} max=${8} onKey=${e => { if (e.key === 'Enter') e.target.blur() }} />`
}
export const minutes = t => (/^\s*\d+\s*$/.test(t) ? t.trim() + '분' : t)

export const bigCss = px(`
.bt { display: contents; }
.huge .pre { font-style: normal; font-size: .3em; letter-spacing: -.03em; color: var(--fg2); margin: 0 .3em 0 .1em; }
.huge > .stk { display: grid; gap: .1em; justify-items: start; }
.huge > .stk .one:last-child { margin-left: -.07em; }
.huge > .stk p { line-height: .84; }
/* 초만 폭이 같은 숫자. 시와 분은 1 옆이 벌어져 보임 */
.huge > .stk p:not(:last-child) { font-variant-numeric: proportional-nums; }
.huge > .stk p i { font-style: normal; font-size: .34em; letter-spacing: -.03em; margin-left: .2em; color: var(--fg2); }
.huge > .stk .pre { font-size: 120u; line-height: 1; margin: 0 0 0 .12em; }
`)
