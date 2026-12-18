// 직업 선두와의 거리 (2차 B6). 같은 월드, 같은 직업 1위를 기준선으로 레벨 차이와 총 경험치 비율
// 1위 값은 주간 계정 수집이 주 1회 (같은 직업은 모든 방이 한 번만) 받은 것 (collect/weekly.ts), 서버 derive/weekly-extra.ts 의 /account extra.jobLead
// 자리: shell.js LAYOUT 의 jobLeadBox 줄 (경쟁 > 직업, 직업 순위 옆). data-tab 은 LAYOUT 줄이 없을 때의 옛 자리
import { $, esc } from '../core.js';
import { account, waitHtml, personChip, num, shortDate } from '../account.js';

function rows(x) {
  const list = x.jobLead.rows.filter((r) => r.top);
  if (!list.length) return '<div class="empty">아직 직업 1위 기록이 없어요. 넥슨 조회가 남는 날 멤버마다 주 한 번 받아요</div>';
  const none = x.jobLead.rows.filter((r) => !r.top);
  return '<ul class="ac-list jl-list">' + list.map((r) => {
    const tags = [r.world ? `<span class="badge">${esc(r.world)}</span>` : '', r.job ? `<span class="badge">${esc(r.job)} 1위 Lv.${num(r.top.lv)}</span>` : '', r.lead ? '<span class="badge acc">1위와 같거나 앞섬</span>' : ''].join('');
    const gap = r.lead ? '<b>선두</b>' : `<b>${r.gap > 0 ? `${num(r.gap)}레벨 차이` : '같은 레벨'}</b>`;
    return `<li><div class="ac-who">${personChip(r.memberId, r.name)}<div class="ac-tags">${tags}</div></div><span class="ac-val num">${gap}<small>총 경험치 ${esc(String(r.pct))}%</small>${r.d ? `<small>${shortDate(r.d)} 1위 기준</small>` : ''}</span></li>`;
  }).join('') + '</ul>' + (none.length ? `<p class="sec-note">아직 기준 없음: ${none.map((r) => esc(r.name)).join(', ')}</p>` : '');
}

export default {
  html: '<section id="jobLeadBox" data-group="경쟁" data-tab="단계 칭호"><div class="sec-head"><h2>직업 1위까지</h2><span class="badge">주 1회</span></div><p class="sec-note">같은 월드, 같은 직업 1위와의 레벨 차이와 총 경험치 비율. 총 경험치는 레벨이 오를수록 크게 늘어 몇 레벨 차이도 비율이 작아요</p><div id="jobLeadWait"></div><div id="jobLead"></div></section>',
  render() {
    const d = account();
    const wait = waitHtml(d);
    $('jobLeadWait').innerHTML = wait || '';
    const el = $('jobLead');
    if (wait || !d.extra?.jobLead) { el.innerHTML = ''; return; }
    el.innerHTML = rows(d.extra);
  },
};
