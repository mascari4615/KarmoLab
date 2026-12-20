// 순위 변동 (총 경험치 순위, 최근 30일). 위가 1등. 값은 서버 /derived (rankSeries, overtakes)
// chart.js 는 값 축 그래프라 순위 (뒤집힌 정수 축, 끝 이름표) 는 여기서 작게 그림
import { $, esc } from '../core.js';
import { derived, notReady, colorById, svgWidth } from '../derived.js';
import { shortName } from '../games.js';

const DAYS = 30;

export default {
  html: '<section data-group="경쟁" data-tab="변동"><div class="sec-head"><h2>순위 변동</h2><span class="badge">최근 30일</span></div><div id="rankmoveWait"></div><svg id="rankmove" class="dv-auto" role="img" aria-label="총 경험치 순위 변동"></svg><p class="sec-note" id="rankmoveNote"></p></section>',
  render() {
    const svg = $('rankmove'), note = $('rankmoveNote'), waitEl = $('rankmoveWait');
    const d = derived();
    const wait = notReady(d);
    const pts = wait ? [] : d.rankSeries.slice(-DAYS);
    const ids = wait ? [] : d.members.map((m) => m.id).filter((id) => pts.some((p) => p.ranks[id] != null));
    // 첫날은 시즌 캐릭터의 가상 출발점 보간 때문에 혼자 1위인 날이 생겨서 그리지 않음
    if (wait || d.firstDay || pts.length < 2 || !ids.length) {
      svg.innerHTML = ''; svg.style.height = '0'; note.textContent = '';
      waitEl.innerHTML = wait || '<div class="empty">순위 변동은 기록 2일부터 보여요</div>';
      return;
    }
    // 기간 내내 순위가 그대로면 평평한 선만 남아서 그래프 대신 한 줄
    if (ids.every((id) => new Set(pts.map((p) => p.ranks[id]).filter((r) => r != null)).size === 1)) {
      svg.innerHTML = ''; svg.style.height = '0'; note.textContent = '';
      waitEl.innerHTML = `<div class="empty">최근 ${pts.length}일 동안 순위가 한 번도 안 바뀌었어요. 추월이 생기면 선이 꺾여요</div>`;
      return;
    }
    waitEl.innerHTML = '';
    const n = Math.max(...pts.flatMap((p) => Object.values(p.ranks)));
    const W = svgWidth(svg), L = 22, R = W >= 640 ? 120 : 84, T = 12, B = 24, row = 30, H = T + B + row * Math.max(1, n - 1);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
    const x = (i) => L + (i / (pts.length - 1)) * (W - L - R);
    const y = (r) => T + (r - 1) * row;
    let out = '';
    for (let r = 1; r <= n; r++) out += `<text x="${L - 8}" y="${y(r) + 4}" text-anchor="end" font-size="11" fill="currentColor" opacity=".55" class="num">${r}</text><line x1="${L}" x2="${W - R}" y1="${y(r)}" y2="${y(r)}" stroke="currentColor" stroke-opacity=".12" stroke-dasharray="2 4"/>`;
    const step = Math.ceil(pts.length / Math.max(3, Math.floor((W - L - R) / 72)));
    pts.forEach((p, i) => {
      const last = i === pts.length - 1;
      if ((i % step === 0 && pts.length - 1 - i >= step) || last) out += `<text x="${x(i)}" y="${H - 6}" text-anchor="${last ? 'end' : i === 0 ? 'start' : 'middle'}" font-size="11" fill="currentColor" opacity=".55">${esc(p.d.slice(5).replace('-', '/'))}</text>`;
    });
    const names = new Map(d.members.map((m) => [m.id, shortName(m.name)]));
    for (const id of ids) {
      const c = colorById(id);
      const seg = pts.map((p, i) => (p.ranks[id] == null ? null : `${x(i).toFixed(1)},${y(p.ranks[id])}`)).filter(Boolean);
      out += `<polyline fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${seg.join(' ')}"/>`;
      const last = pts[pts.length - 1].ranks[id];
      if (last == null) continue;
      const nm = names.get(id) || '';
      out += `<circle cx="${x(pts.length - 1)}" cy="${y(last)}" r="5" fill="${c}" stroke="var(--surface)" stroke-width="2"/><text x="${x(pts.length - 1) + 10}" y="${y(last) + 4}" font-size="12" font-weight="700" fill="${c}">${esc(nm.length > 7 ? nm.slice(0, 6) + '…' : nm)}</text>`;
    }
    svg.innerHTML = out;
    note.textContent = d.overtakes.length ? `최근 2주 추월 ${d.overtakes.length}번. 같은 날 같은 순위면 이름 순` : '최근 2주 추월은 없었어요';
  },
};
