// 캐릭터 나이 (3차 C30, 메생 랭킹). 생성일 오래된 순 막대와 나이 대비 하루 평균 경험치
// 값은 서버 /spotlight age (derive/char-age.ts). 생성일은 넥슨 character_date_create (저장된 값)
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf } from '../spotlight.js';

const ageText = (days) => (days >= 365 ? `${Math.floor(days / 365)}년 ${num(days % 365)}일` : `${num(days)}일`);

export default {
  html: '<section data-group="기록" data-tab="캐릭터 나이"><div class="sec-head"><h2>캐릭터 나이</h2><span class="badge" id="agDay">기준</span></div><div id="ageBox"></div></section>',
  render() {
    const el = $('ageBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const a = d.age;
    $('agDay').textContent = `${md(a.to)} 기준`;
    if (!a.ready) { el.innerHTML = '<div class="empty">생성일을 받으면 캐릭터 나이가 나와요</div>'; return; }
    const row = (r) => r.days == null
      ? `<li><span class="sp-who"><i style="background:${colorById(r.id)}"></i>${esc(nameOf(d, r.id))}</span><span class="sp-right">생성일 모름</span></li>`
      : `<li class="sx-age"><span class="sp-who"><i style="background:${colorById(r.id)}"></i>${esc(nameOf(d, r.id))}</span>`
        + `<span class="sp-bar"><i style="width:${Math.max(2, (r.days / a.max) * 100).toFixed(1)}%;background:${colorById(r.id)}"></i></span>`
        + `<span class="sp-right"><b class="num">${ageText(r.days)}</b>${r.lv ? `Lv.${r.lv}` : ''}${r.perDayText ? `, 평생 하루 ${esc(r.perDayText)}` : ''}</span></li>`;
    el.innerHTML = `<ul class="sp-list">${a.rows.map(row).join('')}</ul>`
      + '<p class="sec-note">나이 = 생성일부터 기준일까지. 평생 하루 = 1레벨부터 쌓은 총 경험치를 나이로 나눈 값 (나이 7일부터)</p>';
  },
};
