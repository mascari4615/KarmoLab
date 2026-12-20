// 오늘 1등 머리 카드 (방 머리 #headline) 와 추월 카드. 값은 서버 /derived (medals.today, todayLine, overtakes, relay, reachForecast)
// 머리 카드 = 오늘 1등의 실제 캐릭터 그림 (없으면 직업 첫 글자) 크게, 이름, 오늘 증가, 오늘의 한 줄, 시즌 날, 공유 버튼
// - 첫날은 1등이 없어 최고 레벨을 「기록 첫날」 로, 모두 쉰 날은 1위를 「오늘은 모두 쉬는 중」 으로
// 묶음이 오면 #headline 을 맡음 (data-owner). 오기 전에는 rank.js 기본 카드가 그대로 보임
import { $, esc, visible, colorOf, roomHash } from '../core.js';
import { derived, notReady, who, shortDate, ranked } from '../derived.js';
import { faceAvatar, roomFaces, ghostHero } from '../face.js';
import { lv, tidy, exp } from '../format.js';
import { currentGame } from '../games.js';
import { tftTier, tierBadge } from '../tier.js';

// 공유 아이콘: Lucide share-2 (ISC)
const SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>';

function hero(d) {
  const top = $('headline');
  top.dataset.owner = 'headline';
  const members = visible();
  const list = ranked(d);
  if (!list.length) { top.innerHTML = ghostHero(); top.style.removeProperty('--hc'); return; }
  const mvp = d.medals?.today?.[0];
  const pickId = mvp?.memberId ?? list[0].id;
  const m = members.find((x) => x.id === pickId);
  const e = d.exp[pickId];
  const faces = roomFaces(members.filter((x) => x.series.length), mvp?.memberId ?? null);
  // 리그 배지 자리: 시즌 며칠째. 방 설정에 끝날이 있으면 남은 날, 지났으면 시즌 끝 (서버 season)
  const day = d.season?.day ?? Math.max(1, Math.round((Date.parse(d.today) - Date.parse(d.seasonStart)) / 864e5) + 1);
  const [seasonLabel, seasonValue] = d.season?.over ? ['시즌 끝', '시즌 끝'] : d.season?.left != null ? [`시즌 남은 ${d.season.left}일`, `남은 ${d.season.left}일`] : [`시즌 ${day}일째`, `D+${day}`];
  const [k, v] = mvp ? ['오늘 1등', tidy(mvp.gainText)] : d.firstDay ? ['기록 첫날', e.label ?? lv(e.lv, e.rate)] : ['오늘은 모두 쉬는 중', tidy(e.label ?? e.formatExp)];
  // 롤토체스: 오늘 증가가 없는 날은 지금 티어를 칸으로 (영어 글자 그대로 말고)
  const vHtml = !mvp && e.label != null ? tierBadge(tftTier(e.label, e.lv)) : null;
  // 2등과의 차이 = 「오늘 누가 얼마나 앞섰나」 한 줄. 첫날, 모두 쉰 날, 혼자 오른 날은 없음
  const second = mvp && d.medals.today[1];
  const gap = second ? `<span class="hero-gap"><b class="num">${esc(exp(String(BigInt(mvp.gain) - BigInt(second.gain))))}</b> 차이로 2위 ${esc(second.name)}</span>` : '';
  // 첫날 한 줄은 「기록 첫날이에요」 를 다시 말하지 않게 내일 안내로
  // todayLine, relay 는 메이플 묶음에만 있음 (롤토체스 묶음은 없을 수 있음)
  const line = d.firstDay ? '내일부터 누가 얼마나 올랐는지 보여요' : d.todayLine?.text ?? '';
  if (m) top.style.setProperty('--hc', colorOf(m)); else top.style.removeProperty('--hc');
  top.innerHTML = `<div class="hero${mvp ? ' win' : ''}">`
    + `<button type="button" class="hero-fig" data-id="${esc(pickId)}" aria-label="${esc((m?.name || '') + ' 상세 보기')}">${m ? faceAvatar(m, faces[pickId], 'hero-av') : ''}${mvp ? '<span class="hero-crown num" aria-hidden="true">1</span>' : ''}</button>`
    + `<div class="hero-text"><small class="hero-k">${esc(k)}<span class="hero-day num">${esc(shortDate(d.today))}</span></small><b class="hero-name">${esc(m?.name || '')}</b><span class="hero-v num">${vHtml ?? esc(v)}</span>${gap}`
    + `<p class="hero-line">${d.firstDay || !line ? '' : '<b class="hero-news">방 소식</b> '}${esc(tidy(line))}${d.relay?.text && !d.firstDay ? `<small>${esc(d.relay.text)}</small>` : ''}</p></div>`
    + `<div class="hero-side"><span class="hero-season num" title="${esc(seasonLabel)}" aria-label="${esc(seasonLabel)}">${esc(seasonValue)}</span><button type="button" class="icon hero-share" aria-label="단톡방 공유" title="단톡방 공유 (링크, 오늘 요약, 사건 카드)">${SHARE}</button></div></div>`;
  top.querySelector('.hero-fig').onclick = (ev) => { if (currentGame() !== 'maple') return; location.hash = roomHash() + '/m/' + ev.currentTarget.dataset.id + '/history'; };
  top.querySelector('.hero-share').onclick = () => dispatchEvent(new CustomEvent('maple-open', { detail: 'shareBox' }));
}

export default {
  html: '<section id="headlineBox" data-group="경쟁" data-tab="추월"><div class="sec-head"><h2>추월과 예상</h2><span class="badge" id="headlineDay"></span></div><div id="headlineBody"></div></section>',
  render() {
    const body = $('headlineBody');
    const d = derived();
    const wait = notReady(d);
    if (wait) { body.innerHTML = wait; return; }
    hero(d);
    $('headlineDay').textContent = shortDate(d.today) + ' 기준';
    const cards = (d.overtakes ?? []).slice(0, 4).map((o) => `<div class="dv-card"><small>${esc(shortDate(o.d))}${o.d === d.today ? ' 오늘' : ''} 추월</small><b>${who(o.passerId, o.passer)}</b><span class="muted">앞지른 상대 ${who(o.passedId, o.passed)}</span></div>`).join('');
    // 예상 문장 (reachForecast) 은 메이플 묶음에만 있음. 없으면 그 줄을 뺌
    const forecast = d.firstDay ? '첫 추월 소식은 내일부터 보여요' : d.reachForecast ? tidy(d.reachForecast.text) : '';
    body.innerHTML = (forecast ? `<p class="dv-big">${esc(forecast)}</p>` : '')
      + (cards ? `<div class="dv-cards">${cards}</div>` : d.firstDay ? '' : `<p class="dv-line">최근 2주 추월은 없었어요</p>`);
  },
};
