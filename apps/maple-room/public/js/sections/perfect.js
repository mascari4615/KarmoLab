// 완벽한 주 (3차 C17, Apple Perfect Week). 주 (목~수) 7일 모두 성장한 주 수, 주마다 점 일곱 (최근 8주, 폰은 4주)
// 값은 서버 /spotlight perfect (derive/perfect-week.ts)
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf } from '../spotlight.js';
import { t } from '../games.js';

const LABEL = () => ({ up: t('grow'), rest: t('rest'), gap: '기록 없음', out: '' });

export default {
  html: '<section data-group="기록" data-tab="완벽한 주"><div class="sec-head"><h2>완벽한 주</h2><span class="badge" id="pwWeeks">주</span></div><div id="perfectBox"></div></section>',
  render() {
    const el = $('perfectBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const p = d.perfect;
    $('pwWeeks').textContent = `기간 안 온전한 주 ${num(p.fullWeeks)}개`;
    if (!p.ready) { el.innerHTML = '<div class="empty">기록 둘째 날부터 하루씩 점이 찍혀요. 목요일부터 수요일까지 7일 모두 오르면 완벽한 주</div>'; return; }
    const week = (w) => `<span class="sx-pw-w${w.perfect ? ' perfect' : ''}${w.alive ? ' alive' : ''}" title="${md(w.start)} 주${w.perfect ? ', 완벽' : w.alive ? ', 진행 중' : ''}">${w.dots.map((x) => `<i class="sx-pw-${x}" title="${LABEL()[x]}"></i>`).join('')}</span>`;
    const row = (m) => `<li><span class="sp-who"><i style="background:${colorById(m.id)}"></i>${esc(nameOf(d, m.id))}</span><span class="sx-pw-ws">${m.weeks.map(week).join('')}</span><span class="sx-pw-n"><b class="num">${num(m.perfect)}</b>${m.best > 1 ? `<small>연속 ${m.best}</small>` : ''}</span></li>`;
    el.innerHTML = `<ul class="sp-list sx-pw">${p.members.map(row).join('')}</ul>`
      + `<p class="sec-note">점 하나가 하루 (초록 ${t('grow')}, 회색 ${t('rest')}, 빈 테두리 기록 없음). 테두리 친 묶음이 완벽한 주, 점선은 아직 진행 중이고 가능한 주. 기록 구멍이 있으면 완벽으로 안 셈</p>`;
  },
};
