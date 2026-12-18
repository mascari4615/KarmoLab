// 페이서 (B5). 멤버가 아닌 기준 캐릭터 하나를 회색 선으로 같이 달림 (순위, 칭호, 점수에는 안 들어감)
// 선 = 같은 출발일 대비 총 경험치 누적 증가. 방에 페이서가 없으면 구역째 숨김 (설정 쓰기는 다음 묶음)
import { $, esc } from '../core.js';
import { drawLines } from '../chart.js';
import { contests, waitHtml, colorById, nameOf, who, shortDate } from '../contests.js';

const tick = (v) => (Math.abs(v) >= 10000 ? (v / 10000).toFixed(Math.abs(v) >= 100000 ? 0 : 1) + '조' : Math.round(v) + '억');

export default {
  html: '<section id="pacerBox" class="hide" data-group="성장" data-tab="페이서"><div class="sec-head"><h2>페이서</h2><span class="badge" id="pacerBadge">기준 캐릭터</span></div><div id="pacerWait"></div><div id="pacerBody"><p class="ct-lead" id="pacerLead"></p><div id="pacerEmpty"></div><div class="chart-wrap"><svg id="pacer" class="ct-svg ct-pacer" role="img" aria-label="멤버와 페이서의 누적 증가"></svg></div><ul class="ct-list" id="pacerVs"></ul><p class="sec-note" id="pacerNote"></p></div></section>',
  render() {
    const box = $('pacerBox');
    const d = contests();
    const wait = waitHtml(d);
    // 받는 중에는 이전 상태 유지, 페이서가 없으면 숨김
    if (wait) { $('pacerWait').innerHTML = wait; $('pacerBody').classList.add('hide'); return; }
    const p = d.pacer;
    box.classList.toggle('hide', !p);
    if (!p) return;
    $('pacerWait').innerHTML = '';
    $('pacerBody').classList.remove('hide');
    $('pacerBadge').textContent = `${p.name} (${p.cls || '직업 모름'})`;
    $('pacerLead').innerHTML = `회색 선 <b>${esc(p.name)}</b>${p.paceText ? `, 7일 평균 <span class="num">${esc(p.paceText)}</span>` : ''}`;
    const lines = p.lines.map((l) => ({ name: nameOf(d, l.memberId), color: colorById(l.memberId), points: p.dates.map((dt, i) => ({ d: dt, v: l.values[i] })) }));
    lines.push({ name: p.name, color: 'currentColor', points: p.dates.map((dt, i) => ({ d: dt, v: p.line[i] })) });
    const first = p.dates.length < 2;
    // 하루뿐이면 그래프 대신 빈 상태 한 줄
    $('pacer').classList.toggle('hide', first);
    $('pacerEmpty').innerHTML = first ? '<div class="empty">기록이 하루뿐이라 내일부터 같은 출발선에서 선이 생겨요</div>' : '';
    if (!first) drawLines($('pacer'), { lines, floorZero: true, tick });
    $('pacerVs').innerHTML = first ? '' : p.vs.map((v) => `<li>${who(d, v.memberId)}<span class="ct-right ${v.ahead ? 'ct-up' : 'ct-down'}">${v.gapText === '0' ? '같음' : `${esc(v.gapText)} ${v.ahead ? '앞섬' : '뒤짐'}`}</span></li>`).join('');
    $('pacerNote').textContent = first ? '' : `${shortDate(p.start)} 부터 늘어난 총 경험치. 늦게 들어온 멤버는 들어온 날부터 같이 잼`;
  },
};
