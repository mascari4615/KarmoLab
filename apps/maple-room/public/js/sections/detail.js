// 캐릭터 상세. 멤버를 누르면 탭 창이 뜸 (요약, 히스토리, 장비, 스탯, 스킬, 헥사, V 매트릭스, 심볼, 유니온, 펫, 치장, 인기도)
// - 주소 #<방>/m/<멤버id>/<탭> 이 정본. 링크로 바로 열리고 뒤로 가기로 닫힘
// - 탭은 열 때만 서버에서 받음 (서버가 넥슨 값을 1시간 저장). 히스토리는 넥슨 안 부름
// - 첫 탭은 요약 (넥슨 호출 0, 상세 몫 안 씀. 모양은 js/detail.js). 넥슨 탭은 누를 때만 받음. 탭이 많아 탭 줄은 가로 스크롤 (.seg), 고른 탭이 보이게 굴림
// - 아이콘은 서버가 바꿔 준 같은 출처 경로 /img/item/<해시> 만 (CSP img-src 'self')
// - 자리만 둔 곳: 우리만의 점수 (WP4, data-slot="our-score"), 장비 판정 (WP6, data-slot="equip-verdict")
import { $, esc, fmt, fix, API, state, code, isDemo, demoUrl, demoRoomId, roomHash, viewHash, detailTarget, visible, colorOf, ERR, api } from '../core.js';
import { drawLines } from '../chart.js';
import { md, lv as lvText, num, clock } from '../format.js';
import { summaryHtml, drawRadar } from '../detail.js';
import { showcaseChips } from '../prefs.js';
import { faceAvatar } from '../face.js';
import { extLinkHtml } from '../extlink.js';
import { currentGame } from '../games.js';
import { tftTier, tierBadge } from '../tier.js';

const TABS = [['summary', '요약'], ['history', '히스토리'], ['equip', '장비'], ['stat', '스탯'], ['skill', '스킬'], ['hexa', '헥사'], ['vmatrix', 'V 매트릭스'], ['symbol', '심볼'], ['union', '유니온'], ['pet', '펫'], ['cash', '치장'], ['pop', '인기도']];
const DEFAULT_TAB = 'summary';
// 저장 기록만 쓰는 탭 (넥슨 호출 0)
const LOCAL_TABS = new Set(['summary', 'history']);
// 탭 응답 저장 (화면 쪽). 키 = 방|멤버|탭. 서버 1시간 저장과 별개로 같은 화면 안 재요청만 막음
const got = new Map();
let graph = 'prog';

const open = (id, tab = DEFAULT_TAB) => { location.hash = viewHash() + '/m/' + id + '/' + tab; };
const close = () => { location.hash = viewHash(); };
const roomId = () => (isDemo() ? demoRoomId() : code());
const detailUrl = (id, tab) => (isDemo() ? demoUrl(`api/demo/members/${encodeURIComponent(id)}/detail/${tab}`) : `${API}/${code()}/members/${encodeURIComponent(id)}/detail/${tab}`);
// 공유 링크는 보기 링크 (편집 키 없음)
// 보기 링크 (편집 키 없이). 모의 방 변형은 #demo-day1 처럼
const viewCode = () => (isDemo() ? roomHash().slice(1).split('/')[0] : code());
const shareLink = (id, tab) => location.href.split('#')[0] + '#' + viewCode() + '/m/' + id + '/' + tab;

// 아이콘: Lucide link, x (ISC). 방 머리 링크 복사와 같은 모양
const LINK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

const GRADE = { '레어': 'r', '에픽': 'e', '유니크': 'u', '레전드리': 'l' };
const grade = (g) => (g ? `<span class="dt-grade dt-${GRADE[g] || 'n'}">${esc(g)}</span>` : '');
const lines = (arr) => (arr.length ? `<small>${arr.map(esc).join(' / ')}</small>` : '');
const empty = (text) => `<div class="empty">${esc(text)}</div>`;
// 아이콘 없음 (모의 방, 넥슨에 없음) 이면 아무것도 안 그림
const ICON_PREFIX = '/img/item/';
const isIcon = (src) => typeof src === 'string' && src.startsWith(ICON_PREFIX) && /^[a-f0-9]{32}$/.test(src.slice(ICON_PREFIX.length));
const icon = (src, cls = 'dt-ico') => (isIcon(src) ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" decoding="async">` : '');

function equipHtml(d) {
  const head = `<div data-slot="equip-verdict"></div><p class="sub dt-note">프리셋 ${esc(d.preset ?? '-')}${d.title ? `, 칭호 ${esc(d.title)}` : ''}</p>`;
  if (!d.items.length) return head + empty('장비 기록 없음');
  return head + `<ul class="dt-equip">${d.items.map((i) => `<li><span class="dt-slot">${esc(i.slot)}</span>${icon(i.icon)}<b>${esc(i.name)}</b>${i.star ? `<span class="dt-star">★${esc(i.star)}</span>` : ''}<div class="dt-pot">${grade(i.pot)}${lines(i.potLines)}</div>${i.addPot ? `<div class="dt-pot">${grade(i.addPot)}<small class="dt-add">에디셔널</small>${lines(i.addPotLines)}</div>` : ''}</li>`).join('')}</ul>`;
}

const KEY_STATS = ['최대 스탯공격력', '데미지', '보스 몬스터 데미지', '최종 데미지', '방어율 무시', '크리티컬 데미지', '공격력', '마력', '스타포스', '아케인포스', '어센틱포스', '추가 경험치 획득'];
function statHtml(d) {
  const byName = new Map(d.stats.map((s) => [s.name, s.value]));
  const key = KEY_STATS.filter((n) => byName.has(n)).map((n) => `<div><small>${esc(n)}</small><b>${esc(statValue(n, byName.get(n)))}</b></div>`).join('');
  const all = d.stats.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(statValue(s.name, s.value))}</td></tr>`).join('');
  const hyper = d.hyper ? `<h3>하이퍼 스탯 (프리셋 ${esc(d.hyper.preset)}${d.hyper.remain != null ? `, 남은 포인트 ${esc(d.hyper.remain)}` : ''})</h3>${d.hyper.lines.length ? `<ul class="dt-list">${d.hyper.lines.map((h) => `<li><span>${esc(h.type)}</span><b>Lv ${esc(h.level)}</b><small>${esc(h.effect || '')}</small></li>`).join('')}</ul>` : empty('하이퍼 스탯 없음')}` : '';
  const ability = d.ability ? `<h3>어빌리티 ${grade(d.ability.grade)}</h3><ul class="dt-list">${d.ability.lines.map((a) => `<li>${grade(a.grade)}<span>${esc(a.value)}</span></li>`).join('')}</ul>` : '';
  return `<div class="dt-big"><small>전투력</small><b>${esc(fmt(d.power))}</b></div><div class="dt-grid">${key}</div>${hyper}${ability}<details class="dt-more"><summary>모든 스탯 (${d.stats.length})</summary><table>${all}</table></details>`;
}
// 숫자만 있는 큰 값은 만, 억 단위로
const statValue = (name, v) => (v == null ? '-' : /^\d{5,}$/.test(v) ? fmt(Number(v)) : v + (/데미지|무시|확률|획득|지속시간/.test(name) && /^[\d.]+$/.test(v) ? '%' : ''));

function skillHtml(d) {
  const link = d.link.length ? `<div class="dt-chips">${d.link.map((s) => `<span class="chip static">${icon(s.icon, 'dt-ico sm')}${esc(s.name)} <small>Lv ${esc(s.level)}</small></span>`).join('')}</div>` : empty('링크 스킬 없음');
  return `<h3>링크 스킬</h3>${link}${d.ownedLink ? `<p class="sub dt-note">이 캐릭터가 주는 링크: ${esc(d.ownedLink.name)} Lv ${esc(d.ownedLink.level)}</p>` : ''}`;
}

function unionHtml(d) {
  if (d.level == null && !d.blocks.length) return empty('유니온 기록 없음');
  const list = (arr, text) => (arr.length ? `<ul class="dt-list">${arr.map((s) => `<li><span>${esc(s)}</span></li>`).join('')}</ul>` : empty(text));
  return `<div class="dt-grid"><div><small>유니온 레벨</small><b>${esc(d.level ?? '-')}</b></div><div><small>등급</small><b>${esc(d.grade ?? '-')}</b></div><div><small>아티팩트 레벨</small><b>${esc(d.artifactLevel ?? '-')}</b></div><div><small>공격대원</small><b>${esc(d.blocks.length)}명</b></div></div>
    <h3>공격대원 효과</h3>${list(d.raiderStats, '기록 없음')}<h3>점령 효과</h3>${list(d.occupied, '기록 없음')}
    <h3>공격대원 (레벨 높은 순)</h3><div class="dt-chips">${d.blocks.map((b) => `<span class="chip static">${esc(b.cls)} <small>${esc(b.level)}</small></span>`).join('')}</div>`;
}

function hexaHtml(d) {
  if (!d.cores.length && !d.statCores.length) return empty('HEXA 매트릭스 기록 없음 (6차 전직부터)');
  const cores = d.cores.length ? `<ul class="dt-list">${d.cores.map((c) => `<li><span>${esc(c.name)}</span><b>Lv ${esc(c.level)}</b><small>${esc(c.type || '')}</small></li>`).join('')}</ul>` : empty('HEXA 코어 기록 없음');
  const stats = d.statCores.length
    ? `<ul class="dt-list">${d.statCores.map((c) => `<li><small>${esc(c.page)}번</small><span>${esc(c.main.name)}</span><b>Lv ${esc(c.main.level)}</b><small>${c.subs.map((x) => esc(`${x.name} Lv ${x.level}`)).join(' / ')}</small></li>`).join('')}</ul>`
    : empty('HEXA 스탯 코어 없음');
  return `<div class="dt-grid"><div><small>코어 레벨 합</small><b>${esc(d.levelSum)}</b></div><div><small>코어</small><b>${esc(d.cores.length)}개</b></div></div><h3>HEXA 코어 (레벨 높은 순)</h3>${cores}<h3>HEXA 스탯</h3>${stats}`;
}

// 종류는 넥슨 글자 그대로 (직업 코어, 강화 코어, 공용 코어). 서버가 종류 순으로 정렬해 보냄
function vmatrixHtml(d) {
  if (!d.cores.length) return empty('V 코어 없음');
  const groups = [];
  for (const c of d.cores) {
    const label = c.type || '기타';
    const g = groups.find(([l]) => l === label);
    if (g) g[1].push(c); else groups.push([label, [c]]);
  }
  return `<div class="dt-grid"><div><small>장착 코어</small><b>${esc(d.cores.length)}개</b></div>${d.remainUpgrade != null ? `<div><small>남은 슬롯 강화 포인트</small><b>${esc(d.remainUpgrade)}</b></div>` : ''}</div>
    ${groups.map(([label, list]) => `<h3>${esc(label)}</h3><ul class="dt-list">${list.map((c) => `<li><span>${esc(c.name)}</span><b>Lv ${esc(c.level)}</b>${c.slotLevel ? `<small>슬롯 +${esc(c.slotLevel)}</small>` : ''}${c.type === '강화 코어' && c.skills.length > 1 ? `<small class="dt-wide">${c.skills.map(esc).join(' / ')}</small>` : ''}</li>`).join('')}</ul>`).join('')}`;
}

function symbolHtml(d) {
  if (!d.regions.length) return empty('심볼 없음');
  const kinds = d.kinds.map((k) => `<div><small>${esc(k.label)} 포스</small><b>${esc(fmt(k.force))}</b><small>${esc(k.count)}개 지역, 레벨 ${esc(k.levelSum)} / ${esc(k.maxSum)}</small></div>`).join('');
  const rows = d.regions.map((g) => {
    const maxed = g.level >= g.max;
    const pct = maxed ? 100 : g.require > 0 ? Math.min(100, (g.growth / g.require) * 100) : 0;
    return `<li>${icon(g.icon)}<div class="dt-sym"><span>${esc(g.region)}</span><small>${maxed ? '만렙' : `성장치 ${esc(g.growth)} / ${esc(g.require)}`}</small><span class="dt-gauge" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></span></div><b>Lv ${esc(g.level)}<small> / ${esc(g.max)}</small></b></li>`;
  }).join('');
  return `<div class="dt-grid">${kinds}</div><ul class="dt-list dt-syms">${rows}</ul>`;
}

function petHtml(d) {
  if (!d.pets.length) return empty('펫 없음');
  return `<ul class="dt-equip dt-pets">${d.pets.map((p) => `<li>${icon(p.icon)}<b>${esc(p.name)}</b>${p.nickname && p.nickname !== p.name ? `<small class="dt-wide">${esc(p.nickname)}</small>` : ''}<span class="dt-slot">${esc([p.type, p.expire ? `${md(p.expire, new Date().getFullYear())}까지` : ''].filter(Boolean).join(', '))}</span>
    ${p.equip ? `<div class="dt-pot">${icon(p.equip.icon, 'dt-ico sm')}<small>${esc(p.equip.name)}${p.equip.upgrade ? ` (+${esc(p.equip.upgrade)})` : ''}</small><small>${p.equip.options.map(esc).join(' / ')}</small></div>` : '<div class="dt-pot"><small>펫 장비 없음</small></div>'}
    ${p.autoSkills.length ? `<div class="dt-pot"><small>자동 버프: ${p.autoSkills.map(esc).join(', ')}</small></div>` : ''}</li>`).join('')}</ul>`;
}

function cashHtml(d) {
  if (!d.items.length) return empty('치장 아이템 없음');
  return `${d.preset != null ? `<p class="sub dt-note">프리셋 ${esc(d.preset)}</p>` : ''}<ul class="dt-equip">${d.items.map((i) => `<li><span class="dt-slot">${esc(i.slot)}</span>${icon(i.icon)}<b>${esc(i.name)}</b>${i.label ? `<span class="badge">${esc(i.label)}</span>` : ''}</li>`).join('')}</ul>`;
}

const popHtml = (d) => `<div class="dt-big"><small>인기도</small><b>${esc(fmt(d.popularity))}</b></div>`;

const dday = (n) => (n <= 0 ? '오늘' : `${n}일 뒤`);
function etaHtml(eta) {
  if (eta === 'short') return empty('예상 레벨업일: 최근 7일 안 기록 이틀째부터');
  if (eta === 'flat') return empty('예상 레벨업일 없음 (최근 7일 성장 없음)');
  return `<div class="dt-grid"><div><small>다음 레벨 Lv.${esc(eta.next.level)}</small><b>${esc(eta.next.dateText ?? md(eta.next.date))}</b><small>${esc(dday(eta.next.days))}</small></div><div><small>다음 5단위 Lv.${esc(eta.next5.level)}</small><b>${esc(eta.next5.dateText ?? md(eta.next5.date))}</b><small>${esc(dday(eta.next5.days))}</small></div></div>
    <p class="sub dt-note">${esc(md(eta.from))} ~ ${esc(md(eta.to))}${eta.live ? ' (오늘 실시간 포함)' : ''} 하루 평균 ${esc(fix(eta.pace * 100, 1))}% 기준</p>`;
}

function historyHtml(d) {
  const rows = [...d.rows].reverse();
  // 기록 하루뿐이면 그래프 대신 안내 (빈 축을 두지 않음)
  const graphHtml = d.rows.length > 1 ? '<div class="seg dt-graphbtn" id="dtGraph"></div><svg id="dtChart" class="dt-chart" viewBox="0 0 900 300"></svg>' : empty('그래프: 기록 이틀째부터');
  return `${etaHtml(d.eta)}${graphHtml}
    <div class="scroll"><table class="dt-hist"><tr><th>날짜</th><th>레벨</th><th title="레벨 안 경험치% 가 전날보다 오른 만큼 (%p, 한 레벨 = 100)">전날 대비</th><th>전투력</th><th class="w">유니온</th></tr>${rows.map((r) => `<tr><td>${esc(md(r.d))}${r.live ? ' <small>실시간</small>' : ''}</td><td>${esc(lvText(r.lv, r.rate))}</td><td>${r.gain == null ? '-' : esc((r.gain < 0 ? '' : '+') + fix(r.gain * 100, 1) + '%p')}</td><td>${esc(fmt(r.power))}</td><td class="w">${esc(num(r.union))}</td></tr>`).join('')}</table></div>`;
}

function drawHistory(d, m) {
  const box = $('dtGraph');
  if (!box) return;
  box.innerHTML = '';
  for (const [k, l] of [['prog', '레벨+경험치'], ['power', '전투력']]) {
    const b = document.createElement('button'); b.className = graph === k ? 'on' : ''; b.textContent = l;
    b.onclick = () => { graph = k; drawHistory(d, m); };
    box.appendChild(b);
  }
  const points = d.rows.map((r) => ({ d: r.d, v: graph === 'prog' ? r.lv + (r.rate || 0) / 100 : r.power }));
  drawLines($('dtChart'), { lines: [{ name: m.name, color: colorOf(m), points }], tick: graph === 'prog' ? (v) => String(Math.round(v * 10) / 10) : fmt });
}

const BODY = { equip: equipHtml, stat: statHtml, skill: skillHtml, hexa: hexaHtml, vmatrix: vmatrixHtml, symbol: symbolHtml, union: unionHtml, pet: petHtml, cash: cashHtml, pop: popHtml, summary: summaryHtml, history: historyHtml };

function sheet(m, tab) {
  const p = m.series[m.series.length - 1];
  const k = roomId() + '|' + m.id + '|' + tab;
  const entry = got.get(k);
  // 머리 (개편 5): 얼굴 + 그 사람 색 빛 (첫 화면 머리 카드와 같은 말투). 색 막대 대신
  $('dtPanel').style.setProperty('--hc', colorOf(m));
  $('dtHead').innerHTML = `${faceAvatar(m, null, 'dt-av')}<div class="dt-who"><b>${esc(m.name)}${extLinkHtml(currentGame(), m)}</b>${showcaseChips(m.id, true)}<small>${esc([currentGame() === 'tft' ? '' : m.cls, m.world, m.guild].filter(Boolean).join(', '))}</small><small class="dt-lv num">${p ? (currentGame() === 'tft' ? tierBadge(tftTier(p.tierLabel, p.lv)) : esc(lvText(p.lv, p.rate))) : ''}</small></div><div data-slot="our-score" class="dt-score"></div>`;
  const tabs = $('dtTabs'); tabs.innerHTML = '';
  for (const [t, l] of TABS) {
    const b = document.createElement('button'); b.textContent = l; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(t === tab));
    if (t === tab) b.className = 'on';
    b.onclick = () => open(m.id, t);
    tabs.appendChild(b);
    // 가로 스크롤 탭 줄에서 고른 탭이 보이게 (창 전체는 안 굴림)
    if (t === tab) requestAnimationFrame(() => { const left = b.getBoundingClientRect().left - tabs.getBoundingClientRect().left + tabs.scrollLeft; tabs.scrollLeft = Math.max(0, left - (tabs.clientWidth - b.offsetWidth) / 2); });
  }
  const body = $('dtBody');
  if (!entry) {
    body.innerHTML = '<div class="empty">불러오는 중…</div>';
    got.set(k, { loading: true });
    api(detailUrl(m.id, tab)).then((r) => got.set(k, { ok: r }), (e) => got.set(k, { err: e.message })).then(() => { const t = detailTarget(); if (t.member === m.id && (t.tab || DEFAULT_TAB) === tab) sheet(m, tab); });
    $('dtFoot').textContent = '';
    return;
  }
  if (entry.loading) return;
  if (entry.err) { body.innerHTML = `<div class="empty">${esc(entry.err === 'detail_quota' ? '오늘 이 방의 상세 조회 한도 (자정 초기화, 요약과 히스토리는 가능)' : ERR[entry.err] || '불러오기 실패')}</div>`; got.delete(k); $('dtFoot').textContent = ''; return; }
  const data = entry.ok.data;
  body.innerHTML = data ? BODY[tab](data) : empty('넥슨 정보 없음');
  if (tab === 'history' && data) drawHistory(data, m);
  if (tab === 'summary' && data) drawRadar(data);
  $('dtFoot').textContent = state.room.demo ? '모의 데이터' : LOCAL_TABS.has(tab) ? '방 기록 (넥슨 조회 없음)' : `넥슨에서 받은 시각 ${clock(entry.ok.fetchedAt)} (1시간마다 새로)`;
}

/** 상세 창. 어느 화면 위에나 뜨게 구역 밖에 하나만 둠 */
const SHEET = `<div id="detail" class="dt-sheet hide"><div class="dt-panel" id="dtPanel" role="dialog" aria-modal="true" aria-labelledby="dtHead">
    <div class="dt-top"><div id="dtHead" class="dt-head"></div><div class="dt-act"><button id="dtCopy" class="icon" aria-label="이 탭 링크 복사" title="이 탭 링크 복사 (보기 링크)">${LINK_ICON}</button><button id="dtClose" class="icon" aria-label="닫기" title="닫기 (Esc)">${CLOSE_ICON}</button></div></div>
    <div class="dt-tabs" id="dtTabs" role="tablist"></div>
    <div class="sub" id="dtMsg"></div>
    <div id="dtBody" class="dt-body"></div>
    <div class="sub dt-foot" id="dtFoot"></div>
  </div></div>`;
/** 열린 동안 뒤 화면은 초점과 화면 읽기에서 빼고, 닫으면 누른 자리로 */
let from = null;
function show(on) {
  const box = $('detail'), was = document.body.classList.contains('dt-open');
  box.classList.toggle('hide', !on);
  document.body.classList.toggle('dt-open', on);
  if (on === was) return;
  if (on) from = document.activeElement;
  for (const el of document.body.children) if (el !== box && el.tagName !== 'SCRIPT') el.inert = on;
  if (on) { $('dtClose').focus({ preventScroll: true }); return; }
  const href = from?.getAttribute?.('href'), back = from?.isConnected ? from : href ? document.querySelector(`a[href="${CSS.escape(href)}"]`) : null;
  back?.focus({ preventScroll: true });
  from = null;
}
if (typeof addEventListener === 'function') addEventListener('kgg-leave', () => { if ($('detail')) show(false); });
export function renderDetail() {
  if (!state.room) return;
  if (!$('detail')) document.body.insertAdjacentHTML('beforeend', SHEET);
  const t = detailTarget();
  // 편집 링크는 숨긴 멤버도 열람 (서버 규칙과 같음)
  const m = t.member ? (state.room.canEdit ? state.room.members : visible()).find((x) => x.id === t.member) : null;
  const box = $('detail');
  show(Boolean(m));
  if (!m) return;
  const tab = TABS.some(([k]) => k === t.tab) ? t.tab : DEFAULT_TAB;
  $('dtMsg').textContent = '';
  $('dtClose').onclick = close;
  box.onclick = (e) => { if (e.target === box) close(); };
  $('dtCopy').onclick = async () => { const link = shareLink(m.id, tab); try { await navigator.clipboard.writeText(link); $('dtMsg').textContent = '보기 링크 복사됨'; } catch { $('dtMsg').textContent = link; } };
  sheet(m, tab);
}

export default {
  html: `<section id="detailBox" data-group="성장" data-tab="상세"><div class="sec-head"><h2>캐릭터 상세</h2></div><div class="chips" id="detailPick"></div></section>`,
  render() {
    const pick = $('detailPick'); pick.innerHTML = '';
    const list = visible();
    // 상세는 순위 줄과 머리 카드를 눌러 엶. 같은 일을 하는 칩 줄은 두지 않음 (구역은 창을 싣는 자리로만)
    $('detailBox').classList.add('hide');
    for (const m of list) {
      const b = document.createElement('button'); b.className = 'chip';
      b.innerHTML = `<i style="background:${colorOf(m)}"></i>${esc(m.name)}`;
      b.onclick = () => open(m.id);
      pick.appendChild(b);
    }
    renderDetail();
  },
};

addEventListener('keydown', (e) => { if (e.key === 'Escape' && detailTarget().member) close(); });
