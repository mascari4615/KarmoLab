// 업적 레이스 (WP8c N5) 와 인기도, 어빌리티 (35, 56). 주 1회 받은 업적 점수 순, 앞 주 대비 증가
// 서버 derive/ranking.ts weeklyView 의 boards.trophyScore 와 cards
import { $, esc } from '../core.js';
import { account, waitHtml, personChip, num } from '../account.js';

const gain = (n) => (n == null || n === 0 ? '' : `<small class="${n > 0 ? 'ac-up' : 'ac-down'}">${n > 0 ? '+' : ''}${num(n)}</small>`);

export default {
  html: '<section id="trophyBox" data-group="경쟁" data-tab="업적"><div class="sec-head"><h2>업적 레이스</h2><span class="badge">주 1회</span></div><div id="trophyWait"></div><div id="trophy"></div></section>',
  render() {
    const d = account();
    const wait = waitHtml(d);
    $('trophyWait').innerHTML = wait || '';
    const el = $('trophy');
    if (wait) { el.innerHTML = ''; return; }
    const cards = new Map(d.weekly.cards.map((c) => [c.memberId, c]));
    const board = d.weekly.boards.trophyScore;
    if (!board.length) {
      el.innerHTML = '<div class="empty">아직 업적 기록이 없어요. 넥슨 조회가 남는 날 멤버마다 주 한 번 받아요</div>';
      return;
    }
    el.innerHTML =
      '<ol class="ac-list">' +
      board
        .map((r, i) => {
          const c = cards.get(r.memberId);
          const e = c?.entry ?? {};
          const tags = [e.trophyGrade ? `<span class="badge acc">${esc(e.trophyGrade)}</span>` : '', e.ability ? `<span class="badge${e.ability === '레전드리' ? ' acc' : ''}">어빌 ${esc(e.ability)}</span>` : '', e.popularity != null ? `<span class="badge">인기도 ${num(e.popularity)}</span>` : ''].join('');
          return `<li><span class="ac-rank${i < 3 ? ' ac-m' + (i + 1) : ''}">${i + 1}</span><div class="ac-who">${personChip(r.memberId, r.name)}<div class="ac-tags">${tags}</div></div><span class="ac-val num"><b>${num(r.value)}</b>${gain(c?.delta.trophyScore)}</span></li>`;
        })
        .join('') +
      '</ol>';
  },
};
