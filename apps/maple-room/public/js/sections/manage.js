// 멤버 관리 (편집 링크 전용). 빼기 = 숨김, 기록은 남음
import { t } from '../games.js';
import { $, esc, API, state, code, colorOf, api, act, WARN } from '../core.js';

export default {
  html: '<section id="manageBox" class="hide" data-group="관리" data-tab="관리"><div class="sec-head"><h2>멤버 관리</h2><span class="badge" title="뺀 멤버의 기록은 남고 되돌릴 수 있습니다">편집 링크 전용</span></div><ul class="manage" id="manage"></ul></section>',
  render() {
    const box = $('manageBox'), list = $('manage');
    box.classList.toggle('hide', !state.room.canEdit);
    list.innerHTML = '';
    if (!state.room.canEdit) return;
    for (const m of state.room.members) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="chip static${m.hidden ? ' off' : ''}"><i style="background:${colorOf(m)}"></i>${esc(m.name)}${m.hidden ? ' <small>뺀 멤버</small>' : ''}</span>${m.warning ? `<small class="warn-line">${esc(WARN[m.warning] || m.warning)}</small>` : ''}`;
      const b = document.createElement('button'); b.className = 'small'; b.textContent = m.hidden ? '되돌리기' : '빼기';
      b.onclick = () => act(() => api(`${API}/${code()}/members/${encodeURIComponent(m.id)}/hidden`, 'POST', { hidden: !m.hidden }));
      li.appendChild(b);
      list.appendChild(li);
    }
    if (!state.room.members.length) list.innerHTML = `<li class="empty">${esc(t('manageEmpty'))}</li>`;
  },
};
