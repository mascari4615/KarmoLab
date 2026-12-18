// 내일 성장 예보 (3차 C4, 날씨 예보). 방 날씨 한 장과 멤버별 맑음, 구름, 비. 그림은 SVG 도형 (이모지 아님)
// 값은 서버 /spotlight forecast (derive/forecast.ts). 지난 습관을 이어 본 재미용
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, who } from '../spotlight.js';

function sky(kind, s = 40) {
  const sun = `<circle cx="${s * 0.5}" cy="${s * 0.5}" r="${s * 0.2}" fill="var(--acc)"/>` + Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return `<line x1="${s / 2 + Math.cos(a) * s * 0.3}" y1="${s / 2 + Math.sin(a) * s * 0.3}" x2="${s / 2 + Math.cos(a) * s * 0.42}" y2="${s / 2 + Math.sin(a) * s * 0.42}" stroke="var(--acc)" stroke-width="${s * 0.06}" stroke-linecap="round"/>`; }).join('');
  const cloud = (fill) => `<g fill="${fill}"><circle cx="${s * 0.38}" cy="${s * 0.56}" r="${s * 0.17}"/><circle cx="${s * 0.58}" cy="${s * 0.48}" r="${s * 0.21}"/><rect x="${s * 0.2}" y="${s * 0.56}" width="${s * 0.6}" height="${s * 0.17}" rx="${s * 0.085}"/></g>`;
  const body = kind === 'sun' ? sun
    : kind === 'cloud' ? `<g transform="translate(${-s * 0.14} ${-s * 0.14}) scale(.8)">${sun}</g>${cloud('var(--fg-2)')}`
      : `${cloud('var(--fg-3)')}` + [0.32, 0.5, 0.68].map((x) => `<line x1="${s * x}" y1="${s * 0.8}" x2="${s * (x - 0.05)}" y2="${s * 0.94}" stroke="var(--sky)" stroke-width="${s * 0.05}" stroke-linecap="round"/>`).join('');
  return `<svg viewBox="0 0 ${s} ${s}" width="${s}" height="${s}" class="sp-sky" style="width:${s}px;height:${s}px" aria-hidden="true">${body}</svg>`;
}

export default {
  html: '<section data-group="성장" data-tab="내일 예보"><div class="sec-head"><h2>내일 성장 예보</h2><span class="badge" id="fcDay">내일</span></div><div id="forecast"></div></section>',
  render() {
    const el = $('forecast');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const f = d.forecast;
    $('fcDay').textContent = `${md(f.tomorrow)} (${f.day})`;
    if (d.past) { el.innerHTML = '<div class="empty">지난 기간을 보는 중이에요. 예보는 기간 끝이 가장 최근 기록일 때만 내요</div>'; return; }
    if (f.room.prob == null) { el.innerHTML = '<div class="empty">실제 기록 3일부터 내일 예보를 내요</div>'; return; }
    el.innerHTML = `<div class="sp-fc-room sky-${f.room.sky}">${sky(f.room.sky, 64)}<div><b class="sp-fc-big">${esc(f.room.label)}</b><span>방 전체 성장 확률 <b class="num">${f.room.prob}%</b></span></div></div>`
      + `<ul class="sp-list sp-fc">${f.rows.map((r) => (r.prob == null
        ? `<li>${who(d, r.id)}<span class="sp-right">${esc(r.reason)}</span></li>`
        : `<li>${sky(r.sky, 32)}${who(d, r.id)}<span class="sp-right"><b class="num">${esc(r.label)} ${r.prob}%</b>${esc(r.reason)}</span></li>`)).join('')}</ul>`
      + `<p class="sec-note">${esc(f.day)}요일 기록 (최근 8주) 0.6 과 최근 7일 0.4 를 섞은 재미용 예보. 70% 이상 맑음, 40% 이상 구름</p>`;
  },
};
