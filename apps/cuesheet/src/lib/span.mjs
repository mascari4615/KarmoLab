// 걸린 시간을 말로. 3시간 12분, 12분 30초, 40초
/** 1시간을 넘으면 초는 뺌 */
export function long(ms) {
  const s = Math.floor(ms / 1000)
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60]
  return h ? `${h.toLocaleString('ko-KR')}시간${m ? ` ${m}분` : ''}` : m ? `${m}분${s % 60 ? ` ${s % 60}초` : ''}` : `${s}초`
}
