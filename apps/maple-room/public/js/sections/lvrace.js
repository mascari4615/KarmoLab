// 레벨 기준 정렬 (3차 C15, Strava 같은 코스 비교). 가로 = 레벨, 세로 = 그 레벨 하나에 걸린 날, 같은 레벨에서 누가 빨랐나
// 값은 서버 /spotlight lvrace (derive/level-race.ts, 걸린 날은 레벨 스플릿과 같은 계산)
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, widthOf } from '../spotlight.js';

const daysText = (n, approx) => (n === 0 ? '당일' : `${n}일${approx ? '쯤' : ''}`);

export default {
  html: '<section data-group="성장" data-tab="레벨 정렬"><div class="sec-head"><h2>같은 레벨, 누가 빨랐나</h2><span class="badge" id="lrRange">기간</span></div><div id="lvraceBox"></div></section>',
  render() {
    const el = $('lvraceBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const r = d.lvrace;
    $('lrRange').textContent = `${md(r.from)} ~ ${md(r.to)}`;
    if (!r.ready) { el.innerHTML = '<div class="empty">레벨업을 두 번 하면 레벨마다 걸린 날이 찍혀요</div>'; return; }
    const W = widthOf(el), H = 190, L = 30, R = 10, T = 10, B = 22;
    const span = Math.max(1, r.hi - r.lo);
    const yTop = Math.max(2, Math.ceil(Math.min(r.maxDays, 30) * 1.1));
    const x = (lv) => L + ((lv - r.lo) / span) * (W - L - R);
    const y = (days) => T + (1 - Math.min(days, yTop) / yTop) * (H - T - B);
    const ids = [...new Set(r.points.map((p) => p.id))];
    const lines = ids.map((id) => {
      const pts = r.points.filter((p) => p.id === id).sort((a, b) => a.lv - b.lv);
      const c = colorById(id);
      const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.lv).toFixed(1)} ${y(p.days).toFixed(1)}`).join('');
      return `<g><title>${esc(nameOf(d, id))}</title><path d="${path}" fill="none" stroke="${c}" stroke-width="1.5" stroke-opacity=".6"/>${pts.map((p) => `<circle cx="${x(p.lv).toFixed(1)}" cy="${y(p.days).toFixed(1)}" r="3.5" fill="${p.approx ? 'var(--surface)' : c}" stroke="${c}" stroke-width="1.5"><title>${esc(nameOf(d, id))} Lv.${p.lv} ${daysText(p.days, p.approx)}</title></circle>`).join('')}</g>`;
    }).join('');
    const grid = [0, Math.round(yTop / 2), yTop].map((v) => `<line class="sp-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${L - 4}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`).join('');
    const svg = `<svg class="sp-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="레벨마다 걸린 날">${grid}${lines}<text x="${L}" y="${H - 4}">Lv.${r.lo}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">Lv.${r.hi}</text><text x="${L}" y="${T - 1}">일</text></svg>`;
    const shared = r.shared.length
      ? `<h3 class="sp-sub">같은 레벨 견주기 (최근 ${r.shared.length})</h3><ul class="sp-list">${r.shared.map((s) => `<li><b class="num sx-lr-lv">Lv.${s.lv}</b><span class="sx-lr-runs">${s.runs.map((x) => `<span class="sp-who${s.fastest.includes(x.id) ? ' sx-lr-best' : ''}"><i style="background:${colorById(x.id)}"></i>${esc(nameOf(d, x.id))} ${daysText(x.days, x.approx)}</span>`).join('')}</span></li>`).join('')}</ul>`
      : '<p class="sp-lead">아직 같은 레벨을 둘 이상 거친 적이 없어요</p>';
    el.innerHTML = svg + shared
      + (r.wins.length ? `<div class="sp-crowns">${r.wins.map((w) => `<span class="chip static"><i style="background:${colorById(w.id)}"></i>${esc(nameOf(d, w.id))} <b class="num">${num(w.n)}번 가장 빠름</b></span>`).join('')}</div>` : '')
      + `<p class="sec-note">점 하나 = 그 레벨 하나 올리는 데 걸린 날 (빈 점은 기록 구멍이 끼어 어림값). 세로 ${yTop}일 넘으면 위 끝. 밑줄이 그 레벨 가장 빠른 사람</p>`;
  },
};
