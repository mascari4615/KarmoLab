// 성장 비교 표. 기간 성장 순
import { $, esc, fmt, fix, prog, series, dailyOf, shownMembers, colorOf } from '../core.js';

export default {
  html: '<section><h2>성장 비교</h2><div class="scroll"><table id="cmp"></table></div></section>',
  render({ empty }) {
    if (empty) { $('cmp').innerHTML = ''; return; }
    const rows = shownMembers().map((m) => {
      const s = series(m), f = s[0], l = s[s.length - 1], dl = dailyOf(s).filter((x) => x != null);
      // 기록 한 점뿐이면 기간 값 없음 (0 이 아니라 모름)
      const gain = s.length > 1 ? prog(l) - prog(f) : null;
      const powers = s.map((p) => p.power).filter((v) => v != null);
      const lastPower = [...s].reverse().find((p) => p.power != null)?.power ?? null;
      return { m, lv: l.lv, rate: l.rate, gain, avg: dl.length ? gain / dl.length : null, best: dl.length ? Math.max(0, ...dl) : null, power: lastPower, pg: powers.length > 1 ? powers[powers.length - 1] - powers[0] : null, union: l.union };
    }).sort((a, b) => (b.gain ?? -Infinity) - (a.gain ?? -Infinity));
    const plus = (v, digits) => (v == null ? '-' : '+' + fix(v, digits));
    $('cmp').innerHTML = '<tr><th>닉네임</th><th>Lv</th><th>기간 성장</th><th>하루 평균</th><th>최고 하루</th><th>전투력</th><th>전투력 증가</th><th>유니온</th></tr>' +
      rows.map((r) => `<tr><td><span class="chip" style="cursor:default"><i style="background:${colorOf(r.m)}"></i>${esc(r.m.name)}</span></td><td>${esc(r.lv)} (${esc(fix(r.rate, 1))}%)</td><td>${esc(plus(r.gain, 2))}</td><td>${esc(plus(r.avg, 2))}</td><td>${esc(plus(r.best, 2))}</td><td>${esc(fmt(r.power))}</td><td>${r.pg == null ? '-' : esc((r.pg < 0 ? '' : '+') + fmt(r.pg))}</td><td>${esc(r.union ?? '-')}</td></tr>`).join('');
  },
};
