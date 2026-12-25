// 롤 첫 화면 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-plays.test.ts). 붙이기와 누르기는 home.js, 모양은 css/plays.css
// - 고른 친구가 많이 한 챔피언의 큰 그림 옆에 순위, 아래에 마지막으로 같이한 판, 같은 편일 때 이긴 비율, 많이 한 챔피언
// - 순위: 랭크만 볼 때는 티어, 그 밖에는 최근 20판 승률 (5판부터). 재료 = 방 응답의 lol (src/games/lol/log.ts)
import { deepHash, esc, visible } from './core.js';
import { deepButton, deepLink } from './deep-view.js';
import { tierName } from './tier.js';
import { ago, md } from './format.js';
import { lolFun } from './fun-games.js';
import { styleCards } from './style-view.js';
import { dayCard, gameLines, lineCount } from './know-view.js';
import { addAlone, folded, DOWN, ROOMY, emptyHome, face, fails, filters, head, longName, ME, tierOf, tftOrder, watchLast, WATCH } from './home-view.js';

const COUNTED = 20, LEAST = 5, STRIP = 10, GAMES_SHOWN = 3, PAIRS_SHOWN = 4, PAIR_LEAST = 2, LOG_SHOWN = 6;
/** 셋이 같이한 판, 피해량을 견준 판, 모인 수마다 최소 판 수. 「잘 안 죽음」 은 죽음 사이가 이만큼 (분) 은 돼야 */
const TRIO_LEAST = 10, DAMAGE_LEAST = 10, SIZE_LEAST = 15, ALIVE_LEAST = 5;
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
  // 칼바람과 그 밖은 죽는 빠르기가 달라 뺌
  const rift = (r) => r.list.filter((g) => g.q !== 'aram' && g.q !== 'etc');
  const alive = (r) => { const l = rift(r); return l.length < LEAST ? 0 : sum(l, 's') / 60 / Math.max(1, sum(l, 'd')); };
  pick('잘 안 죽음', alive, (r) => (sum(rift(r), 'd') ? `${one(alive(r))}분에 한 번 죽음` : '한 번도 안 죽음'), ALIVE_LEAST);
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

/** 한 판을 편마다. 그 밖 (아레나 등) 은 편이 둘이 아닐 수 있어 안 셈 */
const sides = (g) => (g.q === 'etc' ? [] : [...new Set(g.r.map((r) => r.t))].map((t) => g.r.filter((r) => r.t === t)));

/** 같은 편이던 두 사람이 저마다 피해량이 더 많았던 판 수 [a, b]. 모자라면 null */
export function damageDuel(games, a, b) {
  let w = 0, l = 0;
  for (const side of games.flatMap(sides)) {
    const x = side.find((r) => r.id === a.id), y = side.find((r) => r.id === b.id);
    if (x && y && x.dm !== y.dm) x.dm > y.dm ? w++ : l++;
  }
  return w + l >= DAMAGE_LEAST ? [w, l] : null;
}

/** 같은 편이던 세 사람마다 { all, n, w }, 많이 한 순 */
export function trios(games, members) {
  const out = new Map();
  for (const side of games.flatMap(sides)) {
    const here = members.filter((m) => side.some((r) => r.id === m.id));
    here.forEach((a, i) => here.slice(i + 1).forEach((b, k) => here.slice(i + k + 2).forEach((c) => {
      const key = `${a.id}|${b.id}|${c.id}`, t = out.get(key) ?? { all: [a, b, c], n: 0, w: 0 };
      t.n += 1;
      t.w += side[0].w;
      out.set(key, t);
    })));
  }
  return [...out.values()].filter((t) => t.n >= TRIO_LEAST).sort((x, y) => y.n - x.n || y.w - x.w);
}

/** 한 편에 모인 친구 수마다 { size, n, w }, 적은 수부터. 숨긴 친구도 그 판에는 있었으니 셈 */
export function partySizes(games) {
  const out = new Map();
  for (const side of games.flatMap(sides)) if (side.length > 1) {
    const p = out.get(side.length) ?? { size: side.length, n: 0, w: 0 };
    p.n += 1;
    p.w += side[0].w;
    out.set(side.length, p);
  }
  return [...out.values()].filter((p) => p.n >= SIZE_LEAST).sort((x, y) => x.size - y.size);
}

// Lucide swords, users (ISC)
const SWORDS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="m5 14 4 4"/><path d="m7 17-3 3"/><path d="m3 19 2 2"/></svg>';
const USERS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';

/** 「같은 편일 때」 칸. 둘과 셋을 바꿔 봄 (셋이 모자라면 단추 없음) */
function alliesCard(games, people, ui, me, kind) {
  const two = allies(games, people), three = trios(games, people);
  if (!two.length) return '';
  const trio = ui.party === '3' && three.length > 0, list = trio ? three : two.map((d) => ({ ...d, all: [d.a, d.b] }));
  const sizes = partySizes(games), top = Math.max(...sizes.map((p) => p.w / p.n));
  const line = sizes.length ? `<p class="l-size" title="모인 친구 수마다 이긴 비율">${USERS}<span class="f-sr">모인 수마다 승률</span>${sizes.map((p) => `<span${sizes.length > 1 && p.w / p.n === top ? ' class="top"' : ''} title="${p.n}판 ${p.w}승">${p.size}명 <b>${pct(p.w, p.n)}</b></span>`).join('')}</p>` : '';
  const pick = three.length ? `<div class="h-mode l-party" role="group" aria-label="같은 편 수">${[['', '둘'], ['3', '셋']].map(([k, name]) => `<button type="button" data-key="party:${k}" aria-pressed="${trio === (k === '3')}">${name}</button>`).join('')}</div>` : '';
  const damage = (d) => {
    const hit = trio ? null : damageDuel(games, d.a, d.b);
    return hit ? `<small class="l-dmg" title="피해량이 더 많았던 판, 서포터는 불리">${SWORDS}<span>피해량 앞선 판</span>${hit.map((n, i) => (n > hit[1 - i] ? `<b>${n}</b>` : n)).join(' : ')}</small>` : '';
  };
  return `<section class="t-card">${head('같은 편일 때', `${trio ? '셋이' : '둘이'} 같이 이긴 비율`, deepHash('lol', me.id, { q: kind }))}${line}${pick}${list.slice(0, ui.duos ? undefined : folded(list, PAIRS_SHOWN)).map((d) => `<div class="l-pair"><span class="l-who">${d.all.map(face).join('')}</span><div><b>${trio ? d.all.map((m) => esc(m.name)).join(', ') : deepLink(d.all.map((m) => esc(m.name)).join(', '), 'lol', d.a.id, { q: kind, f: d.b.id })}</b><span class="m-bar"><u style="width:${pct(d.w, d.n)};--c:var(--acc)"></u></span>${damage(d)}</div><p><b>${pct(d.w, d.n)}</b><small>${d.n}판 ${d.w}승</small></p></div>`).join('')}`
    + `${list.length > folded(list, PAIRS_SHOWN) ? `<button type="button" class="h-less" data-key="duos">${ui.duos ? '접기' : `${list.length}${trio ? '조합' : '쌍'} 다 보기`}</button>` : ''}</section>`;
}

/** 순위에서 고른 친구의 최근 판 (고른 판 종류만) */
function logCard({ m, list }, x, ui, now, kind) {
  if (!list.length) return '';
  const rows = list.slice(0, ui.log ? undefined : LOG_SHOWN).map((g) => `<div class="t-seat l-seat">${champ(x, g.c)}<div><b>${esc(x.champs[g.c]?.name ?? '')}</b><small>${NAME[g.q]}, ${ago(g.at, now)}</small></div><span class="l-kda">${g.k}/${g.d}/${g.a}</span>${wl(g)}</div>`).join('');
  return `<section class="t-card l-log">${head(`${esc(m.name)} 최근 판`, '', deepHash('lol', m.id, { q: kind }))}<div>${rows}</div>${list.length > LOG_SHOWN ? `<button type="button" class="h-less" data-key="log">${ui.log ? '접기' : `${list.length}판 다 보기`}</button>` : ''}</section>`;
}

export function lolHome(room, ui, now = Date.now()) {
  const people = visible(), x = room.lol;
  if (!people.length || !x) return emptyHome('lol');
  const all = Object.values(x.recent).flat();
  const kinds = Object.keys(LOL_KINDS).filter((k) => all.some((g) => kindOf(g.q) === k));
  const kind = kinds.includes(ui.kind) ? ui.kind : '';
  const fits = (g) => !kind || kindOf(g.q) === kind;
  const every = people.map((m) => ({ m, list: (x.recent[m.id] ?? []).filter(fits).slice(0, COUNTED) }));
  const rate = (r) => (r.list.length >= LEAST ? sum(r.list, 'w') / r.list.length : -1);
  const tiers = tftOrder(people);
  const rows = watchLast(every.sort(kind === 'rank' ? (a, b) => tiers.indexOf(a.m) - tiers.indexOf(b.m) : (a, b) => rate(b) - rate(a) || kdaOf(b.list) - kdaOf(a.list) || b.list.length - a.list.length), (r) => r.m);
  const given = lolTitles(rows.filter((r) => !r.m.watch)), alone = rows.length === 1;
  const me = people.find((m) => m.id === ui.me) ?? rows[0].m;
  const art = x.people[me.id]?.art;

  const line = rows.map((r, i) => {
    const { m, list } = r, t = tierOf(m), on = m === me, em = x.people[m.id]?.emblem;
    const placed = m.watch ? false : kind === 'rank' ? !t.unranked : rate(r) >= 0;
    const tier = t.unranked ? '' : `${tierName(t)}${t.lp != null ? `, ${t.lp}LP` : ''}`;
    const [label, why] = given.get(m.id) ?? [];
    const say = list.length ? `${sum(list, 'w')}승 ${list.length - sum(list, 'w')}패${list.length >= LEAST ? ` (${pct(sum(list, 'w'), list.length)})` : ''}, KDA ${one(kdaOf(list))}` : x.todo[m.id] && room.filling ? '판 받는 중' : '받은 판 없음';
    return `<button type="button" class="h-fr${on ? ' on' : ''}${longName(m.name)}" data-key="me:${esc(m.id)}" data-art="${esc(x.people[m.id]?.art ?? '')}" aria-pressed="${on}" style="--tc:${t.color}">${alone ? '' : `<i>${placed ? i + 1 : '-'}</i>`}${face(m)}<span><b>${esc(m.name)}${m.mine ? ME : ''}</b>`
      + `<small>${say}${fails(m)}</small>${m.watch ? WATCH : ''}${tier ? `<small class="l-tier">${em ? `<img class="t-em" src="${esc(em)}" alt="">` : ''}${esc(tier)}</small>` : ''}${label ? `<em title="${esc(why)}">${label}</em>` : ''}`
      + `${list.length ? `<span class="t-strip">${list.slice(0, STRIP).reverse().map(wl).join('')}</span>` : ''}</span></button>`;
  }).join('');
  const chips = kinds.length > 1 ? `<div class="h-mode k" role="group" aria-label="판 종류">${[['', '모두'], ...kinds.map((k) => [k, LOL_KINDS[k]])].map(([k, name]) => `<button type="button" data-key="kind:${k}" aria-pressed="${kind === k}">${name}</button>`).join('')}</div>` : '';
  const how = kind === 'rank' ? '솔로 랭크 티어 순' : `최근 ${COUNTED}판 승률 순, ${LEAST}판부터`;
  const key = `${alone ? '' : `<span>${how}</span>`}${rows.some((r) => r.list.length) ? `<span>띠는 최근 ${STRIP}판, 오른쪽이 최신</span>` : ''}`;
  const hero = `<div class="h-hero${art ? '' : ' noart'}" style="--tc:${tierOf(me).color}">${art ? `<img class="h-art" src="${esc(art)}" alt="">` : ''}<div class="h-in"><div class="h-rank${rows.length > ROOMY ? ' many' : ''}"><div class="h-modes">${filters(ui, chips)}</div>${line}${key ? `<p class="t-key">${key}</p>` : ''}${deepButton('lol', me, { q: kind })}${addAlone(room, 'lol')}</div></div></div>`;

  const by = new Map(people.map((m) => [m.id, m]));
  const games = x.together.filter(fits);
  // 이미 받은 판의 빠진 값만 다시 받는 동안은 말하지 않음
  const wait = room.filling && Object.values(x.todo).some(Boolean) ? ', 판 받는 중' : '';
  let last = '', pairs = '';
  if (games.length) {
    const g = games[0], rest = games.slice(1, ui.all ? undefined : 1 + GAMES_SHOWN);
    last = `<section class="t-card t-last">${head('마지막으로 같이한 판', `${ago(g.at, now)}, ${NAME[g.q]}${wait}`, deepHash('lol', me.id, { q: kind }))}<p class="t-lead ${g.r[0].w ? 'l-win' : ''}">${result(g)}</p>${seats(g, by, x)}${gameLines('lol', g.at, ui)}`
      + rest.map((r) => { const open = ui.op === r.at; return `<button type="button" class="h-ln l-ln" data-key="op:${r.at}" aria-expanded="${open}"><time>${ago(r.at, now)}</time><b>${result(r)}</b><small>${NAME[r.q]}</small><span class="l-who">${r.r.map((p) => face(by.get(p.id))).join('')}</span>${lineCount('lol', r.at, ui)}${DOWN}</button>${open ? `<div class="h-op">${seats(r, by, x)}${gameLines('lol', r.at, ui)}</div>` : ''}`; }).join('')
      + `${games.length > 1 + GAMES_SHOWN ? `<button type="button" class="h-less" data-key="all">${ui.all ? '접기' : `같이한 ${games.length}판 다 보기`}</button>` : ''}</section>`;
    pairs = alliesCard(games, people, ui, me, kind);
  } else if (people.length > 1) last = `<section class="t-card">${head('같이한 판', `아직 없음${wait}`)}</section>`;
  const loved = people.filter((m) => x.favorites[m.id]?.length).map((m) => `<li>${face(m)}<b>${deepLink(esc(m.name), 'lol', m.id)}</b><span class="l-champs">${x.favorites[m.id].map((c) => `<span>${champ(x, c.c)}<small>${c.n}판<br>${c.w}승</small></span>`).join('')}</span></li>`).join('');
  const since = Math.min(...all.map((g) => g.at));
  const fav = loved ? `<section class="t-card l-fav">${head('많이 한 챔피언', all.length ? `${md(new Date(since + 9 * 3600e3).toISOString().slice(0, 10))}부터 받은 판` : '', deepHash('lol', me.id))}<ul>${loved}</ul></section>` : '';
  return hero + `<div class="h-in">${dayCard(ui.know, ui.err)}${logCard(rows.find((r) => r.m === me), x, ui, now, kind)}${styleCards('lol', x, people, me, kind, ui.know, ui.err)}${lolFun(people, x, fits, room.people, ui.fun, now)}<div class="t-grid${pairs || fav ? '' : ' solo'}">${last}<div class="l-side">${pairs}${fav}</div></div><p class="u-how">증바람 (증강 칼바람) 은 라이엇이 기록을 공개하지 않아 안 나옴</p></div>`;
}
