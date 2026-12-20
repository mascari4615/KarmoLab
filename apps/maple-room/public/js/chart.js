// SVG 꺾은선 그래프 공용. 데이터 준비는 부르는 구역 몫, 여기는 좌표와 그리기만
// 범례 대신 선 끝에 이름 (넓으면 마지막 값까지). 겹치는 이름은 묶음으로 모아 제 점들의 가운데에 세움
// 점검 5차 그래프 갭 (2026-12-18): 눈금 글자는 선 위에 카드 색 테두리로, 맨 위 눈금에 단위, 탭하거나 가리키면 그 날 값 풍선,
// 레벨업 표식 (points[].up), 선이 많으면 하나만 진하게
// 개편 8 그래프 한 말씨 (2026-12-18):
// - 선 2px, 고른 사람 3px, 나머지는 흐리고 가늘게. 고른 사람은 그래프끼리 같이 (이름표를 탭하면 모든 그래프에서 그 사람, 다시 탭하면 풀림. 이 탭 sessionStorage)
// - 기준 선 (color 'currentColor': 페이서, 고스트, 지난 시즌) 은 회색 끊은 선 하나의 모양
// - 이름표 겹침: 점 순서대로 묶음을 만들고 겹치면 합쳐 묶음 가운데를 제 점들 평균에 맞춤 (아래로만 밀던 것). 자리가 모자라면 흐린 선 이름부터 「+N」 으로
// - 바닥 0 눈금 숫자는 뺌 (출발선 위에 선이 겹쳐 안 읽히던 것), 값이 바뀌어 다시 그리면 선이 왼쪽에서 그려짐 (움직임 줄이기 설정이면 없음)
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
// 이름표 한 줄 높이 (12px 글자 + 테두리 여유). 이보다 좁게 붙이지 않음
const ROW = 16;
const FOCUS_KEY = 'maple-room-chart-focus';
// 그린 그래프 모음 (고른 사람이 바뀌면 보이는 그래프를 모두 다시 그림)
const drawn = new Set();
let focusName = (() => { try { return sessionStorage.getItem(FOCUS_KEY) || ''; } catch { return ''; } })();
function setFocus(name) {
  focusName = name;
  try { name ? sessionStorage.setItem(FOCUS_KEY, name) : sessionStorage.removeItem(FOCUS_KEY); } catch { /* 저장 막힘: 이 화면에서만 */ }
  for (const svg of [...drawn]) {
    if (!svg.isConnected) { drawn.delete(svg); continue; }
    if (svg._chart) drawLines(svg, svg._chart);
  }
}

// 이름표 자리: 점 높이 순서대로 묶음을 만들고, 겹치는 이웃 묶음은 합쳐 그 가운데를 제 점들 평균에 둠. 위아래 끝을 넘으면 안으로
function placeLabels(ends, top, bottom) {
  let groups = ends.map((e) => ({ items: [e], want: e.y }));
  const span = (g) => (g.items.length - 1) * ROW;
  const fit = (g) => { g.y0 = Math.min(Math.max(g.want - span(g) / 2, top), Math.max(top, bottom - span(g))); };
  groups.forEach(fit);
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 1; i < groups.length; i++) {
      const a = groups[i - 1], b = groups[i];
      if (a.y0 + span(a) + ROW > b.y0) {
        const items = [...a.items, ...b.items];
        const g = { items, want: items.reduce((s, e) => s + e.y, 0) / items.length };
        fit(g);
        groups.splice(i - 1, 2, g);
        changed = true;
        break;
      }
    }
  }
  for (const g of groups) g.items.forEach((e, k) => { e.ly = g.y0 + k * ROW; });
}

/**
 * lines = [{ name, color, points: [{ d: 'YYYY-MM-DD', v: number | null, up?: 레벨업한 새 레벨, text?: 값 글자 (tick 대신), upText?: 표식 글자 (레벨 대신) }] }]
 * color 'currentColor' = 기준 선 (페이서, 고스트, 지난 시즌). 회색 끊은 선
 * floorZero = 세로축 아래 끝을 0 으로, tick = 눈금과 점 설명 글자, unit = 맨 위 눈금 뒤 단위 (「Lv」 등)
 * startNote = 날짜가 하루뿐일 때 출발선 옆 안내
 * dimOthers = 고른 사람이 없고 선이 4개 이상이면 마지막 값이 가장 큰 선만 진하게 (일일 성장처럼 선이 엉키는 그래프)
 * 그릴 값이 없으면 안내 글자를 넣고 false
 */
export function drawLines(svg, opts) {
  const { lines, floorZero = false, tick = fmt, startNote = '', unit = '', dimOthers = false } = opts;
  svg._chart = opts;
  drawn.add(svg);
  // 좌표계 = 실제 폭. 늘이기 없이 그려 좁은 화면에서도 글자와 점이 안 찌그러짐
  // 숨은 묶음 (폭 0) 에서는 그리지 않음. 탭을 고르면 shell.js 가 바로 다시 그림 (900 폭으로 그려 쪼그라든 채 보이던 문제)
  const box = svg.getBoundingClientRect();
  const cw = Math.round(box.width);
  if (!cw) { svg.innerHTML = ''; svg._sig = ''; return true; }
  // 높이도 실제 높이 (CSS 가 그래프마다 정함, 성장 그래프는 화면 폭 가득에 더 높게). 못 재면 300
  const W = Math.max(300, cw), H = Math.max(200, Math.round(box.height) || 300);
  const wide = W >= 640;
  const L = 8, T = 14, B = 26;
  // 값 글자가 긴 그래프 (롤토체스 티어) 는 선 끝 이름표와 풍선 자리를 더 둠
  const long = lines.some((l) => l.points.some((p) => p.text));
  const R = wide ? (long ? 214 : 156) : 92;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const dates = [...new Set(lines.flatMap((l) => l.points.map((p) => p.d)))].sort();
  const vals = lines.flatMap((l) => l.points.map((p) => p.v)).filter((x) => x != null);
  if (!dates.length || !vals.length) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="14" fill="currentColor" opacity=".6">이 기간에 그릴 기록이 아직 없어요</text>`;
    svg.onpointerdown = svg.onpointermove = svg.onpointerleave = svg.onclick = null;
    svg._sig = '';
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
  const isRef = (l) => l.color === 'currentColor';
  // 진하게 볼 선: 고른 사람 (그래프끼리 같이), 없으면 (dimOthers 이고 4개 이상일 때) 마지막 값이 가장 큰 선
  const lastV = (l) => { for (let i = l.points.length - 1; i >= 0; i--) if (l.points[i].v != null) return l.points[i].v; return -Infinity; };
  let focus = focusName && lines.some((l) => l.name === focusName && !isRef(l)) ? focusName : '';
  if (!focus && dimOthers && lines.length >= 4) focus = [...lines].sort((a, b) => lastV(b) - lastV(a))[0].name;
  const faded = (l) => Boolean(focus) && l.name !== focus && !isRef(l);
  let grid = '', labels = '', out = '';
  // 가로 눈금: 점선은 선 아래, 숫자는 선 위 (카드 색 테두리). 값이 모두 같으면 (첫날 0 등) 눈금 숫자는 뜻이 없어 뺌
  const flat = Math.min(...vals) === Math.max(...vals);
  const shownTicks = flat ? [] : ticks;
  shownTicks.forEach((v, i) => {
    const yy = y(v);
    const base = v === 0 && floorZero;
    grid += `<line x1="${L}" x2="${L + pw}" y1="${yy}" y2="${yy}" stroke="currentColor" stroke-opacity="${base ? '.3' : '.14'}"${base ? '' : ' stroke-dasharray="2 4"'}/>`;
    // 바닥 0 은 숫자 없이 진한 바탕선만 (출발선 위에서 선과 겹쳐 안 읽히던 「0억」)
    if (base && i === 0) return;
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
  // 흐린 선을 먼저, 기준 선, 진한 선을 나중에 (위에 오게)
  const rank = (l) => (faded(l) ? 0 : isRef(l) ? 1 : l.name === focus ? 3 : 2);
  const order = [...lines].sort((a, b) => rank(a) - rank(b));
  for (const l of order) {
    const f = faded(l), ref = isRef(l), hot = l.name === focus;
    const width = hot ? 3 : f ? 1.5 : 2;
    const pts = l.points.map((p) => (p.v == null ? null : [x(p.d), y(p.v), p.d, p.v, p.up, p.text, p.upText]));
    // 빈 날에서 선을 끊음 (없는 값을 이어 그리지 않음)
    const runs = [[]];
    pts.forEach((p) => { if (p) runs[runs.length - 1].push(p); else if (runs[runs.length - 1].length) runs.push([]); });
    let g = '';
    for (const run of runs) if (run.length > 1) g += `<polyline class="${ref ? 'ch-ref' : 'ch-line'}"${ref ? '' : ' pathLength="1"'} fill="none" stroke="${l.color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${ref ? ' stroke-dasharray="6 5"' : ''} points="${run.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}"/>`;
    const shown = pts.filter(Boolean);
    // 점은 기록이 적을 때만
    if (shown.length < 8) g += shown.map((p) => `<circle class="ch-dot" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4" fill="${l.color}"/>`).join('');
    // 레벨업 표식: 점 위 작은 삼각형 (흐린 선은 뺌). 한 선에 6번 넘게 오르면 5의 배수 레벨만 (빽빽해서 선이 안 보이던 것)
    // 마지막 점의 표식은 끝 점이 가리므로 뺌 (리뷰 8)
    let ups = shown.slice(0, -1).filter((p) => p[4]);
    if (ups.length > 6) ups = ups.filter((p) => p[6] || p[4] % 5 === 0);
    if (!f) g += ups.map((p) => `<path class="ch-dot" d="M${p[0].toFixed(1)} ${(p[1] - 13).toFixed(1)} l-5 8 h10 z" fill="${l.color}" stroke="var(--surface)" stroke-width="1.5"><title>${esc(l.name)} ${esc(md(p[2]))} ${esc(p[6] ?? 'Lv.' + p[4])} 달성</title></path>`).join('');
    const last = shown[shown.length - 1];
    if (last) {
      g += `<circle class="ch-dot" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="${hot ? 6 : 5}" fill="${l.color}" stroke="var(--surface)" stroke-width="2"/>`;
      ends.push({ x: last[0], y: last[1], name: l.name, color: l.color, v: last[3], text: last[5], faded: f, hot, ref });
    }
    out += `<g${f ? ' opacity=".28"' : ''}>${g}</g>`;
  }
  // 선 끝 이름표: 모두 오른쪽 여백 한 세로줄. 자리가 모자라면 흐린 선, 값이 작은 선 이름부터 빼고 맨 아래 「+N」
  ends.sort((a, b) => a.y - b.y);
  const top = T + 4, bottom = H - B - 2;
  const room = Math.max(1, Math.floor((bottom - top) / ROW) + 1);
  let tags = ends;
  if (ends.length > room) {
    const keep = new Set([...ends].sort((a, b) => Number(b.hot) - Number(a.hot) || Number(a.faded) - Number(b.faded) || b.v - a.v).slice(0, room - 1));
    tags = ends.filter((e) => keep.has(e));
  }
  placeLabels(tags, top, bottom);
  const col = Math.max(...ends.map((e) => e.x)) + 14;
  for (const e of tags) {
    const lx = col;
    const op = e.faded ? ' opacity=".5"' : '';
    // 끌줄: 점에서 오른쪽으로, 이름표 높이로 꺾어 이름표 앞까지 (밀리지 않은 이름표는 짧은 가로선)
    out += `<path class="ch-dot" d="M${e.x + 6} ${e.y} H${lx - 8} L${lx - 3} ${e.ly}" stroke="${e.color}" stroke-opacity="${Math.abs(e.ly - e.y) > 2 ? '.6' : '.35'}" fill="none"${op}/>`;
    const name = e.name.length > 7 ? e.name.slice(0, 6) + '…' : e.name;
    const fill = e.ref ? 'currentColor' : e.color;
    out += `<text class="ch-end${e.hot ? ' hot' : ''}" data-n="${esc(e.name)}" x="${lx}" y="${e.ly + 4}" font-size="${e.hot ? 13 : 12}" font-weight="800" fill="${fill}" ${HALO}${op}>${esc(name)}${wide ? `<tspan dx="6" font-weight="600" fill="currentColor" opacity=".75" class="num">${esc(e.text ?? tick(e.v))}</tspan>` : ''}</text>`;
  }
  if (tags.length < ends.length) out += `<text x="${col}" y="${bottom + 4}" font-size="12" font-weight="700" fill="currentColor" opacity=".6" ${HALO}>+${ends.length - tags.length}</text>`;
  // 값이 바뀐 그리기만 선이 그려지는 움직임 (폭, 고른 사람만 바뀐 다시 그리기는 그대로)
  const sig = lines.map((l) => l.name + ':' + l.points.length + ':' + lastV(l)).join('|') + '|' + lo + '|' + hi;
  const fresh = svg._sig !== sig;
  svg._sig = sig;
  svg.classList.toggle('ch-anim', fresh);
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
    const xx = x(d), bw = long ? 214 : 150, bh = 22 + rows.length * 17;
    const bx = xx + 10 + bw > W ? xx - 10 - bw : xx + 10;
    tipG.innerHTML = `<line x1="${xx}" x2="${xx}" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity=".35"/>`
      + `<rect x="${bx}" y="${T}" width="${bw}" height="${bh}" rx="6" fill="var(--surface-2, var(--surface))" stroke="currentColor" stroke-opacity=".25"/>`
      + `<text x="${bx + 10}" y="${T + 16}" font-size="12" font-weight="800" fill="currentColor">${esc(md(d))}</text>`
      + rows.map((q, i) => `<circle cx="${bx + 14}" cy="${T + 29 + i * 17}" r="4" fill="${q.l.color}"/><text x="${bx + 24}" y="${T + 33 + i * 17}" font-size="12" fill="currentColor"${q.l.name === focus ? ' font-weight="800"' : ''}>${esc(q.l.name.length > 6 ? q.l.name.slice(0, 5) + '…' : q.l.name)}</text><text x="${bx + bw - 8}" y="${T + 33 + i * 17}" text-anchor="end" font-size="12" font-weight="700" fill="currentColor" class="num">${esc(q.p.text ?? tick(q.p.v))}${q.p.up ? ' ▲' : ''}</text>`).join('');
  };
  svg.onpointermove = (ev) => { if (ev.pointerType === 'mouse') showTip(ev); };
  svg.onpointerleave = (ev) => { if (ev.pointerType === 'mouse') tipG.innerHTML = ''; };
  svg.onclick = (ev) => {
    const end = ev.target.closest?.('.ch-end');
    if (end) {
      // 이름표 탭 = 그 사람을 모든 그래프에서 진하게, 같은 이름표를 다시 탭하면 풀림. 기준 선 이름은 고르지 않음
      const n = end.dataset.n;
      if (lines.some((l) => l.name === n && !isRef(l))) setFocus(focusName === n ? '' : n);
      return;
    }
    if (ev.pointerType !== 'mouse') showTip(ev);
  };
  return true;
}
