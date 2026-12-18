// 플레이 스타일 레이더 (3차 C8, op.gg 플레이 스타일). 성장 습관 여섯 축, 고른 멤버와 방 평균 (점선) 을 겹쳐 그림
// 값은 서버 /spotlight style (derive/play-style.ts). 멤버 칩으로 고름 (처음은 첫 멤버)
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, oneChips, widthOf } from '../spotlight.js';

let picked = '';

export default {
  html: '<section data-group="성장" data-tab="스타일 레이더"><div class="sec-head"><h2>플레이 스타일</h2><span class="badge" id="stRange">기간</span></div><div id="style"></div></section>',
  render() {
    const el = $('style');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const s = d.style;
    $('stRange').textContent = `${md(s.from)} ~ ${md(s.to)}`;
    const ok = s.members.filter((m) => m.ready);
    if (!ok.length) { el.innerHTML = '<div class="empty">실제 기록 7일부터 성장 습관 여섯 축이 그려져요</div>'; return; }
    if (!ok.some((m) => m.id === picked)) picked = ok[0].id;
    const me = ok.find((m) => m.id === picked);
    const n = s.axes.length;
    const W = Math.min(widthOf(el), 420);
    const H = Math.round(W * 0.86);
    const cx = W / 2, cy = H / 2 + 4, R = Math.min(W, H) / 2 - 44;
    const at = (i, v) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [cx + Math.cos(a) * R * v / 100, cy + Math.sin(a) * R * v / 100]; };
    const poly = (vals) => vals.map((v, i) => at(i, v ?? 0).map((x) => x.toFixed(1)).join(',')).join(' ');
    const avg = s.axes.map((a) => { const xs = ok.map((m) => m.axes.find((x) => x.key === a.key).value).filter((v) => v != null); return xs.length ? xs.reduce((p, v) => p + v, 0) / xs.length : 0; });
    const c = colorById(me.id);
    el.innerHTML = `<div class="sp-chips">${oneChips(d, picked, ok.map((m) => m.id))}</div>`
      + `<svg class="sp-svg sp-radar" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(nameOf(d, me.id))} 플레이 스타일">`
      + [25, 50, 75, 100].map((r) => `<polygon points="${poly(Array(n).fill(r))}" class="sp-grid" fill="none"/>`).join('')
      + s.axes.map((a, i) => { const [x, y] = at(i, 100); const [lx, ly] = at(i, 122); return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="sp-grid"/><text x="${lx}" y="${ly + 4}" text-anchor="middle" class="sp-strong">${esc(a.label)}</text>`; }).join('')
      + `<polygon points="${poly(avg)}" fill="none" stroke="var(--fg-3)" stroke-width="1.5" stroke-dasharray="4 3"/>`
      + `<polygon points="${poly(me.axes.map((a) => a.value))}" fill="${c}" fill-opacity=".28" stroke="${c}" stroke-width="2.5"/>`
      + me.axes.map((a, i) => (a.value == null ? '' : `<circle cx="${at(i, a.value)[0]}" cy="${at(i, a.value)[1]}" r="3.5" fill="${c}"/>`)).join('')
      + '</svg>'
      + `<p class="sp-lead">${esc(nameOf(d, me.id))}, 가장 큰 축 <b>${esc(me.top)}</b></p>`
      + `<ul class="sp-list sp-st">${me.axes.map((a) => `<li><span class="sp-ax">${esc(a.label)}</span><span class="sp-bar"><i style="width:${a.value ?? 0}%;background:${c}"></i></span><span class="sp-right"><b class="num">${a.value == null ? '-' : a.value}</b>${esc(a.text)}</span></li>`).join('')}</ul>`
      + (s.members.length > ok.length ? `<p class="sec-note">빠진 멤버: ${s.members.filter((m) => !m.ready).map((m) => `${esc(nameOf(d, m.id))} (${esc(m.need)})`).join(', ')}</p>` : '')
      + '<p class="sec-note">점선은 방 평균. 폭발력과 스펙 투자는 방 최고를 100 으로, 나머지는 그 자체 %. 성향 클럽이 하나로 나눈다면 이건 여섯 축 연속 값</p>';
    el.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) { picked = b.dataset.id; this.render(); } };
  },
};
