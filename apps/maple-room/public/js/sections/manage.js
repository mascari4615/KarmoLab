// 멤버 관리 (편집 링크 전용). 빼기 = 숨김, 기록은 남음
import { $, esc, API, state, code, colorOf, api, act, WARN } from '../core.js';

export default {
  html: '<section id="manageBox" class="hide"><h2>멤버 관리 (편집 링크 전용, 뺀 멤버의 기록은 남습니다)</h2><ul class="manage" id="manage"></ul></section>',
  render() {
    const box = $('manageBox'), list = $('manage');
    box.classList.toggle('hide', !state.room.canEdit);
    list.innerHTML = '';
    if (!state.room.canEdit) return;
    for (const m of state.room.members) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="chip" style="cursor:default${m.hidden ? ';opacity:.5' : ''}"><i style="background:${colorOf(m)}"></i>${esc(m.name)}</span><small style="color:var(--mut)">${m.hidden ? '뺀 멤버' : ''}</small>${m.warning ? `<small style="color:#c0392b">${esc(WARN[m.warning] || m.warning)}</small>` : ''}`;
      const b = document.createElement('button'); b.className = 'small'; b.textContent = m.hidden ? '되돌리기' : '빼기';
      b.onclick = () => act(() => api(`${API}/${code()}/members/${encodeURIComponent(m.id)}/hidden`, 'POST', { hidden: !m.hidden }));
      li.appendChild(b);
      list.appendChild(li);
    }
    if (!state.room.members.length) list.innerHTML = '<li class="sub" style="margin:0">아직 멤버가 없습니다.</li>';
  },
};
