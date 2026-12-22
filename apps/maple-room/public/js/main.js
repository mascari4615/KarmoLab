// 화면 진입. 구역을 등록 순서대로 붙이고 머리 줄 (추가, 갱신, 링크 복사) 을 잇고 라우팅 시작. 방 만들기와 처음 안내는 onboard.js
import { $, API, state, code, editKey, say, api, act, render, route, mountSections } from './core.js';
import { SECTIONS } from './sections/index.js';
// 로그인 왕복에서 돌아온 주소를 route() 전에 되돌려야 해서 정적 import
import './session.js';

const loaded = await Promise.all(SECTIONS.map((name) => import(`./sections/${name}.js`)));
mountSections(loaded.map((m) => m.default));
await import('./notes.js');

const viewLink = () => location.href.split('#')[0] + '#' + code();
const editLink = () => viewLink() + '/' + editKey();
async function copy(text, label) {
  try { await navigator.clipboard.writeText(text); say($('msg'), label + ' 복사됨'); } catch { say($('msg'), text); }
}

// 방 만들기는 js/onboard.js (첫 화면)
$('refresh').onclick = () => act(() => api(`${API}/${code()}/refresh`, 'POST', {}));
$('copyView').onclick = () => copy(viewLink(), '보기 링크');
$('copyEdit').onclick = () => copy(editLink(), '편집 링크');
addEventListener('hashchange', route);
let resizeTimer = 0;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (state.room) render(); }, 150); });
route();
