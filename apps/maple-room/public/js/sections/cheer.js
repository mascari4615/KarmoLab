// 응원 한 번 (34), 잠수 현상금 (N7), 내일 몇 퍼센트 (37). 보기 링크로도 쓸 수 있음 (기기 토큰 + 내 이름)
// 응원은 기기당 대상당 하루 한 번. 예측은 내일 하루 증가 % (레벨 % 단위) 를 오늘 안에, 같은 기기는 고치기
// 값은 서버 /social (src/routes/social.ts). 이름과 문구는 전부 esc()
import { $, esc, isDemo } from '../core.js';
import { who, colorById } from '../derived.js';
import { voterName } from '../play.js';
import { socialData, socialPost, errText, md } from '../social.js';

let target = '';
let draftName = null;
let draftPct = '';

const pct = (n) => `${Number(n).toFixed(1).replace(/\.0$/, '')}%`;

export default {
  html: '<section id="cheerBox" data-group="주간" data-fold="play" data-tab="응원"><div class="sec-head"><h2>응원과 내일 예측</h2><span class="badge hide" id="scCheerTop"></span></div><div id="scCheer"></div></section>',
  render() {
    const el = $('scCheer');
    const s = socialData();
    if (!s || s.error) { el.innerHTML = `<div class="empty">${s ? '놀이판 받기 실패' : '불러오는 중'}</div>`; $('scCheerTop').classList.add('hide'); return; }
    if (!s.members.length) { el.innerHTML = '<div class="empty">멤버 없음</div>'; return; }
    const demo = isDemo();
    const c = s.cheer;
    $('scCheerTop').textContent = c.top.length ? `응원 1등 ${c.top.map((t) => t.name).join(', ')}` : '';
    $('scCheerTop').classList.toggle('hide', !c.top.length);
    const counts = Object.fromEntries(c.rows.map((r) => [r.memberId, r.count]));
    const chips = s.members.map((m) => {
      const done = c.mine.includes(m.id);
      return `<button type="button" class="chip${done ? ' off' : ''}" data-cheer="${esc(m.id)}" aria-pressed="${done}"${demo || done ? ' disabled' : ''}><i style="background:${colorById(m.id)}"></i>${esc(m.name)}${counts[m.id] ? `<small class="num">${counts[m.id]}</small>` : ''}${done ? '<small>보냄</small>' : ''}</button>`;
    }).join('');
    const bounty = c.bounties.length
      ? `<ul class="sc-list">${c.bounties.map((b) => `<li><div class="sc-pair">${who(b.memberId, b.name)}<span class="badge ${b.returned ? 'acc' : 'warn'}">${b.returned ? '귀환' : '현상금'} ${b.bounty}</span></div><p class="pl-line">${esc(b.text)}</p></li>`).join('')}</ul>`
      : '<div class="empty">잠수 멤버 없음 (3일 초과 기준)</div>';
    // 예측
    const p = s.predict;
    if (!target || !s.members.some((m) => m.id === target)) target = s.members[0].id;
    const mineFor = p.open.find((x) => x.mine && x.to === target);
    const name = (id) => s.members.find((m) => m.id === id)?.name || '';
    const pickChips = s.members.map((m) => `<button type="button" class="chip${target === m.id ? '' : ' off'}" data-pt="${esc(m.id)}" aria-pressed="${target === m.id}"><i style="background:${colorById(m.id)}"></i>${esc(m.name)}</button>`).join('');
    const open = p.open.length
      ? `<ul class="pl-votes">${p.open.map((x) => `<li>${who(x.to, name(x.to))}<span class="num pl-val">${pct(x.pct)}</span><small class="muted">${esc(x.name)}${x.mine ? ' (나)' : ''}</small></li>`).join('')}</ul>`
      : `<div class="empty">${md(p.day)} 예측 없음</div>`;
    const board = p.board.length
      ? `<div class="chips sc-wrap">${p.board.map((b, i) => `<span class="chip static">${i === 0 ? '<span class="badge acc">예측왕</span>' : ''}${esc(b.name)}<small class="num">오차 ${pct(b.avgErr)} (${b.n}번)</small></span>`).join('')}</div>`
      : '<p class="pl-line">예측왕 없음 (판정 2번부터)</p>';
    const recent = p.recent.length
      ? `<ul class="pl-votes">${p.recent.slice(0, 6).map((r) => `<li><span class="muted num">${md(r.day)}</span>${who(r.to, r.toName)}<span class="num pl-val">${pct(r.pct)} / 실제 ${pct(r.actual)}</span><small class="muted">${esc(r.name)}, 오차 ${pct(r.err)}</small></li>`).join('')}</ul>`
      : '';
    // 시즌 끝날 뒤 날은 판정할 기록이 없어 예측을 닫음 (점검 8차 중1)
    const form = p.closed
      ? `<p class="msg">시즌 종료 (${md(p.seasonEnd)})</p>`
      : `<div class="chips sc-wrap">${pickChips}</div><div class="row pl-form"><input id="scPredPct" type="number" inputmode="decimal" min="0" max="${s.rules.predictMax}" step="0.1" placeholder="예: 35.5" value="${esc(draftPct || (mineFor ? mineFor.pct : ''))}"><button id="scPredBtn" class="primary small"${demo ? ' disabled' : ''}>${mineFor ? '고치기' : '예측'}</button></div>`
        + `<p class="msg" id="scPredMsg">${demo ? '모의 방 예측 불가' : ''}</p>${open}`;
    el.innerHTML = `<div class="row pl-form"><input id="scName" maxlength="12" placeholder="내 이름 (12자)" autocomplete="nickname" value="${esc(draftName ?? voterName())}"></div>`
      + `<div class="pl-sub">응원 <small class="muted">1인당 하루 한 번, 숫자 = 최근 7일</small></div><div class="chips sc-wrap">${chips}</div><p class="msg" id="scCheerMsg">${demo ? '모의 방 응원 불가' : ''}</p>`
      + `<div class="pl-sub">잠수 현상금</div>${bounty}`
      + `<div class="pl-sub">내일 (${md(p.day)}) 성장 예측 <small class="muted">한 레벨 = 100%. 자정 마감, 수정 가능</small></div>`
      + form
      + `<div class="pl-sub">최근 7일 예측판</div>${board}${recent}`;
    const nameEl = $('scName');
    nameEl.oninput = () => { draftName = nameEl.value; };
    const ask = (msgEl) => {
      const n = nameEl.value.trim();
      if (!n) { msgEl.textContent = '내 이름 필요 (친구에게 공개)'; msgEl.className = 'msg err'; nameEl.focus(); return null; }
      voterName(n);
      return n;
    };
    el.querySelectorAll('[data-pt]').forEach((b) => { b.onclick = () => { target = b.dataset.pt; draftPct = ''; this.render(); }; });
    if (!p.closed) $('scPredPct').oninput = (e) => { draftPct = e.target.value; };
    if (demo) return;
    el.querySelectorAll('[data-cheer]').forEach((b) => {
      b.onclick = async () => {
        const msg = $('scCheerMsg');
        const n = ask(msg);
        if (!n) return;
        b.disabled = true;
        try { await socialPost('cheer', { name: n, to: b.dataset.cheer }); }
        catch (e) { msg.textContent = errText(e, '응원 보내기 실패'); msg.className = 'msg err'; b.disabled = false; }
      };
    });
    if (p.closed) return;
    $('scPredBtn').onclick = async () => {
      const msg = $('scPredMsg');
      const n = ask(msg);
      if (!n) return;
      const v = Number($('scPredPct').value);
      if (!$('scPredPct').value || !Number.isFinite(v) || v < 0 || v > s.rules.predictMax) { msg.textContent = `범위 밖 숫자 (0~${s.rules.predictMax})`; msg.className = 'msg err'; return; }
      $('scPredBtn').disabled = true;
      try { await socialPost('predict', { name: n, to: target, pct: v, day: p.day }); draftPct = ''; }
      catch (e) { msg.textContent = errText(e, '예측 저장 실패'); msg.className = 'msg err'; $('scPredBtn').disabled = false; }
    };
  },
};
