// 붙는 묶음 탭 바. 구역 (section) 을 묶음 몇 개로 나눠 한 번에 한 묶음만 보임
// - 묶음 = section 의 data-group, 없으면 아래 BY_TAB (data-tab 또는 h2 글자), 그래도 없으면 「소식」
// - data-group="home" 은 옆 기둥 (.room-side) 으로 옮겨 늘 보임 (순위). 나머지는 .room-main 의 탭 바 아래
//   폰은 위아래로 쌓이고, 넓은 화면은 왼쪽 순위 + 오른쪽 묶음 두 기둥 (app.css)
// - 숨긴 구역 (hide) 만 남은 묶음은 탭도 빠짐
// - 고른 묶음은 이 탭 (sessionStorage) 에만 기억. 주소 # 은 방 라우팅 몫이라 쓰지 않음
const room = document.getElementById('room');
const bar = document.getElementById('tabs');

// 화면 왼쪽부터 탭 순서. 새 구역은 data-group 으로 이 중 하나를 고름
const ORDER = ['경쟁', '주간', '성장', '소식', '장비', '분석', '관리'];
// data-group 이 없는 구역 (다른 묶음 작업이 만든 것) 의 자리
const BY_TAB = { '상세': '분석', '장비': '장비', '관리': '관리', '투표': '주간', '목표': '주간', '보스': '주간', '결산': '주간' };
const KEY = 'maple-room-group';
let current = sessionStorage.getItem(KEY) || ORDER[0];

const tabName = (s) => s.dataset.tab || (s.querySelector('h2')?.textContent || '').split('(')[0].trim();
const groupOf = (s) => s.dataset.group || BY_TAB[tabName(s)] || '소식';
// 기둥 둘. 방 머리 바로 뒤에 한 번만 만듦 (구역은 core.js mountSections 가 #room 끝에 붙이고 여기서 옮김)
const side = document.createElement('div');
side.className = 'room-side';
const main = document.createElement('div');
main.className = 'room-main';
room.querySelector('.room-head').after(side, main);
main.appendChild(bar);
const sections = () => [...side.children, ...main.children].filter((n) => n.tagName === 'SECTION');

function build() {
  // 새로 붙은 구역을 기둥으로 (등록 순서 유지)
  for (const s of room.querySelectorAll(':scope > section')) (groupOf(s) === 'home' ? side : main).appendChild(s);
  const live = new Set(sections().filter((s) => !s.classList.contains('hide') && groupOf(s) !== 'home').map(groupOf));
  const list = [...ORDER.filter((g) => live.has(g)), ...[...live].filter((g) => !ORDER.includes(g))];
  if (!list.includes(current)) current = list[0] || ORDER[0];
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

function pick(g) {
  if (g === current) return;
  current = g;
  sessionStorage.setItem(KEY, g);
  build();
  // 탭 바가 화면 위에 붙어 있으면 새 묶음의 첫 구역이 바로 보이게 탭 바 자리로
  // 붙는 탭 바는 offsetTop 이 붙은 자리라서 감싼 기둥의 위 끝으로 잼
  const top = Math.round(main.getBoundingClientRect().top + scrollY);
  if (scrollY > top) scrollTo({ top, behavior: 'instant' });
  // 묶음을 바꾸면 그래프 폭을 다시 잼 (숨긴 동안 폭 0 이라 그리지 못한 것)
  dispatchEvent(new Event('resize'));
}

// 구역이 붙거나 숨김이 바뀌면 다시. g-off 는 바뀔 때만 건드려서 되먹임이 멈춤
new MutationObserver(build).observe(room, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
build();
