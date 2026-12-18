// 심볼 숙제 (WP8a 28). 멤버 x 지역 격자, 마지막 스냅샷 날 오른 칸 표시, 만렙 칸은 금테. 서버 derive/homework.ts
// 아케인과 어센틱 (그랜드 포함) 을 따로 그려 375 폭에서 가로 스크롤 없이. 칸 이름은 짧게, 전체 이름은 title
import { $, esc } from '../core.js';
import { account, waitHtml, personChip, colorById, shortDate } from '../account.js';

// 머리 글자는 셋까지 (375 폭에서 7열)
const SHORT = { '소멸의 여로': '여로', '츄츄 아일랜드': '츄츄', '레헬른': '레헬', '아르카나': '아르카', '모라스': '모라', '에스페라': '에스', '세르니움': '세르', '아르크스': '아르크', '오디움': '오디', '도원경': '도원', '아르테리아': '아르테', '카르시온': '카르', '탈라하트': '탈라' };
const short = (r) => SHORT[r] ?? r.slice(0, 3);
const MARK = { done: '했음', skip: '안 함', max: '만렙', new: '새 지역', unknown: '비교 못 함' };

function grid(d, kinds, title) {
  const regions = d.homework.regions.filter((r) => kinds.includes(r.kind));
  const rows = d.homework.rows.filter((row) => regions.some((r) => row.cells[r.region]));
  if (!regions.length || !rows.length) return '';
  let html = `<h3 class="ac-sub">${title}</h3><div class="ac-hw" style="--cols:${regions.length}" role="table" aria-label="${title} 숙제">`;
  html += '<span class="ac-hw-name" role="columnheader"></span>' + regions.map((r) => `<span class="ac-hw-head" role="columnheader" title="${esc(r.region)}">${esc(short(r.region))}</span>`).join('');
  for (const row of rows) {
    html += `<span class="ac-hw-name" role="rowheader"><i class="ac-dot" style="background:${colorById(row.memberId)}"></i>${esc(row.name)}</span>`;
    html += regions
      .map((r) => {
        const c = row.cells[r.region];
        if (!c) return '<span class="ac-cell none" role="cell" aria-label="없음"></span>';
        return `<span class="ac-cell ${c}" role="cell" title="${esc(r.region)} ${MARK[c]}" aria-label="${esc(r.region)} ${MARK[c]}">${c === 'unknown' ? '?' : ''}</span>`;
      })
      .join('');
  }
  return html + '</div>';
}

export default {
  html: '<section id="homeworkBox" data-group="성장" data-tab="숙제"><div class="sec-head"><h2>심볼 숙제</h2><span class="badge" id="hwDay">추정</span></div><div id="hwWait"></div><div id="hw"></div><p class="sec-note" id="hwNote"></p></section>',
  render() {
    const d = account();
    const wait = waitHtml(d);
    $('hwWait').innerHTML = wait || '';
    const el = $('hw');
    if (wait) { el.innerHTML = ''; $('hwNote').textContent = ''; return; }
    const hw = d.homework;
    if (!hw.day || !hw.rows.length) {
      el.innerHTML = '<div class="empty">심볼 기록이 아직 없어요. 하루 한 번 받고, 이틀째부터 숙제 칸이 채워져요</div>';
      $('hwNote').textContent = '';
      $('hwDay').textContent = '추정';
      return;
    }
    $('hwDay').textContent = `${shortDate(hw.day)} 추정`;
    el.innerHTML =
      grid(d, ['arcane'], '아케인') +
      grid(d, ['authentic', 'grand'], '어센틱') +
      '<div class="ac-legend"><span><i class="ac-cell done"></i>했음</span><span><i class="ac-cell skip"></i>안 함</span><span><i class="ac-cell max"></i>만렙</span><span><i class="ac-cell new"></i>새 지역</span></div>' +
      `<ul class="ac-list">${hw.rows
        .map((r) => `<li>${personChip(r.memberId, r.name)}<span class="ac-val ac-inline num">${r.weekSeen ? `최근 ${r.weekSeen}일 중 <b>${r.weekDone}</b>일` : '내일부터'}</span></li>`)
        .join('')}</ul>`;
    $('hwNote').textContent = '전날과 비교해 성장치가 오른 지역을 숙제한 것으로 봐요. 선택권을 쓴 날도 했음으로 보여요';
  },
};
