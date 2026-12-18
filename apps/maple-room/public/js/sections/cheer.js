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
    if (!s || s.error) { el.innerHTML = `<div class="empty">${s ? '놀이판을 못 받았어요' : '불러오는 중이에요'}</div>`; $('scCheerTop').classList.add('hide'); return; }
    if (!s.members.length) { el.innerHTML = '<div class="empty">멤버가 생기면 응원할 수 있어요</div>'; return; }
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
      : '<div class="empty">사흘 넘게 쉬는 멤버가 없어요. 잠수가 길어지면 현상금이 쌓이고 응원이 보태져요</div>';
    // 예측
    const p = s.predict;
    if (!target || !s.members.some((m) => m.id === target)) target = s.members[0].id;
    const mineFor = p.open.find((x) => x.mine && x.to === target);
    const name = (id) => s.members.find((m) => m.id === id)?.name || '';
    const pickChips = s.members.map((m) => `<button type="button" class="chip${target === m.id ? '' : ' off'}" data-pt="${esc(m.id)}" aria-pressed="${target === m.id}"><i style="background:${colorById(m.id)}"></i>${esc(m.name)}</button>`).join('');
    const open = p.open.length
      ? `<ul class="pl-votes">${p.open.map((x) => `<li>${who(x.to, name(x.to))}<span class="num pl-val">${pct(x.pct)}</span><small class="muted">${esc(x.name)}${x.mine ? ' (나)' : ''}</small></li>`).join('')}</ul>`
      : `<div class="empty">${md(p.day)} 예측이 아직 없어요. 첫 예측을 넣어 보세요</div>`;
    const board = p.board.length
      ? `<div class="chips sc-wrap">${p.board.map((b, i) => `<span class="chip static">${i === 0 ? '<span class="badge acc">예측왕</span>' : ''}${esc(b.name)}<small class="num">오차 ${pct(b.avgErr)} (${b.n}번)</small></span>`).join('')}</div>`
      : '<p class="pl-line">두 번 넘게 맞혀 본 사람이 생기면 예측왕이 나와요</p>';
    const recent = p.recent.length
      ? `<ul class="pl-votes">${p.recent.slice(0, 6).map((r) => `<li><span class="muted num">${md(r.day)}</span>${who(r.to, r.toName)}<span class="num pl-val">${pct(r.pct)} / 실제 ${pct(r.actual)}</span><small class="muted">${esc(r.name)}, 오차 ${pct(r.err)}</small></li>`).join('')}</ul>`
      : '';
    // 시즌 끝날 뒤 날은 판정할 기록이 없어 예측을 닫음 (점검 8차 중1)
    const form = p.closed
      ? `<p class="msg">시즌이 ${md(p.seasonEnd)}에 끝나 내일 예측을 닫았어요. 새 시즌을 열면 다시 넣을 수 있어요</p>`
      : `<div class="chips sc-wrap">${pickChips}</div><div class="row pl-form"><input id="scPredPct" type="number" inputmode="decimal" min="0" max="${s.rules.predictMax}" step="0.1" placeholder="예: 35.5" value="${esc(draftPct || (mineFor ? mineFor.pct : ''))}"><button id="scPredBtn" class="primary small"${demo ? ' disabled' : ''}>${mineFor ? '고치기' : '예측'}</button></div>`
        + `<p class="msg" id="scPredMsg">${demo ? '모의 방은 예측을 받지 않아요. 판정 모양만 볼 수 있어요' : ''}</p>${open}`;
    el.innerHTML = `<div class="row pl-form"><input id="scName" maxlength="12" placeholder="내 이름 (12자)" autocomplete="nickname" value="${esc(draftName ?? voterName())}"></div>`
      + `<div class="pl-sub">응원 한 번 <small class="muted">누르면 바로 보냄. 한 사람에게 하루 한 번, 최근 7일 받은 수</small></div><div class="chips sc-wrap">${chips}</div><p class="msg" id="scCheerMsg">${demo ? '모의 방은 응원을 받지 않아요' : ''}</p>`
      + `<div class="pl-sub">잠수 현상금</div>${bounty}`
      + `<div class="pl-sub">내일 (${md(p.day)}) 몇 퍼센트 오를까 <small class="muted">한 레벨 = 100%. 오늘 밤 12시까지, 다시 넣으면 고침</small></div>`
      + form
      + `<div class="pl-sub">최근 7일 예측판</div>${board}${recent}`;
    const nameEl = $('scName');
    nameEl.oninput = () => { draftName = nameEl.value; };
    const ask = (msgEl) => {
      const n = nameEl.value.trim();
      if (!n) { msgEl.textContent = '내 이름을 먼저 넣어 주세요 (친구들이 누가 했는지 봐요)'; msgEl.className = 'msg err'; nameEl.focus(); return null; }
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
        catch (e) { msg.textContent = errText(e, '응원을 못 보냈어요'); msg.className = 'msg err'; b.disabled = false; }
      };
    });
    if (p.closed) return;
    $('scPredBtn').onclick = async () => {
      const msg = $('scPredMsg');
      const n = ask(msg);
      if (!n) return;
      const v = Number($('scPredPct').value);
      if (!$('scPredPct').value || !Number.isFinite(v) || v < 0 || v > s.rules.predictMax) { msg.textContent = `0~${s.rules.predictMax} 사이 숫자로 넣어 주세요`; msg.className = 'msg err'; return; }
      $('scPredBtn').disabled = true;
      try { await socialPost('predict', { name: n, to: target, pct: v, day: p.day }); draftPct = ''; }
      catch (e) { msg.textContent = errText(e, '예측을 못 넣었어요'); msg.className = 'msg err'; $('scPredBtn').disabled = false; }
    };
  },
};
