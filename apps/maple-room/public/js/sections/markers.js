// 그래프 사건 표식 (B27). 한 사람의 레벨 진행선 위에 레벨 고지 (5단위), 장비 대박, 터졌나 표식. 표식을 누르면 아래에 그 사건
// 값은 서버 /insights markers (derive/markers.ts). 성장 그래프 구역과 따로 그리는 작은 그래프
import { $, esc } from '../core.js';
import { md, tidy, lv } from '../format.js';
import { dayNo } from '../dates.js';
import { insights, waitHtml, oneChips, colorById } from '../insights.js';

let pick = '';
let sel = -1;
const ICON = { level: '▲', equip: '★', boom: '✕' };
const KIND = { level: '고지', equip: '장비 대박', boom: '터졌나' };

function draw(svg, m, color) {
  const W = Math.max(300, Math.round(svg.getBoundingClientRect().width) || 0), H = 180;
  if (!svg.getBoundingClientRect().width) { svg.innerHTML = ''; return; }
  const L = 8, R = 46, T = 16, B = 22;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const pts = m.points;
  const vs = [...pts.map((p) => p.v), ...m.markers.map((x) => x.v)];
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (hi - lo < 1) { lo -= 0.5; hi += 0.5; }
  const d0 = dayNo(pts[0].d), span = Math.max(1, dayNo(pts[pts.length - 1].d) - d0);
  const x = (d) => L + ((dayNo(d) - d0) / span) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let out = `<text x="${L}" y="${H - 6}" font-size="12" fill="currentColor" opacity=".6">${esc(md(pts[0].d))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end" font-size="12" fill="currentColor" opacity=".6">${esc(md(pts[pts.length - 1].d))}</text>`;
  out += `<polyline fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" points="${pts.map((p) => `${x(p.d).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}"/>`;
  const last = pts[pts.length - 1];
  if (m.last) out += `<text x="${x(last.d) + 6}" y="${y(last.v) + 4}" font-size="12" font-weight="700" fill="${color}" class="num">${esc(lv(m.last.lv))}</text>`;
  // 같은 날이나 가까운 자리 (16px 안) 표식은 위로 쌓고 선 위 점에서 가는 줄로 이음 (개편 5, 전에는 기호 둘이 겹쳤음)
  const placed = [];
  m.markers.forEach((k, i) => {
    const cx = x(k.d), base = y(k.v);
    let cy = base;
    while (placed.some((p) => Math.abs(p.cx - cx) < 16 && Math.abs(p.cy - cy) < 16)) cy -= 18;
    if (cy < 8) cy = base + 18 * Math.max(1, Math.round((base - cy) / 18));
    placed.push({ cx, cy });
    const lift = Math.abs(cy - base) > 1 ? `<line x1="${cx.toFixed(1)}" y1="${base.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" class="lift"/><circle cx="${cx.toFixed(1)}" cy="${base.toFixed(1)}" r="2.5" class="foot"/>` : '';
    out += `<g class="in-mark k-${k.kind}${i === sel ? ' on' : ''}" data-i="${i}" tabindex="0" role="button" aria-label="${esc(md(k.d) + ' ' + KIND[k.kind] + ' ' + k.label)}">${lift}<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="22" fill="transparent"/><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="7" class="dot"/><text x="${cx.toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="middle" font-size="9">${ICON[k.kind]}</text></g>`;
  });
  svg.innerHTML = out;
}

export default {
  html: '<section data-group="성장" data-tab="사건 표식"><div class="sec-head"><h2>사건 표식 그래프</h2><span class="badge">▲ 고지 ★ 장비 ✕ 터졌나</span></div><div id="markers"></div></section>',
  render() {
    const el = $('markers');
    const d = insights();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const ms = d.markers.members.filter((m) => m.points.length);
    if (ms.every((m) => m.points.length < 2 && !m.markers.length)) { el.innerHTML = '<div class="empty">기록 둘째 날부터 레벨 진행선을 그리고 고지 도착, 장비 대박, 터졌나를 표식으로 찍어요</div>'; return; }
    if (!ms.some((m) => m.memberId === pick)) { pick = [...ms].sort((a, b) => b.markers.length - a.markers.length)[0].memberId; sel = -1; }
    const m = ms.find((x) => x.memberId === pick);
    if (sel >= m.markers.length) sel = -1;
    const list = [...m.markers].map((k, i) => ({ k, i })).reverse().slice(0, 6);
    el.innerHTML = `<div class="chips" id="markPick">${oneChips(d, pick, ms.map((x) => x.memberId))}</div>`
      + (m.points.length < 2 ? `<div class="empty">${esc(m.name)} 기록이 하루뿐이에요. 내일부터 선이 그려져요</div>` : '<svg class="in-svg" id="markSvg" role="img" aria-label="레벨 진행선과 사건 표식"></svg>')
      + (sel >= 0 ? `<p class="in-pick">${esc(md(m.markers[sel].d))} ${esc(KIND[m.markers[sel].kind])}: ${esc(tidy(m.markers[sel].label))}${m.markers[sel].est ? ' (추정)' : ''}</p>` : '')
      + (list.length ? '<ul class="in-list">' + list.map(({ k, i }) => `<li class="in-mrow${i === sel ? ' on' : ''}" data-i="${i}"><span class="in-icon k-${k.kind}">${ICON[k.kind]}</span><small class="num">${esc(md(k.d))}</small><span class="in-text">${esc(tidy(k.label))}${k.est ? ' <small>추정</small>' : ''}</span></li>`).join('') + '</ul>'
        : `<p class="sec-note">${esc(m.name)} 이 기간에 아직 사건이 없어요</p>`)
      + '<p class="sec-note">고지 = 200 위 5단위 첫 도착. 장비 대박 = 별 강화, 잠재와 에디 등급 상승 중 큰 것. 표식이나 줄을 누르면 위에 내용 (표식이 겹치면 줄로)</p>';
    const svg = $('markSvg');
    if (svg) {
      draw(svg, m, colorById(m.memberId));
      for (const g of svg.querySelectorAll('.in-mark')) {
        g.onclick = () => { sel = +g.dataset.i; this.render(); };
        g.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sel = +g.dataset.i; this.render(); } };
      }
    }
    for (const li of el.querySelectorAll('.in-mrow')) li.onclick = () => { sel = +li.dataset.i; this.render(); };
    for (const b of el.querySelectorAll('#markPick button')) b.onclick = () => { pick = b.dataset.id; sel = -1; this.render(); };
  },
};
