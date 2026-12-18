// 1등과의 거리 (3차 C12, F1 갭 차트). 날마다 그날 총 경험치 1등과의 차이를 레벨 단위로. 위 0 이 1등
// 값은 서버 /spotlight gap (derive/leader-gap.ts). 구경만 멤버는 빠짐. 줄을 누르면 그 사람 선만 진하게
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, widthOf } from '../spotlight.js';
import { lineSvg } from '../spotdraw.js';

let pick = null;
const FAR = 50;
const lvText = (x) => (x >= 10 ? Math.round(x).toString() : (Math.round(x * 100) / 100).toFixed(2));

export default {
  html: '<section data-group="성장" data-tab="1등과의 거리"><div class="sec-head"><h2>1등과의 거리</h2><span class="badge" id="gpRange">기간</span></div><div id="gapBox"></div></section>',
  render() {
    const el = $('gapBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const g = d.gap;
    $('gpRange').textContent = `${md(g.from)} ~ ${md(g.to)}`;
    if (!g.ready) { el.innerHTML = `<div class="empty">${g.rows.length < 2 ? '겨루는 멤버가 둘부터' : '기록 둘째 날부터'} 1등과의 간격이 날마다 그려져요</div>`; return; }
    if (pick && !g.rows.some((r) => r.id === pick)) pick = null;
    const W = widthOf(el);
    // 레벨이 아주 낮은 새 캐릭터 하나가 눈금을 다 먹지 않게: 50레벨 넘게 떨어진 선은 맨 아래에 붙임
    const near = g.rows.flatMap((r) => r.gaps).filter((x) => x != null && x <= FAR);
    const far = g.rows.some((r) => r.gaps.some((x) => x != null && x > FAR));
    const yMax = Math.max(0.5, Math.ceil(Math.max(0, ...near) * 1.1 * 10) / 10);
    const svg = lineSvg(g.dates, g.rows.map((r) => ({ color: colorById(r.id), vals: r.gaps, bold: r.id === pick, dim: pick != null && r.id !== pick, title: nameOf(d, r.id) })), { W, H: 200, yMin: 0, yMax, invert: true, fmt: (v) => (v === 0 ? '1등' : lvText(v)), label: '1등과의 레벨 차이' });
    const row = (r) => {
      const ch = r.change;
      const trend = r.leader ? '<b class="num">1등</b>' : ch == null ? '<b class="num">' + lvText(r.now) + '레벨 뒤</b>비교할 앞 날 없음'
        : `<b class="num">${lvText(r.now)}레벨 뒤</b><span class="${ch < 0 ? 'sx-up' : ch > 0 ? 'sx-down' : ''}">${ch < 0 ? `${md(r.since)}부터 ${lvText(-ch)} 좁힘` : ch > 0 ? `${md(r.since)}부터 ${lvText(ch)} 벌어짐` : '그대로'}</span>`;
      return `<li><button type="button" class="sx-row${r.id === pick ? ' on' : ''}" data-id="${esc(r.id)}" aria-pressed="${r.id === pick}"><span class="sp-who"><i style="background:${colorById(r.id)}"></i>${esc(nameOf(d, r.id))}</span><span class="sp-right">${r.now == null ? '<b class="num">-</b>기간 끝 기록 없음' : trend}</span></button></li>`;
    };
    el.innerHTML = svg + `<ul class="sp-list sx-rows">${g.rows.map(row).join('')}</ul>`
      + `<p class="sec-note">세로 = 그날 1등과의 레벨 차이 (레벨 + 경험치%). 위로 붙을수록 1등에 가까움${g.cut ? '. 날이 많아 최근 90일만' : ''}. 기록 구멍 날은 앞뒤를 나눈 값. 구경만 멤버는 빠짐${far ? `. ${FAR}레벨 넘게 떨어진 선은 맨 아래에 붙여 그림` : ''}</p>`;
    el.querySelectorAll('.sx-row').forEach((b) => b.addEventListener('click', () => { pick = pick === b.dataset.id ? null : b.dataset.id; this.render(); }));
  },
};
