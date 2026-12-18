// 방 레벨업 축제일 (3차 C18). 같은 날 셋 이상 레벨업한 날을 달력 (목~수, 최근 6주) 에 표지, 아래에 최근 축제일과 사람
// 값은 서버 /spotlight festival (derive/festival.ts)
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf } from '../spotlight.js';

const HEAD = ['목', '금', '토', '일', '월', '화', '수'];

export default {
  html: '<section data-group="기록" data-tab="축제일"><div class="sec-head"><h2>레벨업 축제일</h2><span class="badge" id="fsCount">축제일</span></div><div id="festBox"></div></section>',
  render() {
    const el = $('festBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const f = d.festival;
    $('fsCount').textContent = `축제일 ${num(f.count)}번`;
    if (f.small) { el.innerHTML = `<div class="empty">멤버가 ${f.min}명부터 같은 날 함께 레벨업한 날을 축제일로 꼽아요</div>`; return; }
    if (!f.anyUp) { el.innerHTML = '<div class="empty">기록 둘째 날부터 레벨업한 날이 달력에 찍혀요</div>'; return; }
    const cell = (c) => c.n == null ? '<i class="sx-fs-c out"></i>'
      : `<i class="sx-fs-c${c.fest ? ' fest' : c.n ? ' some' : ''}" title="${md(c.d)} 레벨업 ${c.n}명">${c.n ? c.n : ''}</i>`;
    const cal = `<div class="sx-fs-cal" role="img" aria-label="최근 ${f.weeks.length}주 레벨업 달력">${HEAD.map((h) => `<b>${h}</b>`).join('')}${f.weeks.map((w) => w.map(cell).join('')).join('')}</div>`;
    const list = f.days.length ? `<ul class="sp-list">${f.days.slice(0, 5).map((x) => `<li><b class="num sx-fs-d">${md(x.d)}</b><span class="sx-fs-who">${x.ids.map((id) => `<span class="sp-who"><i style="background:${colorById(id)}"></i>${esc(nameOf(d, id))}</span>`).join('')}</span></li>`).join('')}</ul>` : `<p class="sp-lead">아직 축제일이 없어요. 같은 날 ${f.need}명이 레벨업하면 첫 축제일</p>`;
    el.innerHTML = cal + list + `<p class="sec-note">칸의 수는 그날 레벨업한 사람 수, 밝은 칸이 ${f.need}명 이상 (방 인원 절반, 최소 ${f.min}명) 함께 오른 축제일. 기록 구멍 날은 언제 올랐는지 몰라 안 셈</p>`;
  },
};
