// 화면 공용. 상태, API 호출, 라우팅 (주소 # 뒤), 이스케이프

import { kstToday } from './tftrecent.js';
import { lastDays } from './dates.js';
import { big, clock, asOf } from './format.js';
import { ROOM_HASH, readMine, forgetRoom, missingText, localMineStore } from './myrooms.js';
import { t, gameOf, setGame, currentGame, errorsOf, applyRoomNames, applyStatic, DEFAULT_GAME, TABLE, isOnePage } from './games.js';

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
const hashParts = () => { const m = ROOM_HASH.exec(location.hash); return m ? { code: m[1], key: m[2] || '', game: m[3] || '', all: Boolean(m[4]), view: m[5] || '', member: m[6] || '', tab: m[7] || '', query: m[8] || '' } : { code: '', key: '', game: '', member: '', tab: '', query: '' }; };
export const code = () => (hashParts().code.startsWith('demo') ? '' : hashParts().code);
export const editKey = () => hashParts().key;
// 멤버 상세 조각. 없으면 member 가 빈 문자열
export const detailTarget = () => { const h = hashParts(); return { member: h.member, tab: h.tab }; };
// 보는 게임 (주소 /g/<게임>, 없으면 서버 기본 게임). 뒤로 가기가 게임까지 되살리게 주소에 둠
export const selectedGame = () => hashParts().game;
// 상세 조각을 뺀 방 주소 (#코드, #코드/키, #코드/키/g/게임, #demo)
export const roomHash = () => { const h = hashParts(); return h.code ? '#' + h.code + (h.key ? '/' + h.key : '') + (h.game ? '/g/' + h.game : '') : ''; };
// 전체 기록 (주소 /all/<쪽>, 쪽 = js/all-view.js PAGES). 없으면 방 첫 화면. 캐릭터 상세는 그 위에 뜸
export const isAll = () => hashParts().all;
export const allView = () => hashParts().view || '';
export const allHash = (view = '') => roomHash() + '/all' + (view ? '/' + view : '');
/** 지금 보는 쪽 (첫 화면이나 전체 기록) 주소. 상세를 여닫을 때 */
export const viewHash = () => roomHash() + (isAll() ? '/all' + (allView() ? '/' + allView() : '') : '');
/** 「우리」 에서 보는 달 (주소 ?p=YYYY-MM). 없으면 최근 7일 */
export const usMonth = () => /^\d{4}-(0[1-9]|1[0-2])$/.exec(new URLSearchParams(hashParts().query).get('p') ?? '')?.[0] ?? '';
/** 「우리」 에서 보는 사람 (?who=멤버) 과 링크로 받은 이야깃거리 (?s=이름&t=날짜) */
export const usAsk = () => {
  const q = new URLSearchParams(hashParts().query), who = q.get('who') ?? '', s = q.get('s') ?? '', t = q.get('t') ?? '';
  return { who: /^[A-Za-z0-9_-]{1,32}$/.test(who) ? who : '', s: /^say_[a-z]+_[a-f0-9]{12}$/.test(s) ? s : '', t: /^\d{4}-\d\d-\d\d$/.test(t) ? t : '', week: q.get('p') === 'week' };
};
/** 게임 홈에서 보는 기간 (?p=week, YYYY-MM, s 이번 시즌, s1 지난 시즌, js/when-view.js). 없으면 지금 화면. 모의 방에는 없음 */
export const gameWhen = () => { const h = hashParts(), p = new URLSearchParams(h.query).get('p') ?? ''; return code() && h.game && !h.all && !new URLSearchParams(h.query).has('deep') && /^(?:week|s\d{0,4}|\d{4}-(?:0[1-9]|1[0-2]))$/.test(p) ? p : ''; };
/** 상세의 기간 조건에 맞는 기간 화면 */
export const deepWhen = (t) => (t === 'w' ? 'week' : /^(?:s\d*$|\d{4}-)/.test(t ?? '') ? t : '');
/** 카드 상세 (?deep=멤버 와 조건, js/deep-view.js). 안 보는 중이면 null. 모의 방에는 없음 */
export const deepAsk = () => {
  const h = hashParts(), q = new URLSearchParams(h.query), id = q.get('deep') ?? '';
  // 모르는 값은 없는 것으로 (서버 routes/crew.ts deep 과 같은 규칙)
  const ok = { t: /^(?:[wm]|s\d{0,4}|\d{4}-(?:0[1-9]|1[0-2]))$/, q: /^[a-z]{1,8}$/, f: /^[A-Za-z0-9_-]{1,32}$/, c: /^(?=.*\d)[A-Za-z0-9_]{1,40}$/, h: /^[0-3]$/, y: /^[0-6]$/ };
  return !code() || !h.game || h.all || !/^[A-Za-z0-9_-]{1,32}$/.test(id) ? null : { id, ...Object.fromEntries(Object.entries(ok).map(([k, re]) => [k, re.test(q.get(k) ?? '') ? q.get(k) : ''])) };
};
/** 카드 상세 주소. more = 처음 걸린 조건. 모의 방이면 빈 글 */
export const deepHash = (game, id, more = {}) => (code() && id ? `${gameHash(game)}?${new URLSearchParams([['deep', id], ...Object.entries(more).filter(([, v]) => v !== '' && v != null)])}` : '');
/** 방 첫 화면인가 */
export const isHome = () => !isAll() && !hashParts().member;
/** 「우리」 화면인가: 게임을 안 고른 방 주소 (#코드). 친구가 없는 방과 모의 방은 게임 첫 화면 */
export const isUs = () => isHome() && !selectedGame() && !isDemo() && Boolean(state.room?.games?.some((g) => g.count > 0));
/** 방 화면 그리기 (js/home.js 가 채움) */
export const homeScreen = { render: null };
/** 캐릭터 상세 띄우기 (js/main.js 가 채움, 처음 열 때 받음) */
export const detailScreen = { render: null };
// 같은 방의 다른 게임 보기 주소
export const gameHash = (game) => { const h = hashParts(); return h.code ? '#' + h.code + (h.key ? '/' + h.key : '') + (game ? '/g/' + game : '') : ''; };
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
export const colorOf = (m) => COLORS[Math.max(0, state.room.members.findIndex((x) => x.id === m.id)) % COLORS.length];
export const lastPoint = (m) => m.series[m.series.length - 1];
// 기간의 끝 = 방 전체에서 가장 늦은 기록 날짜. 기간은 점 개수가 아니라 날짜로 자름
const endDate = () => state.room.members.reduce((end, m) => { const d = m.series.length ? lastPoint(m).d : ''; return d > end ? d : end; }, '');
export const series = (m) => lastDays(m.series, endDate(), state.days);

// 게임 보기를 따르는 방 API (방 자체와 게임별 읽기, 쓰기). 보는 게임이 정해져 있으면 ?game= 을 붙임. 멤버 추가는 본문에 game 을 실음
const GAME_PATH = /^api\/rooms\/[a-z0-9]+(?:\/(?:derived|records|contests|account|clubs|insights|spotlight|votes|dresser|refresh|social(?:\/[a-z]+)?))?(?:\?|$)/;
export const withGame = (path, g = selectedGame()) => (g && GAME_PATH.test(path) ? path + (path.includes('?') ? '&' : '?') + 'game=' + g : path);

export async function api(path, method = 'GET', body, extraHeaders = {}) {
  path = withGame(path);
  const headers = { ...extraHeaders };
  if (body) headers['Content-Type'] = 'application/json';
  if (editKey()) headers['X-Edit-Key'] = editKey();
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || 'error'), { status: res.status, body: json });
  return json;
}
// #msg 는 짧은 알림이라 잠시 뒤 사라짐 (오류는 더 오래)
let toast = 0;
export const say = (el, text, err) => {
  el.textContent = text; el.className = 'msg' + (err ? ' err' : '');
  if (el.id !== 'msg') return;
  clearTimeout(toast);
  if (text) toast = setTimeout(() => { el.textContent = ''; }, err ? 8000 : 3000);
};
export const ERR = { no_key: '넥슨 키 없음', not_found: '넥슨에 없는 닉네임 (철자 확인)', duplicate: '이미 있는 캐릭터', pacer: '페이서로 등록된 캐릭터 (방 설정에서 해제)', full: '방 정원 초과 (12명)', busy: '다른 기록 받는 중', cooldown: '갱신 간격 1분', no_room: '없는 방, 링크 확인', upstream: '넥슨 응답 없음', bad_request: '닉네임 형식 오류 (공백 없이 12자 이내)', rooms_full: '지금은 방 자리가 다 참 (안 쓰는 방이 정리되면 다시 가능)', forbidden: '편집 링크 전용', budget: '오늘 넥슨 조회 한도 (서비스 전체, 자정 초기화)', no_member: '없는 멤버', quota: '오늘 이 방의 넥슨 조회 한도 (자정 초기화)', add_quota: '오늘 닉네임 추가 한도 (자정 초기화)', ip_limit: '오늘 방 만들기 한도 (연결당 2개)', day_limit: '오늘 만들 수 있는 방이 다 참 (자정 초기화)', game_unavailable: '준비 중인 게임' };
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

// 화면을 다 그린 뒤 부르는 함수 (머리 쪽 안내, js/onboard.js)
export const afterRender = [];
/** 주소는 바뀌었는데 그 방이 아직 안 옴 (state 는 앞 게임) */
const stale = () => state.room === loadedRoom && loadedFor !== roomHash();
/** 없어진 옛 화면 (/all/more) 과, 멤버 상세나 쪽이 없는 게임의 그 주소는 게임 첫 화면으로 (뒤로 가기에 빈 화면이 안 남게 바꿔치기) */
function leaveEmpty() {
  // 앞 게임으로 새 주소를 바꾸면 안 됨
  if (stale()) return;
  const gone = isAll() && allView() === 'more';
  const { member, tab } = hashParts(), one = isOnePage(currentGame());
  if (!gone && !(one && member)) return;
  // 옛 화면에서 연 상세 링크는 첫 화면 위에 그 상세를 그대로 띄움
  history.replaceState(history.state, '', gameHash(currentGame()) + (member && !one ? `/m/${member}${tab ? '/' + tab : ''}` : ''));
  loadedFor = routedRoom = roomHash(); loadedRoom = state.room;
}

export function render() {
  const r = state.room;
  leaveEmpty();
  const vis = visible();
  const empty = !vis.length || vis.every((m) => state.off.has(m.id));
  const ctx = { empty, emptyText: vis.length ? '선택한 멤버 없음' : '멤버 없음' };
  // 같은 방 안에서 주소만 바뀐 때도 켜진 탭이 맞게
  paintSwitch(r, currentGame());
  $('room').classList.add('at-home');
  document.body?.classList?.add('at-home');
  homeScreen.render?.(ctx);
  detailScreen.render?.();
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
// 파생 캐시 열쇠의 공통 앞부분: 서버 rev, 기록 기준 시각, 매일 수집 시각 (점검 5차 중7: 길이가 같은 채 값만 바뀐 날을 놓쳤음)
export const dataKey = () => [state.room.rev ?? '', dataAt(), state.room.lastRun?.at ?? 0, state.edits ?? 0].join('|');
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
  // 한도 안내는 그날만 (자정에 풀림)
  if (r.lastRun?.stop) { if (kstToday(r.lastRun.at) === kstToday()) parts.push(ERR[r.lastRun.stop]); }
  else if (r.lastRun?.failed) parts.push(t('refreshFailed', r.lastRun.failed));
  if (r.canEdit && r.quotaLeft != null) parts.push(`오늘 남은 조회: 방 ${r.quotaLeft}회, 전체 ${r.budgetLeft}회`);
  return parts.join('. ');
}

/** 상세 창은 #home 밖에 있어, 방을 떠날 때 따로 닫음 */
const dropDetail = () => { if (document.body.classList.contains('dt-open')) dispatchEvent(new Event('kgg-leave')); };
/** 방을 받기 전 화면: 'wait' 기다림, 'fail' 이유와 다시 받기, '' 치움 */
function boot(kind, text = '') {
  if (kind) dropDetail();
  const el = $('boot');
  if (!el) return;
  el.classList.toggle('hide', !kind);
  el.classList.toggle('fail', kind === 'fail');
  $('bootWait').classList.toggle('hide', kind === 'fail');
  $('bootErr').classList.toggle('hide', kind !== 'fail');
  $('bootText').textContent = text;
  if (kind) { $('start').classList.add('hide'); $('room').classList.add('hide'); }
}
if (typeof document !== 'undefined') {
  $('bootRetry')?.addEventListener('click', () => { boot('wait'); load(); });
}

/** 방을 못 받은 이유. 방 읽기는 우리 서버 일이라, 서버가 어느 쪽 한도나 키인지 말했고 게임도 알 때만 그 이름을 씀 */
export function loadErrorText(error, game = selectedGame()) {
  const named = ['budget', 'quota', 'no_key'].includes(error) && Object.hasOwn(TABLE, game);
  return named ? errorsOf(game)[error] : '방을 불러오지 못함';
}

let poll = 0;
let wasBusy = false;
// 늦게 온 앞 요청이 지금 화면을 덮지 않게 (게임이나 방을 빨리 바꿀 때)
let turn = 0, loadedFor = '', loadedRoom = null;
export async function load(quiet) {
  const mine = ++turn, target = roomHash();
  try {
    const room = await api(isDemo() ? 'api/demo' + demoQuery() : API + '/' + code());
    if (mine !== turn) return;
    state.room = loadedRoom = room; loadedFor = target;
  }
  catch (e) {
    if (mine !== turn) return;
    if (e.status === 404) { boot(''); showMissing(e.body); return; }
    // 다른 방이나 게임을 열다 실패하면 앞 화면을 남기지 않음
    const same = state.room && loadedFor === target;
    const text = loadErrorText(e.message, selectedGame() || (same ? currentGame() : ''));
    if (same) say($('msg'), text, true); else boot('fail', text);
    return;
  }
  boot('');
  // 게임 (방 JSON game, 없으면 메이플): 글자 표와 보이는 이름이 이 값을 따름
  const game = useGame(gameOf(state.room));
  applyRoomNames(game, state.room.members);
  $('start').classList.add('hide'); $('room').classList.remove('hide');
  paintSwitch(state.room, game);
  document.title = `${state.room.name} - ${t('brand')}`;
  const demo = Boolean(state.room.demo), canEdit = Boolean(state.room.canEdit);
  $('demoBanner').classList.toggle('hide', !demo);
  // 친구 추가와 갱신 아이콘은 편집 링크에서만. 보기 링크는 조회만
  $('addFriends').classList.toggle('hide', !canEdit);
  $('refresh').classList.toggle('hide', !canEdit);
  $('linkRow').classList.toggle('hide', demo);
  render();
  clearTimeout(poll);
  const busyNow = Boolean(state.room.busy);
  if (busyNow) { poll = setTimeout(() => load(true), 3000); $('quota').textContent = t('fetching'); }
  // 받는 중이 끝나면 안내 문구도 마지막 갱신 시각으로 교체
  else $('quota').textContent = refreshSummary(state.room);
  $('refresh').classList.toggle('spin', busyNow);
  // 롤토체스 최근 판을 뒤에서 채우는 중: 방은 쓸 수 있으니 글자 없이 다시 읽기만 (빈 칸이 차오름)
  // 글을 쓰는 중에는 다시 그리지 않고 미룸 (초점과 한글 조합이 끊기지 않게)
  const refill = () => { if (document.activeElement?.matches?.('input,textarea')) poll = setTimeout(refill, 3000); else load(true); };
  if (!busyNow && state.room.filling) poll = setTimeout(refill, 3000);
  wasBusy = busyNow;
  // 방 몫을 다 써 못 받은 날이 남음. 받는 중 안내와 따로 둠
  const deferred = Boolean(state.room.deferred) && !busyNow;
  // 막 만든 방의 안내 (편집 링크 보관, 보기 링크 보내기) 는 js/onboard.js 안내 칸이 맡음
  // 못 받은 지난 기록 안내는 편집 링크에만 (보기 링크 친구에게 운영 용어를 먼저 보이지 않게)
  const notice = deferred && canEdit ? '지난 기록 일부 대기 (내일 수집)' : '';
  $('notice').classList.toggle('hide', !notice);
  if (notice) say($('notice'), notice, false);
}

// 게임 바꾸개. 멤버가 있는 게임이 둘 이상이면 이름 조각, 편집 링크면 아직 멤버 없는 열린 게임마다 + 아이콘. 그 밖에는 안 보임
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>';
// Lucide users (ISC)
const US = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
const gameName = (g) => (Object.hasOwn(TABLE, g.id) ? TABLE[g.id].short : g.name);
// 게임 아이콘: Lucide leaf (메이플, 단풍잎에 가장 가까운 것), chess-pawn (롤토체스), swords (롤), gamepad-2 (스팀), anchor (로스트아크) (ISC). 글자 대신 아이콘, 이름은 aria-label 과 title
const GAME_ICON = {
  maple: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 20a10 10 0 0 0 10-10 25.9 25.9 0 0 0-1.04-7.281 1 1 0 0 0-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0 0 11 20"/><path d="M2 21a5 5 0 0 1 2.911-4.544C7.613 15.212 8.351 15.24 11 13"/></svg>',
  tft: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="m14.5 10 1.5 8"/><path d="M7 10h10"/><path d="m8 18 1.5-8"/><circle cx="12" cy="6" r="4"/></svg>',
  lol: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="m5 14 4 4"/><path d="m7 17-3 3"/><path d="m3 19 2 2"/></svg>',
  steam: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/></svg>',
  loa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22V8"/><path d="M5 12H2a10 10 0 0 0 20 0h-3"/><circle cx="12" cy="5" r="3"/></svg>',
};
export function paintSwitch(room, game) {
  const el = $('gameSwitch');
  if (!el) return;
  const list = Array.isArray(room.games) ? room.games : [];
  const us = isUs();
  const shown = list.filter((g) => g.count > 0 || (g.id === game && !us));
  const adds = room.canEdit && !room.demo ? list.filter((g) => g.count === 0 && g.id !== game && g.available) : [];
  el.classList.toggle('hide', !shown.length && !adds.length);
  const on = (g) => !us && g.id === game;
  const first = !isDemo() && list.some((g) => g.count > 0) ? `<button type="button" data-game="" class="us${us ? ' on' : ''}" aria-pressed="${us}" aria-label="우리" title="우리">${US}<span>우리</span></button>` : '';
  const html = first + shown.map((g) => `<button type="button" data-game="${esc(g.id)}" aria-pressed="${on(g)}" aria-label="${esc(gameName(g))}" title="${esc(gameName(g))}"${on(g) ? ' class="on"' : ''}>${GAME_ICON[g.id] ?? ''}<span>${esc(gameName(g))}</span></button>`).join('')
    + adds.map((g) => `<button type="button" class="game-add" data-game="${esc(g.id)}" aria-label="${esc(gameName(g))}" title="${esc(gameName(g))}">${PLUS}<span>${esc(gameName(g))}</span></button>`).join('');
  // 같으면 그대로 (초점 유지)
  if (el.painted !== html) { el.innerHTML = html; el.painted = html; }
  if (typeof dispatchEvent === 'function') dispatchEvent(new Event('kgg-room'));
}
// 공식 게임 아이콘 (남의 그림이라 저장소에 없음, /img/scene/icon-<게임>). 받아지면 html 에 표시해 CSS 가 선 아이콘 대신 그림
if (typeof Image !== 'undefined' && typeof document !== 'undefined') {
  for (const id of Object.keys(GAME_ICON)) {
    const pic = new Image();
    pic.onload = () => document.documentElement.classList.add(`ico-${id}`);
    pic.src = `/img/scene/icon-${id}`;
  }
}
// 누르면 주소가 바뀌어 (기록이 쌓임) 뒤로 가기가 앞 게임을 되살림
if (typeof document !== 'undefined' && $('gameSwitch')) {
  $('gameSwitch').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-game]');
    // 고른 달은 게임을 옮겨도 그대로. 주는 「우리」 의 기본이라 게임 사이에서만
    const now = isUs() ? usMonth() : gameWhen() || deepWhen(deepAsk()?.t), keep = /^\d/.test(now) || (now === 'week' && b?.dataset.game) || (now === 's' && ['tft', 'maple'].includes(b?.dataset.game)) ? `?p=${now}` : '';
    const to = b ? gameHash(b.dataset.game) + keep : '';
    if (!to || to === location.hash) return;
    addEventListener('hashchange', () => scrollTo({ top: 0, behavior: 'instant' }), { once: true });
    location.hash = to;
  });
}

export async function act(fn) {
  try { say($('msg'), '처리 중…'); await fn(); await load(true); if (!state.room.busy) say($('msg'), '완료', false); }
  catch (e) { say($('msg'), ERR[e.message] || '실패', true); }
}

export function showStart(text) { dropDetail(); clearTimeout(poll); boot(''); document.body.classList.remove('at-home'); state.room = null; useGame(DEFAULT_GAME);state.off.clear(); dispatchEvent(new Event('kgg-room')); $('room').classList.add('hide'); $('start').classList.remove('hide'); say($('startMsg'), text || '', Boolean(text)); $('nfBox')?.classList.add('hide'); }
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
  if (code() || isDemo()) { state.off.clear(); if (!state.room) boot('wait'); load(); } else showStart(location.hash.length > 1 ? ERR.no_room : '');
};
