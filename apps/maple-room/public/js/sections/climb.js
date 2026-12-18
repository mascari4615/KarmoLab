// 등반 그래프 (23) 와 핸디캡 레이스 (13). 탭 "기록" 의 첫 구역 (grass, ghost, then-now 는 data-notab 으로 이 탭에 묶임)
// 세로축 = 총 경험치 / 목표 레벨 총 경험치. 선 끝은 직업 첫 글자 원, 이름은 아래 칩
// 핸디캡 = 기간 증가량을 출발 레벨 필요 경험치로 나눈 값 (Lv200 하한). 값은 서버 /records
import { $, esc } from '../core.js';
import { records, waitHtml, colorById, nameOf, personChip, shortDate } from '../records.js';

let target = 0;
let board = 'season';

function draw(svg, d, goal) {
  const W = Math.max(300, Math.round(svg.getBoundingClientRect().width) || 600), H = 260;
  const L = 6, T = 22, B = 24, R = 30;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const { dates, lines } = d.climb;
  const frac = lines.map((l) => ({ ...l, f: l.values.map((v) => (v == null ? null : Math.min(1, v / goal.T))) }));
  const vals = frac.flatMap((l) => l.f).filter((v) => v != null);
  if (!vals.length) { svg.innerHTML = ''; return false; }
  // 아래 끝: 가장 낮은 값보다 조금 아래 10% 단위. 위 끝은 늘 정상 (100%)
  const lo = Math.max(0, Math.floor(Math.min(...vals) * 10 - 0.5) / 10);
  const pw = W - L - R;
  const x = (i) => L + (dates.length === 1 ? pw / 2 : (i / (dates.length - 1)) * pw);
  const y = (v) => T + (1 - (v - lo) / (1 - lo)) * (H - T - B);
  let out = '';
  const steps = [];
  for (let v = lo; v < 1 - 1e-9; v += (1 - lo) / 4) steps.push(v);
  for (const v of steps) {
    out += `<line x1="${L}" x2="${L + pw}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity=".14" stroke-dasharray="2 4"/>`;
    out += `<text x="${L}" y="${y(v) - 5}" font-size="12" fill="currentColor" opacity=".6" class="num">${Math.round(v * 100)}%</text>`;
  }
  // 정상 선
  out += `<line x1="${L}" x2="${L + pw}" y1="${y(1)}" y2="${y(1)}" stroke="currentColor" stroke-opacity=".5" stroke-width="2"/>`;
  out += `<text x="${L}" y="${y(1) - 6}" font-size="12" font-weight="700" fill="currentColor">Lv.${goal.lv} 정상</text>`;
  out += `<text x="${L}" y="${H - 6}" font-size="12" fill="currentColor" opacity=".6">${esc(shortDate(dates[0]))}</text>`;
  if (dates.length > 1) out += `<text x="${L + pw}" y="${H - 6}" font-size="12" text-anchor="end" fill="currentColor" opacity=".6">${esc(shortDate(dates[dates.length - 1]))}</text>`;
  const ends = [];
  for (const l of frac) {
    const c = colorById(l.memberId);
    const pts = l.f.map((v, i) => (v == null ? null : [x(i), y(v)]));
    const runs = [[]];
    pts.forEach((p) => { if (p) runs[runs.length - 1].push(p); else if (runs[runs.length - 1].length) runs.push([]); });
    for (const r of runs) if (r.length > 1) out += `<polyline fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${r.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}"/>`;
    const last = [...pts].reverse().find(Boolean);
    if (last) ends.push({ x: last[0], y: last[1], c, id: l.memberId });
  }
  // 원끼리 겹치면 위아래로 밀기 (지름 18, 간격 20)
  ends.sort((a, b) => a.y - b.y);
  const gap = 20;
  ends.forEach((e, i) => { e.ly = Math.max(e.y, i ? ends[i - 1].ly + gap : T); });
  for (let i = ends.length - 1; i >= 0; i--) { const max = i === ends.length - 1 ? H - B : ends[i + 1].ly - gap; if (ends[i].ly > max) ends[i].ly = max; }
  for (const e of ends) {
    const m = d.members.find((mm) => mm.id === e.id);
    const ch = (m?.cls || m?.name || '?').slice(0, 1);
    const ax = Math.min(e.x + 13, W - 10);
    if (Math.abs(e.ly - e.y) > 2 || ax - e.x > 3) out += `<path d="M${e.x} ${e.y} L${ax - 9} ${e.ly}" stroke="${e.c}" stroke-opacity=".35" stroke-dasharray="2 2" fill="none"/>`;
    out += `<g><title>${esc(m?.name || '')} ${esc(m?.cls || '')}</title><circle cx="${ax}" cy="${e.ly}" r="9" fill="${e.c}" stroke="var(--surface)" stroke-width="2"/><text x="${ax}" y="${e.ly + 4}" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">${esc(ch)}</text></g>`;
  }
  svg.innerHTML = out;
  return true;
}

function handicapHtml(d) {
  const b = d.handicap[board];
  const rows = b.rows;
  const out = d.members.filter((m) => !rows.some((r) => r.memberId === m.id));
  let html = `<div class="seg rc-seg" id="hcSeg">${[['season', '시즌'], ['week', '최근 7일']].map(([k, l]) => `<button type="button" data-k="${k}" class="${k === board ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (!rows.length) return html + '<div class="empty">기록이 이틀 쌓이면 핸디캡 순위가 나와요</div>';
  html += '<ol class="rc-list">' + rows.map((r) => `<li><span class="rc-rank num${r.rank <= 3 ? ' rc-m' + r.rank : ''}">${r.rank}</span>${personChip(r.memberId, r.name, ` <small class="num">Lv.${r.fromLv}${r.floored ? '*' : ''}</small>`)}<span class="rc-val"><b class="num">${r.score.toFixed(2)}</b><small class="num">경험치 순 ${r.plainRank}등</small></span></li>`).join('') + '</ol>';
  if (rows.some((r) => r.floored)) html += '<p class="sec-note">* Lv.200 아래 출발이라 Lv.200 무게로 셈</p>';
  if (out.length) html += `<p class="sec-note">기록 하루뿐: ${out.map((m) => esc(m.name)).join(', ')} (내일부터)</p>`;
  return html;
}

export default {
  html: '<section id="climbBox" data-group="기록" data-tab="등반"><div class="sec-head"><h2>등반</h2><span class="badge" id="climbBadge"></span></div><div id="climbWait"></div><div id="climbBody"><div class="seg rc-seg" id="climbSeg"></div><div class="chart-wrap"><svg id="climb" class="rc-svg" role="img" aria-label="목표 레벨까지 총 경험치 비율"></svg></div><div class="rc-chips" id="climbChips"></div><p class="sec-note">세로축과 칩의 % 는 누적 비율: Lv.1 부터 목표 레벨까지 필요한 총 경험치 중 쌓은 몫 (레벨 안 경험치% 와 다름). 원 안 글자는 직업 첫 글자</p><h3 class="rc-sub">핸디캡 레이스</h3><div id="hc"></div><p class="sec-note">점수 = 올린 경험치가 출발 레벨 (칩 안 Lv) 의 몇 레벨어치인가. 레벨이 낮아도 같은 노력이면 같은 점수</p></div></section>',
  render() {
    const d = records();
    const wait = waitHtml(d);
    $('climbWait').innerHTML = wait || '';
    $('climbBody').classList.toggle('hide', Boolean(wait));
    if (wait) return;
    const goals = d.climb.targets;
    if (!goals.some((g) => g.lv === target)) target = goals[0].lv;
    const goal = goals.find((g) => g.lv === target);
    $('climbBadge').textContent = `Lv.${goal.lv} 까지`;
    const seg = $('climbSeg');
    seg.innerHTML = goals.map((g) => `<button type="button" data-lv="${g.lv}" class="${g.lv === target ? 'on' : ''}">Lv.${g.lv}</button>`).join('');
    seg.onclick = (e) => { const b = e.target.closest('button[data-lv]'); if (b) { target = +b.dataset.lv; this.render(); } };
    const svg = $('climb');
    const ok = draw(svg, d, goal);
    const lastFrac = (l) => { const v = [...l.values].reverse().find((x) => x != null); return v == null ? null : v / goal.T; };
    const order = [...d.climb.lines].filter((l) => lastFrac(l) != null).sort((a, b) => lastFrac(b) - lastFrac(a));
    $('climbChips').innerHTML = ok ? order.map((l) => personChip(l.memberId, nameOf(d, l.memberId), ` <small class="num">누적 ${(lastFrac(l) * 100).toFixed(1)}%</small>`)).join('') : '<div class="empty">그릴 기록이 아직 없어요</div>';
    svg.classList.toggle('hide', !ok);
    const hc = $('hc');
    hc.innerHTML = handicapHtml(d);
    hc.onclick = (e) => { const b = e.target.closest('#hcSeg button[data-k]'); if (b) { board = b.dataset.k; hc.innerHTML = handicapHtml(d); } };
  },
};
