// 우리만의 점수 (방 안 상대 0~1000) 와 단풍 6등급. 값은 서버 /derived (score)
// 등급: 새싹, 풀잎, 단풍, 황금단풍, 별단풍, 무지개단풍. 축 가중치는 서버 derive/score.ts
import { $, esc } from '../core.js';
import { derived, notReady, who } from '../derived.js';

const AXIS = { exp: '총 경험치', power: '전투력', steady: '꾸준함', symbol: '심볼', hexa: '헥사' };

const delta = (m) => (m.delta == null ? '<span class="muted">새로</span>' : m.delta === 0 ? '<span class="muted">0</span>' : `<span class="${m.delta > 0 ? 'dv-up' : 'dv-down'}">${m.delta > 0 ? '+' : ''}${m.delta}</span>`);
const change = (m) => (m.gradeChange === 'up' ? '<span class="badge acc">올라감</span>' : m.gradeChange === 'down' ? '<span class="badge">내려감</span>' : '');

export default {
  html: '<section data-group="경쟁" data-tab="점수"><div class="sec-head"><h2>우리만의 점수</h2><span class="badge">0 ~ 1000</span></div><div id="score"></div></section>',
  render() {
    const el = $('score');
    const d = derived();
    const wait = notReady(d);
    if (wait) { el.innerHTML = wait; return; }
    const s = d.score;
    if (s.hidden) { el.innerHTML = '<div class="empty">점수는 기록 2일부터. 꾸준함과 어제 대비가 생겨야 공정해요</div>'; return; }
    const rows = s.members.map((m) => `<tr><td>${who(m.memberId, m.name)}</td><td><span class="dv-score">${m.score}</span></td><td><span class="dv-grade">${esc(m.grade)} ${change(m)}</span></td><td>${delta(m)}</td></tr>`).join('');
    const used = s.usedAxes.map((k) => `${AXIS[k] || k} ${Math.round((s.weights[k] || 0) * 100)}`).join(', ');
    const grades = [...s.grades].reverse().map((g) => `<span class="chip static">${esc(g.name)}<small class="num">${g.min}+</small></span>`).join('');
    el.innerHTML = `<div class="scroll"><table><thead><tr><th>멤버</th><th>점수</th><th>등급</th><th>어제 대비</th></tr></thead><tbody>${rows}</tbody></table></div>`
      + `<div class="dv-wrap" style="margin-top:var(--sp-3)">${grades}</div>`
      + `<p class="sec-note">축마다 방 1등을 100 으로 두고 가중 평균 x 10. 쓰는 축과 가중치 (%): ${esc(used)}</p>`;
  },
};
