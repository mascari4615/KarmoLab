// 월간 토너먼트 (B14). 라운드 하나 = 1주 결투. 이번 달 목요일마다 8강, 4강, 결승 (인원과 남은 주에 맞춰 줄어듦)
import { $, esc } from '../core.js';
import { contests, waitHtml, who, nameOf, shortDate } from '../contests.js';

const STATE = { upcoming: '시작 전', live: '진행 중', done: '끝' };

function side(d, e, total, win) {
  if (!e) return '<span class="ct-slot muted">미정</span>';
  return `<span class="ct-slot${win ? ' win' : ''}"><small class="num">${e.seed}</small>${who(d, e.id)}${total == null ? '' : `<b class="num">${total}</b>`}</span>`;
}

function match(d, m) {
  if (m.bye) return `<li class="ct-match">${side(d, m.a, null, true)}<span class="ct-bye">부전승</span></li>`;
  const done = m.final;
  return `<li class="ct-match">${side(d, m.a, m.aTotal, done && m.leader === m.a?.id)}${side(d, m.b, m.bTotal, done && m.leader === m.b?.id)}`
    + (!done && m.a && m.b && m.aTotal != null ? `<small class="ct-note">${m.aTotal === m.bTotal ? '동점 (끝까지 같으면 높은 시드)' : `${esc(nameOf(d, m.leader))} 앞섬`}</small>` : '') + '</li>';
}

export default {
  html: '<section data-group="경쟁" data-tab="토너먼트"><div class="sec-head"><h2>월간 토너먼트</h2><span class="badge" id="tourBadge">1주 결투</span></div><div id="tour"></div></section>',
  render() {
    const el = $('tour');
    const d = contests();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const t = d.tournament;
    if (t.state === 'none') {
      $('tourBadge').textContent = '1주 결투';
      el.innerHTML = `<div class="empty">${t.reason === 'few_members' ? '기록 있는 멤버가 두 명부터 대진을 짜요' : '이번 달 남은 목요일이 없어요. 다음 달 첫 목요일에 시작해요'}</div>`;
      return;
    }
    $('tourBadge').textContent = `${+t.month.slice(5)}월, ${STATE[t.state]}`;
    const champ = t.champion ? `<p class="ct-lead">우승 <b>${esc(nameOf(d, t.champion))}</b></p>` : '';
    el.innerHTML = champ + '<div class="ct-rounds">' + t.rounds.map((r) => `<div class="ct-round"><h3 class="ct-sub">${esc(r.name)} <small class="num">${shortDate(r.start)} ~ ${shortDate(r.end)}, ${STATE[r.state]}</small></h3><ul class="ct-list">${r.matches.map((m) => match(d, m)).join('')}</ul></div>`).join('') + '</div>'
      + `<p class="sec-note">시드 = 첫 라운드 전 총 경험치 순. 결투 점수 합이 큰 쪽이 올라가고, 같으면 높은 시드${t.spectators.length ? `. 이번 대진 밖: ${t.spectators.map((id) => esc(nameOf(d, id))).join(', ')}` : ''}</p>`;
  },
};
