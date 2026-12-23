// 스팀 첫 화면 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-plays.test.ts). 붙이기와 누르기는 home.js, 모양은 css/plays.css
// - 고른 친구가 요즘 하는 게임의 큰 그림 옆에 최근 2주 시간 순위, 아래에 같이 가진 게임, 날마다 한 시간, 같이 사 놓고 안 한 게임
// - 재료 = 방 응답의 steam (src/games/steam.ts). 하루 시간은 KarmoGG 가 받기 시작한 뒤부터만 앎
import { colorOf, esc, visible } from './core.js';
import { kstToday } from './tftrecent.js';
import { steamFun } from './fun-games.js';
import { ownerAdds } from './games.js';
import { emptyHome, face, fails, head, longName, ME, ROOMY } from './home-view.js';

const COMMON_SHOWN = 6, DAYS = 7;
/** 분 -> 글. 한 시간 미만은 분으로 */
export const hours = (min) => (min < 60 ? `${Math.round(min)}분` : `${min < 600 ? Math.round(min / 6) / 10 : Math.round(min / 60).toLocaleString('ko-KR')}시간`);
const two = (p) => (p?.two ?? []).reduce((n, [, m]) => n + m, 0);
const cover = (g) => (g?.image ? `<img src="${esc(g.image)}" alt="" loading="lazy">` : '');
const PRIVATE = '게임 목록 비공개';

function common(x, by, ui) {
  const live = x.common.filter((c) => !c.idle), idle = x.common.filter((c) => c.idle);
  const tile = (c) => {
    const g = x.games[c.id], of = c.of.filter(([id]) => by.has(id)).sort((a, b) => b[1] - a[1]), [best, most] = of[0];
    return `<li class="s-game">${cover(g)}<div><b>${esc(g?.name ?? '')}</b><small>${of.length === by.size ? '모두 가짐' : `${of.length}명 가짐`}${c.two ? `, 최근 2주 ${hours(c.two)}` : ''}</small>${c.idle ? '' : `<small>가장 오래: ${esc(by.get(best).name)} ${hours(most)}</small>`}<span class="l-who">${of.map(([id]) => face(by.get(id))).join('')}</span></div></li>`;
  };
  const shown = live.slice(0, ui.all ? undefined : COMMON_SHOWN);
  return [(live.length ? `<section class="t-card">${head('같이 할 수 있는 게임', '둘 이상이 가진 게임')}<ul class="s-games">${shown.map(tile).join('')}</ul>${live.length > COMMON_SHOWN ? `<button type="button" class="h-less" data-key="all">${ui.all ? '접기' : `${live.length}개 다 보기`}</button>` : ''}</section>` : ''),
    (idle.length ? `<section class="t-card">${head('같이 사 놓고 안 한 게임', '아무도 한 시간을 안 넘김')}<ul class="s-games">${idle.map(tile).join('')}</ul></section>` : '')];
}

function daily(x, people, now) {
  const today = Date.parse(`${kstToday(now)}T00:00:00Z`);
  const dates = Array.from({ length: DAYS }, (_, i) => new Date(today - (DAYS - 1 - i) * 86400e3).toISOString().slice(0, 10));
  const rows = people.filter((m) => x.people[m.id] && !x.people[m.id].hidden).map((m) => ({ m, days: dates.map((d) => x.people[m.id].days.find((y) => y.d === d)?.m ?? 0) }));
  const max = Math.max(60, ...rows.flatMap((r) => r.days));
  if (!rows.length) return '';
  const known = rows.some((r) => r.days.some(Boolean));
  return `<section class="t-card">${head('날마다 한 시간', '최근 7일, 오른쪽이 오늘')}${known ? rows.map(({ m, days }) => { const total = days.reduce((a, b) => a + b, 0); return `<div class="s-day">${face(m)}<div><b>${esc(m.name)}</b><small>${total ? hours(total) : '쉼'}</small></div><span class="s-bars" role="img" aria-label="7일 동안 ${hours(total)}">${days.map((v, i) => `<i title="${dates[i].slice(5).replace('-', '/')} ${v ? hours(v) : '안 함'}"><u style="height:${v ? Math.max(8, (v / max) * 100).toFixed(0) : 0}%;--c:${colorOf(m)}"></u></i>`).join('')}</span></div>`; }).join('') : '<p class="u-how">스팀은 하루 기록을 안 줘서, 친구를 넣은 뒤 늘어난 시간부터 셈</p>'}</section>`;
}

export function steamHome(room, ui, now = Date.now()) {
  const people = visible(), x = room.steam;
  if (!people.length || !x) return emptyHome('steam');
  const order = [...people].sort((a, b) => two(x.people[b.id]) - two(x.people[a.id]) || (x.people[b.id]?.total ?? 0) - (x.people[a.id]?.total ?? 0));
  const me = people.find((m) => m.id === ui.me) ?? order[0], art = x.art[me.id];
  // 혼자면 겨룰 것이 없음: 번호, 순위 설명, 재미 카드를 빼고 편집하는 사람에게 친구 추가만
  const alone = people.length === 1;
  const line = order.map((m, i) => {
    const p = x.people[m.id], on = m === me, n = two(p), games = (n ? p.two : p?.top ?? []).filter(([id]) => id).slice(0, on ? 3 : 1);
    const say = p?.hidden && !p.owned ? PRIVATE : n ? `최근 2주 ${hours(n)}` : '최근 2주 쉼';
    return `<button type="button" class="h-fr${on ? ' on' : ''}${longName(m.name)}" data-key="me:${esc(m.id)}" data-art="${esc(x.art[m.id] ?? '')}" aria-pressed="${on}" style="--tc:#66c0f4">${alone ? '' : `<i>${n ? i + 1 : '-'}</i>`}${face(m)}<span><b>${esc(m.name)}${m.mine ? ME : ''}</b><small>${say}${fails(m)}</small>`
      + `${on && p?.owned ? `<small>게임 ${p.owned.toLocaleString('ko-KR')}개, 모두 ${hours(p.total)}</small>` : ''}`
      + `${games.length ? `<span class="s-now">${games.map(([id, min]) => `<span>${cover(x.games[id])}<small>${esc(x.games[id]?.name ?? '')} ${hours(min)}</small></span>`).join('')}</span>` : ''}</span></button>`;
  }).join('');
  const shut = people.filter((m) => x.people[m.id]?.hidden);
  const help = shut.length ? `<p class="s-shut">${shut.map((m) => esc(m.name)).join(', ')}: ${PRIVATE}. 스팀의 프로필 편집, 개인정보 설정에서 「내 프로필」과 「게임 세부 정보」를 공개로 바꾸면 나옴</p>`.replace(/[「」]/g, '"') : '';
  const add = room.canEdit && !ownerAdds(room, 'steam') ? '<button type="button" class="h-btn" data-key="add">친구 추가</button>' : '';
  const hero = `<div class="h-hero s-hero${art ? '' : ' noart'}" style="--tc:#66c0f4">${art ? `<img class="h-art" src="${esc(art)}" alt="">` : ''}<div class="h-in"><div class="h-rank${order.length > ROOMY ? ' many' : ''}">${line}${alone ? add : '<p class="t-key"><span>최근 2주 동안 한 시간 순</span></p>'}${help}</div></div></div>`;
  const [left, idle] = common(x, new Map(people.map((m) => [m.id, m])), ui), right = daily(x, people, now) + idle;
  return hero + `<div class="h-in">${alone ? '' : steamFun(people, x, room.people, ui.fun, now)}<div class="t-grid${left && right ? '' : ' solo'}">${left}${right ? `<div class="l-side">${right}</div>` : ''}</div></div>`;
}
