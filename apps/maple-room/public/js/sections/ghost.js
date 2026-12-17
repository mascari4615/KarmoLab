// 고스트 레이스 (18): 나 vs 7일 전의 나. 최근 7일 누적 증가와 그 앞 7일 누적을 같은 날 번호로 겹침
// 탭은 "기록" (climb) 에 묶임. 고스트 선은 글자색 (currentColor), 내 선은 멤버 색
import { $, esc } from '../core.js';
import { drawLines } from '../chart.js';
import { records, waitHtml, colorById, nameOf, pickRow, keepPick, shortDate } from '../records.js';

let pick = '';
const tick = (v) => (Math.abs(v) >= 10000 ? (v / 10000).toFixed(Math.abs(v) >= 100000 ? 0 : 1) + '조' : Math.round(v) + '억');

export default {
  html: '<section id="ghostBox" data-notab><div class="sec-head"><h2>고스트</h2><span class="badge">나 vs 7일 전의 나</span></div><div id="ghostWait"></div><div id="ghostBody"><div class="rc-chips" id="ghostPick"></div><p class="rc-streak" id="ghostLead"></p><div id="ghostEmpty"></div><div class="chart-wrap"><svg id="ghost" class="rc-svg" role="img" aria-label="최근 7일 누적 증가와 그 앞 7일 누적"></svg></div><p class="sec-note" id="ghostNote"></p></div></section>',
  render() {
    const d = records();
    const wait = waitHtml(d);
    $('ghostWait').innerHTML = wait || '';
    $('ghostBody').classList.toggle('hide', Boolean(wait));
    if (wait) return;
    // 기본은 고스트가 있는 사람 중 앞 사람
    pick = keepPick(d.members, pick, d.members.find((m) => d.ghost[m.id])?.id);
    $('ghostPick').innerHTML = pickRow(d.members, pick);
    $('ghostPick').onclick = (e) => { const b = e.target.closest('button[data-id]'); if (b) { pick = b.dataset.id; this.render(); } };
    const g = d.ghost[pick], svg = $('ghost');
    if (!g) {
      $('ghostEmpty').innerHTML = '<div class="empty">기록이 8일 넘게 쌓이면 7일 전의 내가 같이 달려요</div>';
      svg.innerHTML = ''; svg.classList.add('hide');
      $('ghostLead').textContent = ''; $('ghostNote').textContent = '';
      return;
    }
    $('ghostEmpty').innerHTML = '';
    svg.classList.remove('hide');
    const name = nameOf(d, pick);
    drawLines(svg, {
      lines: [
        { name: '7일 전', color: 'currentColor', points: g.dates.map((dt, i) => ({ d: dt, v: g.ghost[i] })) },
        { name, color: colorById(pick), points: g.dates.map((dt, i) => ({ d: dt, v: g.now[i] })) },
      ],
      floorZero: true,
      tick,
    });
    const verb = g.ahead > 0 ? `<b class="rc-up">${esc(g.leadText)} 앞섬</b>` : g.ahead < 0 ? `<b class="rc-down">${esc(g.leadText)} 뒤짐</b>` : '<b>동점</b>';
    $('ghostLead').innerHTML = `${g.day}일째, 7일 전의 나보다 ${verb}`;
    $('ghostNote').textContent = `이번 7일 ${g.nowText} (${shortDate(g.dates[0])} ~), 고스트 ${g.ghostText} (${shortDate(g.ghostDates[0])} ~ ${shortDate(g.ghostDates[6])})`;
  },
};
