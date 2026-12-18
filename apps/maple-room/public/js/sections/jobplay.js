// 직업 순위, 본캐 부캐, 패션왕, 연무장 (8c 나머지). 주 1회 받은 값 (collect/weekly.ts), 서버 derive/weekly-extra.ts 의 /account extra
// 직업 순위가 빈 응답인 주는 지난 값을 「지난 기록」 으로. 연무장은 리플레이를 등록한 멤버만
import { $, esc } from '../core.js';
import { account, waitHtml, personChip, num, shortDate } from '../account.js';
import { eok } from '../format.js';

const move = (n) => (n == null || n === 0 ? '' : `<small class="${n > 0 ? 'ac-up' : 'ac-down'}">${n > 0 ? num(n) + ' 상승' : num(-n) + ' 하락'}</small>`);
const rankDot = (i) => `<span class="ac-rank${i < 3 ? ' ac-m' + (i + 1) : ''}">${i + 1}</span>`;

function jobs(x) {
  const rows = x.jobRank.rows.filter((r) => !r.none);
  if (!rows.length) return '<div class="empty">아직 직업 순위가 없어요. 넥슨 조회가 남는 날 멤버마다 주 한 번 받아요</div>';
  return '<ol class="ac-list">' + rows.map((r, i) => {
    const tags = [r.world ? `<span class="badge">${esc(r.world)}</span>` : '', r.job ? `<span class="badge">${esc(r.job)}</span>` : '', r.stale ? '<span class="badge warn">지난 기록</span>' : ''].join('');
    const val = r.rank == null ? '<b>순위 없음</b><small>순위 밖이거나 집계 전</small>' : `<b>${num(r.rank)}위</b>${move(r.delta)}${r.d ? `<small>${shortDate(r.d)} 기준</small>` : ''}`;
    return `<li>${r.rank == null ? '<span class="ac-rank">-</span>' : rankDot(i)}<div class="ac-who">${personChip(r.memberId, r.name)}<div class="ac-tags">${tags}</div></div><span class="ac-val num">${val}</span></li>`;
  }).join('') + '</ol>' + news(rows.map((r) => r.news));
}

function alts(x) {
  const rows = x.alts.rows.filter((r) => r.role || r.growing);
  if (!rows.length) return '<div class="empty">아직 유니온 공격대 기록이 없어요</div>';
  return '<ul class="ac-list">' + rows.map((r) => {
    const role = r.role === 'alt' ? `<span class="badge acc">부캐</span><span class="badge">본캐 ${esc(r.main.cls)} Lv.${num(r.main.lv)}</span>` : r.role === 'main' ? '<span class="badge">본캐</span>' : '';
    const grow = r.growing ? `<span class="badge acc">부캐 키우는 중</span>` : '';
    const detail = esc(r.detail || '');
    return `<li><div class="ac-who">${personChip(r.memberId, r.name)}<div class="ac-tags">${role}${grow}</div></div><span class="ac-val num">${r.blocks != null ? `<b>블록 ${num(r.blocks)}</b>` : ''}${detail ? `<small>${detail}</small>` : ''}</span></li>`;
  }).join('') + '</ul>';
}

function fashion(x) {
  const rows = x.fashion.rows.filter((r) => r.weeks > 0);
  if (!rows.length) return '<div class="empty">아직 코디 기록이 없어요</div>';
  if (rows.every((r) => r.weeks < 2)) return '<div class="empty">갈아입은 주는 다음 주 기록부터 보여요</div>';
  const kings = new Set(x.fashion.kings);
  return '<ul class="ac-list">' + rows.map((r) => {
    const tags = [kings.has(r.memberId) ? '<span class="badge acc">패션왕</span>' : '', r.newThisWeek ? '<span class="badge">이번 주 새 옷</span>' : ''].join('');
    const added = r.added.length ? `<small>${esc(r.added.join(', '))}</small>` : '';
    return `<li><div class="ac-who">${personChip(r.memberId, r.name)}<div class="ac-tags">${tags}</div></div><span class="ac-val num"><b>${num(r.changes)}번</b>${added}</span></li>`;
  }).join('') + '</ul><p class="sec-note">최근 8주 중 앞 주와 장착 캐시 장비가 달랐던 주의 수</p>';
}

function practice(x) {
  const on = x.practice.rows.filter((r) => r.dps != null);
  const off = x.practice.rows.filter((r) => r.dps == null);
  if (!on.length) return '<div class="empty">연무장에서 리플레이를 등록하면 참가해요</div>';
  const lead = new Set(x.practice.leader);
  return '<ol class="ac-list">' + on.map((r, i) => {
    const tags = [lead.has(r.memberId) ? '<span class="badge acc">딜 1등</span>' : '', r.fresh ? '<span class="badge">이번 주 새 기록</span>' : '', ...r.skills.slice(0, 2).map((s) => `<span class="badge">${esc(s.name)} ${num(s.pct)}%</span>`)].join('');
    return `<li>${rankDot(i)}<div class="ac-who">${personChip(r.memberId, r.name)}<div class="ac-tags">${tags}</div></div><span class="ac-val num"><b>초당 ${eok(r.dps / 1e8)}</b><small>${shortDate(r.date)} 등록, ${num(r.seconds)}초</small></span></li>`;
  }).join('') + '</ol>' + (off.length ? `<p class="sec-note">리플레이 없음: ${off.map((r) => esc(r.name)).join(', ')}</p>` : '');
}

const news = (lines) => {
  const l = lines.filter(Boolean);
  return l.length ? `<ul class="jp-news">${l.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
};

export default {
  html: '<section id="jobplayBox" data-group="경쟁" data-tab="직업"><div class="sec-head"><h2>직업 순위와 연무장</h2><span class="badge">주 1회</span></div><div id="jobplayWait"></div><div id="jobplay"></div><p class="sec-note">넥슨 조회가 남는 날에만 멤버마다 주 한 번 받아요</p></section>',
  render() {
    const d = account();
    const wait = waitHtml(d);
    $('jobplayWait').innerHTML = wait || '';
    const el = $('jobplay');
    if (wait || !d.extra) { el.innerHTML = ''; return; }
    const x = d.extra;
    el.innerHTML = `<h3 class="ac-sub">월드 안 직업 순위</h3>${jobs(x)}<h3 class="ac-sub">연무장 딜</h3>${practice(x)}<h3 class="ac-sub">본캐와 부캐</h3>${alts(x)}<h3 class="ac-sub">패션왕</h3>${fashion(x)}`;
  },
};
