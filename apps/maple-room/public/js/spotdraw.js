// 3차 둘째 묶음 구역 (gap, condition, powerindex 등) 이 같이 쓰는 작은 SVG 그림 도구. DOM 없음, 문자열만
// 날짜 가로축 꺾은선 (빈 값은 끊음) 과 가로 막대 한 줄. 모양 클래스는 css/sections/spotlight.css 의 sp-svg 와 css/sections/spotlight2.css (sx- 접두)
import { esc } from './core.js';
import { md } from './format.js';

const fix = (n) => (Math.round(n * 10) / 10).toString();

/**
 * 꺾은선. dates 와 같은 길이의 vals (null 은 끊음) 를 가진 series 여럿
 * opts: W, H, yMin, yMax, invert (작은 값이 위), ticks (눈금 수), fmt (눈금 글자), base (가로 기준선 값), label (aria)
 */
export function lineSvg(dates, series, opts) {
  const { W, H = 180, invert = false, ticks = 3, fmt = (v) => fix(v), base = null, label = '' } = opts;
  let { yMin = 0, yMax } = opts;
  if (!(yMax > yMin)) yMax = yMin + 1;
  const L = 40, R = 8, T = 10, B = 20;
  const n = dates.length;
  const x = (i) => L + (n <= 1 ? (W - L - R) / 2 : (i / (n - 1)) * (W - L - R));
  const y = (v) => { const t = (v - yMin) / (yMax - yMin); return T + (invert ? t : 1 - t) * (H - T - B); };
  let grid = '';
  for (let k = 0; k <= ticks; k++) {
    const v = yMin + ((yMax - yMin) * k) / ticks;
    grid += `<line class="sp-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${L - 4}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(fmt(v))}</text>`;
  }
  if (base != null && base >= yMin && base <= yMax) grid += `<line class="sx-base" x1="${L}" x2="${W - R}" y1="${y(base).toFixed(1)}" y2="${y(base).toFixed(1)}"/>`;
  const paths = series.map((s) => {
    let d = '';
    let open = false;
    s.vals.forEach((v, i) => {
      if (v == null) { open = false; return; }
      d += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(Math.max(yMin, Math.min(yMax, v))).toFixed(1)}`;
      open = true;
    });
    const lastI = s.vals.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).at(-1);
    const dot = lastI == null ? '' : `<circle cx="${x(lastI).toFixed(1)}" cy="${y(Math.max(yMin, Math.min(yMax, s.vals[lastI]))).toFixed(1)}" r="${s.bold ? 4 : 3}" fill="${s.color}"/>`;
    return `<g${s.dim ? ' opacity=".35"' : ''}><title>${esc(s.title || '')}</title><path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.bold ? 3 : 2}" stroke-linejoin="round" stroke-linecap="round"${s.dash ? ' stroke-dasharray="5 4"' : ''}/>${dot}</g>`;
  }).join('');
  const foot = n ? `<text x="${L}" y="${H - 4}">${md(dates[0])}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${md(dates[n - 1])}</text>` : '';
  return `<svg class="sp-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${grid}${paths}${foot}</svg>`;
}
