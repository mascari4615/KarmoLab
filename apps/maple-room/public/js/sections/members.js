// 멤버 칩. 눌러서 그래프, 표, 요일 막대에서 끄고 켜기 (state.off)
import { $, esc, state, visible, colorOf, render } from '../core.js';

export default {
  html: '<section><h2>멤버 (눌러서 그래프에서 끄고 켜기)</h2><div class="row" id="members"></div></section>',
  render() {
    const mem = $('members'); mem.innerHTML = '';
    visible().forEach((m) => {
      const e = document.createElement('span'); e.className = 'chip' + (state.off.has(m.id) ? ' off' : '');
      e.innerHTML = `<i style="background:${colorOf(m)}"></i>${esc(m.name)} <small style="color:var(--mut)">${esc(m.cls)}</small>`;
      e.onclick = () => { state.off.has(m.id) ? state.off.delete(m.id) : state.off.add(m.id); render(); };
      mem.appendChild(e);
    });
  },
};
