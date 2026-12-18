// 서버 순위 카드 (WP8c 14, 15, N3). 멤버마다 월드 순위, 유니온 순위와 전투력, 더 시드. 주 1회 받은 값 (collect/weekly.ts)
// 이번 주 값을 아직 못 받았으면 지난 기록과 「이번 주 아직」. 서버 derive/ranking.ts weeklyView
import { $, esc } from '../core.js';
import { account, waitHtml, colorById, shortDate, num } from '../account.js';

const row = (k, v) => `<div class="ac-kv"><span>${k}</span><b class="num">${v}</b></div>`;
/** 순위 변화: 양수 = 오름 */
const move = (n) => (n == null || n === 0 ? '' : ` <small class="${n > 0 ? 'ac-up' : 'ac-down'}">${n > 0 ? num(n) + ' 상승' : num(-n) + ' 하락'}</small>`);
const gain = (n) => (n == null || n === 0 ? '' : ` <small class="${n > 0 ? 'ac-up' : 'ac-down'}">${n > 0 ? '+' : ''}${num(n)}</small>`);
const rank = (n) => (n == null ? '순위 밖' : `${num(n)}위`);

function card(c) {
  const e = c.entry;
  const head = `<div class="ac-card-head"><i style="background:${colorById(c.memberId)}"></i><b>${esc(c.name)}</b>${e?.world ? `<small>${esc(e.world)}</small>` : ''}</div>`;
  if (!e) return `<div class="ac-card">${head}<p class="ac-none">아직 받은 주간 정보가 없어요</p></div>`;
  let html = `<div class="ac-card${c.thisWeek ? '' : ' stale'}">${head}<p class="ac-when num">${shortDate(e.rd || e.d)} 기준${c.thisWeek ? '' : ' <span class="badge">이번 주 아직</span>'}</p>`;
  html += row('월드 순위', rank(e.worldRank) + move(c.delta.worldRank));
  html += row('유니온', e.unionLevel == null ? '-' : `Lv.${num(e.unionLevel)} <small>${rank(e.unionRank)}</small>`);
  if (e.unionPower != null) html += row('유니온 전투력', num(e.unionPower) + gain(c.delta.unionPower));
  html += row('더 시드', e.seedFloor == null ? '기록 없음' : `${e.seedFloor}층 <small>${rank(e.seedRank)}</small>`);
  return html + '</div>';
}

export default {
  html: '<section id="serverBox" data-group="경쟁" data-tab="서버"><div class="sec-head"><h2>서버 순위</h2><span class="badge">주 1회</span></div><div id="serverWait"></div><div class="ac-cards" id="server"></div><p class="sec-note">넥슨 조회가 남는 날에만 멤버마다 주 한 번 받아요. 순위 밖이면 순위에 이름이 없다는 뜻이에요</p></section>',
  render() {
    const d = account();
    const wait = waitHtml(d);
    $('serverWait').innerHTML = wait || '';
    const el = $('server');
    if (wait) { el.innerHTML = ''; return; }
    const cards = d.weekly.cards;
    if (!cards.length || cards.every((c) => c.none)) {
      el.innerHTML = '<div class="empty">아직 주간 정보가 없어요. 넥슨 조회가 남는 날 멤버마다 주 한 번 받아요</div>';
      return;
    }
    // 월드 순위 좋은 순, 순위 밖과 기록 없음은 뒤
    const key = (c) => (c.entry?.worldRank ?? Infinity);
    el.innerHTML = [...cards].sort((a, b) => key(a) - key(b) || (a.none ? 1 : 0) - (b.none ? 1 : 0)).map(card).join('');
  },
};
