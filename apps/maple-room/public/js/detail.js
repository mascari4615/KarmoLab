// 캐릭터 상세 첫 탭 「요약」 의 모양 (자료는 서버 summary 탭, derive/member-summary.ts. 넥슨 호출 0, 상세 몫 안 씀)
// - 요약 지표 8칸, 공식 랭킹 4종, 이력 (길드, 월드, 유니온), 요일 패턴, 유사 레벨 레이더
// - 모양은 css/sections/detail-summary.css (ds- 접두). 숫자와 날짜는 format.js 만
import { esc, state, COLORS } from './core.js';
import { md, num, signed, tidy } from './format.js';

const empty = (text) => `<div class="empty">${esc(text)}</div>`;
// 서버 값의 날짜 (YYYY-MM-DD) 만 「12/17」 로
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
// 해가 다른 날짜는 해를 붙임 (방 기준 오늘의 해와 비교)
let year = null;
const dayText = (v) => (isDay(v) ? md(v, year) : v);
const subText = (s) => tidy(String(s ?? '').replace(/\d{4}-\d{2}-\d{2}/g, (d) => md(d, year)));
const colorById = (id) => {
  const i = state.room ? state.room.members.findIndex((m) => m.id === id) : -1;
  return COLORS[Math.max(0, i) % COLORS.length];
};

// 위계 (개편 6, 첫 화면 리그 판과 같은 순서): 방 안 순위, 시즌 누적, 평균 일일을 큰 줄 하나로 먼저, 나머지 다섯은 작은 격자
const LEAD_STATS = ['rank', 'season', 'avg'];
const cell = (s) => `<div class="ds-cell${s.value == null ? ' ds-wait' : ''}"><small>${esc(s.label)}</small><b class="num${s.tone ? ' ds-' + s.tone : ''}">${esc(s.value == null ? '아직' : subText(dayText(s.value)))}</b><small>${esc(subText(s.value == null ? s.note : s.sub))}</small></div>`;

function statsHtml(d) {
  const lead = LEAD_STATS.map((k) => d.stats.find((s) => s.key === k)).filter(Boolean);
  // 휴식일 칸: 경험치가 줄어든 날 (서버 weekday.lossDays) 도 적어 휴식 + 성장 + 줄어든 날 = 판정 일수가 맞게 (점검 6차)
  const loss = Number(d.weekday?.lossDays || 0);
  const rest = d.stats.filter((s) => !lead.includes(s)).map((s) => (s.key === 'rest' && s.value != null && loss > 0 ? { ...s, sub: `${s.sub}, 줄어든 날 ${loss}일` } : s));
  return `${lead.length ? `<div class="ds-stats ds-lead">${lead.map(cell).join('')}</div>` : ''}<div class="ds-stats">${rest.map(cell).join('')}</div>${d.fill ? `<p class="sec-note ds-fill">${esc(d.fill)}</p>` : ''}`;
}

function ranksHtml(r) {
  if (r.pending) return `<h3>공식 랭킹</h3>${empty('주간 수집 뒤에 보여요 (멤버마다 주 1번, 금~수 중 하루)')}`;
  const rows = r.rows.map((x) => {
    const delta = x.delta == null || x.delta === 0 ? '' : `<small class="${x.delta > 0 ? 'ds-up' : 'ds-down'}">${x.delta > 0 ? '▲' : '▼'}${esc(num(Math.abs(x.delta)))}</small>`;
    return `<div class="ds-cell"><small>${esc(x.label)}</small><b class="num">${x.missing ? '다음 주간 수집 뒤' : x.rank == null ? '순위 밖이나 값 없음' : esc(num(x.rank)) + '위'} ${delta}</b><small>${esc(x.extra ? tidy(x.extra) : '')}</small></div>`;
  }).join('');
  return `<h3>공식 랭킹</h3><div class="ds-stats ds-ranks">${rows}</div><p class="sec-note">${esc(md(r.rankDate))} 기준 (주간 수집, ${esc(md(r.week))} 주)${r.prevWeek ? `. 화살표는 ${esc(md(r.prevWeek))} 주 대비` : '. 앞 주 기록이 생기면 변화도 보여요'}</p>`;
}

function changesHtml(c) {
  const groups = c.groups.map((g) => {
    if (g.current == null) return `<li><span class="ds-k">${esc(g.label)}</span><small>기록 없음 (새 갱신부터 남아요)</small></li>`;
    // 유니온 레벨만 숫자 쉼표. 길드, 월드 이름은 글자 그대로 (이름 속 숫자에 쉼표가 붙지 않게)
    const val = (v) => (g.kind === 'union' ? num(v) : v);
    const head = `<span class="ds-k">${esc(g.label)}</span><b>${esc(val(g.current))}</b><small>${esc(md(g.since, year))}부터 ${g.rows.length ? `${g.rows.length + g.more}번 바뀜` : '변경 없음'}</small>`;
    const rows = g.rows.map((r) => `<li><span class="num">${esc(md(r.d, year))}</span><span>${esc(val(r.from))} → <b>${esc(val(r.to))}</b></span></li>`).join('');
    return `<li>${head}${rows ? `<ol class="ds-chg">${rows}${g.more ? `<li><small>그 전 ${esc(g.more)}번</small></li>` : ''}</ol>` : ''}</li>`;
  }).join('');
  const held = c.held.map((h) => `${h.field}: ${h.reason}`).join(' ');
  return `<h3>이력 (바뀐 날만)</h3><ul class="ds-hist">${groups}</ul><p class="sec-note">보류. ${esc(held)}</p>`;
}

function weekdayHtml(w) {
  if (!w.days) return `<h3>요일 패턴</h3>${empty(w.note || '이어진 이틀 기록이 생기면 보여요')}`;
  const bars = w.rows.map((r) => `<div class="ds-wd${r.label === w.best ? ' on' : ''}"><span class="ds-bar"><i style="height:${r.share == null ? 0 : Math.max(2, r.share)}%"></i></span><b>${esc(r.label)}</b><small class="num">${esc(r.avgText ?? '-')}</small></div>`).join('');
  return `<h3>요일 패턴</h3><div class="ds-week" role="img" aria-label="요일별 평균 하루 증가">${bars}</div><p class="sec-note">최근 8주, 전날도 기록이 있는 날의 평균 하루 증가 (${esc(w.days)}일).${w.note ? ' ' + esc(w.note) : w.best ? ` 가장 많이 오르는 요일은 ${esc(w.best)}요일` : ''}</p>`;
}

function radarHtml(r) {
  if (r.hidden) return `<h3>비슷한 레벨과 능력 비교</h3>${empty(r.reason + ' 보여요')}`;
  const chips = [r.me, ...r.peers].map((p, i) => `<span class="chip static"><i style="background:${colorById(p.id)}"></i>${esc(p.name)} <small>${p.lv != null ? 'Lv.' + esc(p.lv) : ''}${i ? ` (${esc(signed(p.lv - r.me.lv))})` : ''}</small></span>`).join('');
  return `<h3>비슷한 레벨과 능력 비교</h3><div class="chips ds-peers">${chips}</div><svg id="dsRadar" class="ds-radar" role="img" aria-label="비슷한 레벨 두 명과 겹친 능력 비교 방사형 그림"></svg><p class="sec-note">방 안에서 레벨이 가장 가까운 두 명. 방 1등이 100 인 능력 비교와 같은 값</p>`;
}

/** 요약 탭 본문 */
export const summaryHtml = (d) => (year = d.today ? +d.today.slice(0, 4) : null, `${statsHtml(d)}${ranksHtml(d.ranks)}${radarHtml(d.radar)}${weekdayHtml(d.weekday)}${changesHtml(d.changes)}<p class="sec-note ds-quota">요약과 히스토리는 방에 쌓인 기록만 써서 몇 번 열어도 넥슨 조회를 쓰지 않아요. 다른 탭은 누를 때 받아요</p>`);

/** 레이더 그리기 (그린 뒤 부름). 값이 아무에게도 없는 축은 빼고 (능력 비교 구역과 같은 규칙) */
export function drawRadar(d) {
  const svg = document.getElementById('dsRadar');
  const r = d.radar;
  if (!svg || r.hidden) return;
  const people = [r.me, ...r.peers].filter((p) => p.values);
  const axes = r.axes.filter((a) => people.some((p) => p.values[a.key] != null));
  if (axes.length < 3) { svg.outerHTML = empty('값이 있는 축이 셋부터 모양이 생겨요'); return; }
  const W = 360, H = 260, cx = W / 2, cy = H / 2 + 2, rad = 86;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const ang = (i) => -Math.PI / 2 + (i * Math.PI * 2) / axes.length;
  const at = (i, v) => [cx + Math.cos(ang(i)) * rad * v / 100, cy + Math.sin(ang(i)) * rad * v / 100];
  const pts = (vals) => axes.map((a, i) => at(i, vals[a.key] ?? 0).map((n) => n.toFixed(1)).join(',')).join(' ');
  let out = '';
  for (const lv of [50, 100]) out += `<polygon points="${pts(Object.fromEntries(axes.map((a) => [a.key, lv])))}" fill="none" stroke="currentColor" stroke-opacity="${lv === 100 ? 0.3 : 0.12}"/>`;
  axes.forEach((a, i) => {
    const [x, y] = at(i, 100), [lx, ly] = at(i, 118);
    const cs = Math.cos(ang(i)), anchor = cs > 0.3 ? 'start' : cs < -0.3 ? 'end' : 'middle';
    out += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-opacity=".12"/><text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}" font-size="12" font-weight="700" fill="currentColor">${esc(a.label)}</text>`;
  });
  // 비교 대상은 선만, 본인은 채움 (맨 위)
  for (const p of [...people].reverse()) {
    const c = colorById(p.id), me = p === r.me;
    out += `<polygon points="${pts(p.values)}" fill="${me ? c : 'none'}" fill-opacity="${me ? 0.28 : 0}" stroke="${c}" stroke-width="${me ? 2.5 : 1.8}" ${me ? '' : 'stroke-dasharray="5 3"'} stroke-linejoin="round"/>`;
  }
  svg.innerHTML = out;
}
