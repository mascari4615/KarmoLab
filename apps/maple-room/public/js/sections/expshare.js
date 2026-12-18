// 방 경험치 점유율 (3차 C6) + 그날 1등 띠 (C32). 위 도넛 = 기간 전체 몫, 아래 = 날마다 100% 쌓은 막대와 그날 1등 색 띠
// 값은 서버 /spotlight share (derive/exp-share.ts). 날이 90일을 넘으면 최근 90일만
// 구경만 멤버 (watch) 는 도넛과 방 합계에 회색 조각으로만 (방 누적 계기판과 같은 합), 날 막대와 1등 띠에는 없음
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, widthOf } from '../spotlight.js';

const sliceColor = (x) => (x.watch ? 'var(--fg-3)' : colorById(x.id));
const sliceName = (d, x) => nameOf(d, x.id) + (x.watch ? ' (구경 중)' : '');

function donut(d, s, size) {
  const r = size / 2 - 14, c = 2 * Math.PI * r;
  let off = 0;
  const arcs = s.donut.filter((x) => x.pct > 0).map((x) => {
    const len = (x.pct / 100) * c;
    const a = `<circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${sliceColor(x)}" stroke-width="22" stroke-dasharray="${Math.max(0, len - 1.5).toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"><title>${esc(sliceName(d, x))} ${x.pct}%</title></circle>`;
    off += len;
    return a;
  }).join('');
  return `<svg class="sp-svg sp-donut" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="width:${size}px;height:${size}px" role="img" aria-label="경험치 점유율">${arcs}`
    + `<text x="${size / 2}" y="${size / 2 - 4}" text-anchor="middle" class="sp-strong sp-big">${esc(s.totalText)}</text><text x="${size / 2}" y="${size / 2 + 14}" text-anchor="middle">방 전체</text></svg>`;
}

export default {
  html: '<section data-group="성장" data-tab="경험치 점유율"><div class="sec-head"><h2>방 경험치 점유율</h2><span class="badge" id="shRange">기간</span></div><div id="expshare"></div></section>',
  render() {
    const el = $('expshare');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const s = d.share;
    $('shRange').textContent = `${md(s.from)} ~ ${md(s.to)}`;
    if (!s.ready) { el.innerHTML = '<div class="empty">기록 둘째 날부터 누가 방 경험치를 얼마나 벌었는지 나눠 보여요</div>'; return; }
    const W = widthOf(el);
    const n = s.days.length;
    const bw = (W - 2) / n;
    const BH = 96, SH = 12, gap = 6;
    const cols = s.days.map((day, i) => {
      let y = BH;
      const x = (1 + i * bw).toFixed(2);
      const w = Math.max(0.6, bw - (bw > 4 ? 1 : 0)).toFixed(2);
      const parts = day.parts.map((p) => { const h = (p.pct / 100) * BH; y -= h; return `<rect x="${x}" y="${y.toFixed(2)}" width="${w}" height="${h.toFixed(2)}" fill="${colorById(p.id)}"/>`; }).join('');
      const lead = day.leader ? `<rect x="${x}" y="${BH + gap}" width="${w}" height="${SH}" fill="${colorById(day.leader)}"/>` : day.tie ? `<rect x="${x}" y="${BH + gap}" width="${w}" height="${SH}" fill="var(--fg-3)"/>` : '';
      return `<g><title>${md(day.d)} ${esc(day.totalText)}${day.leader ? ', 1등 ' + esc(nameOf(d, day.leader)) : day.tie ? ', 동점' : ''}</title>${parts || `<rect x="${x}" y="0" width="${w}" height="${BH}" fill="var(--surface-2)"/>`}${lead}</g>`;
    }).join('');
    const H = BH + gap + SH + 16;
    const size = Math.min(200, W - 20);
    el.innerHTML = `<div class="sp-share">${donut(d, s, size)}<ul class="sp-list sp-share-list">${s.donut.map((x) => `<li><span class="sp-who"><i style="background:${sliceColor(x)}"></i>${esc(sliceName(d, x))}</span><span class="sp-right"><b class="num">${Math.round(x.pct * 10) / 10}%</b>${esc(x.text)}</span></li>`).join('')}</ul></div>`
      + `<h3 class="sp-sub">날마다 나눈 몫과 그날 1등</h3>`
      + `<svg class="sp-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="날마다 경험치 몫">${cols}`
      + `<text x="1" y="${H - 2}">${md(s.days[0].d)}</text><text x="${W - 1}" y="${H - 2}" text-anchor="end">${md(s.days[n - 1].d)}</text></svg>`
      + (s.crowns.length ? `<div class="sp-crowns">${s.crowns.map((c) => `<span class="chip static"><i style="background:${colorById(c.id)}"></i>${esc(nameOf(d, c.id))} <b class="num">${num(c.n)}일</b></span>`).join('')}</div>` : '')
      + `<p class="sec-note">아래 띠 한 칸이 하루, 색은 그날 가장 많이 오른 사람 (회색은 동점, 빈칸은 둘 이상 잰 날이 아님). 아래 칩은 단독 1등 날 수라 동점도 세는 분야별 1등의 하루 1등과 다를 수 있음${s.cut ? '. 날이 많아 최근 90일만' : ''}. 실제로 잰 날만 셈</p>`;
  },
};
