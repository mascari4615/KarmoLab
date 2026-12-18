// SVG 꺾은선 그래프 공용. 데이터 준비는 부르는 구역 몫, 여기는 좌표와 그리기만
// 범례 대신 선 끝에 이름 (넓으면 마지막 값까지). 겹치는 이름은 위아래로 밀어 냄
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

/**
 * lines = [{ name, color, points: [{ d: 'YYYY-MM-DD', v: number | null }] }]
 * floorZero = 세로축 아래 끝을 0 으로, tick = 눈금과 점 설명 글자
 * startNote = 날짜가 하루뿐일 때 출발선 옆 안내
 * 그릴 값이 없으면 안내 글자를 넣고 false
 */
export function drawLines(svg, { lines, floorZero = false, tick = fmt, startNote = '' }) {
  // 좌표계 = 실제 폭. 늘이기 없이 그려 좁은 화면에서도 글자와 점이 안 찌그러짐
  // 숨은 묶음 (폭 0) 에서는 그리지 않음. 탭을 고르면 shell.js 가 바로 다시 그림 (900 폭으로 그려 쪼그라든 채 보이던 문제)
  const cw = Math.round(svg.getBoundingClientRect().width);
  if (!cw) { svg.innerHTML = ''; return true; }
  const W = Math.max(300, cw), H = 300;
  const wide = W >= 640;
  const L = 8, T = 14, B = 26, R = wide ? 150 : 86;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const dates = [...new Set(lines.flatMap((l) => l.points.map((p) => p.d)))].sort();
  const vals = lines.flatMap((l) => l.points.map((p) => p.v)).filter((x) => x != null);
  if (!dates.length || !vals.length) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="14" fill="currentColor" opacity=".6">이 기간에 그릴 기록이 아직 없어요</text>`;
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
  let out = '';
  // 가로 눈금: 점선, 숫자는 선 위 왼쪽 안쪽. 값이 모두 같으면 (첫날 0 등) 눈금 숫자는 뜻이 없어 뺌
  const flat = Math.min(...vals) === Math.max(...vals);
  for (const v of flat ? [] : ticks) {
    const yy = y(v);
    out += `<line x1="${L}" x2="${L + pw}" y1="${yy}" y2="${yy}" stroke="currentColor" stroke-opacity=".14" stroke-dasharray="2 4"/>`;
    // 하루뿐이면 이름표가 출발선 (왼쪽) 에 몰리므로 눈금 숫자는 오른쪽 끝으로 비켜 놓음
    out += dates.length > 1
      ? `<text x="${L}" y="${yy - 5}" font-size="12" fill="currentColor" opacity=".6" class="num">${esc(tick(v))}</text>`
      : `<text x="${L + pw}" y="${yy - 5}" text-anchor="end" font-size="12" fill="currentColor" opacity=".6" class="num">${esc(tick(v))}</text>`;
  }
  // 날짜: 폭에 맞춰 3~8개, 끝 날짜는 오른쪽 정렬
  if (dates.length > 1) {
    const step = Math.ceil(dates.length / Math.max(3, Math.min(8, Math.floor(pw / 72))));
    dates.forEach((d, i) => {
      const last = i === dates.length - 1;
      if (i % step === 0 || last) {
        if (!last && dates.length - 1 - i < Math.max(2, step * 0.8)) return; // 끝 날짜와 겹치는 눈금은 뺌
        out += `<text x="${x(d)}" y="${H - 6}" text-anchor="${last ? 'end' : i === 0 ? 'start' : 'middle'}" font-size="12" fill="currentColor" opacity=".6">${esc(md(d))}</text>`;
      }
    });
  } else {
    // 하루뿐: 출발선
    out += `<line x1="${L}" x2="${L}" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity=".5" stroke-width="2"/>`;
    out += `<text x="${L}" y="${H - 6}" font-size="12" fill="currentColor" opacity=".6">${esc(md(dates[0]))} 출발</text>`;
    if (startNote) out += `<text x="${L + pw / 2}" y="${(H - B + T) / 2}" text-anchor="middle" font-size="13" fill="currentColor" opacity=".6">${esc(startNote)}</text>`;
  }
  const ends = [];
  for (const l of lines) {
    const pts = l.points.map((p) => (p.v == null ? null : [x(p.d), y(p.v), p.d, p.v]));
    // 빈 날에서 선을 끊음 (없는 값을 이어 그리지 않음)
    const runs = [[]];
    pts.forEach((p) => { if (p) runs[runs.length - 1].push(p); else if (runs[runs.length - 1].length) runs.push([]); });
    for (const run of runs) if (run.length > 1) out += `<polyline fill="none" stroke="${l.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${run.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}"/>`;
    const shown = pts.filter(Boolean);
    // 점은 기록이 적을 때만 보이고, 많으면 투명한 큰 점 (가리키면 값)
    out += shown.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${shown.length < 8 ? 4 : 7}" fill="${l.color}" fill-opacity="${shown.length < 8 ? 1 : 0}"><title>${esc(l.name)} ${esc(p[2])} ${esc(tick(p[3]))}</title></circle>`).join('');
    const last = shown[shown.length - 1];
    if (last) {
      out += `<circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="5" fill="${l.color}" stroke="var(--surface)" stroke-width="2"/>`;
      ends.push({ x: last[0], y: last[1], name: l.name, color: l.color, v: last[3] });
    }
  }
  // 선 끝 이름표. 위에서부터 최소 간격 (글자 높이 + 여유) 으로 밀고, 아래로 넘치면 위로 되밀기
  // 이름표에는 카드 색 테두리 (paint-order stroke) 를 둘러 지나가는 선 위에서도 읽히게
  ends.sort((a, b) => a.y - b.y);
  const gap = 17;
  ends.forEach((e, i) => { e.ly = Math.max(e.y, i ? ends[i - 1].ly + gap : T + 4); });
  for (let i = ends.length - 1; i >= 0; i--) { const max = i === ends.length - 1 ? H - B : ends[i + 1].ly - gap; if (ends[i].ly > max) ends[i].ly = max; }
  for (const e of ends) {
    const lx = e.x + 10;
    if (Math.abs(e.ly - e.y) > 2) out += `<path d="M${e.x + 5} ${e.y} L${lx - 2} ${e.ly}" stroke="${e.color}" stroke-opacity=".5" fill="none"/>`;
    const name = e.name.length > 7 ? e.name.slice(0, 6) + '…' : e.name;
    out += `<text x="${lx}" y="${e.ly + 4}" font-size="12" font-weight="800" fill="${e.color}" stroke="var(--surface)" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${esc(name)}${wide ? `<tspan dx="6" font-weight="600" fill="currentColor" opacity=".75" class="num">${esc(tick(e.v))}</tspan>` : ''}</text>`;
  }
  svg.innerHTML = out;
  return true;
}
