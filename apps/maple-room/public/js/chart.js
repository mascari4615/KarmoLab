// SVG 꺾은선 그래프 공용. 데이터 준비는 부르는 구역 몫, 여기는 좌표와 그리기만
import { esc, fmt } from './core.js';

/**
 * lines = [{ name, color, points: [{ d: 'YYYY-MM-DD', v: number | null }] }]
 * floorZero = 세로축 아래 끝을 0 으로, tick = 눈금과 점 설명 글자
 * 그릴 값이 없으면 안내 글자를 넣고 false
 */
export function drawLines(svg, { lines, floorZero = false, tick = fmt }) {
  // 좌표계 = 실제 폭. 늘이기 없이 그려 좁은 화면에서도 글자와 점이 안 찌그러짐
  const W = Math.max(300, Math.round(svg.getBoundingClientRect().width) || 900), H = 300, L = 56, R = 10, T = 10, B = 24;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const dates = [...new Set(lines.flatMap((l) => l.points.map((p) => p.d)))].sort();
  const vals = lines.flatMap((l) => l.points.map((p) => p.v)).filter((x) => x != null);
  let out = '';
  if (!dates.length || !vals.length) { svg.innerHTML = `<text x="${W / 2}" y="150" text-anchor="middle" fill="currentColor" opacity=".5">그릴 기록이 아직 없습니다</text>`; return false; }
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (floorZero) lo = 0;
  if (hi === lo) { hi += 1; lo -= 1; }
  const x = (d) => L + (dates.length === 1 ? (W - L - R) / 2 : (dates.indexOf(d) / (dates.length - 1)) * (W - L - R));
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4;
    out += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" opacity=".12"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="currentColor" opacity=".6">${esc(tick(v))}</text>`;
  }
  const step = Math.ceil(dates.length / Math.max(3, Math.min(8, Math.floor((W - L) / 80))));
  // 오른쪽 끝 날짜는 잘리지 않게 끝 정렬
  dates.forEach((d, i) => { if (i % step === 0) out += `<text x="${x(d)}" y="${H - 6}" text-anchor="${dates.length > 1 && i === dates.length - 1 ? 'end' : 'middle'}" font-size="11" fill="currentColor" opacity=".6">${esc(d.slice(5))}</text>`; });
  for (const l of lines) {
    const pts = l.points.map((p) => (p.v == null ? null : [x(p.d), y(p.v), p.d, p.v]));
    // 빈 날에서 선을 끊음 (없는 값을 이어 그리지 않음)
    const runs = [[]];
    pts.forEach((p) => { if (p) runs[runs.length - 1].push(p); else if (runs[runs.length - 1].length) runs.push([]); });
    for (const run of runs) if (run.length > 1) out += `<polyline fill="none" stroke="${l.color}" stroke-width="2.2" points="${run.map((p) => p[0] + ',' + p[1]).join(' ')}"/>`;
    const shown = pts.filter(Boolean);
    out += shown.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="${shown.length < 6 ? 5 : 2.5}" fill="${l.color}"><title>${esc(l.name)} ${esc(p[2])} ${esc(tick(p[3]))}</title></circle>`).join('');
  }
  svg.innerHTML = out;
  return true;
}
