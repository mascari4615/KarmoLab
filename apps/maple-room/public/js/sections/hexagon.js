// 육각형 6축 (방 1등 = 100). 한 사람을 골라 어제 (점선) 와 오늘 (채움) 을 겹쳐 봄. 첫날은 숨김
// 값은 서버 /derived (hexagon). 값이 없는 축은 꼭짓점 이름 아래 「모으는 중」
import { $, esc } from '../core.js';
import { derived, notReady, ranked, colorById, svgWidth, pickChips } from '../derived.js';

let sel = '';

export default {
  html: '<section data-tab="육각형"><div class="sec-head"><h2>육각형</h2><span class="badge">방 1등 = 100</span></div><div id="hexWait"></div><div class="chips" id="hexPick"></div><svg id="hexagon" class="dv-auto" role="img" aria-label="육각형 비교"></svg><p class="sec-note" id="hexNote"></p></section>',
  render() {
    const svg = $('hexagon'), pickEl = $('hexPick'), note = $('hexNote'), waitEl = $('hexWait');
    const d = derived();
    const wait = notReady(d) || (d.hexagon.hidden ? `<div class="empty">${esc(d.hexagon.reason || '육각형은 기록 2일부터')}. 한 점짜리 모양은 레벨 비교와 같아서 숨겨요</div>` : null);
    if (wait) { svg.innerHTML = ''; svg.style.height = '0'; pickEl.innerHTML = ''; note.textContent = ''; waitEl.innerHTML = wait; return; }
    waitEl.innerHTML = '';
    const hx = d.hexagon;
    const list = ranked(d);
    if (!list.some((m) => m.id === sel)) sel = list[0]?.id || '';
    pickEl.innerHTML = pickChips(list, [sel]);
    for (const b of pickEl.querySelectorAll('button')) b.onclick = () => { sel = b.dataset.id; this.render(); };
    const row = hx.members.find((m) => m.memberId === sel);
    if (!row) { svg.innerHTML = ''; return; }
    const W = Math.min(svgWidth(svg), 560), H = 290, cx = W / 2, cy = H / 2 + 2, rad = Math.min(W / 2 - 80, H / 2 - 40);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px'; svg.style.maxWidth = W + 'px'; svg.style.margin = 'var(--sp-2) auto 0';
    const ang = (i) => -Math.PI / 2 + (i * Math.PI * 2) / hx.axes.length;
    const at = (i, v) => [cx + Math.cos(ang(i)) * rad * v / 100, cy + Math.sin(ang(i)) * rad * v / 100];
    let out = '';
    for (const lv of [25, 50, 75, 100]) out += `<polygon points="${hx.axes.map((_, i) => at(i, lv).map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-opacity="${lv === 100 ? 0.3 : 0.12}"/>`;
    hx.axes.forEach((a, i) => {
      const [x, y] = at(i, 100), [lx, ly] = at(i, 112);
      // 좌우 꼭짓점 이름은 바깥쪽으로 붙여 선과 안 겹치게
      const cs = Math.cos(ang(i)), anchor = cs > 0.3 ? 'start' : cs < -0.3 ? 'end' : 'middle', dy = Math.sin(ang(i)) < -0.9 ? -10 : Math.sin(ang(i)) > 0.9 ? 6 : 0;
      const v = row.today[a.key];
      out += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-opacity=".12"/>`;
      out += `<text x="${lx.toFixed(1)}" y="${(ly - 2 + dy).toFixed(1)}" text-anchor="${anchor}" font-size="12" font-weight="700" fill="currentColor">${esc(a.label)}</text>`;
      out += `<text x="${lx.toFixed(1)}" y="${(ly + 12 + dy).toFixed(1)}" text-anchor="${anchor}" font-size="11" fill="currentColor" opacity=".6" class="num">${v == null ? '모으는 중' : esc(Math.round(v))}</text>`;
    });
    const poly = (vals) => hx.axes.map((a, i) => at(i, vals[a.key] ?? 0).map((n) => n.toFixed(1)).join(',')).join(' ');
    const c = colorById(sel);
    out += `<polygon points="${poly(row.yesterday)}" fill="none" stroke="currentColor" stroke-dasharray="4 3" stroke-opacity=".7"/>`;
    out += `<polygon points="${poly(row.today)}" fill="${c}" fill-opacity=".28" stroke="${c}" stroke-width="2.5" stroke-linejoin="round"/>`;
    svg.innerHTML = out;
    note.textContent = '채운 모양은 오늘, 점선은 어제. 심볼과 헥사는 수집이 붙으면 채워져요';
  },
};
