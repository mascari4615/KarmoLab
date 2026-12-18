// 주 마감 레이스 (4차 D7, Duolingo 리그 마감). 이번 주 (목~수) 증가 순위, 남은 날, 1등과의 차와 하루 필요량, 주마다 7칸 점
// 주 첫날은 지난 주 마감 결과 셋도. 공유 격자 (D10, Wordle 공유) 는 7칸을 글자 그림으로 복사
// 값은 서버 /spotlight week (derive/week-race.ts)
import { $ } from '../core.js';
import { md, exp, num, expUnit, inUnit } from '../format.js';
import { spotlight, waitHtml, who, nameOf } from '../spotlight.js';

const DOT = { up: '오름', rest: '쉼', none: '기록 없음', future: '아직' };
// 단톡방에 붙이는 글자 그림: 오름, 쉼, 기록 없음, 아직
const CELL = { up: '■', rest: '□', none: 'x', future: '-' };

/** 이번 주 격자 글 (등수, 이름, 7칸, 합) */
export function weekGridText(d) {
  const w = d.week;
  const unit = expUnit(w.rows.map((r) => r.sum));
  const line = (r) => `${r.rank ?? '-'} ${nameOf(d, r.id)} ${r.dots.map((x) => CELL[x]).join('')} ${r.rank == null ? '' : inUnit(r.sum, unit)}`.trimEnd();
  return [`${d.name || '친구방'} 주 마감 ${md(w.start)} ~ ${md(w.end)}`, ...w.rows.map(line)].join('\n');
}

export default {
  html: '<section data-group="주간" data-tab="주 마감"><div class="sec-head"><h2>주 마감 레이스</h2><span class="badge" id="wrLeft">남은 날</span></div><div id="weekRaceBox"></div></section>',
  render() {
    const el = $('weekRaceBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const w = d.week;
    $('wrLeft').textContent = d.past ? `${md(w.start)} ~ ${md(w.end)}` : w.left > 1 ? `마감까지 ${num(w.left)}일 (오늘 포함)` : '오늘 마감';
    if (!w.ready) { el.innerHTML = '<div class="empty">기록 둘째 날부터 이번 주 합이 쌓여요. 주는 목요일에 시작해 수요일에 끝나요</div>'; return; }
    const dots = (r) => `<span class="d4-wk" aria-label="이번 주 7일">${r.dots.map((x) => `<i class="d4-wk-${x}" title="${DOT[x]}"></i>`).join('')}</span>`;
    // 목록 하나는 단위 하나 (format.js expUnit)
    const unit = expUnit(w.rows.map((r) => r.sum));
    const tail = (r) => (r.rank == null ? `<span class="d4-mute">${d.past ? '잴 날 없음' : '내일부터'}</span>` : r.rank === 1 ? '<span class="d4-up">1등</span>' : `1등과 ${exp(r.gap)}${w.left > 0 && !d.past ? `, 하루 ${exp(r.perDay)}씩` : ''}`);
    const row = (r) => `<li><span class="d4-wr-rank num">${r.rank ?? ''}</span><div class="d4-wr-main">${who(d, r.id)}${dots(r)}</div><span class="sp-right">${r.rank == null ? '' : `<b class="num">${inUnit(r.sum, unit)}</b>`}${tail(r)}</span></li>`;
    const lastUnit = w.last ? expUnit(w.last.rows.map((r) => r.sum)) : null;
    const last = w.last ? `<h3 class="d4-h">지난 주 (${md(w.last.start)} ~ ${md(w.last.end)}) 마감</h3><ol class="d4-last">${w.last.rows.map((r) => `<li><span class="num">${r.rank}등</span>${who(d, r.id)}<b class="num">${inUnit(r.sum, lastUnit)}</b></li>`).join('')}</ol>` : '';
    el.innerHTML = `<ul class="sp-list d4-wr">${w.rows.map(row).join('')}</ul>` + last
      + '<div class="d4-copy"><button type="button" class="d4-btn" id="wrCopy">이번 주 격자 복사</button><span class="d4-mute" id="wrMsg" role="status"></span></div>'
      + '<p class="sec-note">이번 주 하루 증가 합 (오늘은 지금까지). 하루 필요량은 1등이 더 안 오른다는 가정으로 남은 날에 나눈 양. 점은 목요일부터 하루씩 (초록 오름, 회색 쉼, 빈 칸 아직). 격자 복사는 단톡방에 붙이는 글자 그림</p>';
    $('wrCopy').onclick = async () => {
      try { await navigator.clipboard.writeText(weekGridText(d)); $('wrMsg').textContent = '복사했어요'; } catch { $('wrMsg').textContent = '복사가 막혀 있어요'; }
    };
  },
};
