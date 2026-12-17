// 순위 (시즌 누적 경험치). 서버 src/derive/progress.ts rankOrder 와 같은 순서
import { $, esc, fix, prog, visible, lastPoint, colorOf, WARN } from '../core.js';

export default {
  html: '<section><h2>순위 (시즌 누적 경험치)</h2><ol class="rank" id="rank"></ol><div class="sub" style="margin:8px 0 0">누적 경험치 순서는 레벨이 높을수록, 같은 레벨이면 경험치%가 높을수록 앞입니다.</div></section>',
  render() {
    // 누적 경험치는 (레벨, 경험치%) 에 대해 단조 증가. 그 순서가 곧 누적 경험치 순서
    const rows = visible().filter((m) => m.series.length).sort((a, b) => prog(lastPoint(b)) - prog(lastPoint(a)));
    $('rank').innerHTML = rows.length
      ? rows.map((m, i) => { const p = lastPoint(m); return `<li><span class="no">${i + 1}</span><span class="chip" style="cursor:default"><i style="background:${colorOf(m)}"></i><span class="nm">${esc(m.name)}</span></span><small style="color:var(--mut)">${esc(m.cls)} ${esc(m.world)}</small>${m.warning ? `<small style="color:#c0392b">${esc(WARN[m.warning] || m.warning)}</small>` : ''}<span style="flex:1"></span><span class="lv">Lv ${esc(p.lv)} (${esc(fix(p.rate, 2))}%)</span></li>`; }).join('')
      : '<li class="sub" style="margin:0">닉네임을 추가해 주세요.</li>';
  },
};
