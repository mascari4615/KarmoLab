// SVG 꺾은선 그래프 공용. 데이터 준비는 부르는 구역 몫, 여기는 좌표와 그리기만
// 범례 대신 선 끝에 이름 (넓으면 마지막 값까지). 겹치는 이름은 위아래로 밀어 냄
// 점검 5차 그래프 갭 (2026-12-18): 눈금 글자는 선 위에 카드 색 테두리로, 맨 위 눈금에 단위, 탭하거나 가리키면 그 날 값 풍선,
// 레벨업 표식 (points[].up), 선이 많으면 하나만 진하게 (이름표를 탭하면 그 선, 다시 탭하면 풀림)
import { esc, fmt } from './core.js';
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

/**
 * lines = [{ name, color, points: [{ d: 'YYYY-MM-DD', v: number | null, up?: 레벨업한 새 레벨 }] }]
 * floorZero = 세로축 아래 끝을 0 으로, tick = 눈금과 점 설명 글자, unit = 맨 위 눈금 뒤 단위 (「Lv」 등)
 * startNote = 날짜가 하루뿐일 때 출발선 옆 안내
 * dimOthers = 선이 4개 이상이면 마지막 값이 가장 큰 선만 진하게 (일일 성장처럼 선이 엉키는 그래프)
 * 그릴 값이 없으면 안내 글자를 넣고 false
 */
export function drawLines(svg, opts) {
  const { lines, floorZero = false, tick = fmt, startNote = '', unit = '', dimOthers = false } = opts;
  svg._chart = opts;
  // 좌표계 = 실제 폭. 늘이기 없이 그려 좁은 화면에서도 글자와 점이 안 찌그러짐
  // 숨은 묶음 (폭 0) 에서는 그리지 않음. 탭을 고르면 shell.js 가 바로 다시 그림 (900 폭으로 그려 쪼그라든 채 보이던 문제)
  const box = svg.getBoundingClientRect();
  const cw = Math.round(box.width);
  if (!cw) { svg.innerHTML = ''; return true; }
  // 높이도 실제 높이 (CSS 가 그래프마다 정함, 성장 그래프는 화면 폭 가득에 더 높게). 못 재면 300
  const W = Math.max(300, cw), H = Math.max(200, Math.round(box.height) || 300);
  const wide = W >= 640;
  const L = 8, T = 14, B = 26, R = wide ? 156 : 92;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const dates = [...new Set(lines.flatMap((l) => l.points.map((p) => p.d)))].sort();
  const vals = lines.flatMap((l) => l.points.map((p) => p.v)).filter((x) => x != null);
  if (!dates.length || !vals.length) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="14" fill="currentColor" opacity=".6">이 기간에 그릴 기록이 아직 없어요</text>`;
    svg.onpointerdown = svg.onpointermove = svg.onpointerleave = svg.onclick = null;
    return false;
  }
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (floorZero) lo = Math.min(0, lo);
  if (hi === lo) { hi += 1; lo -= 1; }
  const ticks = niceTicks(lo, hi, 4);
  lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
  const pw = W - L - R;
  // 가로축 = 날짜. 빈 날이 있으면 그만큼 벌어짐
  const d0 = dayNo(dates[0]), span = dayNo(dates[dates.length - 1]) - d0;
  const x = (d) => L + (span === 0 ? 0 : ((dayNo(d) - d0) / span) * pw);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  // 진하게 볼 선: 이름표를 탭해 고른 선, 없으면 (dimOthers 이고 4개 이상일 때) 마지막 값이 가장 큰 선
  const lastV = (l) => { for (let i = l.points.length - 1; i >= 0; i--) if (l.points[i].v != null) return l.points[i].v; return -Infinity; };
  let focus = svg.dataset.focus && lines.some((l) => l.name === svg.dataset.focus) ? svg.dataset.focus : '';
  if (!focus && dimOthers && lines.length >= 4) focus = [...lines].sort((a, b) => lastV(b) - lastV(a))[0].name;
  const faded = (l) => focus && l.name !== focus;
  let grid = '', labels = '', out = '';
  // 가로 눈금: 점선은 선 아래, 숫자는 선 위 (카드 색 테두리). 값이 모두 같으면 (첫날 0 등) 눈금 숫자는 뜻이 없어 뺌
  const flat = Math.min(...vals) === Math.max(...vals);
  const shownTicks = flat ? [] : ticks;
  shownTicks.forEach((v, i) => {
    const yy = y(v);
    grid += `<line x1="${L}" x2="${L + pw}" y1="${yy}" y2="${yy}" stroke="currentColor" stroke-opacity=".14" stroke-dasharray="2 4"/>`;
    const text = esc(tick(v)) + (unit && i === shownTicks.length - 1 ? ` <tspan font-weight="600">${esc(unit)}</tspan>` : '');
    // 하루뿐이면 이름표가 출발선 (왼쪽) 에 몰리므로 눈금 숫자는 오른쪽 끝으로 비켜 놓음
    labels += dates.length > 1
      ? `<text x="${L}" y="${yy - 5}" font-size="12" fill="currentColor" opacity=".7" class="num" ${HALO}>${text}</text>`
      : `<text x="${L + pw}" y="${yy - 5}" text-anchor="end" font-size="12" fill="currentColor" opacity=".7" class="num" ${HALO}>${text}</text>`;
  });
  // 날짜: 폭에 맞춰 3~8개, 끝 날짜는 오른쪽 정렬
  if (dates.length > 1) {
    const step = Math.ceil(dates.length / Math.max(3, Math.min(8, Math.floor(pw / 72))));
    dates.forEach((d, i) => {
      const last = i === dates.length - 1;
      if (i % step === 0 || last) {
        if (!last && dates.length - 1 - i < Math.max(2, step * 0.8)) return; // 끝 날짜와 겹치는 눈금은 뺌
        grid += `<text x="${x(d)}" y="${H - 6}" text-anchor="${last ? 'end' : i === 0 ? 'start' : 'middle'}" font-size="12" fill="currentColor" opacity=".6">${esc(md(d))}</text>`;
      }
    });
  } else {
    // 하루뿐: 출발선
    grid += `<line x1="${L}" x2="${L}" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity=".5" stroke-width="2"/>`;
    grid += `<text x="${L}" y="${H - 6}" font-size="12" fill="currentColor" opacity=".6">${esc(md(dates[0]))} 출발</text>`;
    if (startNote) grid += `<text x="${L + pw / 2}" y="${(H - B + T) / 2}" text-anchor="middle" font-size="13" fill="currentColor" opacity=".6">${esc(startNote)}</text>`;
  }
  const ends = [];
  // 흐린 선을 먼저, 진한 선을 나중에 (위에 오게)
  const order = [...lines].sort((a, b) => Number(!faded(a)) - Number(!faded(b)));
  for (const l of order) {
    const op = faded(l) ? ' opacity=".22"' : '';
    const pts = l.points.map((p) => (p.v == null ? null : [x(p.d), y(p.v), p.d, p.v, p.up]));
    // 빈 날에서 선을 끊음 (없는 값을 이어 그리지 않음)
    const runs = [[]];
    pts.forEach((p) => { if (p) runs[runs.length - 1].push(p); else if (runs[runs.length - 1].length) runs.push([]); });
    let g = '';
    for (const run of runs) if (run.length > 1) g += `<polyline fill="none" stroke="${l.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${run.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}"/>`;
    const shown = pts.filter(Boolean);
    // 점은 기록이 적을 때만
    if (shown.length < 8) g += shown.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4" fill="${l.color}"/>`).join('');
    // 레벨업 표식: 점 위 작은 삼각형 (흐린 선은 뺌). 한 선에 6번 넘게 오르면 5의 배수 레벨만 (빽빽해서 선이 안 보이던 것)
    let ups = shown.filter((p) => p[4]);
    if (ups.length > 6) ups = ups.filter((p) => p[4] % 5 === 0);
    if (!faded(l)) g += ups.map((p) => `<path d="M${p[0].toFixed(1)} ${(p[1] - 13).toFixed(1)} l-5 8 h10 z" fill="${l.color}" stroke="var(--surface)" stroke-width="1.5"><title>${esc(l.name)} ${esc(md(p[2]))} Lv.${esc(p[4])} 달성</title></path>`).join('');
    const last = shown[shown.length - 1];
    if (last) {
      g += `<circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="5" fill="${l.color}" stroke="var(--surface)" stroke-width="2"/>`;
      ends.push({ x: last[0], y: last[1], name: l.name, color: l.color, v: last[3], faded: faded(l) });
    }
    out += `<g${op}>${g}</g>`;
  }
  // 선 끝 이름표 (개편 6): 모두 오른쪽 여백 한 세로줄 (선 끝 x 중 가장 오른쪽 + 14) 에 붙여 세우고, 밀린 이름표는 꺾인 끌줄로 자기 점과 이음.
  // 예전에는 점 바로 옆 (x + 10) 에 두고 짧은 사선으로 이어 이웃한 두 이름이 점과 겹쳐 보였음 (5회차 비판)
  // 위에서부터 최소 간격 (글자 높이 + 여유) 으로 밀고, 아래로 넘치면 위로 되밀기. 자리가 모자라면 간격을 줄임 (14 아래로는 안 줄임)
  ends.sort((a, b) => a.y - b.y);
  const gap = Math.max(14, Math.min(18, (H - B - T - 4) / Math.max(1, ends.length - 1)));
  ends.forEach((e, i) => { e.ly = Math.max(e.y, i ? ends[i - 1].ly + gap : T + 4); });
  for (let i = ends.length - 1; i >= 0; i--) { const max = i === ends.length - 1 ? H - B : ends[i + 1].ly - gap; if (ends[i].ly > max) ends[i].ly = max; }
  const col = Math.max(...ends.map((e) => e.x)) + 14;
  for (const e of ends) {
    const lx = col;
    const op = e.faded ? ' opacity=".45"' : '';
    // 끌줄: 점에서 오른쪽으로, 이름표 높이로 꺾어 이름표 앞까지 (밀리지 않은 이름표는 짧은 가로선)
    out += `<path d="M${e.x + 6} ${e.y} H${lx - 8} L${lx - 3} ${e.ly}" stroke="${e.color}" stroke-opacity="${Math.abs(e.ly - e.y) > 2 ? '.6' : '.35'}" fill="none"${op}/>`;
    const name = e.name.length > 7 ? e.name.slice(0, 6) + '…' : e.name;
    out += `<text class="ch-end" data-n="${esc(e.name)}" x="${lx}" y="${e.ly + 4}" font-size="12" font-weight="800" fill="${e.color}" ${HALO}${op}>${esc(name)}${wide ? `<tspan dx="6" font-weight="600" fill="currentColor" opacity=".75" class="num">${esc(tick(e.v))}</tspan>` : ''}</text>`;
  }
  svg.innerHTML = grid + out + labels + '<g class="ch-tip"></g>';
  // 그 날 값 풍선: 가리키거나 탭한 x 에 가까운 날짜. 세로 안내선 + 이름과 값 (값 큰 순)
  const tipG = svg.querySelector('.ch-tip');
  const showTip = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    if (px < L - 6 || px > L + pw + 6 || dates.length < 2) { tipG.innerHTML = ''; return; }
    const d = dates.reduce((best, dt) => (Math.abs(x(dt) - px) < Math.abs(x(best) - px) ? dt : best), dates[0]);
    const rows = lines.map((l) => ({ l, p: l.points.find((p) => p.d === d) })).filter((q) => q.p && q.p.v != null).sort((a, b) => b.p.v - a.p.v).slice(0, 6);
    if (!rows.length) { tipG.innerHTML = ''; return; }
    const xx = x(d), bw = 150, bh = 22 + rows.length * 17;
    const bx = xx + 10 + bw > W ? xx - 10 - bw : xx + 10;
    tipG.innerHTML = `<line x1="${xx}" x2="${xx}" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity=".35"/>`
      + `<rect x="${bx}" y="${T}" width="${bw}" height="${bh}" rx="6" fill="var(--surface-2, var(--surface))" stroke="currentColor" stroke-opacity=".25"/>`
      + `<text x="${bx + 10}" y="${T + 16}" font-size="12" font-weight="800" fill="currentColor">${esc(md(d))}</text>`
      + rows.map((q, i) => `<circle cx="${bx + 14}" cy="${T + 29 + i * 17}" r="4" fill="${q.l.color}"/><text x="${bx + 24}" y="${T + 33 + i * 17}" font-size="12" fill="currentColor">${esc(q.l.name.length > 6 ? q.l.name.slice(0, 5) + '…' : q.l.name)}</text><text x="${bx + bw - 8}" y="${T + 33 + i * 17}" text-anchor="end" font-size="12" font-weight="700" fill="currentColor" class="num">${esc(tick(q.p.v))}${q.p.up ? ' ▲' : ''}</text>`).join('');
  };
  svg.onpointermove = (ev) => { if (ev.pointerType === 'mouse') showTip(ev); };
  svg.onpointerleave = (ev) => { if (ev.pointerType === 'mouse') tipG.innerHTML = ''; };
  svg.onclick = (ev) => {
    const end = ev.target.closest?.('.ch-end');
    if (end) {
      // 이름표 탭 = 그 선만 진하게, 같은 이름표를 다시 탭하면 풀림
      svg.dataset.focus = svg.dataset.focus === end.dataset.n ? '' : end.dataset.n;
      drawLines(svg, svg._chart);
      return;
    }
    if (ev.pointerType !== 'mouse') showTip(ev);
  };
  return true;
}
