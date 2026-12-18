// 그날의 방 (4차 D12, n년 전 오늘). 1주 전, 4주 전 오늘의 순위와 레벨, 그 뒤로 오른 레벨. 두 칸을 묶음 버튼으로
// 값은 서버 /spotlight thatday (derive/that-day.ts)
import { $ } from '../core.js';
import { md, lv, num } from '../format.js';
import { spotlight, waitHtml, who } from '../spotlight.js';

let back = 7;

export default {
  html: '<section data-group="성장" data-tab="그날의 방"><div class="sec-head"><h2>그날의 방</h2><span class="badge" id="tdDay">날</span></div><div id="thatDayBox"></div></section>',
  render() {
    const el = $('thatDayBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const t = d.thatday;
    if (!t.ready) { $('tdDay').textContent = ''; el.innerHTML = '<div class="empty">기록 8일째부터 1주 전 오늘의 방을 꺼내 봐요</div>'; return; }
    const ready = t.views.filter((v) => v.ready);
    if (!ready.some((v) => v.back === back)) back = ready[0].back;
    const v = t.views.find((x) => x.back === back);
    $('tdDay').textContent = md(v.d);
    const seg = `<div class="seg d4-seg">${t.views.map((x) => `<button type="button" data-b="${x.back}" class="${x.back === back ? 'on' : ''}"${x.ready ? '' : ' disabled'}>${x.back === 7 ? '1주 전' : '4주 전'}</button>`).join('')}</div>`;
    const move = (r) => (r.rank == null || r.rankNow == null ? '' : r.rankNow < r.rank ? `<span class="d4-up">${r.rank}등에서 ${r.rankNow}등</span>` : r.rankNow > r.rank ? `<span class="d4-down">${r.rank}등에서 ${r.rankNow}등</span>` : `${r.rank}등 그대로`);
    const row = (r) => `<li>${r.rank != null ? `<span class="d4-wr-rank num">${r.rank}</span>` : ''}${who(d, r.id)}<span class="sp-right"><b class="num">${lv(r.lv, r.rate)}${r.filled ? ' 약' : ''}</b>그 뒤 ${r.levels >= 1 ? `+${num(Math.floor(r.levels))}레벨` : `+${num(r.levels * 100)}%`}${move(r) ? ', ' + move(r) : ''}</span></li>`;
    el.innerHTML = seg + `<ul class="sp-list">${v.rows.map(row).join('')}</ul>`
      + `<p class="sec-note">${md(v.d)} 그날의 순위 (총 경험치 순) 와 레벨, 오늘까지 오른 양. 구경만 멤버는 순위 없이</p>`;
    el.querySelectorAll('[data-b]').forEach((b) => { b.onclick = () => { back = +b.dataset.b; this.render(); }; });
  },
};
