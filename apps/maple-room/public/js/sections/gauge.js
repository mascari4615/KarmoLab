// 레벨 게이지판 (3차 C7, 활동 링). 멤버마다 지금 레벨 % 원 게이지, 오늘 채운 몫은 밝은 호, 가운데 Lv 와 %
// 값은 서버 /spotlight gauge (derive/level-gauge.ts). 레벨업에 가까운 순
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf } from '../spotlight.js';

const S = 92, R = 36, C = 2 * Math.PI * R;
const arc = (from, to, stroke, op, w) => (to <= from ? '' : `<circle r="${R}" cx="${S / 2}" cy="${S / 2}" fill="none" stroke="${stroke}" stroke-opacity="${op}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${((to - from) / 100 * C).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-(from / 100) * C).toFixed(2)}" transform="rotate(-90 ${S / 2} ${S / 2})"/>`);
const pct = (v) => (Math.round(v * 10) / 10).toFixed(1);

export default {
  html: '<section data-group="성장" data-tab="레벨 게이지"><div class="sec-head"><h2>레벨 게이지</h2><span class="badge" id="lgDay">오늘</span></div><div id="gauge"></div></section>',
  render() {
    const el = $('gauge');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const g = d.gauge;
    $('lgDay').textContent = d.past ? `${md(g.today)} 기준` : md(g.today);
    const day = d.past ? '그날' : '오늘';
    if (!g.rows.length) { el.innerHTML = '<div class="empty">첫 기록이 들어오면 채워져요</div>'; return; }
    const ring = (r) => {
      const c = colorById(r.id);
      const today = r.today && r.rate > r.from;
      return `<li class="sp-g"><svg viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" class="sp-svg" style="width:${S}px;height:${S}px" role="img" aria-label="${esc(nameOf(d, r.id))} Lv.${r.lv} ${pct(r.rate)}%">`
        + `<circle r="${R}" cx="${S / 2}" cy="${S / 2}" fill="none" stroke="var(--surface-2)" stroke-width="10"/>`
        + arc(0, r.from, c, 0.55, 10) + arc(r.from, r.rate, c, 1, 10)
        + `<text x="${S / 2}" y="${S / 2 - 2}" text-anchor="middle" class="sp-strong">Lv.${r.lv}</text><text x="${S / 2}" y="${S / 2 + 13}" text-anchor="middle">${pct(r.rate)}%</text></svg>`
        + `<b class="sp-g-name">${esc(nameOf(d, r.id))}</b>`
        + `<small>${r.up ? `${day} 레벨업${r.up > 1 ? ' ' + r.up + '번' : ''}` : today ? `${day} +${pct(r.rate - r.from)}%` : r.today ? `${day} 그대로` : r.first ? `${day} 첫 기록` : `${day} 기록 없음`}</small>`
        + `<small>${r.days == null ? '다음 레벨 예측 없음' : `다음 레벨 약 ${r.days}일`}</small></li>`;
    };
    el.innerHTML = `<ul class="sp-gs">${g.rows.map(ring).join('')}</ul>`
      + '<p class="sec-note">진한 호가 오늘 채운 몫 (레벨업한 날은 0 부터). 다음 레벨은 최근 7일 평균이 이어진다고 보고 셈. 첫날은 어제 기록이 없어 오늘 몫이 비어요</p>';
  },
};
