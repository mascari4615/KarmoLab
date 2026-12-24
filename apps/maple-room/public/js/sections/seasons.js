// 지난 시즌 보관함 (2차 B28). 방장이 시즌을 끝내면 순위, 메달, 결산을 얼려 여기 남김. 이후 기록이 바뀌어도 그대로
// 시즌 끝내기는 편집 링크만 (src/routes/seasons.ts). 새 시즌 시작일 = 끝날 다음 날 (방 설정 시즌 시작일)
// 값은 서버 /seasons. 이름은 전부 esc()
import { $, esc, state, code, api, isDemo, demoQuery, say } from '../core.js';
import { md } from '../format.js';

const ERR = {
  too_short: '시즌 7일 초과부터 종료 가능',
  end_future: '끝날 범위 초과 (어제, 마지막 기록일까지)',
  after_season_end: '끝날 범위 초과 (설정한 시즌 끝날까지)',
  empty: '보관할 기록 없음',
  bad_date: '날짜 형식 오류',
  busy: '다른 기록 받는 중',
  too_large: '보관본 크기 초과',
  forbidden: '편집 링크 전용',
  overlaps_archive: '보관한 지난 시즌과 겹침 (방 설정에서 시작일 변경)',
};
const MEDAL = ['gold', 'silver', 'bronze'];

let cur = { room: '', data: null, loading: false, open: 0 };

function load() {
  const room = (isDemo() ? 'demo' + demoQuery() : code()) + (state.edits ?? 0);
  if (cur.room === room && (cur.data || cur.loading)) return cur.data;
  cur = { room, data: null, loading: true, open: 0 };
  api(isDemo() ? 'api/demo/seasons' + demoQuery() : `api/rooms/${code()}/seasons`)
    .then((d) => { if (cur.room === room) { cur.data = d; cur.loading = false; draw(); } })
    .catch(() => { if (cur.room === room) { cur.loading = false; cur.data = { error: true }; draw(); } });
  return null;
}

const medals = (m) => MEDAL.map((k, i) => (m[k] ? `<span class="pf-md m${i + 1} num" title="${['금', '은', '동'][i]} ${m[k]}">${m[k]}</span>` : '')).join('');

function card(s) {
  const rows = s.rows.map((r) => `<tr><td class="num">${r.rank != null && r.rank <= 3 ? `<span class="pf-rk m${r.rank}">${r.rank}</span>` : r.rank ?? '구경'}</td><td><b>${esc(r.name)}</b><small class="muted"> ${esc(r.title)}</small></td><td class="num">${r.lv != null ? `Lv.${r.lv}` : '-'}</td><td class="num">${esc(r.gainText)}</td><td class="w">${medals(r.medals)}</td></tr>`).join('');
  const best = s.room.bestDay ? `최고의 하루 ${esc(s.room.bestDay.name)} ${esc(md(s.room.bestDay.d))} ${esc(s.room.bestDay.gainText)}` : '';
  // 위계 (개편 6): 그 시즌 1위를 큰 줄로 먼저, 표는 그 아래
  const champ = s.rows.find((r) => r.rank === 1);
  const head = champ ? `<div class="pf-champ"><span class="pf-rk m1">1</span><div><small>${esc(s.no)}번째 시즌 우승</small><b>${esc(champ.name)}</b></div><span class="num">${esc(champ.gainText)}</span></div>` : '';
  return `<div class="pf-season">${head}<p class="pf-sub"><span>${esc(s.rangeText)} <small class="muted">${s.days}일</small></span><span class="muted num">방 합계 ${esc(s.room.gainText)}, 레벨업 ${s.room.levels}</span></p>`
    + `<div class="scroll"><table class="pf-table"><tr><th>순위</th><th>이름</th><th>레벨</th><th>시즌 증가</th><th class="w">메달</th></tr>${rows}</table></div>${best ? `<p class="pl-line">${best}</p>` : ''}</div>`;
}

function draw() {
  const el = $('pfSeasons');
  const d = cur.data;
  if (!d) { el.innerHTML = '<div class="empty">불러오는 중</div>'; return; }
  if (d.error) { el.innerHTML = '<div class="empty">보관함 받기 실패</div>'; return; }
  $('pfSeasonTop').textContent = d.seasons.length ? `${d.seasons.length}개` : '비어 있음';
  const list = d.seasons.length
    ? `<div class="seg" id="pfSeasonPick">${d.seasons.map((s, i) => `<button type="button" data-i="${i}" class="${i === cur.open ? 'on' : ''}">${s.no}번째</button>`).join('')}</div>${card(d.seasons[Math.min(cur.open, d.seasons.length - 1)])}`
    : '<div class="empty">보관한 시즌 없음</div>';
  const edit = d.canEdit && !isDemo();
  const form = edit && d.endLimit
    ? `<div class="pl-sub">시즌 끝내기 <small class="muted">지금 ${esc(md(d.current.start))} 부터</small></div><div class="st-form pf-end"><label>끝날<input type="date" id="pfEndDate" value="${esc(d.defaultEnd ?? '')}" max="${esc(d.endLimit)}"></label><button type="button" id="pfEnd" class="small primary">종료하고 보관</button></div><p class="sec-note">보관 = 끝날까지의 순위, 메달, 결산. 다음 날부터 새 시즌. 최대 ${d.rules.maxSeasons}개, 초과 시 가장 오래된 보관본 삭제</p>`
    : '';
  el.innerHTML = `${list}${form}<p class="msg" id="pfSeasonMsg" aria-live="polite"></p>`;
  el.querySelectorAll('#pfSeasonPick button').forEach((b) => { b.onclick = () => { cur.open = Number(b.dataset.i); draw(); }; });
  const btn = $('pfEnd');
  if (btn) btn.onclick = async () => {
    const end = $('pfEndDate').value;
    if (!confirm(`시즌 종료와 보관 (${md(end)} 까지, 되돌리기 불가)`)) return;
    btn.disabled = true;
    say($('pfSeasonMsg'), '얼리는 중…');
    try { await api(`api/rooms/${code()}/seasons/end`, 'POST', { end }); location.reload(); }
    catch (e) { say($('pfSeasonMsg'), ERR[e.message] || '시즌 종료 실패', true); btn.disabled = false; }
  };
}

export default {
  html: '<section id="seasonsBox" data-group="기록" data-tab="지난 시즌"><div class="sec-head"><h2>지난 시즌</h2><span class="badge" id="pfSeasonTop"></span></div><div id="pfSeasons"></div></section>',
  render() {
    if (!state.room) return;
    const was = cur.data;
    load();
    if (!cur.data || cur.data !== was || !$('pfSeasons').innerHTML) draw();
  },
};
