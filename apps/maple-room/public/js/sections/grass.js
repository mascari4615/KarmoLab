// 잔디 달력 (25), 휴식권 연속 (42), 터줏대감 (9), 단짝 연속 (N4). 탭은 "기록" (climb) 에 묶임
// 잔디 = 목요일 시작 주 x 요일, 칸 진하기는 본인 최대 증가 대비 4단계
// 넓은 카드 (760 이상) 는 둘로 나눔: 왼쪽 연속, 격자, 단짝, 오른쪽 터줏대감 (개편 8, 격자가 카드 반만 쓰고 목록이 아래로 길던 것)
// 칸이 작아 (폰 약 25px) 손가락으로 칸 하나를 맞히기 어려움: 격자 위를 누르거나 끌면 가장 가까운 칸이 골라지고
// 그 칸 위에 그날 말풍선 (.rc-pop) 이 뜸. 끌기는 다시 그리지 않고 고른 칸과 말풍선만 바꿈
import { $, esc } from '../core.js';
import { lv as lvText } from '../format.js';
import { records, waitHtml, colorById, nameOf, personChip, pickRow, keepPick, shortDate, dow } from '../records.js';

let pick = '';
let day = '';
const ROWS = ['목', '금', '토', '일', '월', '화', '수'];

function grid(g, color) {
  const weeks = Math.ceil(g.cells.length / 7);
  let html = `<div class="rc-grass" style="--weeks:${weeks}">`;
  html += ROWS.map((r, i) => `<span class="rc-dow" style="grid-row:${i + 1}">${r}</span>`).join('');
  g.cells.forEach((c, i) => {
    const col = Math.floor(i / 7) + 2, row = (i % 7) + 1;
    const bg = c.level > 0 ? `background:color-mix(in srgb,${color} ${[0, 22, 48, 74, 100][c.level]}%,var(--surface-2))` : '';
    const label = `${shortDate(c.d)} ${c.gainText ?? '기록 없음'}`;
    html += `<button type="button" class="rc-cell${c.level == null ? ' none' : ''}${c.d === day ? ' sel' : ''}" style="grid-column:${col};grid-row:${row};${bg}" data-d="${c.d}" aria-label="${esc(label)}" title="${esc(label)}"></button>`;
  });
  return html + '<div class="rc-pop hide" id="grassPop" role="status"></div></div>';
}

// 점 (x, y) 에서 가장 가까운 칸. 칸 사이 틈이나 칸 밖 조금을 눌러도 잡힘
function nearest(gridEl, x, y) {
  let best = null, bd = Infinity;
  for (const b of gridEl.querySelectorAll('.rc-cell')) {
    const r = b.getBoundingClientRect();
    const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
    const dd = dx * dx + dy * dy;
    if (dd < bd) { bd = dd; best = b; }
  }
  return bd <= 24 * 24 ? best : null;
}

// 고른 칸 위에 말풍선. 격자 양 끝에서는 안쪽으로 붙임
function showPop(gridEl, g) {
  const pop = gridEl.querySelector('#grassPop');
  const b = day && gridEl.querySelector(`.rc-cell[data-d="${day}"]`);
  for (const x of gridEl.querySelectorAll('.rc-cell.sel')) if (x !== b) x.classList.remove('sel');
  if (!pop) return;
  if (!b) { pop.classList.add('hide'); return; }
  b.classList.add('sel');
  pop.textContent = dayLine(g);
  pop.classList.remove('hide');
  const box = gridEl.querySelector('.rc-grass').getBoundingClientRect(), r = b.getBoundingClientRect();
  const w = pop.offsetWidth;
  const left = Math.min(Math.max(0, r.left - box.left + r.width / 2 - w / 2), box.width - w);
  pop.style.left = left + 'px';
  pop.style.top = (r.top - box.top - pop.offsetHeight - 6) + 'px';
  pop.style.setProperty('--ax', (r.left - box.left + r.width / 2 - left) + 'px');
}

function dayLine(g) {
  const c = g.cells.find((x) => x.d === day);
  if (!c) {
    // 기록이 격자보다 짧으면 기록 날 수로 (둘째 날에 최근 10주 중 같은 거짓 기간 금지)
    const recorded = g.cells.filter((x) => x.lv != null).length;
    const weeks = Math.ceil(g.cells.length / 7);
    return `${recorded < weeks * 7 ? `기록 ${recorded}일` : `최근 ${weeks}주`} 중 ${g.grown}일 성장. 누르거나 끌면 그날`;
  }
  const lv = c.lv != null ? ' ' + lvText(c.lv, c.rate) : '';
  return `${shortDate(c.d)} (${dow(c.d)}) ${c.gainText ?? '기록 없음'}${lv}${c.filled ? ' (빈 날을 앞뒤로 나눈 추정)' : ''}`;
}

function trimWeeks(g) {
  if (!g || !Array.isArray(g.cells) || !g.cells.length) return g;
  const first = g.cells.findIndex((c) => c.lv != null);
  const lastWeek = Math.floor((g.cells.length - 1) / 7);
  const from = Math.min(first < 0 ? lastWeek : Math.floor(first / 7), lastWeek) * 7;
  return from > 0 ? { ...g, cells: g.cells.slice(from) } : g;
}

function streakLine(s) {
  if (!s) return '';
  const ticket = s.ticketLeft ? '이번 주 휴식권 남음' : '이번 주 휴식권 씀';
  const rests = s.rests.length ? ` (쓴 날 ${s.rests.map(shortDate).join(', ')})` : '';
  const today = s.todayPending ? '. 오늘은 아직 성장 기록 전' : '';
  return `<b class="num">${s.streak}일</b> 연속, 최장 ${s.best}일. ${ticket}${rests}${today}`;
}

export default {
  html: '<section id="grassBox" data-group="기록" data-notab><div class="sec-head"><h2>잔디</h2><span class="badge acc num" id="grassBadge"></span></div><div id="grassWait"></div><div id="grassBody"><div class="rc-chips" id="grassPick"></div><div class="rc-split"><div class="rc-split-main"><p class="rc-streak" id="grassStreak"></p><div id="grassGrid"></div><p class="rc-day num" id="grassDay" aria-live="polite"></p><h3 class="rc-sub">단짝 연속</h3><div id="pairs"></div></div><div class="rc-split-side"><h3 class="rc-sub">터줏대감 <small id="vetRange"></small></h3><div id="vet"></div></div></div><p class="sec-note">성장 = 전날보다 경험치가 오른 날. 휴식권은 주 (목요일 시작) 마다 한 장, 그 주 첫 쉬는 날에 자동으로 써서 연속이 안 끊겨요</p></div></section>',
  render() {
    const d = records();
    const wait = waitHtml(d);
    $('grassWait').innerHTML = wait || '';
    $('grassBody').classList.toggle('hide', Boolean(wait));
    if (wait) { $('grassBadge').textContent = ''; return; }
    pick = keepPick(d.members, pick, d.veteran.winners[0]);
    // 격자는 기록 길이만큼 (첫 기록이 든 주부터, 최소 1주). 기록 이틀 방에 11주 빈 칸을 그리지 않게 (점검 6차 하4)
    const g = trimWeeks(d.grass[pick]), s = d.streaks[pick];
    $('grassPick').innerHTML = pickRow(d.members, pick);
    $('grassPick').onclick = (e) => { const b = e.target.closest('button[data-id]'); if (b) { pick = b.dataset.id; day = ''; this.render(); } };
    // 기록이 하루뿐인 멤버는 연속 일수가 없음 (0일 연속, 최장 0일 같은 거짓 숫자 대신 빈 상태)
    const fresh = !g || !g.hasData;
    $('grassBadge').textContent = s && !fresh ? `${s.streak}일 연속` : '';
    $('grassStreak').innerHTML = fresh ? '' : streakLine(s);
    const gridEl = $('grassGrid');
    if (!g || !g.hasData) {
      gridEl.innerHTML = '<div class="empty">기록이 하루뿐이라 잔디는 내일부터 자라요</div>';
      $('grassDay').textContent = '';
    } else {
      if (day && !g.cells.some((c) => c.d === day)) day = '';
      gridEl.innerHTML = grid(g, colorById(pick));
      const set = (d) => { day = d; $('grassDay').textContent = day ? '' : dayLine(g); showPop(gridEl, g); };
      set(day);
      // 누르기 = 그 칸 (같은 칸 다시 = 닫기), 끌기 = 지나는 칸. 키보드는 칸 버튼의 click
      let drag = false, moved = false;
      gridEl.onpointerdown = (e) => { const b = nearest(gridEl, e.clientX, e.clientY); if (!b) return; drag = true; moved = false; gridEl.setPointerCapture?.(e.pointerId); };
      gridEl.onpointermove = (e) => { if (!drag) return; const b = nearest(gridEl, e.clientX, e.clientY); if (b && b.dataset.d !== day) { moved = true; set(b.dataset.d); } };
      gridEl.onpointerup = (e) => { if (!drag) return; drag = false; const b = nearest(gridEl, e.clientX, e.clientY); if (b && !moved) set(day === b.dataset.d ? '' : b.dataset.d); };
      gridEl.onpointercancel = () => { drag = false; };
      gridEl.onclick = (e) => { if (e.detail === 0) { const b = e.target.closest('button[data-d]'); if (b) set(day === b.dataset.d ? '' : b.dataset.d); } };
    }
    const v = d.veteran;
    // 방 전체가 기록 첫날이면 기간도 비움 (14일 창이 기록 시작보다 앞섬)
    const anyData = Object.values(d.grass).some((x) => x && x.hasData);
    $('vetRange').textContent = !anyData || v.window < 1 ? '' : v.from === v.to ? shortDate(v.to) : `${shortDate(v.from)} ~ ${shortDate(v.to)}`;
    const top = v.rows.filter((r) => r.days > 0).slice(0, 5);
    $('vet').innerHTML = top.length
      ? '<ol class="rc-list">' + top.map((r, i) => `<li><span class="rc-rank num${v.winners.includes(r.memberId) ? ' rc-m1' : ''}">${v.winners.includes(r.memberId) ? '왕' : i + 1}</span>${personChip(r.memberId, r.name)}<span class="rc-val"><b class="num">${r.days}/${v.window}일</b><small class="num">${esc(r.totalText)}</small></span></li>`).join('') + '</ol>'
        + (top.length > 1 && top[0].days === top[1].days ? '<p class="sec-note">성장일이 같으면 시즌 전체 성장일이 많은 사람, 그것도 같으면 경험치 합이 큰 사람</p>' : '')
      : `<div class="empty">${anyData ? '최근 14일에 성장한 날이 아직 없어요' : '터줏대감은 내일부터. 전날보다 오른 날을 세요'}</div>`;
    const pairs = d.pairs.filter((p) => p.streak > 0).slice(0, 3);
    $('pairs').innerHTML = pairs.length
      ? '<ul class="rc-list">' + pairs.map((p) => `<li><span class="rc-pair">${personChip(p.a, nameOf(d, p.a))}${personChip(p.b, nameOf(d, p.b))}</span><span class="rc-val"><b class="num">${p.streak}일째</b><small class="num">최장 ${p.best}일</small></span></li>`).join('') + '</ul>'
      : '<div class="empty">둘 다 성장한 날이 이어지면 단짝 연속이 생겨요</div>';
  },
};
