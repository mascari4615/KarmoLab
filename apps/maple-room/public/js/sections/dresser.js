// 주간 베스트 드레서 (2차 B22). 멤버 코디 (입은 캐시 장비) 를 나란히 두고 한 주 내내 친구 표를 받음
// 코디는 주간 계정 수집이 이미 부르는 캐시 장비 응답 (넥슨 추가 0), 표는 MVP 투표와 같은 기기 토큰 (src/routes/dresser.ts)
// 보기 링크도 투표 가능. 모의 방은 보기만. 이름과 장비 이름은 전부 esc()
// 모양은 css/sections/dresser.css (dr- 접두)
import { $, esc, state, api, isDemo, demoQuery, code, render } from '../core.js';
import { voterToken, voterName } from '../play.js';
import { faceAvatar } from '../face.js';
import { md, num } from '../format.js';

const ERR = { rate_limit: '잠시 뒤에 다시 눌러 주세요', new_voter_limit: '이 회선에서는 이번 주 새 투표를 더 받을 수 없어요', voters_full: '이번 주 투표자가 가득 찼어요', no_outfit: '아직 코디 기록이 없는 멤버예요', few_members: '코디가 있는 멤버가 둘 이상일 때 열려요', bad_request: '내 이름은 12자 안의 글자와 숫자로 넣어 주세요' };

let cur = { key: '', data: null, pick: '', draft: null };

const roomId = () => (isDemo() ? 'demo' + demoQuery() : code());
const keyOf = () => roomId() + '|' + state.room.refreshedAt + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '')).join(',');

function load() {
  const key = keyOf();
  if (cur.key === key) return cur.data;
  const keep = cur.key.split('|')[0] === roomId() ? cur.data : null;
  cur = { key, data: keep, pick: '', draft: null };
  api(isDemo() ? 'api/demo/dresser' + demoQuery() : `api/rooms/${code()}/dresser`, 'GET', undefined, { 'X-Voter-Token': voterToken() })
    .then((d) => { if (cur.key === key) { cur.data = d; render(); } })
    .catch(() => { if (cur.key === key) { cur.data = { error: true }; render(); } });
  return keep;
}

const member = (id) => state.room.members.find((m) => m.id === id);

function card(r, d) {
  const m = member(r.memberId) || { id: r.memberId, name: r.name };
  const lead = d.leaders.includes(r.memberId) && d.voters > 0;
  const picked = (cur.pick || d.mine?.pick) === r.memberId;
  const items = r.none
    ? '<p class="dr-none">코디는 주간 수집 뒤에 보여요</p>'
    : `<ul class="dr-items">${r.items.map((x) => `<li><small>${esc(x.p)}</small>${esc(x.n)}</li>`).join('')}${r.more ? `<li class="muted">외 ${num(r.more)}</li>` : ''}</ul>`;
  const btn = r.none ? '' : `<button type="button" class="chip dr-pick${picked ? '' : ' off'}" data-dr="${esc(r.memberId)}" aria-pressed="${picked}"${isDemo() ? ' disabled' : ''}>${picked ? '내 표' : '이 코디'}</button>`;
  return `<li class="dr-card${lead ? ' lead' : ''}">${faceAvatar(m, null)}<div class="dr-body"><div class="dr-head"><b>${esc(r.name)}</b>${lead ? '<span class="badge acc">1등</span>' : ''}<span class="dr-votes num">${num(r.votes)}표</span></div>${items}${r.d ? `<small class="muted">${esc(md(r.d))} 기준</small>` : ''}</div>${btn}</li>`;
}

function draw(el) {
  const d = load();
  if (!d || d.error) { el.innerHTML = `<div class="empty">${d ? '드레서 판을 못 받았어요' : '불러오는 중이에요'}</div>`; return; }
  $('drTop').textContent = d.voters ? `${num(d.voters)}명 투표` : '투표 전';
  const list = `<ul class="dr-list">${d.rows.map((r) => card(r, d)).join('')}</ul>`;
  const form = d.canVote
    ? `<div class="row pl-form dr-form"><input id="drName" maxlength="12" placeholder="내 이름 (12자)" autocomplete="nickname" value="${esc(cur.draft ?? (d.mine?.name || voterName()))}"><button id="drVote" class="primary small"${isDemo() ? ' disabled' : ''}>${d.mine ? '다시 고르기' : '투표'}</button></div>`
    : '<p class="pl-line">코디 기록이 있는 멤버가 둘 이상이면 투표가 열려요</p>';
  const nameOf = (id) => member(id)?.name ?? d.rows.find((r) => r.memberId === id)?.name ?? '';
  const past = d.past.length ? `<div class="pl-sub">지난 주 베스트 드레서</div><ul class="dr-past">${d.past.map((p) => `<li><small class="muted num">${esc(md(p.week))} 주</small> ${p.winners.length ? p.winners.map((id) => `<b>${esc(nameOf(id))}</b>`).join(', ') : '<span class="muted">없음</span>'} <small class="muted num">${num(p.voters)}표</small></li>`).join('')}</ul>` : '';
  el.innerHTML = `${list}${form}<p class="msg" id="drMsg" aria-live="polite">${isDemo() ? '모의 방은 투표를 받지 않아요' : ''}</p>${past}`;
  el.querySelectorAll('[data-dr]').forEach((b) => { b.onclick = () => { cur.pick = b.dataset.dr; cur.draft = $('drName')?.value ?? null; draw(el); }; });
  const name = $('drName');
  if (name) name.oninput = () => { cur.draft = name.value; };
  const btn = $('drVote');
  if (!btn || isDemo()) return;
  btn.onclick = async () => {
    const msg = $('drMsg');
    const who = $('drName').value.trim();
    const pick = cur.pick || d.mine?.pick;
    if (!pick) { msg.textContent = '마음에 드는 코디를 먼저 골라 주세요'; msg.className = 'msg err'; return; }
    if (!who) { msg.textContent = '내 이름을 넣어 주세요'; msg.className = 'msg err'; $('drName').focus(); return; }
    btn.disabled = true;
    try {
      voterName(who);
      cur.data = await api(`api/rooms/${code()}/dresser`, 'POST', { name: who, pick }, { 'X-Voter-Token': voterToken() });
      cur.pick = '';
      cur.draft = null;
      draw(el);
      $('drMsg').textContent = '투표했어요';
    } catch (e) {
      msg.textContent = ERR[e.message] || '투표하지 못했어요';
      msg.className = 'msg err';
      btn.disabled = false;
    }
  };
}

export default {
  html: '<section id="dresserBox" data-group="주간"><div class="sec-head"><h2>베스트 드레서</h2><span class="badge" id="drTop"></span></div><p class="sec-note">이번 주 가장 멋진 코디에 한 표. 목요일부터 일주일, 같은 기기는 다시 고를 수 있어요</p><div id="dresser"></div></section>',
  render() {
    if (!state.room) return;
    draw($('dresser'));
  },
};
