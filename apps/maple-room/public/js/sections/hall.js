// 방 장비 전당 (WP8c 53, 54). 부위별 최고 별과 주인, 별 합, 레전드리 잠재, 큐브 흔적 (최근 30일 잠재와 에디 사건 수)
// 장비 기록 (WP6) 을 읽기만, 넥슨 호출 0. 서버 derive/hall.ts
import { $, esc } from '../core.js';
import { account, waitHtml, personChip, colorById } from '../account.js';

const dot = (id) => `<i class="ac-dot" style="background:${colorById(id)}"></i>`;

export default {
  html: '<section id="hallBox" data-group="장비" data-tab="전당"><div class="sec-head"><h2>장비 전당</h2><span class="badge">방 기록</span></div><div id="hallWait"></div><div id="hall"></div></section>',
  render() {
    const d = account();
    const wait = waitHtml(d);
    $('hallWait').innerHTML = wait || '';
    const el = $('hall');
    if (wait) { el.innerHTML = ''; return; }
    const h = d.hall;
    if (!h.members) {
      el.innerHTML = '<div class="empty">장비 기록이 아직 없어요. 하루 한 번 받으면 전당이 열려요</div>';
      return;
    }
    const names = new Map(h.rows.map((r) => [r.memberId, r.name]));
    const king = (label, k, unit) => (k ? `<li><span class="ac-k">${label}</span><span class="ac-who">${k.members.map((id) => personChip(id, names.get(id) ?? '')).join('')}</span><b class="ac-val num">${k.value}${unit}</b></li>` : '');
    let html = '<ul class="ac-list ac-kings">' + king('별 합', h.kings.starSum, '성') + king('레전드리 잠재', h.kings.legendary, '부위') + king('큐브 흔적', h.kings.cube, '번') + '</ul>';
    if (h.topSlots.length) {
      html += '<h3 class="ac-sub">부위별 최고 별</h3><ul class="ac-list">';
      html += h.topSlots
        .map((s) => `<li><span class="ac-k">${esc(s.slot)}</span><span class="ac-owners">${s.owners.map((o) => `<span title="${esc(o.item)}">${dot(o.memberId)}${esc(o.name)}</span>`).join('')}</span><b class="ac-val num">${s.star}성</b></li>`)
        .join('');
      html += '</ul>';
    }
    html += '<div class="scroll"><table class="ac-table"><thead><tr><th>멤버</th><th>별 합</th><th>22성</th><th>레전드리</th><th>큐브</th></tr></thead><tbody>';
    html += h.rows.map((r) => `<tr><td>${dot(r.memberId)}${esc(r.name)}</td><td>${r.starSum}</td><td>${r.star22}</td><td>${r.legendary}</td><td>${r.cube}</td></tr>`).join('');
    html += '</tbody></table></div><p class="sec-note">큐브 = 최근 30일 장비 소식의 잠재, 에디 등급 상승과 재설정 수 (추정, 작은 변화는 안 셈)</p>';
    el.innerHTML = html;
  },
};
