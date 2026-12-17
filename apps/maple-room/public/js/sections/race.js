// 시즌 레이스: 출발일 값을 0 으로 맞춘 총 경험치 누적선. 값은 서버 /derived (race, 억 단위)
// 범례 없이 선 끝 이름 (chart.js). 하루뿐이면 출발선과 안내
// 보기: 시즌 전체 또는 최근 14일 (그날을 0 으로 다시 맞춤). 1등이 크게 앞서면 나머지 선이 바닥에 붙어서
import { $, esc } from '../core.js';
import { drawLines } from '../chart.js';
import { derived, notReady, colorById, shortDate, eok } from '../derived.js';

const VIEWS = [['all', '시즌 전체'], ['14', '최근 14일']];
let view = 'all';

// 억 단위 값 -> 「1.2조」, 「350억」
const tick = (v) => (Math.abs(v) >= 10000 ? (v / 10000).toFixed(Math.abs(v) >= 100000 ? 0 : 1) + '조' : Math.round(v) + '억');

export default {
  html: '<section data-group="성장" data-tab="레이스"><div class="sec-head"><h2>시즌 레이스</h2><div class="seg" id="raceView" role="group" aria-label="레이스 기간"></div></div><div id="raceWait"></div><div class="chart-wrap"><svg id="race" role="img" aria-label="출발일부터 번 총 경험치"></svg></div><p class="sec-note" id="raceNote"></p></section>',
  render() {
    const svg = $('race'), note = $('raceNote'), waitEl = $('raceWait');
    const d = derived();
    const wait = notReady(d);
    if (wait) { svg.innerHTML = ''; svg.style.height = '0'; waitEl.innerHTML = wait; note.textContent = ''; return; }
    waitEl.innerHTML = ''; svg.style.height = '';
    const r = d.race;
    const seg = $('raceView');
    seg.innerHTML = VIEWS.map(([k, l]) => `<button type="button" data-k="${k}" class="${k === view ? 'on' : ''}">${esc(l)}</button>`).join('');
    for (const b of seg.children) b.onclick = () => { view = b.dataset.k; this.render(); };
    seg.classList.toggle('hide', r.dates.length < 3);
    // 최근 14일: 그 첫날 값을 빼서 0 에서 다시 출발
    const from = view === '14' ? Math.max(0, r.dates.length - 15) : 0;
    const dates = r.dates.slice(from);
    const rebased = r.lines.map((l) => {
      const vals = l.values.slice(from);
      const b = from ? vals.find((v) => v != null) ?? 0 : 0;
      return { ...l, vals: vals.map((v) => (v == null ? null : v - b)) };
    });
    const names = new Map(d.members.map((m) => [m.id, m.name]));
    drawLines(svg, {
      lines: rebased.map((l) => ({ name: names.get(l.memberId) || '', color: colorById(l.memberId), points: dates.map((dt, i) => ({ d: dt, v: l.vals[i] })) })),
      floorZero: true,
      tick,
      startNote: 'D+1 에 첫 선이 그려져요',
    });
    const lead = [...rebased].sort((a, b) => (b.vals.at(-1) ?? -1) - (a.vals.at(-1) ?? -1))[0];
    note.textContent = lead && lead.vals.at(-1) != null && dates.length > 1
      ? `${shortDate(dates[0])} 부터 선두 ${names.get(lead.memberId)} +${eok(lead.vals.at(-1))}. 레벨이 아니라 총 경험치라 레벨 차이가 커도 공정해요`
      : `${shortDate(r.start)} 출발. 레벨이 아니라 총 경험치로 비교해요`;
  },
};
