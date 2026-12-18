// 심볼 완성 지도 (3차 C22) + 숙제 연속 (C24). 멤버 x 지역 격자, 칸 색 = 레벨 / 최대, 만렙은 테두리, 칸 아래 작은 수 = 성장치가 매일 오른 연속 일수
// 값은 서버 /spotlight symbols (derive/symbol-map.ts). 스냅샷은 매일 수집의 어제 확정값이라 하루 늦음
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, initialOf } from '../spotlight.js';

// 열 머리 약칭: 두 글자가 겹치면 겹치는 것끼리 한 글자씩 늘림 (아르카나, 아르크스)
function shortNames(cols) {
  const out = cols.map((c) => c.region.slice(0, 2));
  for (let n = 3; n <= 6; n++) {
    const dup = out.map((s) => out.filter((t) => t === s).length > 1);
    if (!dup.some(Boolean)) break;
    cols.forEach((c, i) => { if (dup[i]) out[i] = c.region.slice(0, n); });
  }
  return out;
}

export default {
  html: '<section data-group="장비" data-tab="심볼 지도"><div class="sec-head"><h2>심볼 완성 지도</h2><span class="badge" id="smDay">기준</span></div><div id="symMapBox"></div></section>',
  render() {
    const el = $('symMapBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const s = d.symbols;
    $('smDay').textContent = s.day ? `${md(s.day)} 기준` : '기준';
    if (!s.ready) { el.innerHTML = '<div class="empty">매일 수집이 심볼을 처음 받은 다음 날부터 지도가 채워져요</div>'; return; }
    const ms = s.members.filter((m) => m.day);
    const short = shortNames(s.cols);
    const head = `<span></span>${s.cols.map((c, i) => `<b class="sx-sm-h k-${c.kind}" title="${esc(c.region)}">${esc(short[i])}</b>`).join('')}<b class="sx-sm-h">합</b>`;
    const row = (m) => `<span class="sp-h-left" title="${esc(nameOf(d, m.id))}"><i class="sp-dot" style="--c:${colorById(m.id)}">${esc(initialOf(d, m.id))}</i><small>${esc(nameOf(d, m.id))}</small></span>`
      + s.cols.map((c) => {
        const x = m.cells[c.region];
        if (!x) return '<i class="sx-sm-c none" title="해금 전"></i>';
        const pct = Math.round((x.level / x.max) * 100);
        return `<i class="sx-sm-c${x.full ? ' full' : ''}" style="--p:${Math.max(8, pct)}%" title="${esc(c.region)} Lv.${x.level}/${x.max}${x.streak ? `, ${x.streak}일 연속` : ''}"><span>${x.level}</span>${x.streak ? `<small>${x.streak}</small>` : ''}</i>`;
      }).join('')
      + `<b class="sx-sm-sum num">${m.ratio == null ? '-' : Math.round(m.ratio) + '%'}</b>`;
    el.innerHTML = `<div class="sx-scroll"><div class="sx-sm" style="--n:${s.cols.length}">${head}${ms.map(row).join('')}</div></div>`
      + (s.streaks.length ? `<h3 class="sp-sub">숙제 연속</h3><div class="sp-crowns">${s.streaks.map((x) => `<span class="chip static"><i style="background:${colorById(x.id)}"></i>${esc(nameOf(d, x.id))} ${esc(x.region)} <b class="num">${num(x.days)}일</b></span>`).join('')}</div>` : '<p class="sp-lead">지금 이어지는 숙제 연속이 없어요</p>')
      + (s.noSnap.length ? `<p class="sec-note">심볼 기록 없음: ${s.noSnap.map((id) => esc(nameOf(d, id))).join(', ')}</p>` : '')
      + '<p class="sec-note">칸 색이 짙을수록 최대 레벨에 가까움, 테두리 칸이 만렙. 칸 아래 작은 수는 성장치가 전날보다 오른 날이 이어진 수 (숙제를 이어서 한 날, 선택권과 구별 못 해 추정). 합 = 레벨 합 / 최대 합</p>';
  },
};
