// 시즌 성향 클럽 (아이디어 47). 꾸준형, 몰아치기형, 주말형, 스펙형에 누가 들었나
// 값은 서버 /clubs (src/derive/clubs.ts). 시즌 14일 전이면 안내 문장만. 탭은 결산에 묶임 (data-notab)
// 모양은 css/sections/share.css (sh- 접두) + app.css 공용 클래스
import { $, esc, state, api, isDemo, demoUrl, demoRoomId, code, render, dataKey } from '../core.js';
import { personChip } from '../derived.js';

let cur = { key: '', data: null };
const roomId = () => (isDemo() ? demoRoomId() : code());
const keyOf = () => roomId() + '|' + dataKey() + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '') + m.series.length).join(',');

function clubs() {
  const key = keyOf();
  if (cur.key === key) return cur.data;
  const keep = cur.key.split('|')[0] === roomId() ? cur.data : null;
  cur = { key, data: keep };
  api(isDemo() ? demoUrl('api/demo/clubs') : `api/rooms/${code()}/clubs`)
    .then((d) => { if (cur.key === key) { cur.data = d; render(); } })
    .catch(() => { if (cur.key === key) { cur.data = { error: true }; render(); } });
  return keep;
}

const pct = (x) => (x == null ? '-' : Math.round(x * 100) + '%');

export default {
  html: '<section id="clubsBox" data-group="기록" data-notab><div class="sec-head"><h2>성향 클럽</h2><span class="badge" id="clubsRange"></span></div><div id="clubs"></div></section>',
  render() {
    const el = $('clubs');
    const d = state.room ? clubs() : null;
    $('clubsRange').textContent = d && !d.error ? `시즌 ${d.seasonDays}일째` : '';
    if (!d) { el.innerHTML = '<div class="empty">계산 중</div>'; return; }
    if (d.error) { el.innerHTML = '<div class="empty">클럽 받기 실패</div>'; return; }
    // 시즌은 길어도 고른 기간이 짧으면 기간 문구 (점검 7차 중2: 7일 칩에서 「지금 7일째」 로 보였음)
    if (d.hidden) {
      const short = d.period?.source === 'viewer' && d.seasonDays >= 14;
      el.innerHTML = short ? `<div class="empty">기간 14일 초과부터 (현재 ${esc(d.windowDays)}일)</div>` : `<div class="empty">시즌 14일째부터 (현재 ${esc(d.seasonDays)}일째)</div>`;
      return;
    }
    const byId = new Map(d.members.map((m) => [m.memberId, m]));
    const cards = d.clubs.map((c) => {
      const who = c.memberIds.map((id) => {
        const m = byId.get(id);
        const s = m.stats;
        const hint = c.key === 'steady' ? pct(s.growthRatio) : c.key === 'weekend' ? pct(s.weekendShare) : c.key === 'burst' ? (s.cv == null ? '' : s.cv.toFixed(1)) : '';
        return personChip(id, m.name, hint ? ` <small>${esc(hint)}</small>` : '');
      }).join('');
      return `<div class="sh-club${c.memberIds.length ? '' : ' none'}"><b>${esc(c.label)}</b><small>${esc(c.rule)}</small><div class="sh-who">${who || '<span class="muted">아직 없음</span>'}</div></div>`;
    }).join('');
    const free = d.members.filter((m) => !m.club);
    el.innerHTML = `<div class="sh-clubs">${cards}</div>`
      + (free.length ? `<p class="sec-note">무소속: ${free.map((m) => esc(m.name) + (m.days < 7 ? ' <small>기록 7일 미만</small>' : '')).join(', ')}</p>` : '')
      + '<p class="sec-note">여러 클럽 조건 충족 시 문턱 초과 폭이 가장 큰 클럽. 숙제형, 올빼미형은 자료 대기</p>';
  },
};
