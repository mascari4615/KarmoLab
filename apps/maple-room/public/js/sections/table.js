// 성장 비교 표. 기간 동안 번 총 경험치 순 (레벨% 가 아니라 경험치라 레벨 차이가 커도 공정)
// 기간 경험치 = 시즌 레이스 누적값 (서버 /derived race, 억 단위) 의 기간 끝 - 기간 시작
// 첫 칸 (이름) 은 가로로 밀어도 붙어 있음
import { $, esc, fmt, fix, series, shownMembers, visible, colorOf, state } from '../core.js';
import { derived, notReady, eok } from '../derived.js';

export default {
  html: '<section id="cmpBox" data-group="분석" data-tab="비교"><div class="sec-head"><h2>성장 비교</h2><span class="badge num" id="cmpDays"></span></div><div id="cmpWait"></div><div class="scroll"><table id="cmp"></table></div><p class="sec-note" id="cmpNote">기간 경험치 순. 기간은 성장 탭의 7일, 14일, 30일, 60일</p></section>',
  render({ empty, emptyText }) {
    $('cmpBox').classList.toggle('hide', !visible().length);
    $('cmpDays').textContent = `최근 ${state.days}일`;
    const d = derived();
    const wait = notReady(d);
    $('cmpWait').innerHTML = wait || (empty ? `<div class="empty">${esc(emptyText)}</div>` : '');
    if (wait || empty) { $('cmp').innerHTML = ''; return; }
    const r = d.race;
    const end = r.dates.length - 1;
    const from = Math.max(0, end - state.days);
    const rows = shownMembers().map((m) => {
      const line = r.lines.find((l) => l.memberId === m.id);
      const vals = line ? line.values.slice(from) : [];
      const first = vals.findIndex((v) => v != null);
      const last = vals.length - 1 - [...vals].reverse().findIndex((v) => v != null);
      // 기간 안 점이 둘 이상일 때만 (한 점이면 0 이 아니라 모름)
      const gain = first >= 0 && last > first ? vals[last] - vals[first] : null;
      const s = series(m), l = s[s.length - 1];
      const powers = s.map((p) => p.power).filter((v) => v != null);
      const e = d.exp[m.id];
      return { m, gain, avg: gain == null ? null : gain / (last - first), total: e?.formatExp ?? '-', lv: l.lv, rate: l.rate, power: powers.at(-1) ?? null, pg: powers.length > 1 ? powers.at(-1) - powers[0] : null, union: l.union };
    }).sort((a, b) => (b.gain ?? -Infinity) - (a.gain ?? -Infinity));
    const top = rows[0]?.gain;
    const wait1 = '<span class="sub">내일부터</span>';
    $('cmp').innerHTML = '<thead><tr><th>캐릭터</th><th>기간 경험치</th><th>하루 평균</th><th>총 경험치</th><th>Lv</th><th>전투력</th><th>전투력 증가</th><th>유니온</th></tr></thead><tbody>'
      + rows.map((x) => `<tr><td><span class="nm"><i style="background:${colorOf(x.m)}"></i>${esc(x.m.name)}</span></td>`
        + `<td class="key">${x.gain == null ? wait1 : '+' + esc(eok(x.gain))}${x.gain != null && top > 0 ? `<span class="cmp-bar" style="--w:${Math.round((x.gain / top) * 100)}%;--c:${colorOf(x.m)}"></span>` : ''}</td>`
        + `<td>${x.avg == null ? wait1 : '+' + esc(eok(x.avg))}</td><td>${esc(x.total)}</td>`
        + `<td>${esc(x.lv)} <span class="sub">${esc(fix(x.rate, 1))}%</span></td><td>${esc(fmt(x.power))}</td>`
        + `<td>${x.pg == null ? '<span class="sub">-</span>' : esc((x.pg < 0 ? '' : '+') + fmt(x.pg))}</td><td>${esc(x.union ?? '-')}</td></tr>`).join('')
      + '</tbody>';
  },
};
