// 글자가 칸에 딱 맞는 크기. 화면에 그려 보지 않고 폭만 재서 계산
/** 글꼴 차례. 숫자만 따로 부름 (style.css 의 CueNum) */
export const FONT = 'CueNum, Cue, sans-serif'
let ctx
const cache = new Map()
/** 100px 일 때의 폭. tight 는 글자 크기에 곱하는 자간 */
export function width100(text, weight = 800, tight = -0.035) {
  const k = weight + '|' + tight + '|' + text
  if (cache.has(k)) return cache.get(k)
  ctx ??= document.createElement('canvas').getContext('2d')
  ctx.font = `${weight} 100px ${FONT}`
  // 숫자 폭이 모두 같게 나오므로 0 으로 바꿔 잼
  const w = ctx.measureText(String(text).replace(/\d/g, '0')).width + [...text].length * tight * 100
  if (cache.size > 4000) cache.clear()
  cache.set(k, w)
  return w
}
/** box 폭 (같은 단위) 안에 들어가는 글자 크기. max 를 넘지 않음 */
export const fitSize = (text, box, max, min = 0, weight = 800) => Math.max(min, Math.min(max, (box / (width100(text || ' ', weight) || 1)) * 100))
export const clearFit = () => cache.clear()
