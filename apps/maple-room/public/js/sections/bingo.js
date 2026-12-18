// 주간 빙고 (4차 D8). 방 하나에 3x3 칸, 이번 주 기록으로 칠해지고 줄이 맞으면 빙고. 칸을 누르면 그날과 해낸 사람
// 값은 서버 /spotlight bingo (derive/week-bingo.ts)
import { $, esc } from '../core.js';
import { md, num } from '../format.js';
import { spotlight, waitHtml, nameOf } from '../spotlight.js';

const LABEL = { levelup: '누군가 레벨업', milestone: '5단위 고지', pb: '개인 최고 하루', double: '평소 두 배', everyone: '모두 한 번씩', allday: '모두 오른 날', comeback: '쉬다 귀환', triple: '하루 레벨업 셋', streak7: '7일 연속' };
let picked = '';

export default {
  html: '<section data-group="주간" data-tab="주간 빙고"><div class="sec-head"><h2>주간 빙고</h2><span class="badge" id="bgLines">줄</span></div><div id="bingoBox"></div></section>',
  render() {
    const el = $('bingoBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const b = d.bingo;
    $('bgLines').textContent = b.lines.length ? `빙고 ${num(b.lines.length)}줄` : `${num(b.filled)}칸 칠함`;
    if (!b.ready) { el.innerHTML = '<div class="empty">기록 둘째 날부터 칸이 칠해져요. 판은 목요일마다 새로</div>'; return; }
    const inLine = new Set(b.lines.flatMap((l) => l.split('').map(Number)));
    const cell = (c, i) => `<button type="button" class="d4-bg${c.done ? ' done' : ''}${inLine.has(i) ? ' line' : ''}${picked === c.key ? ' on' : ''}" data-k="${c.key}" aria-pressed="${picked === c.key}">${LABEL[c.key]}${c.done ? `<small>${md(c.d)}</small>` : ''}</button>`;
    const pc = b.cells.find((c) => c.key === picked);
    const info = pc ? `<p class="d4-bg-info">${LABEL[pc.key]}: ${pc.done ? `${md(pc.d)} ${pc.ids.map((id) => esc(nameOf(d, id))).join(', ')}` : '아직 아무도'}</p>` : '';
    const last = b.last ? `<p class="d4-mute">지난 주 (${md(b.last.start)} 주) ${num(b.last.filled)}칸, 빙고 ${num(b.last.lines)}줄</p>` : '';
    el.innerHTML = `<div class="d4-bgs">${b.cells.map(cell).join('')}</div>` + info + last
      + `<p class="sec-note">${md(b.start)} ~ ${md(b.end)} 주. 방 누구든 해내면 칸이 칠해지고 가로, 세로, 대각 줄이 맞으면 빙고. 칸을 누르면 해낸 날과 사람</p>`;
    el.querySelectorAll('.d4-bg').forEach((btn) => { btn.onclick = () => { picked = picked === btn.dataset.k ? '' : btn.dataset.k; this.render(); }; });
  },
};
