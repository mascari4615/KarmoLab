// 오늘의 한 줄 (방 머리 #headline) 과 추월 카드. 값은 서버 /derived (todayLine, overtakes, relay, reachForecast)
// 묶음이 오면 #headline 을 맡음 (data-owner). 오기 전에는 rank.js 기본 문장이 그대로 보임
import { $, esc } from '../core.js';
import { derived, notReady, who, shortDate } from '../derived.js';

export default {
  html: '<section id="headlineBox" data-group="경쟁" data-tab="추월"><div class="sec-head"><h2>추월과 예상</h2><span class="badge" id="headlineDay"></span></div><div id="headlineBody"></div></section>',
  render() {
    const body = $('headlineBody');
    const d = derived();
    const wait = notReady(d);
    if (wait) { body.innerHTML = wait; return; }
    const top = $('headline');
    top.dataset.owner = 'headline';
    top.style.removeProperty('--hc');
    // 리그 배지 자리: 시즌 며칠째. 방 설정에 끝날이 있으면 남은 날, 지났으면 시즌 끝 (서버 season)
    const day = d.season?.day ?? Math.max(1, Math.round((Date.parse(d.today) - Date.parse(d.seasonStart)) / 864e5) + 1);
    const [label, cap, value] = d.season?.over ? ['시즌 끝', '시즌', '끝'] : d.season?.left != null ? [`시즌 남은 ${d.season.left}일`, '남은', `${d.season.left}일`] : [`시즌 ${day}일째`, '시즌', `D+${day}`];
    // 빈 방은 시즌 날짜 배지와 이어달리기 없이 안내 한 줄
    const badge = d.members.length ? `<div class="hl-badge" aria-label="${label}"><small>${cap}</small><b class="num">${value}</b></div>` : '';
    top.innerHTML = `${badge}<div class="hl-text">${esc(d.todayLine.text)}${d.relay.text ? `<small>${esc(d.relay.text)}</small>` : ''}</div>`;
    $('headlineDay').textContent = shortDate(d.today) + ' 기준';
    const cards = d.overtakes.slice(0, 4).map((o) => `<div class="dv-card"><small>${esc(shortDate(o.d))}${o.d === d.today ? ' 오늘' : ''} 추월</small><b>${who(o.passerId, o.passer)}</b><span class="muted">앞지른 상대 ${who(o.passedId, o.passed)}</span></div>`).join('');
    body.innerHTML = `<p class="dv-big">${esc(d.firstDay ? '첫 추월 소식은 내일부터 보여요' : d.reachForecast.text)}</p>`
      + (cards ? `<div class="dv-cards">${cards}</div>` : d.firstDay ? '' : `<p class="dv-line">최근 2주 추월은 없었어요</p>`);
  },
};
