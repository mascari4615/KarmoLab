// 친구 투표: 이번 주 MVP 맞히기. 목, 금에 멤버 하나를 고르고, 주가 끝나면 기록 (주간 증가 합 1등) 으로 판정
// 맞힌 사람은 「예언자」. 로그인 없음: 기기 토큰 (localStorage) + 투표자 이름. 보기 링크로도 투표 가능
// 값과 판정은 서버 /votes (src/routes/votes.ts, derive/vote.ts)
import { $, esc, api, isDemo, code } from '../core.js';
import { who, colorById, shortDate } from '../derived.js';
import { votesData, setVotes, voterToken, voterName } from '../play.js';

const ERRV = { closed: '투표 마감 (다음 목요일 열림)', voters_full: '투표 정원 초과 (30명)', rate_limit: '요청 간격 제한', new_voter_limit: '이번 주 새 투표자 한도 (연결당)', few_members: '멤버 2명부터', no_member: '없는 멤버', bad_request: '이름 형식 오류 (글자와 숫자 12자 이내)' };
let picked = '';
// 고르기 칩을 누르면 다시 그려서, 쓰던 이름을 잃지 않게 보관
let draft = null;

export default {
  html: '<section id="voteBox" data-group="주간" data-fold="play" data-tab="투표"><div class="sec-head"><h2>이번 주 MVP 맞히기</h2><span class="badge" id="voteState"></span></div><div id="vote"></div></section>',
  render() {
    const el = $('vote');
    const v = votesData();
    if (!v) { el.innerHTML = '<div class="empty">불러오는 중</div>'; return; }
    if (v.error) { el.innerHTML = '<div class="empty">투표판 받기 실패</div>'; return; }
    if (v.members.length < 2) { el.innerHTML = '<div class="empty">멤버 2명부터</div>'; $('voteState').textContent = ''; return; }
    $('voteState').textContent = v.open ? `${shortDate(v.closesOn)}까지 투표` : `${shortDate(v.judgedOn)} 판정`;
    if (!picked || !v.members.some((m) => m.id === picked)) picked = v.mine?.pick || '';
    const tally = v.current.tally;
    const names = (id) => v.current.ballots.filter((b) => b.pick === id).map((b) => b.name);
    // 멤버 고르기 칩 (표 수 같이)
    const chips = v.members.map((m) => {
      const n = tally[m.id] || 0;
      const on = picked === m.id;
      return `<button type="button" class="chip${on ? '' : ' off'}" data-id="${esc(m.id)}" aria-pressed="${on}"${v.open ? '' : ' disabled'}><i style="background:${colorById(m.id)}"></i>${esc(m.name)}${n ? `<small class="num">${n}표</small>` : ''}</button>`;
    }).join('');
    const demo = isDemo();
    const form = v.open
      ? `<div class="row pl-form"><input id="voterName" maxlength="12" placeholder="내 이름 (12자)" autocomplete="nickname" value="${esc(draft ?? (v.mine?.name || voterName()))}"><button id="voteBtn" class="primary small"${demo ? ' disabled' : ''}>${v.mine ? '다시 고르기' : '투표'}</button></div>`
        + `<p class="msg" id="voteMsg">${demo ? '모의 방 투표 불가' : v.mine ? `내 표: ${esc(v.members.find((m) => m.id === v.mine.pick)?.name || '')} (금요일까지 변경 가능)` : `MVP = 이번 주 경험치 증가 1등, 적중 = 예언자`}</p>`
      : `<p class="pl-line">투표 기간: 목, 금.${v.mine ? `내 표: ${esc(v.members.find((m) => m.id === v.mine.pick)?.name || '')}` : ''}</p>`;
    const voters = v.current.voters
      ? `<ul class="pl-votes">${v.members.filter((m) => tally[m.id]).sort((a, b) => tally[b.id] - tally[a.id]).map((m) => `<li>${who(m.id, m.name)}<span class="num pl-val">${tally[m.id]}표</span><small class="muted">${esc(names(m.id).join(', '))}</small></li>`).join('')}</ul>`
      : '<div class="empty">투표 없음</div>';
    const now = `<p class="pl-line">${esc(v.current.text)} <span class="muted">(투표 ${v.current.voters}/${v.cap})</span></p>`;
    const results = v.results.length
      ? `<div class="pl-sub">지난 주 판정</div><ul class="pl-results">${v.results.map((r) => `<li><span class="muted num">${esc(r.label)}</span> <span>${r.final ? 'MVP' : '잠정 1등'} ${r.mvp.length ? r.mvp.map((m) => who(m.memberId, m.name)).join(' ') : '없음'}${r.mvpGainText ? ` <small class="num muted">${esc(r.mvpGainText)}</small>` : ''}</span><span class="pl-prophets">${r.final ? (r.prophets.length ? r.prophets.map((n) => `<span class="chip static"><span class="badge acc">예언자</span>${esc(n)}</span>`).join('') : '<small class="muted">맞힌 사람 없음</small>') : '<small class="muted">확정 대기 (목요일 2시 넥슨 확정 뒤)</small>'}</span></li>`).join('')}</ul>`
      : '';
    const board = v.prophets.length
      ? `<div class="pl-sub">예언자판</div><div class="chips">${v.prophets.map((p, i) => `<span class="chip static">${i === 0 ? '<span class="badge acc">최다</span>' : ''}${esc(p.name)}<small class="num">${p.count}회</small></span>`).join('')}</div>`
      : '';
    el.innerHTML = `<div class="chips pl-pick">${chips}</div>${form}${now}${voters}${results}${board}`;
    el.querySelectorAll('.pl-pick button').forEach((b) => { b.onclick = () => { picked = b.dataset.id; this.render(); }; });
    const input = $('voterName');
    if (input) input.oninput = () => { draft = input.value; };
    const btn = $('voteBtn');
    if (!btn || demo) return;
    btn.onclick = async () => {
      const name = $('voterName').value.trim();
      const msg = $('voteMsg');
      if (!picked) { msg.textContent = '선택한 멤버 없음'; msg.className = 'msg err'; return; }
      if (!name) { msg.textContent = '내 이름 필요 (친구에게 공개)'; msg.className = 'msg err'; $('voterName').focus(); return; }
      btn.disabled = true;
      try {
        voterName(name);
        setVotes(await api(`api/rooms/${code()}/votes`, 'POST', { name, pick: picked }, { 'X-Voter-Token': voterToken() }));
      } catch (e) { msg.textContent = ERRV[e.message] || '투표 실패'; msg.className = 'msg err'; btn.disabled = false; }
    };
  },
};
