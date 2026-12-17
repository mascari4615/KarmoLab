// 멤버 칩. 눌러서 그래프, 표, 요일 막대에서 끄고 켜기 (state.off). 그래프 위 얇은 조작 줄
import { $, esc, state, visible, colorOf, render } from '../core.js';

export default {
  html: '<section class="ctl" data-group="성장" data-notab id="membersBox"><h2 class="sr">멤버 끄고 켜기</h2><div class="chips" id="members"></div></section>',
  render() {
    $('membersBox').classList.toggle('hide', !visible().length);
    const mem = $('members'); mem.innerHTML = '';
    visible().forEach((m) => {
      const on = !state.off.has(m.id);
      const e = document.createElement('button');
      e.type = 'button';
      e.className = 'chip' + (on ? '' : ' off');
      e.setAttribute('aria-pressed', String(on));
      e.title = on ? '그래프에서 끄기' : '그래프에 켜기';
      e.innerHTML = `<i style="background:${colorOf(m)}"></i>${esc(m.name)}`;
      e.onclick = () => { on ? state.off.add(m.id) : state.off.delete(m.id); render(); };
      mem.appendChild(e);
    });
  },
};
