// 화면 진입. 머리 줄 (갱신, 링크 복사, 메뉴) 을 잇고 라우팅 시작. 옛 구역은 들어갈 때만 받음. 방 만들기와 처음 안내는 onboard.js
import { $, API, state, code, say, api, act, render, route, mountSections, oldScreen, detailScreen, detailTarget } from './core.js';
import { SECTIONS } from './sections/index.js';
// 로그인 왕복에서 돌아온 주소를 route() 전에 되돌려야 해서 정적 import
import './session.js';
// 첫 화면 그리기가 붙은 뒤에 route() (늦으면 옛 구역을 받으러 감)
import './home.js';
import { viewShareUrl } from './onboard.js';
import { openShare } from './share.js';
import { openEdit } from './editroom.js';

let mounted = false;
oldScreen.load = async () => {
  if (!mounted) {
    const loaded = await Promise.all(SECTIONS.map((name) => import(`./sections/${name}.js`)));
    mountSections(loaded.map((m) => m.default));
    mounted = true;
  }
  // 셸은 붙은 구역을 보고 기억한 탭을 고르므로 그 뒤에
  await import('./shell.js');
  await import('./notes.js');
};

// 캐릭터 상세는 처음 열 때 받고, 그 뒤로는 닫힌 것도 여기서 치움
let detail = null;
detailScreen.render = () => {
  if (detail) detail.renderDetail();
  else if (detailTarget().member) import('./sections/detail.js').then((m) => { detail = m; m.renderDetail(); }, () => say($('msg'), '상세를 불러오지 못함', true));
};

async function copy(text, label) {
  try { await navigator.clipboard.writeText(text); say($('msg'), label + ' 복사됨'); } catch { say($('msg'), text); }
}

// 방 만들기는 js/onboard.js (첫 화면)
$('refresh').onclick = () => act(() => api(`${API}/${code()}/refresh`, 'POST', {}));
$('copyView').onclick = () => (state.room?.demo ? copy(viewShareUrl(), '보기 링크') : openShare());
$('editRoom').onclick = openEdit;

// 폰의 방 메뉴. 넓은 화면에서는 단추가 숨고 할 일이 머리에 그대로 보임
const menu = $('headMenu'), acts = $('linkRow');
const openMenu = (on) => { acts.classList.toggle('open', on); menu.setAttribute('aria-expanded', String(on)); };
menu.onclick = () => openMenu(!acts.classList.contains('open'));
addEventListener('click', (e) => { if (!menu.contains(e.target)) openMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && acts.classList.contains('open')) { openMenu(false); menu.focus(); } });

addEventListener('hashchange', () => { openMenu(false); route(); });
let resizeTimer = 0;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (state.room) render(); }, 150); });
route();
