// 연속 위기 (4차 D4). 연속 성장 3일 이상 이어 온 멤버 중 오늘 아직 안 오른 사람, 오늘도 이은 사람
// 값은 서버 /spotlight risk (derive/streak-risk.ts). 찌르기는 주간 > 함께의 찌르기 구역으로 (maple-open pokeBox)
import { $ } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, who } from '../spotlight.js';

export default {
  html: '<section data-group="소식" data-tab="연속 위기"><div class="sec-head"><h2>연속 위기</h2><span class="badge" id="rkDay">오늘</span></div><div id="riskBox"></div></section>',
  render() {
    const el = $('riskBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const r = d.risk;
    $('rkDay').textContent = d.past ? `${md(r.d)} 기준` : r.live ? '오늘 진행 중' : `${md(r.d)} 끝`;
    if (!r.ready) { el.innerHTML = '<div class="empty">기록 둘째 날부터 연속 기록을 지켜봐요</div>'; return; }
    const line = (x, tail) => `<li>${who(d, x.id)}<span class="sp-right"><b class="num">${num(x.streak)}일</b>${tail}</span></li>`;
    const risk = r.atRisk.length ? `<h3 class="d4-h">아직 안 오름</h3><ul class="sp-list">${r.atRisk.map((x) => line(x, d.past ? '그날 안 오름' : '오늘 안 오르면 끊김')).join('')}</ul>` : '';
    const broken = r.broken.length ? `<h3 class="d4-h">끊김</h3><ul class="sp-list">${r.broken.map((x) => line(x, '이어 오던 연속')).join('')}</ul>` : '';
    const safe = r.safe.length ? `<h3 class="d4-h">${d.past ? '그날도' : '오늘도'} 이음</h3><ul class="sp-list">${r.safe.map((x) => line(x, '지금 연속')).join('')}</ul>` : '';
    const none = !risk && !broken && !safe ? `<div class="empty">${r.min}일 이상 이어 가는 연속이 아직 없어요</div>` : '';
    const poke = r.atRisk.length && !d.past ? '<button type="button" class="d4-btn" id="rkPoke">찌르러 가기</button>' : '';
    el.innerHTML = risk + poke + broken + safe + none + `<p class="sec-note">연속 = 하루 증가가 0 보다 큰 날이 이어진 수 (기록 구멍에서 끊김). ${r.min}일 이상만</p>`;
    const btn = $('rkPoke');
    if (btn) btn.onclick = () => dispatchEvent(new CustomEvent('maple-open', { detail: 'pokeBox' }));
  },
};
