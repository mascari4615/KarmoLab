// 화면 공용. 상태, API 호출, 라우팅 (주소 # 뒤), 이스케이프, 구역 등록과 그리기 순서
// 구역 (sections/*.js) 은 여기 것만 가져다 쓰고 서로 직접 부르지 않음

import { lastDays, dailyRates } from './dates.js';
import { big, clock, asOf } from './format.js';
import { readMine, forgetRoom, missingText, localMineStore } from './myrooms.js';
import { t, gameOf, setGame, currentGame, errorsOf, applyRoomNames, sectionAllowed, applyStatic, DEFAULT_GAME, TABLE } from './games.js';

// 화면과 API 가 같은 서버. 상대 경로라 하위 경로에 얹어도 동작
export const API = 'api/rooms';
// 멤버 색. 정본 = tokens.css --p1..--p12 (의미 색 주황, 초록, 빨강, 노랑과 안 겹치게 고른 팔레트, 개편 5).
// 캔버스와 SVG 속성에도 쓰므로 변수 이름이 아니라 실제 값으로 읽어 둠. 문서가 없는 곳 (node 시험) 은 아래 기본값
const COLOR_FALLBACK = ['#5ea8ff', '#b892ff', '#38c9d6', '#ef7ad4', '#bcd64a', '#8a9cff', '#a9d4ff', '#d9c2ff', '#3b93b0', '#b65cc8', '#8fa34a', '#9aa3b5'];
export const COLORS = (() => {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return COLOR_FALLBACK;
  const cs = getComputedStyle(document.documentElement);
  return COLOR_FALLBACK.map((c, i) => cs.getPropertyValue('--p' + (i + 1)).trim() || c);
})();
export const state = { room: null, metric: 'prog', mode: 'abs', days: 30, off: new Set() };
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 서버 src/derive/progress.ts progress 와 같은 식
export const prog = (p) => p.lv + (p.rate || 0) / 100;
// 큰 수 (전투력 등). 정본은 format.js big (음수도 같은 단위)
export const fmt = big;
export const fix = (n, digits) => (Number.isFinite(n) ? n.toFixed(digits) : '-');
// 주소 # 뒤 = 방 코드 (새 12자, 옛 10자, 모의 방은 demo, 변형 demo-day1, demo-day2, demo-empty), 편집 링크면 /편집 키, 멤버 상세면 /m/<멤버id>/<탭>. # 뒤라 서버 기록과 Referer 에 안 남음
const hashParts = () => { const m = /^#([a-z0-9]{10}(?:[a-z0-9]{2})?|demo(?:-day1|-day2|-empty)?)(?:\/([a-f0-9]{32}))?(?:\/g\/([a-z]{2,8}))?(?:\/m\/([A-Za-z0-9_-]{1,32})(?:\/([a-z]{1,12}))?)?(?:\?([^#]*))?$/.exec(location.hash); return m ? { code: m[1], key: m[2] || '', game: m[3] || '', member: m[4] || '', tab: m[5] || '', query: m[6] || '' } : { code: '', key: '', game: '', member: '', tab: '', query: '' }; };
export const code = () => (hashParts().code.startsWith('demo') ? '' : hashParts().code);
export const editKey = () => hashParts().key;
// 멤버 상세 조각. 없으면 member 가 빈 문자열
export const detailTarget = () => { const h = hashParts(); return { member: h.member, tab: h.tab }; };
// 보는 게임 (주소 /g/<게임>, 없으면 서버 기본 게임). 뒤로 가기가 게임까지 되살리게 주소에 둠
export const selectedGame = () => hashParts().game;
// 상세 조각을 뺀 방 주소 (#코드, #코드/키, #코드/키/g/게임, #demo)
export const roomHash = () => { const h = hashParts(); return h.code ? '#' + h.code + (h.key ? '/' + h.key : '') + (h.game ? '/g/' + h.game : '') : ''; };
// 같은 방의 다른 게임 보기 주소
export const gameHash = (game) => { const h = hashParts(); return h.code ? '#' + h.code + (h.key ? '/' + h.key : '') + '/g/' + game : ''; };
// 모의 방 = 고정 파일, 서버 저장소와 분리. 읽기 전용
export const isDemo = () => hashParts().code.startsWith('demo');
// 모의 방 변형 질의 (?v=day1). 기본 모의 방이면 빈 문자열 (서버 routes/demo.ts demoVariant)
export const demoQuery = () => { const c = hashParts().code; return c.startsWith('demo-') ? '?v=' + c.slice(5) : ''; };
// 모의 경로에 변형 붙이기 (질의가 이미 있으면 &). 모든 /api/demo/* 가 같은 원본을 같은 날짜로 자름
export const demoUrl = (url) => { const q = demoQuery(); return q ? url + (url.includes('?') ? '&' : '?') + q.slice(1) : url; };
// 캐시 열쇠용 방 이름. 모의 방은 변형마다 다름
export const demoRoomId = () => 'demo' + demoQuery();
export const visible = () => state.room.members.filter((m) => !m.hidden);
// 색은 저장 순서 기준. 숨김과 끄기에도 같은 사람은 같은 색
export const colorOf = (m) => COLORS[Math.max(0, state.room.members.indexOf(m)) % COLORS.length];
export const lastPoint = (m) => m.series[m.series.length - 1];
// 기간의 끝 = 방 전체에서 가장 늦은 기록 날짜. 기간은 점 개수가 아니라 날짜로 자름
const endDate = () => state.room.members.reduce((end, m) => { const d = m.series.length ? lastPoint(m).d : ''; return d > end ? d : end; }, '');
export const series = (m) => lastDays(m.series, endDate(), state.days);
// 일일 성장 = 전날 대비 증가분. 구멍이 있으면 그 사이 일수로 나눈 평균
export const dailyOf = (s) => dailyRates(s, prog).map((r) => (r ? r.v : null));
// 최고 하루와 요일 막대용. 구멍 뒤 점 (gap > 1) 은 여러 날 몰림이라 뺌
export const dailyExact = (s) => dailyRates(s, prog).map((r) => (r && r.gap === 1 ? r.v : null));
export const shownMembers = () => visible().filter((m) => !state.off.has(m.id));

// 보는 사람 기간 (2026-12-18 사용자 결정: 방장 시즌이 기본, 보는 사람은 자기 화면에서만 다른 기간).
// 정본 = 주소 # 뒤 질의, 없으면 이 기기 localStorage (방마다). 고르는 화면은 sections/period.js
// - 7일, 30일 = 종류만 저장 (?k=7). 끝날은 읽을 때마다 지금 방의 마지막 기록 (점검 7차 중3: 누른 날 끝날로 굳어 다음 날 하루 늦은 창)
// - 직접 고른 기간 = 날짜 그대로 (?from=YYYY-MM-DD&to=YYYY-MM-DD&k=custom)
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const RELATIVE = new Set(['7', '30']);
const periodStoreKey = () => 'maple-room-period:' + (isDemo() ? demoRoomId() : code());
const shiftDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
/** 보이는 멤버 기록의 첫 날과 끝 날 (서버 src/period.ts recordSpan 과 같음). 방이나 기록이 없으면 빈 글자 */
export function recordBounds(room = state.room) {
  let first = '', last = '';
  for (const m of room?.members ?? []) {
    if (m.hidden) continue;
    for (const p of m.series ?? []) { if (!first || p.d < first) first = p.d; if (!last || p.d > last) last = p.d; }
  }
  return { first, last };
}
/**
 * 저장값 -> 실제 기간 { from, to, kind }. 7일, 30일은 bounds.last 에서 다시 셈 (방을 아직 못 받았으면 null).
 * 기록 밖은 기록 안으로 당김 (점검 7차 하3: 기록이 칩보다 짧은 방에서 서버가 조용히 방 기본으로 되돌려 칩과 화면이 어긋났음)
 */
export function resolvePeriod(p, bounds) {
  if (!p) return null;
  const kind = p.kind || '';
  let from, to;
  if (RELATIVE.has(kind)) {
    if (!bounds.last) return null;
    from = shiftDay(bounds.last, 1 - Number(kind)); to = bounds.last;
  } else {
    if (!DAY.test(p.from) || !DAY.test(p.to)) return null;
    from = p.from; to = p.to;
  }
  if (bounds.first && from < bounds.first) from = bounds.first;
  if (bounds.last && to > bounds.last) to = bounds.last;
  return from <= to ? { from, to, kind } : null;
}
export function viewerPeriod() {
  const q = new URLSearchParams(hashParts().query);
  let p = RELATIVE.has(q.get('k')) ? { kind: q.get('k') } : q.get('from') && q.get('to') ? { from: q.get('from'), to: q.get('to'), kind: q.get('k') || '' } : null;
  if (!p) { try { p = JSON.parse(localStorage.getItem(periodStoreKey()) || 'null'); } catch { p = null; } }
  return resolvePeriod(p, recordBounds());
}
/** 보는 사람 기간 바꾸기. null = 방 기본, { kind: '7' | '30' } = 최근 N일, { from, to, kind: 'custom' } = 직접. 주소 질의와 localStorage 를 같이 고치고 방을 다시 받음 */
export function setViewerPeriod(p) {
  const saved = p && RELATIVE.has(p.kind) ? { kind: p.kind } : p;
  if (saved) localStorage.setItem(periodStoreKey(), JSON.stringify(saved)); else localStorage.removeItem(periodStoreKey());
  const base = location.hash.split('?')[0];
  history.replaceState(history.state, '', base + (!saved ? '' : saved.from ? `?from=${saved.from}&to=${saved.to}&k=${encodeURIComponent(saved.kind || '')}` : `?k=${saved.kind}`));
  load(true);
}
// 캐시 열쇠에 붙이는 기간 표지 (dataKey 를 쓰는 묶음이 기간이 바뀌면 다시 받게)
export const periodKey = () => { const p = viewerPeriod(); return p ? p.from + '~' + p.to : ''; };
// 기간을 따르는 읽기 API (경로 끝 이름, 없으면 방 자체). 여기 한 곳에서만 붙임 (점검 7차 중1: insights 가 빠져 해설 10구역이 시즌에 머묾).
// 결산, 투표, 꾸미기, 시즌 보관함, 드레서, 공유, 쓰기 놀이, 설정, 상세는 늘 방 기본이라 안 붙임 (src/screen-period.test.ts)
export const PERIOD_ENDPOINTS = ['derived', 'records', 'contests', 'account', 'clubs', 'insights', 'spotlight'];
const PERIOD_PATH = new RegExp(`^api/(?:demo|rooms/[a-z0-9]+)(?:/(?:${PERIOD_ENDPOINTS.join('|')}))?(?:\\?|$)`);
export const withPeriod = (path, p = viewerPeriod()) => (p && PERIOD_PATH.test(path) ? path + (path.includes('?') ? '&' : '?') + `from=${p.from}&to=${p.to}` : path);

// 게임 보기를 따르는 방 API (방 자체와 게임별 읽기, 쓰기). 보는 게임이 정해져 있으면 ?game= 을 붙임. 멤버 추가는 본문에 game 을 실음
const GAME_PATH = /^api\/rooms\/[a-z0-9]+(?:\/(?:derived|records|contests|account|clubs|insights|spotlight|votes|dresser|refresh|social(?:\/[a-z]+)?))?(?:\?|$)/;
export const withGame = (path, g = selectedGame()) => (g && GAME_PATH.test(path) ? path + (path.includes('?') ? '&' : '?') + 'game=' + g : path);

export async function api(path, method = 'GET', body, extraHeaders = {}) {
  path = withGame(path);
  if (method === 'GET') path = withPeriod(path);
  const headers = { ...extraHeaders };
  if (body) headers['Content-Type'] = 'application/json';
  if (editKey()) headers['X-Edit-Key'] = editKey();
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || 'error'), { status: res.status, body: json });
  return json;
}
export const say = (el, text, err) => { el.textContent = text; el.className = 'msg' + (err ? ' err' : ''); };
export const ERR = { no_key: '서버에 넥슨 키가 없어 지금은 닉네임을 넣을 수 없어요.', not_found: '넥슨에서 그 닉네임을 못 찾았어요. 띄어쓰기 없이 캐릭터 이름 그대로 넣었는지 확인해 주세요.', duplicate: '이미 방에 있는 캐릭터예요.', full: '방이 가득 찼어요. 한 방에는 12명까지 들어가요.', busy: '친구 기록을 받는 중이에요. 몇 초 뒤에 다시 눌러 주세요.', cooldown: '방금 갱신했어요. 1분 뒤에 다시 눌러 주세요.', no_room: '없는 방이에요. 링크가 잘리지 않았는지 확인해 주세요.', upstream: '넥슨에서 응답이 없어요. 잠시 뒤 다시 눌러 주세요.', bad_request: '닉네임은 공백 없이 한글, 영문, 숫자 12자까지예요.', rooms_full: '지금은 서버의 방이 모두 찼어요 (최대 20개). 예시 방을 먼저 둘러봐 주세요.', forbidden: '편집 링크로만 바꿀 수 있어요.', budget: '오늘 넥슨 조회를 서비스 전체가 다 썼어요. 자정이 지나면 다시 넣을 수 있어요. 이미 넣은 친구 기록은 그대로 쌓여요.', no_member: '없는 멤버예요.', quota: '오늘 이 방의 넥슨 조회 몫을 다 썼어요. 남은 기록은 내일 이어서 받아요.', add_quota: '오늘 넣을 수 있는 닉네임 조회를 다 썼어요. 자정이 지나면 다시 넣을 수 있어요.', ip_limit: '이 인터넷에서는 하루에 방을 2개까지 만들 수 있어요. 내일 다시 만들어 주세요.', day_limit: '오늘 만들 수 있는 방이 모두 만들어졌어요. 내일 다시 와 주세요.', create_secret: '방 만들기에는 운영자 비밀이 필요해요.', game_unavailable: '아직 열리지 않은 게임이에요.' };
// 신원 경고. 옛 기록의 닉네임이 지금은 다른 캐릭터를 가리켜 갱신을 멈춘 멤버
export const WARN = { identity: t('warnIdentity') };
/** 화면 게임을 바꿈: 글자 표, 오류 문구, index.html 의 data-t 글자를 그 게임 것으로. 같은 게임을 다시 불러도 안전 */
export function useGame(id) {
  const g = setGame(id);
  Object.assign(ERR, errorsOf(g));
  WARN.identity = t('warnIdentity');
  if (typeof document !== 'undefined' && document.querySelector) {
    applyStatic(document, g);
    document.title = t('brand');
  }
  return g;
}

// 버튼 줄 (조회 기간, 지표, 보기 방식). 누르면 상태 바꾸고 다시 그림
export function buttonRow(id, items, cur, fn) {
  const e = $(id); e.innerHTML = '';
  items.forEach(([k, l]) => { const b = document.createElement('button'); b.textContent = l; if (String(k) === String(cur)) b.className = 'on'; b.onclick = () => { fn(k); render(); }; e.appendChild(b); });
}

/**
 * 구역 = { html, render(ctx) }. html 은 #room 끝에 등록 순서대로 붙음
 * ctx.empty = 그릴 멤버 없음 (전원 끔 포함), ctx.emptyText = 그때 안내 문구
 */
const sections = [];
// 구역을 다 그린 뒤 부르는 함수 (구역이 아닌 머리 쪽 안내, js/onboard.js)
export const afterRender = [];
export function mountSections(list) {
  for (const s of list) { const n = $('room').children.length; $('room').insertAdjacentHTML('beforeend', s.html); s.el = $('room').children[n] ?? null; sections.push(s); }
}

export function render() {
  const r = state.room;
  $('roomTitle').textContent = r.name + (r.busy ? ' (기록 받는 중)' : '');
  const vis = visible();
  const empty = !vis.length || vis.every((m) => state.off.has(m.id));
  const ctx = { empty, emptyText: vis.length ? '멤버를 선택해 주세요.' : '닉네임을 추가해 주세요.' };
  // 이 게임에 없는 구역은 그리지 않고 숨김 (메이플은 모두 그림). 숨긴 표시는 이 모듈이 단 것만 되돌림
  const game = currentGame();
  for (const s of sections) {
    const ok = sectionAllowed(game, s.html);
    if (s.el && !ok && !s.gameOff) { s.el.classList.add('hide'); s.gameOff = true; }
    else if (s.el && ok && s.gameOff) { s.el.classList.remove('hide'); s.gameOff = false; }
    if (ok) s.render(ctx);
  }
  for (const f of afterRender) f(ctx);
  paintDataAge();
}

// 기록 기준 시각 (ms). 서버 dataAt 이 정본, 없으면 수동 갱신과 매일 수집 중 늦은 쪽 (점검 5차 상2: refreshedAt 만 보면 매일 수집만 돈 방은 시각이 없었음)
export const dataAt = (r = state.room) => {
  const t = r?.dataAt ? new Date(r.dataAt).getTime() : Math.max(Number(r?.refreshedAt) || 0, Number(r?.lastRun?.at) || 0);
  return Number.isFinite(t) && t > 0 ? t : 0;
};
// 멤버 기록이 낡았나 (서버 stale). 갱신 실패는 「쉼」 과 다르게 보임
export const isStale = (m) => Boolean(m?.stale);
// 파생 캐시 열쇠의 공통 앞부분: 기간, 서버 rev, 기록 기준 시각, 매일 수집 시각 (점검 5차 중7: 길이가 같은 채 값만 바뀐 날을 놓쳤음)
export const dataKey = () => [periodKey(), state.room.rev ?? '', dataAt(), state.room.lastRun?.at ?? 0].join('|');
// 방 머리 「n분 전 기준」. 1분마다 다시 씀 (title 에 KST 시각)
function paintDataAge() {
  const el = $('dataAge');
  if (!el || !state.room) return;
  const t = dataAt();
  const stale = state.room.members.filter((m) => !m.hidden && isStale(m)).length;
  el.textContent = t && state.room.members.length ? asOf(t, Boolean(state.room.demo)) + (stale ? `, ${stale}명 갱신 실패` : '') : '';
  el.title = t ? clock(t) + ' (KST) 에 받은 기록' : '';
  el.classList.toggle('warn', stale > 0);
}
// Node 시험 (screen-*.test.ts) 이 이 모듈을 불러도 끝나게 unref (브라우저에서는 수라서 없음)
setInterval(paintDataAge, 60000).unref?.();

// 일시 오류로 못 받은 수, 오늘 남은 조회 몫 (방, 전체). 기준 시각은 머리 #dataAge
function refreshSummary(r) {
  const parts = [];
  if (r.lastRun?.failed) parts.push(t('refreshFailed', r.lastRun.failed));
  if (r.canEdit && r.quotaLeft != null) parts.push(`오늘 남은 조회 몫 이 방 ${r.quotaLeft}회, 전체 ${r.budgetLeft}회`);
  return parts.join('. ');
}

let poll = 0;
let wasBusy = false;
export async function load(quiet) {
  try { state.room = await api(isDemo() ? 'api/demo' + demoQuery() : API + '/' + code()); }
  catch (e) { if (e.status === 404) { showMissing(e.body); return; } say($(state.room ? 'msg' : 'startMsg'), ERR[e.message] || '불러오지 못했습니다.', true); if (!state.room) $('start').classList.remove('hide'); return; }
  // 게임 (방 JSON game, 없으면 메이플): 글자 표, 보이는 이름, 구역 거르기가 이 값을 따름
  const game = useGame(gameOf(state.room));
  applyRoomNames(game, state.room.members);
  $('start').classList.add('hide'); $('room').classList.remove('hide');
  paintGame(game);
  paintSwitch(state.room, game);
  const demo = Boolean(state.room.demo), canEdit = Boolean(state.room.canEdit);
  $('demoBanner').classList.toggle('hide', !demo);
  // 친구 추가와 갱신 아이콘은 편집 링크에서만. 보기 링크는 조회만
  $('addFriends').classList.toggle('hide', !canEdit);
  $('refresh').classList.toggle('hide', !canEdit);
  $('copyEdit').classList.toggle('hide', !canEdit);
  $('linkRow').classList.toggle('hide', demo);
  render();
  clearTimeout(poll);
  const busyNow = Boolean(state.room.busy);
  if (busyNow) { poll = setTimeout(() => load(true), 3000); say($('msg'), t('fetching'), false); }
  // 받는 중이 끝나면 안내 문구도 마지막 갱신 시각으로 교체
  else if (!quiet || wasBusy) say($('msg'), refreshSummary(state.room), false);
  // 롤토체스 최근 판을 뒤에서 채우는 중: 방은 쓸 수 있으니 글자 없이 다시 읽기만 (빈 칸이 차오름)
  if (!busyNow && state.room.filling) poll = setTimeout(() => load(true), 3000);
  wasBusy = busyNow;
  // 방 몫을 다 써 못 받은 날이 남음. 받는 중 안내와 따로 둠
  const deferred = Boolean(state.room.deferred) && !busyNow;
  // 막 만든 방의 안내 (편집 링크 보관, 보기 링크 보내기) 는 js/onboard.js 안내 칸이 맡음
  // 못 받은 지난 기록 안내는 편집 링크에만 (보기 링크 친구에게 운영 용어를 먼저 보이지 않게)
  const notice = deferred && canEdit ? '지난 기록 일부는 내일 이어서 채워져요. 오늘 순위에는 영향이 없어요.' : '';
  $('notice').classList.toggle('hide', !notice);
  if (notice) say($('notice'), notice, false);
}

// 아래 고지 (롤토체스 방만)
function paintGame(game) {
  const legal = $('legal');
  if (legal) { legal.textContent = t('legal'); legal.classList.toggle('hide', !t('legal')); }
}

// 게임 바꾸개. 멤버가 있는 게임이 둘 이상이면 이름 조각, 편집 링크면 아직 멤버 없는 열린 게임마다 + 아이콘. 그 밖에는 안 보임
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>';
const gameName = (g) => (Object.hasOwn(TABLE, g.id) ? TABLE[g.id].short : g.name);
// 게임 아이콘: Lucide leaf (메이플, 단풍잎에 가장 가까운 것), chess-pawn (롤토체스) (ISC). 글자 대신 아이콘, 이름은 aria-label 과 title
const GAME_ICON = {
  maple: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 20a10 10 0 0 0 10-10 25.9 25.9 0 0 0-1.04-7.281 1 1 0 0 0-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0 0 11 20"/><path d="M2 21a5 5 0 0 1 2.911-4.544C7.613 15.212 8.351 15.24 11 13"/></svg>',
  tft: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="m14.5 10 1.5 8"/><path d="M7 10h10"/><path d="m8 18 1.5-8"/><circle cx="12" cy="6" r="4"/></svg>',
};
export function paintSwitch(room, game) {
  const el = $('gameSwitch');
  if (!el) return;
  const list = Array.isArray(room.games) ? room.games : [];
  const shown = list.filter((g) => g.count > 0 || g.id === game);
  const adds = room.canEdit && !room.demo ? list.filter((g) => g.count === 0 && g.id !== game && g.available) : [];
  const multi = shown.length > 1;
  el.classList.toggle('hide', !multi && !adds.length);
  el.innerHTML = (multi ? shown.map((g) => `<button type="button" role="radio" data-game="${esc(g.id)}" aria-checked="${g.id === game}" aria-label="${esc(gameName(g))}" title="${esc(gameName(g))}"${g.id === game ? ' class="on"' : ''}>${GAME_ICON[g.id] ?? esc(gameName(g))}</button>`).join('') : '')
    + adds.map((g) => `<button type="button" class="game-add" data-game="${esc(g.id)}" aria-label="${esc(gameName(g))}" title="${esc(gameName(g))}">${PLUS}</button>`).join('');
}
// 누르면 주소가 바뀌어 (기록이 쌓임) 뒤로 가기가 앞 게임을 되살림
if (typeof document !== 'undefined' && $('gameSwitch')) {
  $('gameSwitch').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-game]');
    if (b && b.dataset.game !== state.room?.game) location.hash = gameHash(b.dataset.game);
  });
}

export async function act(fn) {
  try { say($('msg'), '처리 중…'); await fn(); await load(true); if (!state.room.busy) say($('msg'), '완료', false); }
  catch (e) { say($('msg'), ERR[e.message] || '실패했습니다.', true); }
}

export function showStart(text) { clearTimeout(poll); state.room = null; useGame(DEFAULT_GAME); paintGame(DEFAULT_GAME); $('legal')?.classList.add('hide'); state.off.clear(); $('room').classList.add('hide'); $('start').classList.remove('hide'); say($('startMsg'), text || '', Boolean(text)); $('nfBox')?.classList.add('hide'); }
// 방을 서버가 모를 때: 진짜 이유 (정리됐나, 모르는 방인가) 와 지우기 / 새 방 만들기. 첫 화면 위에 얹음
export function showMissing(body) {
  showStart('');
  const saved = readMine(localMineStore()).some((e) => e.code === code());
  $('nfText').textContent = missingText(body?.reason, body?.retiredAt);
  $('nfSaved').classList.toggle('hide', !saved);
  $('nfForget').classList.toggle('hide', !saved);
  $('nfBox').classList.remove('hide');
}
if (typeof document !== 'undefined') $('nfBox')?.addEventListener('click', (e) => {
  const id = e.target.closest('button')?.id;
  if (id === 'nfForget') forgetRoom(localMineStore(), code());
  if (id !== 'nfForget' && id !== 'nfNew') return;
  location.hash = '';
  if (id === 'nfNew') $('roomName')?.focus();
});
// 같은 방 안에서 상세 조각만 바뀌면 다시 받지 않고 그리기만
let routedRoom = '';
export const route = () => {
  const room = roomHash();
  if (room && state.room && room === routedRoom) { render(); return; }
  routedRoom = room;
  if (code() || isDemo()) { state.off.clear(); load(); } else showStart(location.hash.length > 1 ? ERR.no_room : '');
};
