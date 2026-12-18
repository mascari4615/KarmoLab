// 시즌 첫날의 나 (44). 시즌 첫 기록과 지금을 멤버마다 카드 하나로: 레벨, 총 경험치 배수, 전투력 배수, 유니온
// 심볼, 헥사 줄은 두 점에 값이 있을 때만 (WP8a 수집 뒤). 탭은 "기록" (climb) 에 묶임
import { $, esc } from '../core.js';
import { records, waitHtml, colorById, shortDate, times } from '../records.js';

const signed = (n) => (n > 0 ? '+' : '') + n.toLocaleString('ko-KR');
const row = (k, v) => `<div class="rc-kv"><span>${k}</span><b class="num">${v}</b></div>`;

function card(m, t) {
  const head = `<div class="rc-card-head"><i style="background:${colorById(m.id)}"></i><b>${esc(m.name)}</b>${m.cls ? `<small>${esc(m.cls)}</small>` : ''}</div>`;
  if (!t) return `<div class="rc-card">${head}<p class="rc-none">기록이 하루뿐이라 내일부터 비교돼요</p></div>`;
  let html = `<div class="rc-card">${head}<p class="rc-when num">${shortDate(t.from.d)} → ${shortDate(t.to.d)} (${t.days}일)</p>`;
  html += row('레벨', `${t.from.lv} → ${t.to.lv}${t.lvUp ? ` <small class="rc-up">${signed(t.lvUp)}</small>` : ''}`);
  html += row('총 경험치', t.expTimes != null ? `${times(t.expTimes)} <small>${esc(t.expGainText)}</small>` : esc(t.expGainText));
  if (t.powerTimes != null) html += row('전투력', times(t.powerTimes));
  if (t.unionDiff != null) html += row('유니온', `${t.from.union.toLocaleString('ko-KR')} → ${t.to.union.toLocaleString('ko-KR')}`);
  if (t.symbolDiff != null) html += row('심볼 레벨 합', signed(t.symbolDiff));
  if (t.hexaDiff != null) html += row('헥사 레벨 합', signed(t.hexaDiff));
  return html + '</div>';
}

export default {
  html: '<section id="thenNowBox" data-group="기록" data-notab><div class="sec-head"><h2 id="thenNowTitle">시즌 첫날의 나</h2><span class="badge num" id="thenNowBadge"></span></div><div id="thenNowWait"></div><div class="rc-cards" id="thenNow"></div></section>',
  render() {
    const d = records();
    const wait = waitHtml(d);
    $('thenNowWait').innerHTML = wait || '';
    const el = $('thenNow');
    if (wait) { el.innerHTML = ''; $('thenNowBadge').textContent = ''; return; }
    // 보는 사람 기간이면 비교 첫 점이 기간 첫날이라 제목과 배지도 기간으로 (점검 7차 중2). seasonStart 는 늘 방 시즌
    const viewer = d.period?.source === 'viewer';
    $('thenNowTitle').textContent = viewer ? '기간 첫날의 나' : '시즌 첫날의 나';
    $('thenNowBadge').textContent = viewer ? `${shortDate(d.period.from)} 기간 시작` : `${shortDate(d.seasonStart)} 시즌 시작`;
    // 비교되는 사람 먼저, 그다음 아직 하루뿐인 사람
    const list = [...d.members].sort((a, b) => (d.thenNow[b.id] ? 1 : 0) - (d.thenNow[a.id] ? 1 : 0));
    el.innerHTML = list.map((m) => card(m, d.thenNow[m.id])).join('');
  },
};
