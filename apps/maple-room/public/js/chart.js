// SVG 꺾은선 하나 (캐릭터 상세의 히스토리). 데이터 준비는 부르는 쪽 몫, 여기는 좌표와 그리기만
// - 좌표계 = 실제 폭과 높이. 늘이기 없이 그려 좁은 화면에서도 글자와 점이 안 찌그러짐
// - 가로축은 날짜라 빈 날이 있으면 그만큼 벌어지고, 값이 없는 날에서는 선을 끊음
// - 눈금 숫자는 선 위에 카드 색 테두리로, 선 끝에 이름 (넓으면 마지막 값까지)
// - 가리키거나 탭하면 그 날 세로선과 값 풍선
// - 값이 바뀐 그리기만 선이 왼쪽에서 그려짐 (폭만 바뀐 다시 그리기는 그대로, 움직임 줄이기면 없음)
import { esc } from './core.js';
import { md } from './format.js';
import { dayNo } from './dates.js';

// 1, 2, 2.5, 5 x 10^n 단위의 보기 좋은 눈금
function niceTicks(lo, hi, want) {
  const raw = (hi - lo) / Math.max(1, want);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? 10 * mag;
  const start = Math.floor(lo / step) * step, end = Math.ceil(hi / step) * step;
  const out = [];
  for (let v = start; v <= end + step / 2; v += step) out.push(Math.round(v / step) * step);
  return out;
}

const HALO = 'stroke="var(--surface)" stroke-width="4" stroke-linejoin="round" paint-order="stroke"';
const cut = (name, max) => (name.length > max ? name.slice(0, max - 1) + '…' : name);

/** points = [{ d: 'YYYY-MM-DD', v: number | null }] 이틀치부터, tick = 값 -> 글자. 값이 하나도 없으면 안내 글자 */
export function drawLine(svg, { name, color, points, tick }) {
  const box = svg.getBoundingClientRect(), cw = Math.round(box.width);
  if (!cw) return;
  const W = Math.max(300, cw), H = Math.max(200, Math.round(box.height) || 300), wide = W >= 640;
  const L = 8, T = 14, B = 26, R = wide ? 156 : 92, pw = W - L - R;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const known = points.filter((p) => p.v != null), vals = known.map((p) => p.v);
  if (!known.length) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="14" fill="currentColor" opacity=".6">기간 안 기록 없음</text>`;
    svg.onpointermove = svg.onpointerleave = svg.onclick = null;
    svg.dataset.sig = '';
    return;
  }
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const flat = hi === lo;
  if (flat) { hi += 1; lo -= 1; }
  const ticks = niceTicks(lo, hi, 4);
  lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
  const d0 = dayNo(points[0].d), span = dayNo(points[points.length - 1].d) - d0;
  const x = (d) => L + ((dayNo(d) - d0) / span) * pw;
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);

  // 가로 눈금: 점선은 선 아래, 숫자는 선 위. 값이 모두 같으면 눈금은 뜻이 없어 뺌
  let grid = '', labels = '';
  for (const v of flat ? [] : ticks) {
    grid += `<line x1="${L}" x2="${L + pw}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity=".14" stroke-dasharray="2 4"/>`;
    labels += `<text x="${L}" y="${y(v) - 5}" font-size="12" fill="currentColor" opacity=".7" class="num" ${HALO}>${esc(tick(v))}</text>`;
  }
  // 날짜: 폭에 맞춰 3~8개, 끝 날짜는 오른쪽 정렬, 끝 날짜와 겹치는 것은 뺌
  const step = Math.ceil(points.length / Math.max(3, Math.min(8, Math.floor(pw / 72))));
  points.forEach(({ d }, i) => {
    const left = points.length - 1 - i;
    if (left && (i % step || left < Math.max(2, step * 0.8))) return;
    grid += `<text x="${x(d)}" y="${H - 6}" text-anchor="${!left ? 'end' : i ? 'middle' : 'start'}" font-size="12" fill="currentColor" opacity=".6">${esc(md(d))}</text>`;
  });

  const runs = [[]];
  for (const p of points) {
    if (p.v != null) runs[runs.length - 1].push(`${x(p.d).toFixed(1)},${y(p.v).toFixed(1)}`);
    else if (runs[runs.length - 1].length) runs.push([]);
  }
  let line = runs.filter((r) => r.length > 1).map((r) => `<polyline class="ch-line" pathLength="1" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${r.join(' ')}"/>`).join('');
  // 점은 기록이 적을 때만, 끝 점은 늘
  if (known.length < 8) line += known.map((p) => `<circle class="ch-dot" cx="${x(p.d).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4" fill="${color}"/>`).join('');
  const last = known[known.length - 1], ex = x(last.d), ey = y(last.v);
  line += `<circle class="ch-dot" cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="5" fill="${color}" stroke="var(--surface)" stroke-width="2"/>`;
  // 이름표는 그래프 위아래를 안 넘게 하고 점과 끌줄로 이음
  const lx = ex + 14, ly = Math.min(Math.max(ey, T + 4), H - B - 2);
  line += `<path class="ch-dot" d="M${ex + 6} ${ey} H${lx - 8} L${lx - 3} ${ly}" stroke="${color}" stroke-opacity="${Math.abs(ly - ey) > 2 ? '.6' : '.35'}" fill="none"/>`
    + `<text class="ch-end" x="${lx}" y="${ly + 4}" font-size="12" font-weight="800" fill="${color}" ${HALO}>${esc(cut(name, 7))}${wide ? `<tspan dx="6" font-weight="600" fill="currentColor" opacity=".75" class="num">${esc(tick(last.v))}</tspan>` : ''}</text>`;

  const sig = [name, points.length, last.v, lo, hi].join('|');
  svg.classList.toggle('ch-anim', svg.dataset.sig !== sig);
  svg.dataset.sig = sig;
  svg.innerHTML = grid + line + labels + '<g class="ch-tip"></g>';

  const tip = svg.querySelector('.ch-tip');
  const show = (e) => {
    const r = svg.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    const p = points.reduce((best, q) => (Math.abs(x(q.d) - px) < Math.abs(x(best.d) - px) ? q : best));
    if (px < L - 6 || px > L + pw + 6 || p.v == null) { tip.innerHTML = ''; return; }
    const at = x(p.d), bw = 150, bx = at + 10 + bw > W ? at - 10 - bw : at + 10;
    tip.innerHTML = `<line x1="${at}" x2="${at}" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity=".35"/>`
      + `<rect x="${bx}" y="${T}" width="${bw}" height="39" rx="6" fill="var(--surface-2, var(--surface))" stroke="currentColor" stroke-opacity=".25"/>`
      + `<text x="${bx + 10}" y="${T + 16}" font-size="12" font-weight="800" fill="currentColor">${esc(md(p.d))}</text>`
      + `<circle cx="${bx + 14}" cy="${T + 29}" r="4" fill="${color}"/><text x="${bx + 24}" y="${T + 33}" font-size="12" fill="currentColor">${esc(cut(name, 6))}</text>`
      + `<text x="${bx + bw - 8}" y="${T + 33}" text-anchor="end" font-size="12" font-weight="700" fill="currentColor" class="num">${esc(tick(p.v))}</text>`;
  };
  svg.onpointermove = (e) => { if (e.pointerType === 'mouse') show(e); };
  svg.onpointerleave = (e) => { if (e.pointerType === 'mouse') tip.innerHTML = ''; };
  svg.onclick = (e) => { if (e.pointerType !== 'mouse') show(e); };
}
