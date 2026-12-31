/**
 * 오락실 판이 쓰는 공용 모양 (`css/arcade-host.css`)
 *
 * 오락실 장은 KarmoLab 셸 CSS 를 안 실음. 판의 화면들이 쓰는 토큰과 공용 부품 (btn, 입력 칸, tool-status) 만
 * 정본 `css/toolbox.css`, `css/tools.css` 에서 뽑아 `#board` 안에만 걸리게 냄. 손으로 옮긴 사본을 두지 않으려는 것
 * `:where(#board)` 라 특이도는 원본 그대로
 */
import postcss from 'postcss';

const PART = /^(\.btn\b|\.btn-|input\b|textarea\b|select\b|\.range-value\b|\.tool-status\b|\.field-group textarea)/;
const TOKENS = /^(:root|\[data-theme="light"\])$/;

export function arcadeCss(sources) {
  const out = postcss.root();
  let tokens = 0;
  let parts = 0;
  const take = (rule, into) => {
    if (TOKENS.test(rule.selector) && rule.parent.type === 'root') {
      into.append(rule.clone());
      tokens += 1;
      return;
    }
    const own = rule.selectors.filter((s) => PART.test(s));
    if (!own.length) return;
    into.append(rule.clone({ selectors: own.map((s) => `:where(#board) ${s}`) }));
    parts += 1;
  };
  for (const css of sources) {
    for (const node of postcss.parse(css).nodes) {
      if (node.type === 'rule') take(node, out);
      if (node.type !== 'atrule' || node.name !== 'media') continue;
      const media = node.clone({ nodes: [] });
      node.each((r) => { if (r.type === 'rule') take(r, media); });
      if (media.nodes.length) out.append(media);
    }
  }
  if (tokens < 2 || parts < 10) throw new Error(`[arcade-css] 정본에서 뽑은 것이 너무 적다 (토큰 ${tokens}, 부품 ${parts}). 선택자 이름이 바뀌었나`);
  out.walkComments((c) => c.remove());
  return `/* scripts/build-arcade-site.mjs 가 css/toolbox.css 와 css/tools.css 에서 뽑아 만든다. 손으로 고치지 마라 */
:where(#board) *,:where(#board) *::before,:where(#board) *::after{box-sizing:border-box;margin:0;padding:0}
:where(#board) button{font-family:inherit}
#board{font:400 var(--font-size-md)/1.6 var(--font-sans);color:var(--text-primary)}
` + out.toString() + '\n';
}
