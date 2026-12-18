// 하루 증가 분포 상자 (3차 C20). 각자 하루 증가를 자기 평균 = 100 으로 놓고 사분위 상자, 기복 작은 순
// 값은 서버 /spotlight box (derive/gain-box.ts). 가로는 0 ~ 400 (넘는 날은 오른쪽 끝 화살표)
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, widthOf } from '../spotlight.js';

const CAP = 400;

export default {
  html: '<section data-group="기록" data-tab="분포 상자"><div class="sec-head"><h2>하루 증가 분포</h2><span class="badge" id="bxRange">기간</span></div><div id="gboxBox"></div></section>',
  render() {
    const el = $('gboxBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const b = d.box;
    $('bxRange').textContent = `${md(b.from)} ~ ${md(b.to)}`;
    const ok = b.rows.filter((r) => r.ready);
    if (!ok.length) { el.innerHTML = `<div class="empty">실제 기록 ${b.min}일부터 하루 증가가 얼마나 들쭉날쭉한지 상자로 보여요</div>`; return; }
    const W = widthOf(el);
    const L = 84, R = 44, RH = 30;
    const x = (v) => L + (Math.min(Math.max(v, 0), CAP) / CAP) * (W - L - R);
    const H = ok.length * RH + 22;
    const rows = ok.map((r, i) => {
      const y = i * RH + 15;
      const c = colorById(r.id);
      const over = r.max > CAP ? `<path d="M${(x(CAP) + 2).toFixed(1)} ${y - 4} l5 4 l-5 4z" fill="${c}"/>` : '';
      return `<g><title>${esc(nameOf(d, r.id))}: 중앙 ${r.med}, 가운데 절반 ${r.q1}~${r.q3}, 최고 ${r.max}</title>`
        + `<text x="0" y="${y + 4}" class="sp-strong">${esc(nameOf(d, r.id).slice(0, 6))}</text>`
        + `<line x1="${x(r.min).toFixed(1)}" x2="${x(r.max).toFixed(1)}" y1="${y}" y2="${y}" stroke="${c}" stroke-width="1.5"/>`
        + `<rect x="${x(r.q1).toFixed(1)}" y="${y - 8}" width="${Math.max(2, x(r.q3) - x(r.q1)).toFixed(1)}" height="16" rx="3" fill="${c}" fill-opacity=".35" stroke="${c}"/>`
        + `<line x1="${x(r.med).toFixed(1)}" x2="${x(r.med).toFixed(1)}" y1="${y - 8}" y2="${y + 8}" stroke="var(--fg)" stroke-width="2"/>${over}`
        + `<text x="${W}" y="${y + 4}" text-anchor="end">${r.spread}</text></g>`;
    }).join('');
    const ticks = [0, 100, 200, 300, 400].map((v) => `<line class="sp-grid" x1="${x(v)}" x2="${x(v)}" y1="4" y2="${H - 18}"/><text x="${x(v)}" y="${H - 4}" text-anchor="middle">${v === 100 ? '평소' : v}</text>`).join('');
    const wait2 = b.rows.filter((r) => !r.ready);
    el.innerHTML = `<svg class="sp-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="하루 증가 분포 상자">${ticks}<text x="${W}" y="${H - 4}" text-anchor="end">기복</text>${rows}</svg>`
      + (wait2.length ? `<p class="sec-note">아직: ${wait2.map((r) => `${esc(nameOf(d, r.id))} (${r.days}일)`).join(', ')}</p>` : '')
      + '<p class="sec-note">자기 평균 하루 = 100. 굵은 세로줄이 중앙, 상자가 가운데 절반의 날, 가는 선이 최저와 최고. 오른쪽 수 (기복) 가 작을수록 매일 비슷하게 오름. 400 넘는 날은 화살표</p>';
  },
};
