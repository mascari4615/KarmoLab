// 방 오늘의 미션 (4차 D3, D27). 날짜마다 바뀌는 방 미션 셋 (주말은 넷), 진행 막대, 미션 모두 끝난 날 연속과 최근 14일 점
// 값은 서버 /spotlight missions (derive/daily-missions.ts). 모양은 css/sections/spotlight3.css (d4- 접두)
import { $ } from '../core.js';
import { md, exp, num } from '../format.js';
import { spotlight, waitHtml, who } from '../spotlight.js';

const TITLE = { total: '방 하루 합', weekend: '주말 특별: 방 하루 합 1.5배', growers: '여럿이 성장', all: '모두 성장', levelup: '누군가 레벨업', double: '누군가 평소 두 배' };
const isExp = (k) => k === 'total' || k === 'weekend';
const share = (m) => { const g = Number(m.goal), v = Number(m.value); return g > 0 ? Math.max(0, Math.min(100, (v / g) * 100)) : 0; };

export default {
  html: '<section data-group="소식" data-tab="오늘의 미션"><div class="sec-head"><h2>오늘의 미션</h2><span class="badge" id="msStreak">연속</span></div><div id="missionsBox"></div></section>',
  render() {
    const el = $('missionsBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const r = d.missions;
    $('msStreak').textContent = r.streak ? `연속 ${num(r.streak)}일` : '연속 없음';
    if (!r.ready) { el.innerHTML = '<div class="empty">기록 둘째 날부터 날마다 방 미션 셋이 열려요</div>'; return; }
    const value = (m) => (isExp(m.key) ? `${exp(m.value)} / ${exp(m.goal)}` : m.key === 'levelup' || m.key === 'double' ? (m.done ? '' : '아직') : `${num(m.value)} / ${num(m.goal)}명`);
    const item = (m) => `<li class="d4-ms${m.done ? ' done' : ''}"><div class="d4-ms-head"><b>${TITLE[m.key]}</b><span class="num">${m.done ? '끝' : ''} ${value(m)}</span></div>`
      + `<span class="d4-bar" aria-hidden="true"><i style="width:${m.done ? 100 : share(m).toFixed(1)}%"></i></span>`
      + (m.ids?.length ? `<div class="d4-ms-who">${m.ids.map((id) => who(d, id)).join('')}</div>` : '') + '</li>';
    const dots = r.recent.map((x) => `<i class="d4-dot${x.done === x.total ? ' full' : x.done ? ' part' : ''}" title="${md(x.d)} ${x.done}/${x.total}"></i>`).join('');
    const head = r.todayDone ? `<p class="d4-ms-clear">${d.past ? '그날' : '오늘'} 미션 모두 끝</p>` : '';
    el.innerHTML = head + `<ul class="d4-mss">${r.missions.map(item).join('')}</ul>`
      + (dots ? `<div class="d4-dots" aria-label="최근 14일 미션">${dots}<small>최근 14일</small></div>` : '')
      + `<p class="sec-note">${md(r.d)} 미션. 방 하루 합 문턱은 앞 14일 중앙값, 두 배는 자기 앞 28일 평균의 두 배. 미션이 모두 (주말은 넷) 끝난 날이 이어지면 연속</p>`;
  },
};
