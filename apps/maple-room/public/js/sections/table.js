// 성장 비교 표. 기간 성장 순. 첫 칸 (이름) 은 가로로 밀어도 붙어 있음
import { $, esc, fmt, fix, prog, series, dailyExact, shownMembers, visible, colorOf, state } from '../core.js';
import { dayNo } from '../dates.js';

export default {
  html: '<section id="cmpBox" data-tab="비교"><div class="sec-head"><h2>성장 비교</h2><span class="badge num" id="cmpDays"></span></div><div class="scroll"><table id="cmp"></table></div><p class="sec-note">레벨 증가는 레벨 + 경험치%/100 의 차이 (1 = 한 레벨).</p></section>',
  render({ empty, emptyText }) {
    $('cmpBox').classList.toggle('hide', !visible().length);
    $('cmpDays').textContent = `최근 ${state.days}일`;
    if (empty) { $('cmp').innerHTML = `<tr><td class="sub">${esc(emptyText)}</td></tr>`; return; }
    const rows = shownMembers().map((m) => {
      const s = series(m), f = s[0], l = s[s.length - 1], dl = dailyExact(s).filter((x) => x != null);
      // 기록 한 점뿐이면 기간 값 없음 (0 이 아니라 모름)
      const gain = s.length > 1 ? prog(l) - prog(f) : null;
      // 하루 평균 = 기간 성장 / 첫 기록과 끝 기록 사이 일수 (빈 날 포함)
      const span = s.length > 1 ? dayNo(l.d) - dayNo(f.d) : 0;
      const powers = s.map((p) => p.power).filter((v) => v != null);
      const lastPower = [...s].reverse().find((p) => p.power != null)?.power ?? null;
      return { m, lv: l.lv, rate: l.rate, gain, avg: span > 0 ? gain / span : null, best: dl.length ? Math.max(0, ...dl) : null, power: lastPower, pg: powers.length > 1 ? powers[powers.length - 1] - powers[0] : null, union: l.union };
    }).sort((a, b) => (b.gain ?? -Infinity) - (a.gain ?? -Infinity));
    const plus = (v, digits) => (v == null ? '<span class="sub">내일부터</span>' : '+' + esc(fix(v, digits)));
    $('cmp').innerHTML = '<thead><tr><th>캐릭터</th><th>기간 레벨 증가</th><th>하루 평균</th><th>최고 하루</th><th>Lv</th><th>전투력</th><th>전투력 증가</th><th>유니온</th></tr></thead><tbody>' +
      rows.map((r) => `<tr><td><span class="nm"><i style="background:${colorOf(r.m)}"></i>${esc(r.m.name)}</span></td><td class="key">${plus(r.gain, 2)}</td><td>${plus(r.avg, 2)}</td><td>${plus(r.best, 2)}</td><td>${esc(r.lv)} <span class="sub">${esc(fix(r.rate, 1))}%</span></td><td>${esc(fmt(r.power))}</td><td>${r.pg == null ? '-' : esc((r.pg < 0 ? '' : '+') + fmt(r.pg))}</td><td>${esc(r.union ?? '-')}</td></tr>`).join('') + '</tbody>';
  },
};
