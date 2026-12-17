// 붙는 탭 바. #room 의 구역 (section) 마다 탭 하나, 누르면 그 구역으로 스크롤, 보이는 구역을 켬
// 탭 이름 = section 의 data-tab, 없으면 h2 글자 (괄호 앞). data-notab 이거나 숨긴 구역은 뺌
// 주소 # 은 방 라우팅 몫이라 쓰지 않음 (스크롤은 같은 화면 안 조작이라 history 도 안 쌓음)
const room = document.getElementById('room');
const bar = document.getElementById('tabs');
let current = null;

const tabName = (s) => s.dataset.tab || (s.querySelector('h2')?.textContent || '').split('(')[0].trim();
const targets = () => [...room.querySelectorAll(':scope > section')].filter((s) => !s.hasAttribute('data-notab') && !s.classList.contains('hide') && tabName(s));

function build() {
  const list = targets();
  const sig = list.map(tabName).join('|');
  if (bar.dataset.sig === sig) { spy(); return; }
  bar.dataset.sig = sig;
  bar.innerHTML = '';
  for (const s of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = tabName(s);
    b.onclick = () => { s.scrollIntoView({ block: 'start' }); mark(s); };
    b._target = s;
    bar.appendChild(b);
  }
  spy();
}

function mark(s) {
  current = s;
  for (const b of bar.children) {
    const on = b._target === s;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    if (on && bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: b.offsetLeft - 16, behavior: 'smooth' });
  }
}

// 탭 바 바로 아래를 지나는 마지막 구역이 지금 구역
function spy() {
  const line = bar.getBoundingClientRect().bottom + 24;
  let pick = null;
  // 맨 위면 첫 구역 (구역 머리가 탭 바보다 아래에 있어도)
  if (scrollY < 8) { pick = bar.firstChild?._target ?? null; if (pick !== current) mark(pick); return; }
  for (const b of bar.children) if (b._target.getBoundingClientRect().top <= line) pick = b._target;
  pick ??= bar.firstChild?._target ?? null;
  if (pick !== current) mark(pick);
}

new MutationObserver(build).observe(room, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
let ticking = false;
addEventListener('scroll', () => { if (ticking) return; ticking = true; requestAnimationFrame(() => { ticking = false; spy(); }); }, { passive: true });
build();
