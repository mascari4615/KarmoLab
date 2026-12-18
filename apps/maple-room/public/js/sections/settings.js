// 방 설정 (편집 링크 전용). 시즌 시작일과 끝날, 페이서, 다음 주 결투 짝, 순위 줄 배경 고르기
// 값은 서버 /settings (src/routes/settings.ts). 보기 링크와 모의 방에서는 구역째 숨김
// 저장이 실제로 바뀌면 파생 묶음 (derived, contests, records) 을 새로 받게 화면을 다시 읽음
import { $, esc, API, state, code, api, isDemo, say } from '../core.js';

const ERRS = {
  bad_date: '날짜 형식이 맞지 않아요.',
  start_future: '시즌 시작일은 오늘 이후로 정할 수 없어요.',
  start_too_old: '시즌 시작일이 너무 오래됐어요 (2년 안).',
  end_not_after_start: '끝날은 시작일 다음 날부터 정할 수 있어요.',
  end_too_far: '시즌은 400일까지 정할 수 있어요.',
  before_archived: '시작일은 보관한 지난 시즌 끝날 다음 날부터예요.',
  not_found: '그 닉네임을 넥슨에서 못 찾았어요.',
  member: '방 멤버는 페이서로 넣을 수 없어요.',
  busy: '지금 기록을 받는 중이에요. 잠시 뒤에 다시 눌러 주세요.',
  add_quota: '오늘은 캐릭터 조회를 더 할 수 없어요. 내일 다시 해 주세요.',
  budget: '오늘 넥슨 조회 한도를 다 썼어요.',
  no_key: '서버에 넥슨 키가 없어요.',
  locked: '아직 열리지 않은 배경이에요.',
  same_member: '서로 다른 두 사람을 골라 주세요.',
  no_member: '없는 멤버예요.',
  forbidden: '편집 링크로만 바꿀 수 있어요.',
  bad_request: '입력을 확인해 주세요. 닉네임은 공백 없이 12자 이내예요.',
};
const BD = { lv250: '250 고지', lv260: '260 고지', lv270: '270 고지', lv280: '280 고지', lv290: '290 고지' };
const md = (s) => `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`;

// drawn = 지금 데이터로 이미 그림. 다른 구역의 render() 때마다 다시 그리면 입력 중인 값이 지워져서 데이터가 바뀔 때만 그림
let cur = { room: '', data: null, loading: false, drawn: false };

function load() {
  const room = code();
  if (cur.room === room && (cur.data || cur.loading)) return cur.data;
  cur = { room, data: null, loading: true, drawn: false };
  api(`${API}/${room}/settings`)
    .then((d) => { if (cur.room === room) { cur.data = d; cur.loading = false; draw(); } })
    .catch(() => { if (cur.room === room) { cur.loading = false; cur.data = { error: true }; draw(); } });
  return null;
}

async function save(path, body) {
  const msg = $('stMsg');
  say(msg, '저장하는 중…');
  try {
    const d = await api(`${API}/${code()}/settings/${path}`, 'POST', body);
    if (!d.changed) { cur.data = d; draw(); say($('stMsg'), '같은 값이라 바뀐 것이 없어요.'); return; }
    // 계산 결과 (레이스, 결산, 결투, 배경) 를 새 설정으로 다시 받음
    location.reload();
  } catch (e) {
    say(msg, ERRS[e.message] || '저장하지 못했어요.', true);
  }
}

const memberOptions = (d, picked) => d.members.map((m) => `<option value="${esc(m.id)}"${m.id === picked ? ' selected' : ''}>${esc(m.name)}</option>`).join('');

function draw() {
  const el = $('settings');
  const d = cur.data;
  cur.drawn = Boolean(d);
  if (!d) { el.innerHTML = '<div class="empty">설정을 불러오는 중이에요</div>'; return; }
  if (d.error) { el.innerHTML = '<div class="empty">설정을 못 받았어요. 새로 고침하면 다시 받아요</div>'; return; }
  const next = d.duelPairs.find((p) => p.week === d.nextDuelWeek);
  const nameOf = (id) => d.members.find((m) => m.id === id)?.name ?? '빠진 멤버';
  const two = d.members.length >= 2;
  el.innerHTML = `
    <div class="st-block">
      <h3>시즌</h3>
      <p class="st-now">지금 <b>${esc(md(d.seasonStart))}</b> 부터${d.seasonEnd ? ` <b>${esc(md(d.seasonEnd))}</b> 까지` : ', 끝날 없음'}</p>
      <div class="st-form">
        <label>시작일<input type="date" id="stStart" value="${esc(d.seasonStart)}" max="${esc(d.today)}"></label>
        <label>끝날 (비우면 없음)<input type="date" id="stEnd" value="${esc(d.seasonEnd ?? '')}"></label>
        <button id="stSeason" class="small primary">시즌 저장</button>
      </div>
      <p class="sec-note">시작일을 바꾸면 레이스, 누적 순위, D+N, 토너먼트, 결산이 그날부터 다시 셉니다. 끝날이 지나면 결산이 그날로 고정돼요</p>
    </div>
    <div class="st-block">
      <h3>페이서</h3>
      <p class="st-now">${d.pacer ? `<b>${esc(d.pacer.name)}</b> ${esc(d.pacer.cls || '')} <small>기록 ${d.pacer.days}일</small>` : '없음'}</p>
      <div class="st-form">
        <input id="stPacer" placeholder="기준 캐릭터 닉네임" maxlength="12" aria-label="페이서 닉네임">
        <button id="stPacerSet" class="small primary">${d.pacer ? '바꾸기' : '등록'}</button>
        ${d.pacer ? '<button id="stPacerDel" class="small">지우기</button>' : ''}
      </div>
      <p class="sec-note">멤버가 아닌 캐릭터 하나를 회색 선으로 같이 달려요. 순위와 칭호에는 안 들어가고 하루 한 번 기록을 받아요</p>
    </div>
    <div class="st-block">
      <h3>다음 주 결투</h3>
      <p class="st-now">${esc(md(d.nextDuelWeek))} (목) 부터 ${next ? `<b>${esc(nameOf(next.a))}</b> 대 <b>${esc(nameOf(next.b))}</b>` : '자동 짝 (총 경험치 이웃)'}</p>
      ${two ? `<div class="st-form">
        <select id="stDuelA" aria-label="결투 한쪽">${memberOptions(d, next?.a ?? d.members[0].id)}</select>
        <span class="st-vs">대</span>
        <select id="stDuelB" aria-label="결투 다른 쪽">${memberOptions(d, next?.b ?? d.members[1].id)}</select>
        <button id="stDuel" class="small primary">지정</button>
        ${next ? '<button id="stDuelDel" class="small">자동으로</button>' : ''}
      </div>` : '<div class="empty">멤버가 둘 이상이면 고를 수 있어요</div>'}
    </div>
    <div class="st-block">
      <h3>순위 줄 배경</h3>
      ${d.members.length ? `<ul class="st-list">${d.members.map((m) => `<li><span class="st-name">${esc(m.name)}</span>${m.unlocked.length
        ? `<select data-bd="${esc(m.id)}" aria-label="${esc(m.name)} 배경"><option value="">가장 높은 것</option>${m.unlocked.map((k) => `<option value="${esc(k)}"${d.backdrops[m.id] === k ? ' selected' : ''}>${esc(BD[k] || k)}</option>`).join('')}</select>`
        : '<small>250 고지에 닿으면 열려요</small>'}</li>`).join('')}</ul>` : '<div class="empty">멤버가 생기면 고를 수 있어요</div>'}
    </div>
    <p class="msg" id="stMsg" aria-live="polite"></p>`;
  $('stSeason').onclick = () => save('season', { start: $('stStart').value, end: $('stEnd').value || null });
  $('stPacerSet').onclick = () => save('pacer', { nickname: $('stPacer').value.trim() });
  if ($('stPacerDel')) $('stPacerDel').onclick = () => save('pacer', { nickname: null });
  if ($('stDuel')) $('stDuel').onclick = () => save('duel', { a: $('stDuelA').value, b: $('stDuelB').value });
  if ($('stDuelDel')) $('stDuelDel').onclick = () => save('duel', { a: null });
  for (const s of el.querySelectorAll('select[data-bd]')) s.onchange = () => save('backdrop', { member: s.dataset.bd, key: s.value || null });
}

export default {
  html: '<section id="settingsBox" class="hide" data-group="관리" data-tab="설정"><div class="sec-head"><h2>방 설정</h2><span class="badge">편집 링크 전용</span></div><div id="settings"></div></section>',
  render() {
    const edit = Boolean(state.room.canEdit) && !isDemo();
    $('settingsBox').classList.toggle('hide', !edit);
    if (!edit) return;
    load();
    if (!cur.drawn) draw();
  },
};
