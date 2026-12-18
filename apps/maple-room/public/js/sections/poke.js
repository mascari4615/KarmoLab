// 찌르기 (B1). 오늘 아직 안 오른 멤버를 찌름. 보기 링크로도 됨 (기기 토큰), 글은 없이 수만
// 같은 기기 같은 멤버 하루 1번, 기기당 하루 10번. 찔린 뒤 그날 오르면 「찔리고 일어남」 (소식에도 섞임, comments.js)
// 값은 서버 /social 묶음의 poke (src/routes/social.ts, src/derive/poke.ts). 이름은 전부 esc()
import { $, esc, isDemo } from '../core.js';
import { colorById } from '../derived.js';
import { socialData, socialPost, errText } from '../social.js';
import { md, num, tidy } from '../format.js';

const ERR = {
  already: '오늘 이미 찔렀어요',
  already_up: '오늘 벌써 올랐어요',
  device_limit: '오늘은 10번까지 찌를 수 있어요',
  season_ended: '시즌이 끝나 찌르기를 닫았어요',
};

export default {
  html: '<section id="pokeBox" data-group="주간" data-fold="play" data-tab="찌르기"><div class="sec-head"><h2>찌르기</h2><span class="badge hide" id="wpPokeTop"></span></div><p class="sec-note">오늘 아직 안 오른 친구를 찔러 깨워요. 한 사람에게 하루 한 번</p><div id="wpPoke"></div></section>',
  render() {
    const el = $('wpPoke');
    const top = $('wpPokeTop');
    const s = socialData();
    if (!s || s.error || !s.poke) { el.innerHTML = `<div class="empty">${s ? '찌르기판을 못 받았어요' : '불러오는 중이에요'}</div>`; top.classList.add('hide'); return; }
    if (!s.members.length) { el.innerHTML = '<div class="empty">멤버가 생기면 찌를 수 있어요</div>'; top.classList.add('hide'); return; }
    const demo = isDemo();
    const p = s.poke;
    const total = p.rows.reduce((a, r) => a + r.today, 0);
    top.textContent = total ? `오늘 ${num(total)}번` : '';
    top.classList.toggle('hide', !total);
    // 시즌 끝날이 지나면 닫힘 (서버가 끝날까지 자른 기록이라 오늘 오름을 볼 수 없음, 점검 8차 중1)
    const closed = !!p.closed;
    const rows = p.rows.map((r) => {
      const state = closed ? ''
        : r.up ? '<span class="badge">오늘 오름</span>'
        : r.mine ? '<span class="badge acc">찔렀어요</span>'
        : `<button type="button" class="small primary" data-poke="${esc(r.memberId)}"${demo ? ' disabled' : ''}>찌르기</button>`;
      const note = closed ? '' : r.today ? `오늘 ${r.today}명이 찔렀어요` : r.up ? '' : '아직 아무도 안 찔렀어요';
      return `<li><span class="wp-who"><i style="background:${colorById(r.memberId)}"></i>${esc(r.name)}</span><span class="wp-note muted">${note}${r.week ? `<small class="num"> 7일 ${r.week}번</small>` : ''}</span>${state}</li>`;
    }).join('');
    const woke = p.woke.length
      ? `<ul class="wp-woke">${p.woke.map((w) => `<li><span class="muted num">${md(w.d)}</span><span>${esc(tidy(w.text))}</span></li>`).join('')}</ul>`
      : '<p class="pl-line">찔린 날 오르면 여기에 찔리고 일어남 이 남아요</p>';
    el.innerHTML = `<ul class="wp-pokes">${rows}</ul><p class="msg" id="wpPokeMsg">${closed ? `시즌이 ${md(p.seasonEnd)}에 끝나 찌르기를 닫았어요. 새 시즌을 열면 다시 찌를 수 있어요` : demo ? '모의 방은 찌르기를 받지 않아요' : ''}</p><div class="pl-sub">찔리고 일어남 <small class="muted">최근 7일</small></div>${woke}`;
    if (demo || closed) return;
    el.querySelectorAll('[data-poke]').forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        try { await socialPost('poke', { to: b.dataset.poke }); }
        catch (e) { const msg = $('wpPokeMsg'); msg.textContent = ERR[e.message] || errText(e, '못 찔렀어요'); msg.className = 'msg err'; b.disabled = false; }
      };
    });
  },
};
