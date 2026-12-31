// 빈 KarmoLab. 두 가지만 함: 옛 화면 주소 (#도구) 를 새 자리로, 옛 데스크톱 앱에는 새 판 단추
const page = location.hash.slice(1);
const room = /(^|[?&])room=/.test(location.search);
if (page && page !== 'home' || room) {
  const arcade = /^arcade\b/.test(page) || room;
  location.replace((arcade ? 'https://arcade.mascari4615.com/' : 'https://toys.mascari4615.com/') + location.search + location.hash);
}
// 0.1.156 까지의 앱은 이 주소를 열고, 다른 주소로 넘기면 앱 창이 아니라 브라우저가 열림
const invoke = window.__TAURI__?.core?.invoke;
if (invoke) {
  const b = document.createElement('button');
  b.className = 'k-pill';
  b.textContent = '업데이트';
  b.onclick = () => { b.disabled = true; invoke('desktop_install_pending_update', {}).catch(() => { b.disabled = false; }); };
  document.body.append(b);
}
