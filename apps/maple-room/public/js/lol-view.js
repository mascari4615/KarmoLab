// 롤 첫 화면 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-plays.test.ts). 붙이기와 누르기는 home.js, 모양은 css/plays.css
// - 고른 친구가 많이 한 챔피언의 큰 그림 옆에 순위, 아래에 마지막으로 같이한 판, 같은 편일 때 이긴 비율, 많이 한 챔피언
// - 순위: 랭크만 볼 때는 티어, 그 밖에는 최근 20판 승률 (5판부터). 재료 = 방 응답의 lol (src/games/lol/log.ts)
import { esc, visible } from './core.js';
import { tierName } from './tier.js';
import { ago, md } from './format.js';
import { lolFun } from './fun-games.js';
import { DOWN, ROOMY, emptyHome, face, fails, filters, head, longName, ME, tierOf, tftOrder } from './home-view.js';

const COUNTED = 20, LEAST = 5, STRIP = 10, GAMES_SHOWN = 3, PAIRS_SHOWN = 4, PAIR_LEAST = 2;
export const LOL_KINDS = { aram: '칼바람', rank: '랭크', normal: '일반', etc: '그 밖' };
const kindOf = (q) => (q === 'solo' || q === 'flex' ? 'rank' : q);
const NAME = { aram: '칼바람', solo: '솔로 랭크', flex: '자유 랭크', normal: '일반', etc: '그 밖' };

const sum = (l, k) => l.reduce((n, g) => n + g[k], 0);
export const kdaOf = (l) => (sum(l, 'k') + sum(l, 'a')) / Math.max(1, sum(l, 'd'));
const one = (n) => (Math.round(n * 10) / 10).toFixed(1);
const pct = (w, n) => `${Math.round((w / n) * 100)}%`;
const champ = (x, c, more = '') => { const h = x.champs[c]; return `<span class="h-un" title="${esc(h?.name ?? '')}">${h?.icon ? `<img src="${esc(h.icon)}" alt="${esc(h.name)}">` : `<b>${esc((h?.name ?? '?').slice(0, 2))}</b>`}${more}</span>`; };
const wl = (g) => `<i class="t-p ${g.w ? 'top' : 'lose'}">${g.w ? '승' : '패'}</i>`;

/** 칭호 하나씩: 최근 판에서 가장 눈에 띈 사람. 방에 둘 이상일 때만 */
export function lolTitles(rows) {
  const out = new Map(), able = rows.filter((r) => r.list.length >= LEAST);
  if (able.length < 2) return out;
  const pick = (name, val, say, least) => {
    const best = able.filter((r) => !out.has(r.m.id)).sort((a, b) => val(b) - val(a))[0];
    if (best && val(best) >= least) out.set(best.m.id, [name, say(best)]);
  };
  pick('딜 담당', (r) => r.list.filter((g) => g.dr === 1).length / r.list.length, (r) => `팀에서 피해량 1등 ${r.list.filter((g) => g.dr === 1).length}번`, 0.3);
  pick('도움왕', (r) => sum(r.list, 'a') / r.list.length, (r) => `판마다 도움 ${one(sum(r.list, 'a') / r.list.length)}`, 5);
  pick('잘 안 죽음', (r) => -sum(r.list, 'd') / r.list.length, (r) => `판마다 ${one(sum(r.list, 'd') / r.list.length)}번 죽음`, -6);
  return out;
}

function seats(g, by, x) {
  // 같은 편끼리 모아서, 피해량 순
  const list = g.r.filter((r) => by.has(r.id)).sort((a, b) => a.t - b.t || b.dm - a.dm), split = new Set(list.map((r) => r.t)).size > 1;
  return list.map((r) => `<div class="t-seat l-seat">${champ(x, r.c)}<div><b>${esc(by.get(r.id).name)}</b><small>${split ? `${r.w ? '이긴 편' : '진 편'}, ` : ''}${r.dr === 1 ? '팀 피해량 1등' : `팀 피해량 ${r.dr}등`}</small></div><span class="l-kda">${r.k}/${r.d}/${r.a}</span></div>`).join('');
}
/** 한 편이면 승리나 패배, 갈렸으면 맞붙음 */
const result = (g) => (new Set(g.r.map((r) => r.t)).size > 1 ? '서로 맞붙음' : g.r[0].w ? '승리' : '패배');

/** 같은 편이던 두 사람마다 { a, b, n, w }, 많이 한 순 */
export function allies(games, members) {
  const out = [];
  members.forEach((a, i) => members.slice(i + 1).forEach((b) => {
    const both = games.flatMap((g) => { const x = g.r.find((r) => r.id === a.id), y = g.r.find((r) => r.id === b.id); return x && y && x.t === y.t ? [x.w] : []; });
    if (both.length >= PAIR_LEAST) out.push({ a, b, n: both.length, w: both.filter(Boolean).length });
  }));
  return out.sort((x, y) => y.n - x.n || y.w - x.w);
}

export function lolHome(room, ui, now = Date.now()) {
  const people = visible(), x = room.lol;
  if (!people.length || !x) return emptyHome('lol');
  const all = Object.values(x.recent).flat();
  const kinds = Object.keys(LOL_KINDS).filter((k) => all.some((g) => kindOf(g.q) === k));
  const kind = kinds.includes(ui.kind) ? ui.kind : '';
  const fits = (g) => !kind || kindOf(g.q) === kind;
  const rows = people.map((m) => ({ m, list: (x.recent[m.id] ?? []).filter(fits).slice(0, COUNTED) }));
  const rate = (r) => (r.list.length >= LEAST ? sum(r.list, 'w') / r.list.length : -1);
  const tiers = tftOrder(people);
  rows.sort(kind === 'rank' ? (a, b) => tiers.indexOf(a.m) - tiers.indexOf(b.m) : (a, b) => rate(b) - rate(a) || kdaOf(b.list) - kdaOf(a.list) || b.list.length - a.list.length);
  const given = lolTitles(rows);
  const me = people.find((m) => m.id === ui.me) ?? rows[0].m;
  const art = x.people[me.id]?.art;

  const line = rows.map((r, i) => {
    const { m, list } = r, t = tierOf(m), on = m === me, em = x.people[m.id]?.emblem;
    const placed = kind === 'rank' ? !t.unranked : rate(r) >= 0;
    const tier = t.unranked ? '' : `${tierName(t)}${t.lp != null ? `, ${t.lp}LP` : ''}`;
    const [label, why] = given.get(m.id) ?? [];
    const say = list.length ? `${sum(list, 'w')}승 ${list.length - sum(list, 'w')}패${list.length >= LEAST ? ` (${pct(sum(list, 'w'), list.length)})` : ''}, KDA ${one(kdaOf(list))}` : x.todo[m.id] && room.filling ? '판 받는 중' : '받은 판 없음';
    return `<button type="button" class="h-fr${on ? ' on' : ''}${longName(m.name)}" data-key="me:${esc(m.id)}" data-art="${esc(x.people[m.id]?.art ?? '')}" aria-pressed="${on}" style="--tc:${t.color}"><i>${placed ? i + 1 : '-'}</i>${face(m)}<span><b>${esc(m.name)}${m.mine ? ME : ''}</b>`
      + `<small>${say}${fails(m)}</small>${tier ? `<small class="l-tier">${em ? `<img class="t-em" src="${esc(em)}" alt="">` : ''}${esc(tier)}</small>` : ''}${label ? `<em title="${esc(why)}">${label}</em>` : ''}`
      + `${list.length ? `<span class="t-strip">${list.slice(0, STRIP).reverse().map(wl).join('')}</span>` : ''}</span></button>`;
  }).join('');
  const chips = kinds.length > 1 ? `<div class="h-mode k" role="group" aria-label="판 종류">${[['', '모두'], ...kinds.map((k) => [k, LOL_KINDS[k]])].map(([k, name]) => `<button type="button" data-key="kind:${k}" aria-pressed="${kind === k}">${name}</button>`).join('')}</div>` : '';
  const how = kind === 'rank' ? '솔로 랭크 티어 순' : `최근 ${COUNTED}판 승률 순, ${LEAST}판부터`;
  const hero = `<div class="h-hero${art ? '' : ' noart'}" style="--tc:${tierOf(me).color}">${art ? `<img class="h-art" src="${esc(art)}" alt="">` : ''}<div class="h-in"><div class="h-rank${rows.length > ROOMY ? ' many' : ''}"><div class="h-modes">${filters(ui, chips)}</div>${line}<p class="t-key"><span>${how}</span><span>띠는 최근 ${STRIP}판, 오른쪽이 최신</span></p></div></div></div>`;

  const by = new Map(people.map((m) => [m.id, m]));
  const games = x.together.filter(fits);
  const wait = room.filling ? ', 판 받는 중' : '';
  let last = '', pairs = '';
  if (games.length) {
    const g = games[0], rest = games.slice(1, ui.all ? undefined : 1 + GAMES_SHOWN);
    last = `<section class="t-card t-last">${head('마지막으로 같이한 판', `${ago(g.at, now)}, ${NAME[g.q]}${wait}`)}<p class="t-lead ${g.r[0].w ? 'l-win' : ''}">${result(g)}</p>${seats(g, by, x)}`
      + rest.map((r) => { const open = ui.op === r.at; return `<button type="button" class="h-ln l-ln" data-key="op:${r.at}" aria-expanded="${open}"><time>${ago(r.at, now)}</time><b>${result(r)}</b><small>${NAME[r.q]}</small><span class="l-who">${r.r.map((p) => face(by.get(p.id))).join('')}</span>${DOWN}</button>${open ? `<div class="h-op">${seats(r, by, x)}</div>` : ''}`; }).join('')
      + `${games.length > 1 + GAMES_SHOWN ? `<button type="button" class="h-less" data-key="all">${ui.all ? '접기' : `같이한 ${games.length}판 다 보기`}</button>` : ''}</section>`;
    const list = allies(games, people);
    if (list.length) {
      pairs = `<section class="t-card">${head('같은 편일 때', '둘이 같이 이긴 비율')}${list.slice(0, ui.duos ? undefined : PAIRS_SHOWN).map((d) => `<div class="l-pair"><span class="l-who">${face(d.a)}${face(d.b)}</span><div><b>${esc(d.a.name)}, ${esc(d.b.name)}</b><span class="m-bar"><u style="width:${pct(d.w, d.n)};--c:var(--acc)"></u></span></div><p><b>${pct(d.w, d.n)}</b><small>${d.n}판 ${d.w}승</small></p></div>`).join('')}`
        + `${list.length > PAIRS_SHOWN ? `<button type="button" class="h-less" data-key="duos">${ui.duos ? '접기' : `${list.length}쌍 다 보기`}</button>` : ''}</section>`;
    }
  } else if (people.length > 1) last = `<section class="t-card">${head('같이한 판', `아직 없음${wait}`)}</section>`;
  const loved = people.filter((m) => x.favorites[m.id]?.length).map((m) => `<li>${face(m)}<b>${esc(m.name)}</b><span class="l-champs">${x.favorites[m.id].map((c) => `<span>${champ(x, c.c)}<small>${c.n}판<br>${c.w}승</small></span>`).join('')}</span></li>`).join('');
  const since = Math.min(...all.map((g) => g.at));
  const fav = loved ? `<section class="t-card l-fav">${head('많이 한 챔피언', all.length ? `${md(new Date(since + 9 * 3600e3).toISOString().slice(0, 10))}부터 받은 판` : '')}<ul>${loved}</ul></section>` : '';
  return hero + `<div class="h-in">${lolFun(people, x, fits, room.people, ui.fun, now)}<div class="t-grid${pairs || fav ? '' : ' solo'}">${last}<div class="l-side">${pairs}${fav}</div></div><p class="u-how">증바람 (증강 칼바람) 은 라이엇이 기록을 공개하지 않아 안 나옴</p></div>`;
}
