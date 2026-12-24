// 아직 채운 것이 없는데 방송에 띄운 화면. 제목만 구석에 남아 고장 난 것처럼 보이지 않게 제목을 크게
import { html, Frame, Text, useStage, u } from '../kit/ui.mjs'

/** t 제목 / pre 그 위의 작은 글 */
export function Only({ t, pre }) {
  const S = useStage()
  return html`<${Frame}><div style=${`position:absolute;left:0;right:0;${S.tall ? 'top:0;align-content:center;display:grid;' : ''}bottom:0`}>${pre && html`<div class="d2" style=${`font-size:${u(S.mini ? 52 : 84)};margin-bottom:${u(S.mini ? 14 : 28)}`}>${pre}</div>`}<${Text} value=${t} w=${S.bw} h=${S.bh * .8} max=${S.h * .4} tight=${-.05} lh=${1.08} /></div><//>`
}
