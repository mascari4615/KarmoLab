// 제목 글자 크기. 오른쪽 글 (칠 말, 시간) 을 밀어내지 않게 그 자리를 뺀 폭에 맞춤
import { fit, u } from '../kit/ui.mjs'
import { width100 } from './fit.mjs'

/** 제목 칸의 style. say 는 칠 말, side 는 그 옆에 올 글의 본보기 ('0:00'). 가장 작게 줄여도 넘치면 말줄임 */
export function titleFit(S, t, { say = '', side = '', w = S.bw } = {}) {
  const base = S.mini ? 52 : 72
  const em = x => (width100(x, 600, -.03) / 100) * base
  // 칠 말은 받는 동안에만 보이고, 폰에서는 오른쪽 글이 다음 줄
  const gone = S.tall ? 0 : (S.open ? em(say) * .78 + base * 1.3 : 0) + (side ? em(side) + base * .3 : 0)
  const room = gone ? w - gone - (S.mini ? 28 : 48) : w
  // 반올림으로 1px 모자라 말줄임이 되지 않게 조금 남김
  return `font-size:${u(fit(t, room * .97, base, S.mini ? 34 : 48, 600, -.03))};max-width:${u(room)};display:inline-block;vertical-align:top`
}
