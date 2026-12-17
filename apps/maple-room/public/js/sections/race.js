// 시즌 레이스: 출발일 값을 0 으로 맞춘 총 경험치 누적선. 값은 서버 /derived (race, 억 단위)
// 범례 없이 선 끝 이름 (chart.js). 하루뿐이면 출발선과 안내
import { $ } from '../core.js';
import { drawLines } from '../chart.js';
import { derived, notReady, colorById, shortDate } from '../derived.js';

// 억 단위 값 -> 「1.2조」, 「350억」
const tick = (v) => (Math.abs(v) >= 10000 ? (v / 10000).toFixed(Math.abs(v) >= 100000 ? 0 : 1) + '조' : Math.round(v) + '억');

export default {
  html: '<section data-tab="레이스"><div class="sec-head"><h2>시즌 레이스</h2><span class="badge" id="raceStart"></span></div><div id="raceWait"></div><div class="chart-wrap"><svg id="race" role="img" aria-label="출발일부터 번 총 경험치"></svg></div><p class="sec-note" id="raceNote"></p></section>',
  render() {
    const svg = $('race'), note = $('raceNote'), waitEl = $('raceWait');
    const d = derived();
    const wait = notReady(d);
    if (wait) { svg.innerHTML = ''; svg.style.height = '0'; waitEl.innerHTML = wait; note.textContent = ''; return; }
    waitEl.innerHTML = ''; svg.style.height = '';
    const r = d.race;
    $('raceStart').textContent = `${shortDate(r.start)} 출발`;
    const names = new Map(d.members.map((m) => [m.id, m.name]));
    drawLines(svg, {
      lines: r.lines.map((l) => ({ name: names.get(l.memberId) || '', color: colorById(l.memberId), points: r.dates.map((dt, i) => ({ d: dt, v: l.values[i] })) })),
      floorZero: true,
      tick,
      startNote: 'D+1 에 첫 선이 그려져요',
    });
    const lead = [...r.lines].sort((a, b) => (b.values.at(-1) ?? -1) - (a.values.at(-1) ?? -1))[0];
    note.textContent = lead && lead.values.at(-1) != null && r.dates.length > 1
      ? `선두 ${names.get(lead.memberId)} ${lead.totalText}. 레벨이 아니라 총 경험치라 레벨 차이가 커도 공정하게 비교돼요`
      : '레벨이 아니라 총 경험치로 비교해요';
  },
};
