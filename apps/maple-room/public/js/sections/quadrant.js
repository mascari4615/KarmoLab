// 사냥 대 스펙 사분면 (3차 C3, GitHub Activity overview). 가로 = 기간 레벨 환산 증가, 세로 = 전투력 상승률
// 가운데 점선 = 방 중앙값. 값이 몇십 배 차이 나도 보이게 두 축 모두 로그 눈금 (0 은 그대로). 값은 서버 /spotlight quadrant
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, initialOf, widthOf } from '../spotlight.js';

const f = (v) => Math.sign(v) * Math.log10(1 + Math.abs(v));
const one = (v) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString('ko-KR') : Math.abs(v) < 1 ? String(Math.round(v * 100) / 100) : String(Math.round(v * 10) / 10));
const TICKS = [-100, -10, -1, 0, 1, 10, 100, 1000, 10000];

export default {
  html: '<section data-group="성장" data-tab="사분면"><div class="sec-head"><h2>사냥 대 스펙</h2><span class="badge" id="qdRange">기간</span></div><div id="quadrant"></div></section>',
  render() {
    const el = $('quadrant');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const q = d.quadrant;
    $('qdRange').textContent = `${md(q.from)} ~ ${md(q.to)}`;
    if (!q.ready) { el.innerHTML = '<div class="empty">기록 둘째 날부터, 전투력 기록이 둘 이상인 멤버가 두 명이면 사분면에 놓여요</div>'; return; }
    const W = widthOf(el);
    const H = Math.round(Math.min(360, Math.max(260, W * 0.8)));
    const pad = { l: 40, r: 12, t: 22, b: 30 };
    const xs = q.points.map((p) => f(p.x));
    const ys = q.points.map((p) => f(p.y));
    const x0 = Math.min(0, ...xs), x1 = Math.max(0, ...xs, f(q.mid.x)) * 1.12 + 0.1;
    const y0 = Math.min(0, ...ys) - 0.15, y1 = Math.max(0, ...ys, f(q.mid.y)) * 1.2 + 0.15;
    const X = (v) => pad.l + ((f(v) - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
    const Y = (v) => H - pad.b - ((f(v) - y0) / (y1 - y0 || 1)) * (H - pad.t - pad.b);
    const mx = X(q.mid.x), my = Y(q.mid.y);
    const L = q.labels;
    const quad = (x, y, w, h, cls) => `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" class="sp-q ${cls}"/>`;
    const yt = TICKS.filter((t) => f(t) >= y0 && f(t) <= y1);
    const xt = TICKS.filter((t) => t >= 0 && f(t) >= x0 && f(t) <= x1);
    const pts = [...q.points].sort((a, b) => a.y - b.y);
    el.innerHTML = `<svg class="sp-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="사냥 대 스펙 사분면">`
      + quad(mx, pad.t, W - pad.r - mx, my - pad.t, 'q-both') + quad(mx, my, W - pad.r - mx, H - pad.b - my, 'q-hunt')
      + quad(pad.l, pad.t, mx - pad.l, my - pad.t, 'q-gear') + quad(pad.l, my, mx - pad.l, H - pad.b - my, 'q-rest')
      + yt.map((t) => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(t)}" y2="${Y(t)}" class="sp-grid"/><text x="${pad.l - 4}" y="${Y(t) + 4}" text-anchor="end">${Math.abs(t) >= 10000 ? t / 10000 + '만' : t}%</text>`).join('')
      + xt.map((t) => `<text x="${X(t)}" y="${H - pad.b + 14}" text-anchor="middle">${t}</text>`).join('')
      + `<line x1="${mx}" x2="${mx}" y1="${pad.t}" y2="${H - pad.b}" class="sp-mid"/><line x1="${pad.l}" x2="${W - pad.r}" y1="${my}" y2="${my}" class="sp-mid"/>`
      + `<text x="${W - pad.r - 4}" y="${pad.t + 13}" text-anchor="end" class="sp-strong">${L.both}</text><text x="${W - pad.r - 4}" y="${H - pad.b - 6}" text-anchor="end" class="sp-strong">${L.hunt}</text>`
      + `<text x="${pad.l + 4}" y="${pad.t + 13}" class="sp-strong">${L.gear}</text><text x="${pad.l + 4}" y="${H - pad.b - 6}" class="sp-strong">${L.rest}</text>`
      + `<text x="${W - pad.r}" y="${H - 2}" text-anchor="end">레벨 환산 증가 →</text><text x="${pad.l}" y="${pad.t - 8}">↑ 전투력 상승률</text>`
      + pts.map((p) => `<g><title>${esc(nameOf(d, p.id))}: ${one(p.x)}레벨분, 전투력 ${one(p.y)}%</title><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="11" fill="${colorById(p.id)}" fill-opacity=".35" stroke="${colorById(p.id)}" stroke-width="2"/><text x="${X(p.x)}" y="${Y(p.y) + 4}" text-anchor="middle" class="sp-strong">${esc(initialOf(d, p.id))}</text><text x="${X(p.x) + 14}" y="${Y(p.y) + 4}" class="sp-label"${X(p.x) > W - 70 ? ' text-anchor="end" dx="-28"' : ''}>${esc(nameOf(d, p.id))}</text></g>`).join('')
      + '</svg>'
      + `<ul class="sp-list">${[...q.points].sort((a, b) => b.x - a.x).map((p) => `<li><span class="sp-who"><i style="background:${colorById(p.id)}"></i>${esc(nameOf(d, p.id))}</span><span class="sp-tag q-${p.quad}">${esc(L[p.quad])}</span><span class="sp-right"><b class="num">${one(p.x)}레벨분</b>전투력 ${p.y > 0 ? '+' : ''}${one(p.y)}%</span></li>`).join('')}</ul>`
      + (q.missing.length ? `<p class="sec-note">빠진 멤버: ${q.missing.map((m) => `${esc(nameOf(d, m.id))} (${esc(m.why)})`).join(', ')}</p>` : '')
      + '<p class="sec-note">레벨분 = 오른 경험치 / 출발 레벨 (200 아래면 200) 의 한 레벨 필요 경험치. 점선은 방 가운데 값이라 칸은 방 안에서 상대적이에요</p>';
  },
};
