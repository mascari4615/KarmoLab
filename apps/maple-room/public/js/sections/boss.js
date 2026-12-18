// 주간 보스: 방 전체 이번 주 경험치 합이 보스에게 준 피해. 체력 = 지난주 방 합 x 1.1 (첫 주는 멤버마다 두 레벨치)
// 목요일 0시 (메이플 주간 초기화) 에 새 보스. 막타 = 체력을 0 으로 만든 날 가장 많이 올린 사람. 값은 서버 /derived (weeklyBoss)
import { $, esc } from '../core.js';
import { derived, notReady, who, colorById, shortDate } from '../derived.js';
import { bigRatio } from '../play.js';

export default {
  html: '<section id="bossBox" data-group="주간" data-tab="보스"><div class="sec-head"><h2>주간 보스</h2><span class="badge" id="bossWeek"></span></div><div id="boss"></div></section>',
  render() {
    const el = $('boss');
    const d = derived();
    const wait = notReady(d);
    if (wait) { el.innerHTML = wait; $('bossWeek').textContent = ''; return; }
    const b = d.weeklyBoss;
    $('bossWeek').textContent = `${shortDate(b.weekStart)} 목요일부터`;
    if (!d.members.length) { el.innerHTML = '<div class="empty">멤버가 생기면 이번 주 보스가 나와요</div>'; return; }
    const left = Math.round(b.remainingRatio * 1000) / 10;
    const head = b.defeated
      ? `<p class="pl-big"><b>${esc(b.name)}</b> 격파! <span class="badge acc">막타</span> ${who(b.lastHit.memberId, b.lastHit.name)} <small class="muted">${esc(shortDate(b.lastHit.d))}</small></p>`
      : `<p class="pl-big"><b>${esc(b.name)}</b> 체력 <span class="num">${left}%</span> 남음</p>`;
    const bar = `<div class="pl-hp${b.defeated ? ' down' : ''}" role="img" aria-label="남은 체력 ${left}%"><i style="width:${Math.max(0, Math.min(100, left))}%"></i></div>`
      + `<p class="pl-line num">${b.defeated ? '' : `남은 체력 ${esc(b.remainingText)} / `}전체 ${esc(b.hpText)}, 우리가 준 피해 ${esc(b.dealtText)}</p>`;
    const rows = b.contributions.filter((c) => c.dealt !== '0');
    const contrib = rows.length
      ? `<div class="pl-sub">기여도 <small class="muted">막대 = 1등 대비, 오른쪽 = 준 피해와 체력 대비 %</small></div><ul class="pl-bars">${rows.map((c) => {
        const width = Math.min(100, bigRatio(c.dealt, rows[0].dealt) * 100);
        const share = bigRatio(c.dealt, b.hp) * 100;
        return `<li><span class="pl-name">${who(c.memberId, c.name)}</span><span class="pl-track"><i style="width:${width.toFixed(1)}%;background:${colorById(c.memberId)}"></i></span><span class="num pl-val">${esc(c.dealtText)}<small class="muted"> ${share >= 0.1 ? share.toFixed(1) : '0.0'}%</small></span></li>`;
      }).join('')}</ul>`
      : '<div class="empty">이번 주는 아직 아무도 안 때렸어요. 누가 오르면 바로 피해가 들어가요</div>';
    const rule = b.firstWeek ? '첫 주 체력 = 멤버마다 지금 레벨 두 번 올릴 만큼' : '체력 = 지난주 방 경험치 합 x 1.1';
    el.innerHTML = head + bar + contrib + `<p class="sec-note">${rule}. 목요일 0시에 새 보스</p>`;
  },
};
