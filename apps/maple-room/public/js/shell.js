// 화면 뼈대 (리그 순위표 배치, 2026-12-18 개편 4). 방 머리 아래에 기둥 둘을 만들고 구역을 탭과 하위 칩으로 나눔
// - 옆 기둥 (.room-side) = 오늘 1등 머리 카드 (#headline) + 순위 (data-group="home"). 넓은 화면은 왼쪽에 붙어 따라옴
// - 본 기둥 (.room-main) = 붙는 탭 바 + 하위 칩 줄 (#subtabs) + 고른 묶음, 고른 칩의 구역. 한 번에 한 칩만 보임
// - 폰 (1080 아래) 은 두 기둥을 풀어 (display:contents) 머리 카드, 탭 바, 하위 칩, 순위, 구역 순으로 쌓음 (app.css order)
//   순위 6줄은 경쟁 탭의 「오늘」 칩에서만 크게, 다른 곳에서는 한 줄 띠 (#room[data-view])
// - 배치 정본 = 아래 LAYOUT (구역 id 나 data-tab -> [탭, 칩]). 없으면 구역의 data-group 탭의 첫 칩
//   새 구역은 data-group 만 적어도 보이고, 자리를 바꾸려면 LAYOUT 에 한 줄
// - 칩마다 주인공 구역 하나에 .lead (LEAD 표). 주인공은 띄운 카드, 나머지는 카드 없이 가는 줄로 나눈 보조 구역 (app.css, 개편 5)
//   폰은 조작 줄과 주인공을 먼저 놓고, 넓은 화면 (1240 이상) 은 본 기둥을 2열로 (주인공, 그래프, 표는 두 칸)
// - data-fold="play" 구역 (쓰기 놀이) 은 접혀 있다가 이번 주 판의 목록이나 maple-open 사건으로 펼침
// - 고른 탭과 칩은 이 탭 (sessionStorage) 에 기억하고, 누를 때마다 history 항목을 쌓아 뒤로, 앞으로 가기가 직전 탭을 되살림
//   주소 # 은 방 라우팅 몫이라 바꾸지 않음 (pushState 에 같은 주소, 상태만)
// - 탭이나 칩을 고르면 그 자리에서 render() 를 한 번 불러 그래프를 실제 폭으로 그림 (숨은 동안 폭 0 이라 못 그린 것)
import { state, render } from './core.js';

const room = document.getElementById('room');
const bar = document.getElementById('tabs');
const hero = document.getElementById('headline');

// 탭 순서와 탭마다 칩 순서. 칩이 하나뿐이거나 보이는 구역이 한 칩에만 있으면 칩 줄은 숨김
const TABS = {
  '경쟁': ['오늘', '왕관', '대결', '시즌', '업적', '직업'],
  '주간': ['함께', '마감', '결산'],
  '기록': ['잔디', '비교', '명장면', '분포', '리듬'],
  '성장': ['그래프', '능력', '스타일', '판세', '흐름', '레벨'],
  '소식': ['소식', '매일', '놀이'],
  '장비': ['변화', '전당', '심볼'],
  '관리': ['관리'],
};
const ORDER = Object.keys(TABS);
// 구역 자리. 열쇠 = 구역 id, 없으면 data-tab. 시즌 흐름 (레이스, 트랙, 순위 변동, 등반) 은 경쟁 > 시즌 한 곳
const LAYOUT = {
  headlineBox: ['경쟁', '오늘'], '칭호': ['경쟁', '오늘'], '점수': ['경쟁', '오늘'], '라이벌': ['경쟁', '오늘'],
  '결투': ['경쟁', '대결'], '리그': ['경쟁', '대결'], '토너먼트': ['경쟁', '대결'],
  '레이스': ['경쟁', '시즌'], trackBox: ['경쟁', '시즌'], '변동': ['경쟁', '시즌'], climbBox: ['경쟁', '시즌'],
  serverBox: ['경쟁', '업적'], trophyBox: ['경쟁', '업적'], '배경': ['소식', '놀이'],
  weekBox: ['주간', '함께'], bossBox: ['주간', '함께'], goalBox: ['주간', '함께'], pairsBox: ['주간', '함께'],
  voteBox: ['주간', '함께'], cheerBox: ['주간', '함께'], pokeBox: ['주간', '함께'], myGoalBox: ['주간', '함께'], betsBox: ['주간', '함께'],
  recapBox: ['주간', '결산'], '썬데이': ['주간', '결산'], rarityBox: ['주간', '결산'],
  grassBox: ['기록', '잔디'], ghostBox: ['기록', '잔디'], thenNowBox: ['기록', '비교'], clubsBox: ['기록', '비교'],
  chartBox: ['성장', '그래프'], cmpBox: ['성장', '그래프'], dowBox: ['성장', '그래프'], pacerBox: ['성장', '그래프'],
  '육각형': ['성장', '능력'], homeworkBox: ['성장', '능력'], '환산': ['성장', '능력'], detailBox: ['성장', '능력'],
  '소식': ['소식', '소식'], '운세': ['소식', '놀이'], shareBox: ['소식', '놀이'],
  equipBox: ['장비', '변화'], hallBox: ['장비', '전당'],
  // 2차 묶음 2 (기록 해설): 점수 분해는 점수 옆, 단계 칭호는 업적, 링은 잔디, 구간 최고와 궁합은 비교
  '점수 분해': ['경쟁', '오늘'], '단계 칭호': ['경쟁', '업적'],
  // 직업 순위, 부캐, 패션왕, 연무장 (한 구역이 길어 칩 하나)
  jobplayBox: ['경쟁', '직업'],
  jobLeadBox: ['경쟁', '직업'],
  '활동 링': ['기록', '잔디'], '구간 최고': ['기록', '비교'], '궁합': ['기록', '비교'],
  '사건 표식': ['성장', '그래프'], '고지 사다리': ['성장', '능력'], '전투력 백분위': ['성장', '능력'],
  '한 줄 해설': ['소식', '소식'], '하루 경계': ['소식', '소식'],
  // 3차 아이디어 묶음 (/spotlight): 1등과 맞대기는 경쟁 > 왕관, 그림은 성장 > 스타일
  '왕관 격자': ['경쟁', '왕관'],
  '상대 전적': ['경쟁', '왕관'],
  '사분면': ['성장', '스타일'],
  '폼 카드': ['경쟁', '왕관'],
  '스타일 레이더': ['성장', '스타일'],
  '레벨 스플릿': ['성장', '스타일'],
  '경험치 점유율': ['성장', '판세'],
  '레벨 게이지': ['성장', '판세'],
  '내일 예보': ['성장', '판세'],
  // 3차 둘째 묶음: 흐름 그림은 성장 > 흐름, 방 기억은 기록 > 명장면, 하루 증가 모양은 기록 > 분포, 주 단위 리듬은 기록 > 리듬, 레벨 단위 기록은 성장 > 레벨, 심볼과 헥사는 장비 > 심볼
  '1등과의 거리': ['성장', '흐름'],
  '명장면': ['기록', '명장면'],
  '성장 유형': ['기록', '분포'],
  '방 계기판': ['기록', '명장면'],
  '축제일': ['기록', '명장면'],
  '완벽한 주': ['기록', '리듬'],
  '캐릭터 나이': ['기록', '명장면'],
  '성장 줄무늬': ['기록', '분포'],
  '분포 상자': ['기록', '분포'],
  '등수 분포': ['기록', '분포'],
  '주중 주말': ['기록', '리듬'],
  '노력 범위': ['기록', '리듬'],
  '컨디션': ['성장', '흐름'],
  '전투력 지수': ['성장', '흐름'],
  '레벨 정렬': ['성장', '레벨'],
  '예상 적중': ['성장', '레벨'],
  '심볼 지도': ['장비', '심볼'],
  '헥사 진행': ['장비', '심볼'],
  '너만 있는 것': ['경쟁', '업적'],
  // 4차 묶음 (/spotlight): 오늘 노릴 것은 소식 > 매일, 주 마감 놀이는 주간 > 마감
  '오늘의 문턱': ['소식', '매일'],
  '오늘의 미션': ['소식', '매일'],
  '어제 시상식': ['소식', '매일'],
  '연속 위기': ['소식', '매일'],
  '짝 연속': ['주간', '마감'],
  '주 마감': ['주간', '마감'],
  '주간 빙고': ['주간', '마감'],
  '지난 주 이맘때': ['주간', '마감'],
  '그날의 방': ['성장', '레벨'],
  '90일 터줏대감': ['기록', '리듬'],
  '숨은 통계': ['소식', '매일'],
  // 4차 끝
};
// 칩마다 주인공 구역 하나 (개편 5). 주인공은 띄운 카드에 큰 제목, 나머지는 카드 없이 가는 줄로 나눈 보조 구역 (app.css .lead)
// 표에 없거나 그 구역이 숨으면 그 칩의 첫 보이는 구역 (조작 줄 .ctl 제외)
const LEAD = {
  '경쟁/오늘': '칭호', '경쟁/대결': '결투', '경쟁/시즌': '레이스', '경쟁/업적': 'trophyBox', '경쟁/직업': 'jobplayBox',
  '주간/함께': 'weekBox', '주간/결산': 'recapBox', '기록/잔디': 'grassBox', '기록/비교': 'thenNowBox',
  '성장/그래프': 'chartBox', '성장/능력': '육각형', '소식/소식': '소식', '소식/놀이': 'shareBox',
  '장비/변화': 'equipBox', '장비/전당': 'hallBox',
  '성장/흐름': '1등과의 거리', '기록/명장면': '명장면',
  '기록/분포': '성장 줄무늬',
  '기록/리듬': '노력 범위',
  '성장/레벨': '레벨 정렬',
  '장비/심볼': '심볼 지도',
  '주간/마감': '주 마감',
  '소식/매일': '오늘의 문턱',
};
// 넓은 화면에서 곁 기둥으로 보내는 받침 구역 (칩마다 하나까지). 리그 판이 가운데로 가는 경쟁 > 오늘은 칭호 카드가 곁으로
const ASIDE = { '경쟁/오늘': '칭호' };
const wide = matchMedia('(min-width:1080px)');
const isKey = (s, k) => Boolean(k) && (s.id === k || s.dataset.tab === k);
// 옛 묶음 이름 (다른 작업이 아직 쓰는 이름) -> 지금 탭. 「분석」 은 「성장」 에 합침 (2026-12-18 개편 3)
const ALIAS = { '분석': '성장' };
// data-group 이 없는 구역 (다른 묶음 작업이 만든 것) 의 자리
const BY_TAB = { '상세': '성장', '장비': '장비', '관리': '관리', '투표': '주간', '목표': '주간', '보스': '주간', '결산': '주간', '기록': '기록', '등반': '경쟁', '공유': '소식', '트랙': '경쟁' };
const KEY = 'maple-room-view';
const norm = (g) => ALIAS[g] || g;
const saved = (() => { try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { return {}; } })();
let current = norm(saved.tab || ORDER[0]);
// 탭마다 마지막으로 고른 칩
const subOf = saved.subs && typeof saved.subs === 'object' ? saved.subs : {};

const tabName = (s) => s.dataset.tab || (s.querySelector('h2')?.textContent || '').split('(')[0].trim();
function placeOf(s) {
  const fixed = LAYOUT[s.id] || LAYOUT[s.dataset.tab];
  if (fixed) return fixed;
  const g = norm(s.dataset.group || BY_TAB[tabName(s)] || '소식');
  return [g, (TABS[g] || [''])[0]];
}
const groupOf = (s) => placeOf(s)[0];
// 기둥 둘. 방 머리 바로 뒤에 한 번만 만듦 (구역은 core.js mountSections 가 #room 끝에 붙이고 여기서 옮김)
const side = document.createElement('div');
side.className = 'room-side';
const main = document.createElement('div');
main.className = 'room-main';
const subBar = document.createElement('nav');
subBar.id = 'subtabs';
subBar.className = 'subtabs';
subBar.setAttribute('aria-label', '탭 안 칩');
// 넓은 화면 (1080 이상) 의 곁 기둥 (개편 7): 오늘 1등 머리 카드와 받쳐 주는 카드. 리그 판은 경쟁 > 오늘에서 본 기둥 가운데 주인공
const aside = document.createElement('div');
aside.className = 'room-aside';
room.querySelector('.room-head').after(side, main, aside);
side.appendChild(hero);
main.append(bar, subBar);
const sections = () => [...side.children, ...main.children, ...aside.children].filter((n) => n.tagName === 'SECTION');
const shown = (s) => !s.classList.contains('hide');

function tabButton(label, on, onClick, role) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.setAttribute('role', role);
  b.setAttribute('aria-selected', String(on));
  b.tabIndex = on ? 0 : -1;
  b.className = on ? 'on' : '';
  b.onclick = onClick;
  return b;
}

function save() { sessionStorage.setItem(KEY, JSON.stringify({ tab: current, subs: subOf })); }

function build() {
  // 새로 붙은 구역을 기둥으로 (등록 순서 유지)
  for (const s of room.querySelectorAll(':scope > section')) {
    s.mrSeq = seq++;
    (groupOf(s) === 'home' ? side : main).appendChild(s);
  }
  const live = sections().filter((s) => shown(s) && groupOf(s) !== 'home');
  const groups = new Set(live.map(groupOf));
  const list = [...ORDER.filter((g) => groups.has(g)), ...[...groups].filter((g) => !ORDER.includes(g))];
  if (!list.includes(current)) current = list[0] || ORDER[0];
  // 이 탭에서 구역이 보이는 칩만
  const subsLive = new Set(live.filter((s) => groupOf(s) === current).map((s) => placeOf(s)[1]));
  const subs = (TABS[current] || []).filter((k) => subsLive.has(k));
  let sub = subOf[current];
  if (!subs.includes(sub)) sub = subs[0] || '';
  if (sub) subOf[current] = sub;
  // 멤버가 하나도 없으면 묶음 기둥째 숨김 (빈 칭호, 빈 그래프 대신 순위 칸의 안내 하나). 뺀 멤버를 되돌릴 관리 칸이 보이면 둠
  const manage = sections().find((s) => groupOf(s) === '관리' && !s.classList.contains('hide'));
  const none = !room.querySelector('.rk') && !manage;
  // 순위를 크게 보이는 자리 = 경쟁 > 오늘. 빈 방도 순위 칸 (안내) 을 크게
  const view = none ? '경쟁/오늘' : current + '/' + sub;
  if (room.dataset.tab !== current) room.dataset.tab = current;
  if (room.dataset.view !== view) room.dataset.view = view;
  const sig = list.join('|') + '>' + current;
  if (bar.dataset.sig !== sig) {
    bar.dataset.sig = sig;
    bar.innerHTML = '';
    bar.setAttribute('role', 'tablist');
    for (const g of list) bar.appendChild(tabButton(g, g === current, () => pick(g), 'tab'));
  }
  const subSig = subs.join('|') + '>' + sub;
  if (subBar.dataset.sig !== subSig) {
    subBar.dataset.sig = subSig;
    subBar.innerHTML = '';
    subBar.setAttribute('role', 'tablist');
    if (subs.length > 1) for (const k of subs) subBar.appendChild(tabButton(k, k === sub, () => pick(current, k), 'tab'));
  }
  if (subBar.classList.contains('hide') !== subs.length < 2) subBar.classList.toggle('hide', subs.length < 2);
  if (main.classList.contains('hide') !== none) main.classList.toggle('hide', none);
  const here = [];
  for (const s of sections()) {
    const [g, k] = placeOf(s);
    const off = g !== 'home' && (g !== current || (subs.length > 1 && k !== sub));
    if (s.classList.contains('g-off') !== off) s.classList.toggle('g-off', off);
    if (!off && g !== 'home' && shown(s) && !s.classList.contains('ctl') && !s.dataset.fold) here.push(s);
  }
  const rankBox = document.getElementById('rankBox');
  const centerRank = arrange(view, here, rankBox);
  // 주인공 구역 하나 (바뀔 때만 건드려 되먹임이 멈춤). 넓은 화면 경쟁 > 오늘은 리그 판이 주인공
  const lead = centerRank ? rankBox : here.find((s) => isKey(s, LEAD[view]) && s.parentElement === main) || here.find((s) => s.parentElement === main) || null;
  for (const s of sections()) if (s.classList.contains('lead') !== (s === lead)) s.classList.toggle('lead', s === lead);
  pairUp();
}

// 넓은 화면 2열 (1240 이상): 반 칸 구역이 홀수면 마지막 하나를 두 칸으로 (.solo). 바뀔 때만 건드림
const twoCol = matchMedia('(min-width:1240px)');
// 두 칸을 다 쓰는 구역 (app.css 1240 이상 규칙과 같은 선택자)
const WIDE = ':is(:has(.scroll),:has(table),:has(svg[role=img]),:has(.chart-wrap),:has(.in-svg),:has(.dv-feed))';
function pairUp() {
  const half = [];
  for (const s of main.children) {
    if (s.tagName !== 'SECTION' || !twoCol.matches) continue;
    const on = !s.classList.contains('g-off') && shown(s) && !s.classList.contains('lead') && !s.classList.contains('ctl') && !(s.dataset.fold && !room.classList.contains('fold-open'));
    if (on && !s.matches(WIDE)) half.push(s);
  }
  const solo = half.length % 2 ? half[half.length - 1] : null;
  for (const s of main.children) if (s.tagName === 'SECTION' && s.classList.contains('solo') !== (s === solo)) s.classList.toggle('solo', s === solo);
}
twoCol.addEventListener('change', () => build());

// 기둥 배치 (개편 7). 바뀔 때만 옮겨서 MutationObserver 되먹임이 멈춤
// 넓은 화면: 머리 카드는 곁 기둥 맨 위. 경쟁 > 오늘은 리그 판을 칩 줄 바로 뒤 (가운데 주인공), ASIDE 구역을 곁으로. 다른 칩은 리그 판이 곁 기둥
// 폰: 모두 제자리 (옆 기둥 = 머리 카드 + 리그 판, 본 기둥 = 구역). 순서는 app.css order
let seq = 0;
// 곁에서 돌아오는 구역은 등록 순서 자리로 (폰은 같은 order 안에서 DOM 순서가 화면 순서)
function home(s) {
  if (s.parentElement === main) return;
  const next = [...main.children].find((n) => n.tagName === 'SECTION' && n.mrSeq > s.mrSeq);
  next ? next.before(s) : main.appendChild(s);
}
function put(el, parent, after) {
  if (!el) return;
  if (after ? after.nextElementSibling !== el : el.parentElement !== parent) after ? after.after(el) : parent.appendChild(el);
}
function arrange(view, here, rankBox) {
  const back = sections().filter((s) => s.parentElement === aside && s !== rankBox);
  if (!wide.matches) {
    put(hero, side, null);
    if (hero.nextElementSibling !== rankBox && rankBox) hero.after(rankBox);
    for (const s of back) home(s);
    return false;
  }
  put(hero, aside, null);
  if (aside.firstElementChild !== hero) aside.prepend(hero);
  const center = view === '경쟁/오늘' && Boolean(rankBox);
  if (center) put(rankBox, main, subBar);
  else put(rankBox, aside, hero);
  const pick = here.find((s) => isKey(s, ASIDE[view]));
  for (const s of back) if (s !== pick) home(s);
  if (pick) put(pick, aside, center ? hero : rankBox || hero);
  return center;
}
wide.addEventListener('change', () => build());

// 탭 바 위로 스크롤 (붙은 탭 바 아래에서 새 묶음의 첫 구역이 바로 보이게)
// 붙은 탭 바는 제 자리를 못 재서 앞 것의 끝으로 잼: 넓은 화면은 본 기둥 위 끝, 폰은 머리 카드 (없으면 방 머리) 아래 끝
function toTabs() {
  const prev = hero.offsetParent ? hero : room.querySelector('.room-head');
  const top = Math.round(matchMedia('(min-width:1080px)').matches ? main.getBoundingClientRect().top + scrollY : prev.getBoundingClientRect().bottom + scrollY);
  if (scrollY > top) scrollTo({ top, behavior: 'instant' });
}

// g = 탭, k = 칩 (없으면 그 탭의 마지막 칩). push = history 항목 쌓기 (뒤로 가기로 되돌릴 때는 안 쌓음)
function pick(g, k, { scroll = true, push = true } = {}) {
  const before = room.dataset.view;
  current = g;
  if (k) subOf[g] = k;
  save();
  build();
  const after = room.dataset.view;
  if (after !== before) {
    // 지금 항목에 떠나는 자리를 먼저 적음 (처음 항목은 구역이 붙기 전에 적혀 칩이 비어 있을 수 있음)
    if (push && before) {
      const [bt, bs] = before.split('/');
      history.replaceState({ ...(history.state || {}), mrView: { tab: bt, sub: bs } }, '');
    }
    if (push) history.pushState({ ...(history.state || {}), mrView: { tab: current, sub: subOf[current] || '' } }, '');
    // 같은 자리에서 다시 그림: 이제 보이는 그래프가 실제 폭을 잼 (늦게 그리면 900 폭 그림이 쪼그라든 채 보임)
    if (state.room) render();
  }
  if (scroll) toTabs();
}

// 뒤로, 앞으로 가기: 쌓아 둔 탭과 칩을 되살림 (방 라우팅의 hashchange 와 따로)
addEventListener('popstate', (e) => {
  const v = e.state?.mrView;
  if (v && (v.tab !== current || v.sub !== (subOf[current] || ''))) pick(v.tab, v.sub, { push: false, scroll: false });
});

// 탭 바, 칩 줄 화살표 이동 (tablist 관례)
function arrows(el, go) {
  el.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const tabs = [...el.children];
    const i = tabs.findIndex((b) => b.getAttribute('aria-selected') === 'true');
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    e.preventDefault();
    go(tabs[j].textContent);
    el.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
  });
}
arrows(bar, (t) => pick(t, null, { scroll: false }));
arrows(subBar, (t) => pick(current, t, { scroll: false }));

// 구역이 다른 묶음의 구역을 열 때: dispatchEvent(new CustomEvent('maple-open', { detail: '<section id>' }))
// 그 구역의 탭과 칩으로 바꾸고, 접힌 쓰기 놀이면 펼친 뒤 그 구역으로 스크롤
addEventListener('maple-open', (e) => {
  const s = document.getElementById(e.detail);
  if (!s || s.tagName !== 'SECTION') return;
  if (s.dataset.fold) room.classList.add('fold-open');
  const [g, k] = placeOf(s);
  pick(g, k, { scroll: false });
  s.scrollIntoView({ block: 'start' });
});
// 접힌 쓰기 놀이 전체 펴고 접기: dispatchEvent(new CustomEvent('maple-fold', { detail: true | false }))
addEventListener('maple-fold', (e) => room.classList.toggle('fold-open', Boolean(e.detail)));

// 구역이 붙거나 숨김이 바뀌면 다시. g-off 는 바뀔 때만 건드려서 되먹임이 멈춤
new MutationObserver(build).observe(room, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
build();
history.replaceState({ ...(history.state || {}), mrView: { tab: current, sub: subOf[current] || '' } }, '');
