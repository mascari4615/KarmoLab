// 화면 진입. 구역을 등록 순서대로 붙이고 머리 줄 (만들기, 추가, 갱신, 링크 복사) 을 잇고 라우팅 시작
import { $, API, state, code, editKey, say, ERR, api, act, render, route, mountSections } from './core.js';
import { SECTIONS } from './sections/index.js';

const loaded = await Promise.all(SECTIONS.map((name) => import(`./sections/${name}.js`)));
mountSections(loaded.map((m) => m.default));
await import('./notes.js');

const viewLink = () => location.href.split('#')[0] + '#' + code();
const editLink = () => viewLink() + '/' + editKey();
async function copy(text, label) {
  try { await navigator.clipboard.writeText(text); say($('msg'), label + '를 복사했습니다.'); } catch { say($('msg'), text); }
}

$('make').onclick = async () => {
  // 운영자 비밀은 서버가 요구할 때만 입력 칸을 보임
  const secret = $('createSecret').value;
  try { const r = await api(API, 'POST', { name: $('roomName').value }, secret ? { 'X-Create-Secret': secret } : {}); state.justCreated = true; location.hash = r.code + '/' + r.editKey; }
  catch (e) { if (e.message === 'create_secret') $('createSecret').classList.remove('hide'); say($('startMsg'), ERR[e.message] || '방을 못 만들었습니다.', true); }
};
$('add').onclick = () => { const n = $('nick').value.trim(); if (n) act(async () => { await api(`${API}/${code()}/members`, 'POST', { nickname: n }); $('nick').value = ''; }); };
$('nick').onkeydown = (e) => { if (e.key === 'Enter') $('add').click(); };
$('refresh').onclick = () => act(() => api(`${API}/${code()}/refresh`, 'POST', {}));
$('copyView').onclick = () => copy(viewLink(), '보기 링크');
$('copyEdit').onclick = () => copy(editLink(), '편집 링크');
addEventListener('hashchange', route);
let resizeTimer = 0;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (state.room) render(); }, 150); });
route();
