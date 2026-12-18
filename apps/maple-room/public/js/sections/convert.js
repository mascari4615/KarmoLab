// 경험치 환산 (B3). 최근 하루 증가를 「레벨 몇 %」 (경험치표, 정확) 와 「성장의 비약 몇 개」 로
// 단위 칩을 누르면 바뀜. 비약 값의 출처와 한계는 src/derive/exp-convert.ts 주석
import { $, esc } from '../core.js';
import { contests, waitHtml, who, shortDate } from '../contests.js';

let unit = 'level';

export default {
  html: '<section data-group="성장" data-tab="환산"><div class="sec-head"><h2>경험치 환산</h2><span class="badge">최근 하루</span></div><div id="convert"></div></section>',
  render() {
    const el = $('convert');
    const d = contests();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const rows = d.convert;
    if (!rows.length) { el.innerHTML = '<div class="empty">기록이 이틀 쌓이면 하루 증가를 레벨과 비약 개수로 바꿔 보여요. 내일부터</div>'; return; }
    const keys = [['level', '레벨 %']];
    for (const r of rows) for (const u of r.units) if (!keys.some(([k]) => k === u.key)) keys.push([u.key, u.label]);
    if (!keys.some(([k]) => k === unit)) unit = 'level';
    const val = (r, pace) => {
      if (unit === 'level') return pace ? null : r.levelText;
      const u = (pace ? r.paceUnits : r.units).find((x) => x.key === unit);
      return u ? u.text : null;
    };
    el.innerHTML = `<div class="seg wrap" id="convertPick">${keys.map(([k, l]) => `<button type="button" data-k="${esc(k)}" class="${k === unit ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`
      + `<ul class="ct-list">${rows.map((r) => {
        const v = val(r, false), p = val(r, true);
        return `<li>${who(d, r.memberId)}<span class="ct-right"><b class="num">${esc(v ?? '해당 없음')}</b><small class="num">${shortDate(r.d)} +${esc(r.gainText)}${p ? `, 7일 평균 ${esc(p)}` : ''}</small></span></li>`;
      }).join('')}</ul>`
      + `<p class="sec-note">${unit === 'level'
        ? '레벨 % 는 경험치표로 계산한 정확한 값 (레벨업을 넘으면 % 합)'
        : '비약 하나 = 최대 적용 레벨의 필요 경험치 (그 레벨을 넘은 캐릭터 기준). 하루 안에 레벨이 바뀌면 약. 해당 없음 = 적용 레벨 안이라 비약 하나가 1레벨'}. 사냥 시간과 몬스터파크 회수는 확인된 표가 없어 넣지 않았어요</p>`;
    for (const b of el.querySelectorAll('#convertPick button')) b.onclick = () => { unit = b.dataset.k; this.render(); };
  },
};
