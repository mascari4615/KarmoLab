// 오늘의 한 줄 (방 머리 #headline) 과 추월 카드. 값은 서버 /derived (todayLine, overtakes, relay, reachForecast)
// 묶음이 오면 #headline 을 맡음 (data-owner). 오기 전에는 rank.js 기본 문장이 그대로 보임
import { $, esc } from '../core.js';
import { derived, notReady, who, shortDate } from '../derived.js';

export default {
  html: '<section id="headlineBox" data-tab="오늘"><div class="sec-head"><h2>오늘</h2><span class="badge" id="headlineDay"></span></div><div id="headlineBody"></div></section>',
  render() {
    const body = $('headlineBody');
    const d = derived();
    const wait = notReady(d);
    if (wait) { body.innerHTML = wait; return; }
    const top = $('headline');
    top.dataset.owner = 'headline';
    top.style.removeProperty('--hc');
    top.innerHTML = `<div class="hl-text">${esc(d.todayLine.text)}<small>${esc(d.relay.text)}</small></div>`;
    $('headlineDay').textContent = shortDate(d.today) + ' 기준';
    const cards = d.overtakes.slice(0, 4).map((o) => `<div class="dv-card"><small>${esc(shortDate(o.d))}${o.d === d.today ? ' 오늘' : ''} 추월</small><b>${who(o.passerId, o.passer)}</b><span class="muted">앞지른 상대 ${who(o.passedId, o.passed)}</span></div>`).join('');
    body.innerHTML = `<p class="dv-big">${esc(d.firstDay ? '첫 추월 소식은 내일부터 보여요' : d.reachForecast.text)}</p>`
      + (cards ? `<div class="dv-cards">${cards}</div>` : d.firstDay ? '' : `<p class="dv-line">최근 2주 추월은 없었어요</p>`);
  },
};
