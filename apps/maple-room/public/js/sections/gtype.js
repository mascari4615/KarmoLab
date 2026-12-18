// 네 글자 성장 유형 (3차 C25, Listening Personality). 꾸준 S 몰아 B, 사냥 H 스펙 G, 주중 W 주말 E, 함께 T 혼자 A
// 값은 서버 /spotlight types (derive/growth-type.ts). 카드를 누르면 글자마다 왜 그런지
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, initialOf } from '../spotlight.js';

export default {
  html: '<section data-group="기록" data-tab="성장 유형"><div class="sec-head"><h2>네 글자 성장 유형</h2><span class="badge" id="gtRange">기간</span></div><div id="gtypeBox"></div></section>',
  render() {
    const el = $('gtypeBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const t = d.types;
    $('gtRange').textContent = `${md(t.from)} ~ ${md(t.to)}`;
    const ready = t.members.filter((m) => m.ready);
    if (!ready.length) { el.innerHTML = '<div class="empty">실제 기록 7일부터 네 글자 유형이 나와요</div>'; return; }
    const letters = (code) => code.split('').map((c) => `<span class="sx-gt-l" title="${esc(t.letters[c])}">${c}<small>${esc(t.letters[c])}</small></span>`).join('');
    const card = (m) => `<li class="sx-gt" style="--c:${colorById(m.id)}"><details><summary>`
      + `<span class="sx-gt-head"><i class="sp-dot" style="--c:${colorById(m.id)}">${esc(initialOf(d, m.id))}</i><b>${esc(nameOf(d, m.id))}</b></span>`
      + `<span class="sx-gt-code">${letters(m.code)}</span>`
      + `<b class="sx-gt-name">${esc(m.name)}</b><small>${esc(m.line)}</small></summary>`
      + `<ul class="sx-gt-why">${m.why.map((w, i) => `<li><b>${m.code[i]}</b> ${esc(w)}</li>`).join('')}</ul></details></li>`;
    const wait2 = t.members.filter((m) => !m.ready);
    el.innerHTML = `<ul class="sx-gts">${ready.map(card).join('')}</ul>`
      + (wait2.length ? `<p class="sec-note">아직: ${wait2.map((m) => `${esc(nameOf(d, m.id))} (${esc(m.need)})`).join(', ')}</p>` : '')
      + '<p class="sec-note">카드를 누르면 글자마다 근거. 사냥과 스펙, 함께와 혼자는 방 안에서 견줘 정해서 멤버가 바뀌면 달라질 수 있어요</p>';
  },
};
