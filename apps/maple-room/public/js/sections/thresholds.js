// 오늘의 문턱 (4차 D1). 멤버마다 「오늘 n 더 오르면」 레벨업, 한 칸 위, 내 최고 하루, 오늘 1등. 가까운 문턱이 작은 사람부터
// 값은 서버 /spotlight thresholds (derive/thresholds.ts). 모양은 css/sections/spotlight3.css (d4- 접두)
import { $, esc } from '../core.js';
import { md, exp } from '../format.js';
import { spotlight, waitHtml, who, nameOf } from '../spotlight.js';

const label = (d, x) => (x.key === 'levelup' ? `Lv.${x.lv} 레벨업` : x.key === 'overtake' ? `${esc(nameOf(d, x.target))} 추월` : x.key === 'pb' ? '내 최고 하루' : '오늘 1등');
const doneText = (x) => (x.key === 'top' ? '지금 1등' : x.key === 'pb' ? '최고 경신' : '달성');

export default {
  html: '<section data-group="소식" data-tab="오늘의 문턱"><div class="sec-head"><h2>오늘의 문턱</h2><span class="badge" id="thDay">오늘</span></div><div id="thresholdsBox"></div></section>',
  render() {
    const el = $('thresholdsBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const t = d.thresholds;
    $('thDay').textContent = d.past ? `${md(t.d)} 기준` : t.live ? '오늘 진행 중' : `${md(t.d)} 끝`;
    if (!t.ready) { el.innerHTML = '<div class="empty">기록 둘째 날부터 오늘 남은 문턱이 보여요</div>'; return; }
    // 줄 높이를 줄이려 아직 안 된 문턱은 가까운 둘만 칸으로, 이미 된 것은 한 줄 글로
    const chip = (x) => `<span class="d4-th"><small>${label(d, x)}</small><b class="num">+${exp(x.need)}</b></span>`;
    const doneLine = (m) => { const ok = m.items.filter((x) => x.done); return ok.length ? `<small class="d4-th-done">${ok.map((x) => `${label(d, x)} ${doneText(x)}`).join(', ')}</small>` : ''; };
    const row = (m) => `<li><div class="d4-th-head">${who(d, m.id)}<span class="sp-right">${m.now == null ? '오늘 기록 없음' : `오늘 <b class="num">+${exp(m.now)}</b>`}</span></div>`
      + `<div class="d4-ths">${m.items.some((x) => !x.done) ? m.items.filter((x) => !x.done).slice(0, 2).map(chip).join('') : '<small class="d4-mute">남은 문턱이 없어요</small>'}</div>${doneLine(m)}</li>`;
    el.innerHTML = `<ul class="sp-list d4-list">${t.members.map(row).join('')}</ul>`
      + `<p class="sec-note">${d.past ? '그날' : '오늘'} 지금까지 오른 양에서 더 필요한 양. 한 칸 위와 오늘 1등은 다른 사람이 더 안 오른다는 가정, 레벨업은 다음 레벨 0% 까지. 가까운 둘만 보여요</p>`;
  },
};
