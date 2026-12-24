// 이미지로 내보내는 도구들의 종이. 비율 고르기, 저장이나 복사가 끝났다는 표시
import { html, Stage, useStage, savePic, u, px } from './ui.mjs'

export const SIZE = { wide: [1920, 1080], tall: [1080, 1350], square: [1080, 1080] }
export const NAME = { wide: '가로', tall: '세로', square: '정사각' }
/** 처음 비율. 폰처럼 세로로 긴 화면이면 세로 */
export const first = () => (globalThis.innerWidth < globalThis.innerHeight ? 'tall' : 'wide')

/** 저장하거나 복사한 뒤 잠깐 남는 표시. s.said = { k: 'save' | 'copy' | 'text', at } */
export const said = (k, set) => set({ said: { k, at: Date.now() } }, false)
export const fade = (s, now) => (s.said && now > s.said.at + 1600 ? { ...s, said: null } : s)

/** 이미지로 내보냄. 브라우저가 복사를 막으면 아무 표시도 안 남음 */
export const put = (Pic, v, ratio, { name, copy }) => { const [w, h] = SIZE[ratio]; return savePic(Pic, v, { w, h, copy, name: `${name} ${NAME[ratio]}` }).catch(() => null) }

const ok = (s, k) => s.said?.k === k
export const saveBtn = (s, on) => ({ label: ok(s, 'save') ? '저장됨' : '이미지 저장', on })
export const copyBtn = (s, on) => ({ icon: ok(s, 'copy') ? 'check' : 'copy', tip: '이미지로 복사', on, hot: ok(s, 'copy') })
export const textBtn = (s, on) => ({ word: ok(s, 'text') ? '복사됨' : '글 복사', tip: '붙여넣을 글', on, hot: ok(s, 'text') })
export const ratios = (s, on) => ({ set: Object.keys(SIZE).map(k => ({ word: NAME[k], tip: SIZE[k].join(' x '), on: () => on(k), hot: s.ratio === k })) })

/** 진행 화면에 놓이는 저장될 비율 그대로의 종이 한 장 */
export function Desk({ ratio, children }) {
  const S = useStage()
  const [w, h] = SIZE[ratio]
  const k = Math.min(S.w / w, S.h / h)
  return html`<div class="desk"><div style=${`width:${u(w * k)};height:${u(h * k)}`}><${Stage} edit>${children}<//></div></div>`
}
export const CSS = px(`
.desk { position: absolute; inset: 0; display: grid; place-items: center; background: var(--w1); }
.desk > div { position: relative; }
`)
