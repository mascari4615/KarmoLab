// 화면 뼈대 (리그 순위표 배치). 방 머리 아래에 기둥 둘을 만들고 구역을 묶음 탭으로 나눔
// - 옆 기둥 (.room-side) = 오늘 1등 머리 카드 (#headline) + 순위 (data-group="home"). 넓은 화면은 왼쪽에 붙어 따라옴
// - 본 기둥 (.room-main) = 붙는 탭 바 + 고른 묶음의 구역. 한 번에 한 묶음만 보임
// - 폰 (1080 아래) 은 두 기둥을 풀어 (display:contents) 머리 카드, 탭 바, 순위, 구역 순으로 쌓음 (app.css order)
//   그래서 375x812 첫 화면에 탭 바와 순위 6줄이 같이 들어감. 경쟁 말고 다른 탭에서는 순위가 한 줄 띠로 접힘 (#room[data-tab])
// - 묶음 = section 의 data-group. 옛 이름은 ALIAS 로 옮김, 그래도 없으면 BY_TAB (data-tab), 그것도 없으면 「소식」
// - data-fold="play" 구역 (쓰기 놀이) 은 접혀 있다가 이번 주 판의 목록이나 maple-open 사건으로 펼침
// - 고른 묶음은 이 탭 (sessionStorage) 에만 기억. 주소 # 은 방 라우팅 몫이라 쓰지 않음
// - 탭을 고르면 그 자리에서 render() 를 한 번 불러 그래프를 실제 폭으로 그림 (숨은 동안 폭 0 이라 못 그린 것)
import { state, render } from './core.js';

const room = document.getElementById('room');
const bar = document.getElementById('tabs');
const hero = document.getElementById('headline');

// 화면 왼쪽부터 탭 순서. 새 구역은 data-group 으로 이 중 하나를 고름
const ORDER = ['경쟁', '주간', '기록', '성장', '소식', '장비', '관리'];
// 옛 묶음 이름 (다른 작업이 아직 쓰는 이름) -> 지금 묶음. 「분석」 은 「성장」 에 합침 (2026-12-18 개편 3)
const ALIAS = { '분석': '성장' };
// data-group 이 없는 구역 (다른 묶음 작업이 만든 것) 의 자리
const BY_TAB = { '상세': '성장', '장비': '장비', '관리': '관리', '투표': '주간', '목표': '주간', '보스': '주간', '결산': '주간', '기록': '기록', '등반': '기록', '공유': '소식', '트랙': '소식' };
const KEY = 'maple-room-group';
const norm = (g) => ALIAS[g] || g;
let current = norm(sessionStorage.getItem(KEY) || ORDER[0]);

const tabName = (s) => s.dataset.tab || (s.querySelector('h2')?.textContent || '').split('(')[0].trim();
const groupOf = (s) => norm(s.dataset.group || BY_TAB[tabName(s)] || '소식');
// 기둥 둘. 방 머리 바로 뒤에 한 번만 만듦 (구역은 core.js mountSections 가 #room 끝에 붙이고 여기서 옮김)
const side = document.createElement('div');
side.className = 'room-side';
const main = document.createElement('div');
main.className = 'room-main';
room.querySelector('.room-head').after(side, main);
side.appendChild(hero);
main.appendChild(bar);
const sections = () => [...side.children, ...main.children].filter((n) => n.tagName === 'SECTION');

function build() {
  // 새로 붙은 구역을 기둥으로 (등록 순서 유지)
  for (const s of room.querySelectorAll(':scope > section')) (groupOf(s) === 'home' ? side : main).appendChild(s);
  const live = new Set(sections().filter((s) => !s.classList.contains('hide') && groupOf(s) !== 'home').map(groupOf));
  const list = [...ORDER.filter((g) => live.has(g)), ...[...live].filter((g) => !ORDER.includes(g))];
  if (!list.includes(current)) current = list[0] || ORDER[0];
  if (room.dataset.tab !== current) room.dataset.tab = current;
  const sig = list.join('|') + '>' + current;
  if (bar.dataset.sig !== sig) {
    bar.dataset.sig = sig;
    bar.innerHTML = '';
    bar.setAttribute('role', 'tablist');
    for (const g of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = g;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(g === current));
      b.tabIndex = g === current ? 0 : -1;
      b.className = g === current ? 'on' : '';
      b.onclick = () => pick(g);
      bar.appendChild(b);
    }
  }
  // 멤버가 하나도 없으면 묶음 기둥째 숨김 (빈 칭호, 빈 그래프 대신 순위 칸의 안내 하나). 뺀 멤버를 되돌릴 관리 칸이 보이면 둠
  const manage = sections().find((s) => groupOf(s) === '관리' && !s.classList.contains('hide'));
  const none = !side.querySelector('.rk') && !manage;
  if (main.classList.contains('hide') !== none) main.classList.toggle('hide', none);
  for (const s of sections()) {
    const off = groupOf(s) !== 'home' && groupOf(s) !== current;
    if (s.classList.contains('g-off') !== off) s.classList.toggle('g-off', off);
  }
}

// 탭 바 위로 스크롤 (붙은 탭 바 아래에서 새 묶음의 첫 구역이 바로 보이게)
// 붙은 탭 바는 제 자리를 못 재서 앞 것의 끝으로 잼: 넓은 화면은 본 기둥 위 끝, 폰은 머리 카드 (없으면 방 머리) 아래 끝
function toTabs() {
  const prev = hero.offsetParent ? hero : room.querySelector('.room-head');
  const top = Math.round(matchMedia('(min-width:1080px)').matches ? main.getBoundingClientRect().top + scrollY : prev.getBoundingClientRect().bottom + scrollY);
  if (scrollY > top) scrollTo({ top, behavior: 'instant' });
}

function pick(g, { scroll = true } = {}) {
  if (g !== current) {
    current = g;
    sessionStorage.setItem(KEY, g);
    build();
    // 같은 자리에서 다시 그림: 이제 보이는 그래프가 실제 폭을 잼 (늦게 그리면 900 폭 그림이 쪼그라든 채 보임)
    if (state.room) render();
  }
  if (scroll) toTabs();
}

// 탭 바 화살표 이동 (tablist 관례)
bar.addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const tabs = [...bar.children];
  const i = tabs.findIndex((b) => b.getAttribute('aria-selected') === 'true');
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  e.preventDefault();
  pick(tabs[j].textContent, { scroll: false });
  bar.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
});

// 구역이 다른 묶음의 구역을 열 때: dispatchEvent(new CustomEvent('maple-open', { detail: '<section id>' }))
// 그 구역의 묶음으로 바꾸고, 접힌 쓰기 놀이면 펼친 뒤 그 구역으로 스크롤
addEventListener('maple-open', (e) => {
  const s = document.getElementById(e.detail);
  if (!s || s.tagName !== 'SECTION') return;
  if (s.dataset.fold) room.classList.add('fold-open');
  pick(groupOf(s), { scroll: false });
  s.scrollIntoView({ block: 'start' });
});
// 접힌 쓰기 놀이 전체 펴고 접기: dispatchEvent(new CustomEvent('maple-fold', { detail: true | false }))
addEventListener('maple-fold', (e) => room.classList.toggle('fold-open', Boolean(e.detail)));

// 구역이 붙거나 숨김이 바뀌면 다시. g-off 는 바뀔 때만 건드려서 되먹임이 멈춤
new MutationObserver(build).observe(room, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
build();
