// 전체 기록 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-all.test.ts). 붙이기와 누르기는 home.js, 모양은 css/all.css
// - 한 쪽에 한 가지씩: 주소 /all/<쪽>. 롤토체스 = 최근 20판, 순위표, 같이한 판, 맞대결. 메이플 = 날마다 (아래에 소식), 순위표 (아래에 서버 순위), 비교 (승패 없이 경험치 차이), 장비 (gear-view.js), 챌섭 (시즌 공략, challengers-view.js)
// - 롤토체스 값은 모두 지금 시즌만 (src/games/tft/together.ts)
import { esc, visible, lastPoint, allHash, gameHash, viewHash, deepHash } from './core.js';
import { tierName } from './tier.js';
import { recentOf, kstToday, RECENT_GAMES, WEEK_DAYS } from './tftrecent.js';
import { ago, big, eok, md } from './format.js';
import { folded, filters, seasonNote, DOWN, ROOMY, emptyHome, face, fails, gamesNote, head, josa, longName, ME, newsText, placeColor, body, tierOf, tftOrder, mapleOrder, unit, versus, scoped, modeSwitch, kindTag, kindSwitch, averaged, dailyGains, gapMove, moved, passIn, byRealm, jobOf, byPerson, personSwitch } from './home-view.js';
import { DAYS, FRIENDS, HOUSE, PENNANT, RANKS, SCALES, SWORD } from './icons.js';
import { townOf } from './towns.js';
import { gearPage, serverBoard, watchers } from './gear-view.js';
import { challengersPage, GUIDE_PAGES } from './challengers-view.js';
export { dailyGains };

export const PAGES = {
  tft: [['recent', '최근'], ['board', '순위표'], ['games', '같이한 판'], ['versus', '맞대결']],
  maple: [['recent', '날마다'], ['board', '순위표'], ['versus', '비교'], ['gear', '장비'], ['guide', '챌섭']],
};
/** 「챌섭」 탭 안쪽 쪽들 */
const inGuide = (view) => GUIDE_PAGES.some(([k]) => k === view);
/** 모르는 이름이면 첫 쪽 */
export const pageOf = (game, view) => (PAGES[game].some(([k]) => k === view) || (game === 'maple' && inGuide(view)) ? view : PAGES[game][0][0]);
/** 처음 보이는 줄 수와 「더 보기」 한 번에 늘어나는 줄 수 */
/** 평균, 4등 안, 꼴찌 순위에 드는 최소 판 수 */
const ENOUGH = 10;
const FIRST = { recent: 5, days: 7, games: 8, news: 12, pairs: 6, duel: 6 }, STEP = 20;

const NAV_ICON = { home: HOUSE, recent: DAYS, board: RANKS, games: FRIENDS, versus: SCALES, gear: SWORD, guide: PENNANT };
/** 방의 모든 화면에 붙는 탭 한 줄. page = 'home' | 쪽 이름. */
export const nav = (game, page) => `<nav class="h-in a-nav" aria-label="화면">${[['home', '홈', gameHash(game)], ...PAGES[game].map(([k, name]) => [k, name, allHash(k)])]
  .map(([k, name, href]) => `<a class="k-sub" href="${esc(href)}" data-key="nav:${k}"${k === (inGuide(page) ? 'guide' : page) ? ' aria-current="page"' : ''}>${NAV_ICON[k] ?? ''}${name}</a>`).join('')}</nav>`;
const inside = (html) => `<div class="h-in">${html}</div>`;
const modes = (html) => (html ? inside(`<div class="h-modes">${html}</div>`) : '');
const say = (title, text) => inside(`<div class="a-none"><h2>${title}</h2><p class="h-say">${text}</p></div>`);

/** 좁은 칸에서는 이름 끝 태그 앞에서 먼저 줄바꿈 */
const named = (m) => esc(m.name).replace('#', '<wbr>#');
/** 긴 목록을 조금씩. list 는 글 조각들 */
export function some(list, first, ui, key, end = '') {
  const more = ui.n?.[key] ?? 0, from = first + (more - 1) * STEP, to = from + STEP;
  const n = folded(list, to);
  // 새로 보인 줄 앞자리. 「더 보기」 가 사라질 때 초점이 갈 곳 (home.js)
  const mark = more ? `<span class="a-sr" tabindex="-1" data-from="${key}">새로 보인 줄</span>` : '';
  return list.slice(0, more ? from : n).join('') + (more ? mark + list.slice(from, n).join('') : '') + end + (list.length > n ? `<button type="button" class="h-less" data-key="n:${key}">${list.length - n}개 더 보기</button>` : '');
}
/** 친구 고르기 줄. key = 누르면 바뀌는 값, all 이 있으면 맨 앞에 「모두」 */
export const picks = (list, on, key, all = '') => `<div class="a-pks" role="group" aria-label="친구 고르기">${all ? `<button type="button" class="a-pk all" data-key="${key}:" aria-pressed="${!on}"><span>${all}</span></button>` : ''}`
  + `${list.map((m) => `<button type="button" class="a-pk" data-key="${key}:${esc(m.id)}" aria-pressed="${m.id === on}" title="${esc(m.name)}">${face(m)}<span>${esc(m.name)}</span></button>`).join('')}</div>`;
/** 챔피언 그림 줄. 챔피언을 저장하기 전에 받은 옛 판은 글로, 오래돼 안 실은 판 (cut) 은 빈 칸 */
const usedUnits = (u, champs, cut, draw = unit) => `<div class="h-us">${u.map((c) => draw(c, champs)).join('') || (cut ? '' : '<small>챔피언 기록 없음</small>')}</div>`;
const sums = (rows) => `<dl class="a-sum">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

/**
 * 순위표. cols = [{ k, name, val(m), txt(m), low, out(m) }] (low = 작을수록 위, out = 값은 보이되 순위에서 뺌), who(m) = 친구 칸 글
 * 머리를 누르면 그 값 순서. 폰에서는 머리가 고르는 줄이 되고 고른 값만 보임 (css/all.css)
 */
export function table(cols, list, sort, who, key = 'sort') {
  const c = cols.find((x) => x.k === sort) ?? cols[0];
  const num = (m, x = c) => { const v = x.val(m); return v == null || !Number.isFinite(v) || x.out?.(m) ? null : x.low ? -v : v; };
  const rows = [...list].sort((a, b) => (num(b) ?? -Infinity) - (num(a) ?? -Infinity) || 0);
  // 혼자거나 절반 넘게 똑같이 1등이면 강조할 사람이 없음
  const best = new Map(cols.map((x) => {
    const got = list.map((m) => num(m, x)).filter((v) => v != null), max = Math.max(...got), same = got.filter((v) => v === max).length;
    return [x, list.length < 2 || (same > 1 && same * 2 > got.length) ? null : max];
  }));
  const place = (m) => (list.length < 2 ? '' : num(m) == null ? '-' : 1 + rows.filter((r) => (num(r) ?? -Infinity) > num(m)).length);
  return `<div class="a-scroll"><table class="a-tb" role="table" aria-colcount="${cols.length + 2}"><thead role="rowgroup"><tr role="row"><th role="columnheader" aria-colindex="1" class="r"><span class="a-sr">순위</span></th><th role="columnheader" aria-colindex="2" class="w"><span class="a-sr">친구</span></th>`
    + `${cols.map((x, i) => `<th role="columnheader" aria-colindex="${i + 3}" aria-sort="${x === c ? (x.low ? 'ascending' : 'descending') : 'none'}"><button type="button" data-key="${key}:${x.k}">${x.name}</button></th>`).join('')}</tr></thead><tbody role="rowgroup">`
    + `${rows.map((m) => `<tr role="row"><td role="cell" aria-colindex="1" class="r">${place(m)}</td><td role="cell" aria-colindex="2" class="w"><div>${who(m)}</div></td>${cols.map((x, i) => {
      const v = num(m, x);
      return `<td role="cell" aria-colindex="${i + 3}" class="${x === c ? 'on' : ''}${v != null && v === best.get(x) && (x.low || v > 0) ? ' top' : ''}${x.out?.(m) ? ' out' : ''}">${x.val(m) == null ? '-' : x.txt(m)}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/** 순위가 뒤집혀도 같은 짝이면 같은 열쇠 */
const pairKey = (a, b) => [a.id, b.id].sort().join('|');
/** 친구 둘씩 [a, b, a가 이긴 수, 진 수], 많이 만난 순. score(a, b) = [이긴 수, 진 수] */
export function pairs(list, score) {
  return list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b, ...score(a, b)])).sort((x, y) => y[2] + y[3] - x[2] - x[3]);
}
const pairList = (all, now, ui, title = '모든 맞대결', mid = (w, l) => (w + l ? `${w}<u>:</u>${l}` : '-')) => `<div class="a-prs">${head(title)}<div>${some(all.map(([a, b, w, l]) => `<button type="button" class="a-pr" data-key="pair:${esc(pairKey(a, b))}" aria-pressed="${now[0] === a && now[1] === b}">${face(a)}<span>${named(a)}</span>`
  + `<b>${mid(w, l)}</b><span>${named(b)}</span>${face(b)}</button>`), FIRST.pairs, ui, 'pairs')}</div></div>`;

// ---- 롤토체스 ----

// Lucide users, user, x (ISC)
const USERS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
const USER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

/** 견주는 두 쪽에 저마다 있어야 하는 판 수: 같이와 혼자, 챔피언 하나, 새벽과 저녁 (날 수도) */
const SIDE_LEAST = 5, OWN_LEAST = 5, HOURS_LEAST = 10, HOURS_DAYS = 3;
/** 서버가 보내는 같이한 판 상한 (src/games/tft/together.ts TOGETHER_MAX) */
const TOGETHER_MAX = 300;
/** 밤이 끝나는 시각, 이만큼 쉬면 따로 모인 것 */
const NIGHT_ENDS = 6, BREAK_MS = 3 * 3600e3;
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const kst = (at) => new Date(at + 9 * 3600e3);
const hhmm = (at) => kst(at).toISOString().slice(11, 16);

/**
 * 이 시각부터는 누구와 했는지 믿을 수 있음: 덜 받은 친구마다 받은 가장 옛 판 가운데 가장 늦은 것 (최신 판부터 받음).
 * 받는 중이면 Infinity (지난 판을 채우는 동안은 recentTodo 가 0 이어도 빔). 하나도 못 받은 친구는 건너뜀: 못 읽는 계정 하나로 늘 숨지 않게
 */
export const knownFrom = (room) => (room.filling ? Infinity : Math.max(0, ...room.members.filter((m) => m.recentTodo && !m.hidden).flatMap((m) => {
  const ats = (room.tft?.recent?.[m.id] ?? []).map((g) => g.at);
  return ats.length ? [Math.min(...ats)] : [];
})));

/** 친구마다 랭크 평균 등수: 친구와 함께한 판과 혼자 한 판. 같이할 때 손해가 큰 순 */
export function withAlone(list, tft, known = 0) {
  const met = new Map(tft.together.map((g) => [g.at, g.r]));
  // 상한까지 찼으면 그보다 옛 판은 혼자였는지 알 수 없음
  const from = Math.max(known, tft.together.length >= TOGETHER_MAX ? Math.min(...met.keys()) : 0);
  return list.flatMap((m) => {
    const ranked = (tft.recent?.[m.id] ?? []).filter((g) => (g.k ?? 'rank') === 'rank' && g.at >= from);
    const shared = (g) => { const r = met.get(g.at); return Boolean(r?.some((q) => q.id === m.id) && r.some((q) => q.id !== m.id)); };
    const w = ranked.filter(shared).map((g) => g.p), o = ranked.filter((g) => !shared(g)).map((g) => g.p);
    return w.length >= SIDE_LEAST && o.length >= SIDE_LEAST ? [{ m, n: w.length, avg: mean(w), aloneN: o.length, alone: mean(o) }] : [];
  }).sort((a, b) => (b.avg - b.alone) - (a.avg - a.alone));
}

/** 새벽 (0~6시) 과 저녁 (18~24시) 평균 등수. 어느 쪽이든 판이나 날이 모자라면 null */
export function dawnEvening(recent) {
  const side = (from, to) => {
    const games = (recent ?? []).filter((g) => { const h = kst(g.at).getUTCHours(); return h >= from && h < to; });
    return games.length >= HOURS_LEAST && new Set(games.map((g) => kstToday(g.at))).size >= HOURS_DAYS ? mean(games.map((g) => g.p)) : null;
  };
  const dawn = side(0, 6), evening = side(18, 24);
  return dawn == null || evening == null ? null : { dawn, evening };
}

/** 챔피언 id -> 그 챔피언을 쓴 친구들 [{ m, n, avg }], 평균이 좋은 순. 한 판에 둘을 놓아도 한 판 */
export function champOwners(list, recent, kind) {
  const all = new Map();
  for (const m of list) {
    const mine = new Map();
    // 더블업과 기타는 등수 체계가 달라 그 종류만 볼 때만
    for (const g of recent?.[m.id] ?? []) if (kind || (g.k !== 'double' && g.k !== 'other')) for (const c of new Set(g.u.map(([id]) => id))) mine.set(c, [...(mine.get(c) ?? []), g.p]);
    for (const [c, ps] of mine) if (ps.length >= OWN_LEAST) all.set(c, [...(all.get(c) ?? []), { m, n: ps.length, avg: mean(ps) }]);
  }
  for (const l of all.values()) l.sort((a, b) => a.avg - b.avg || b.n - a.n);
  return all;
}

/** 모인 밤마다 판 묶기 (최신순 그대로). 자정은 넘어도 한 묶음, 아침 6시나 긴 쉼에서 끊음 */
export function sittings(games) {
  const night = (at) => kstToday(at - NIGHT_ENDS * 3600e3), out = [];
  for (const g of games) {
    const next = out.at(-1)?.at(-1);
    if (next && night(next.at) === night(g.at) && next.at - g.at < BREAK_MS) out.at(-1).push(g);
    else out.push([g]);
  }
  return out;
}
function sittingHead(games) {
  const first = games.at(-1).at, last = games[0].at, day = kstToday(first), h = kst(first).getUTCHours();
  const part = h < 6 ? '새벽' : h < 12 ? '아침' : h < 18 ? '낮' : '밤';
  const people = new Set(games.flatMap((g) => g.r.map((r) => r.id))).size;
  return `<h3 class="a-day"><b>${+day.slice(5, 7)}월 ${+day.slice(8)}일 ${part}</b>, ${people}명, ${games.length}판, ${games.length > 1 ? `${hhmm(first)}부터 ${hhmm(last)}까지` : hhmm(first)}</h3>`;
}

/** 펼친 판. 둘 이상이 쓴 챔피언은 테두리 */
function board(g, champs, by) {
  const used = new Map();
  for (const r of g.r) for (const c of new Set(r.u.map(([id]) => id))) used.set(c, (used.get(c) ?? 0) + 1);
  const draw = (u) => (used.get(u[0]) > 1 ? `<span class="a-dup">${unit(u, champs)}<span class="a-sr">겹침</span></span>` : unit(u, champs));
  return g.r.map((r) => `<div class="h-big" style="${placeColor(r.p)}"><strong>${r.p}<small>등</small></strong><div><b>${esc(by.get(r.id).name)}</b>${r.u.length ? `<div class="h-us">${r.u.map(draw).join('')}</div>` : ''}</div></div>`).join('');
}

function tftRecent(room, list, ui, now) {
  const x = room.tft, me = list.find((m) => m.id === ui.me) ?? list[0], by = new Map(list.map((m) => [m.id, m]));
  const p = x.people[me.id], t = tierOf(me), s = recentOf(me.recent, kstToday(now), me.recentTodo);
  const games = x.recent?.[me.id] ?? [], hours = dawnEvening(me.recent), owners = champOwners(list, x.recent, ui.kind);
  const tier = t.unranked ? '배치 전' : `${tierName(t)}${t.lp != null ? `, ${t.lp}LP` : ''}`;
  const hero = `${inside(`<div class="a-pick">${picks(list, me.id, 'me')}</div>`)}<div class="a-hero${p?.art ? '' : ' noart'}" style="--tc:${t.color}">${p?.art ? `<img class="h-art" src="${esc(p.art)}" alt="">` : ''}${inside(`<div class="a-who${longName(me.name)}">${p?.emblem ? `<img src="${esc(p.emblem)}" alt="">` : ''}<div><h1>${named(me)}</h1><p>${esc(tier)}${fails(me)}</p></div></div>`
    + `${s ? sums([['평균 등수', s.avg.toFixed(1)], ['4등 안', `${Math.round(s.top4Rate * 100)}%`], ['1등', `${s.firsts}번`], ['3성', p?.stars === null ? '-' : `${p?.stars ?? 0}번`], ...(hours ? [['새벽 평균', `${hours.dawn.toFixed(1)}<small>저녁 ${hours.evening.toFixed(1)}</small>`]] : [])]) : ''}`)}</div>`;
  if (!s && !games.length) return hero + say('최근 판', room.filling && me.recentTodo ? '판 받는 중' : '이번 시즌 기록 없음');
  const wait = s && me.recentTodo && s.list.length < RECENT_GAMES ? (room.filling ? ', 판 받는 중' : ', 아직 못 받은 판 있음') : '';
  // 받은 순서는 최신부터. 홈의 띠와 같은 방향으로 뒤집음
  const flow = s ? [...s.list].reverse() : [];
  const strip = !s ? '' : `<div class="h-sec">${head('등수 흐름', `${s.list.length}판, 오른쪽이 최신${wait}`, deepHash('tft', me.id))}<p class="a-sr">${flow.map((n) => `${n}등`).join(', ')}</p><div class="a-strip" aria-hidden="true">${flow.map((n, i) => `<i style="${placeColor(n)};--p:${n}${i ? '' : `;grid-column-start:${RECENT_GAMES + 1 - flow.length}`}"><b>${n}</b></i>`).join('')}</div></div>`;
  const met = new Map(x.together.map((g) => [`${g.at}`, g]));
  const rows = games.map((g) => {
    const others = (met.get(`${g.at}`)?.r ?? []).filter((r) => r.id !== me.id && by.has(r.id));
    const mate = others.length && met.get(`${g.at}`).r.some((r) => r.id === me.id) ? others : [];
    // 견줄 친구가 있는 챔피언만 눌림. 펼친 칸은 이 줄 안이라 다시 그려도 남음
    const key = (id) => esc(`ch:${g.at}:${id}`), open = g.u.find(([id]) => ui.ch === `${g.at}:${id}` && owners.has(id))?.[0];
    const tap = (u) => (owners.has(u[0]) ? `<button type="button" class="a-tap" data-key="${key(u[0])}" aria-expanded="${u[0] === open}">${unit(u, x.champs)}</button>` : unit(u, x.champs));
    const name = esc(x.champs[open]?.name ?? '');
    const panel = open === undefined ? '' : `<div class="a-own" role="group" aria-label="${name} 평균 등수"><p><b>${name}</b><small>평균 등수</small><button type="button" data-key="${key(open)}" aria-label="닫기">${CLOSE}</button></p><ul>${owners.get(open).map((o) => `<li>${face(o.m)}<span>${esc(o.m.name)}<small>${o.n}판</small></span><b>${o.avg.toFixed(1)}</b></li>`).join('')}</ul></div>`;
    return `<div class="a-gm" style="${placeColor(g.p)}"><strong>${g.p}<small>등</small></strong><time>${ago(g.at, now)}${kindTag(g)}</time>`
      + usedUnits(g.u, x.champs, false, tap)
      + `<div class="a-with">${mate.map((r) => `<span title="${esc(by.get(r.id).name)} ${r.p}등">${face(by.get(r.id))}<b style="${placeColor(r.p)}">${r.p}등</b><em class="a-sr">${esc(by.get(r.id).name)}</em></span>`).join('')}</div>${panel}</div>`;
  });
  return hero + inside(`${strip}<div class="h-sec">${head('판마다 쓴 챔피언', rows.length && x.together.length ? '오른쪽은 같이한 친구' : '', deepHash('tft', me.id))}${some(rows, FIRST.recent, ui, 'recent')}</div>`);
}

function tftBoard(room, list, ui, now) {
  const x = room.tft, today = kstToday(now), sum = new Map(list.map((m) => [m, recentOf(m.recent, today, m.recentTodo)]));
  const s = (f) => (m) => (sum.get(m) ? f(sum.get(m), m) : null);
  // 몇 판 안 한 친구가 평균 1위가 되지 않게. 모두 적으면 (시즌 초) 그대로 줄 세움
  const few = (m) => (sum.get(m)?.list.length ?? 0) < ENOUGH, some10 = list.some((m) => !m.watch && !few(m)), out = some10 ? few : undefined;
  const cols = [
    { k: 'tier', name: '티어', val: (m) => (tierOf(m).unranked ? null : lastPoint(m).lv), txt: (m) => { const t = tierOf(m); return `${esc(tierName(t))}${t.lp != null ? `<small>${t.lp}LP</small>` : ''}`; } },
    { k: 'avg', name: '평균', low: true, out, val: s((r) => r.avg), txt: s((r) => r.avg.toFixed(1)) },
    { k: 'top4', name: '4등 안', out, val: s((r) => r.top4Rate), txt: s((r) => `${Math.round(r.top4Rate * 100)}%`) },
    { k: 'first', name: '1등', val: s((r) => r.firsts), txt: s((r) => `${r.firsts}번`) },
    { k: 'last', name: '꼴찌', low: true, out, val: s((r) => r.list.filter((n) => n === 8).length), txt: s((r) => `${r.list.filter((n) => n === 8).length}번`) },
    { k: 'star', name: '3성', val: s((r, m) => x.people[m.id]?.stars ?? 0), txt: (m) => (x.people[m.id]?.stars === null ? '-' : `${x.people[m.id]?.stars ?? 0}번`) },
    { k: 'week', name: `${WEEK_DAYS}일 판`, val: s((r) => r.week), txt: s((r) => `${r.week}${r.weekMore ? '+' : ''}판`) },
  ].map((c) => ({ ...c, out: (m) => Boolean(m.watch || c.out?.(m)) }));
  const who = (m) => { const r = sum.get(m); return `${face(m)}<span><b>${esc(m.name)}${m.mine ? ME : ''}</b><small>${m.note ? `${esc(m.note)}, ` : ''}${gamesNote(room, m, r)}${fails(m)}</small></span>`; };
  return inside(`<div class="a-sec">${head('순위표', `최근 ${RECENT_GAMES}판 기준${some10 && list.some((m) => sum.get(m) && few(m)) ? `, 평균 순위는 ${ENOUGH}판부터` : ''}`, deepHash('tft', list[0].id))}${table(cols, list, ui.sort, who)}</div>`);
}

/** whole = 판 종류로 거르기 전의 tft (같이와 혼자는 늘 랭크로 견줌) */
function tftGames(room, list, ui, now, whole, known) {
  const x = room.tft, by = new Map(list.map((m) => [m.id, m]));
  const seen = x.together.map((g) => ({ at: g.at, k: g.k, r: g.r.filter((r) => by.has(r.id)) })).filter((g) => g.r.length > 1);
  if (!seen.length) return say('같이한 판', list.length < 2 ? '친구 둘부터 나옴' : room.filling ? '판 받는 중' : '이번 시즌에는 아직 없음');
  const on = by.has(ui.pick) ? ui.pick : '';
  const games = seen.filter((g) => !on || g.r.some((r) => r.id === on));
  // 처음에는 맨 위 판을 펼침. 0 = 모두 접음
  const open = ui.gm ?? games[0]?.at;
  // 친구로 거르기 전에 묶어 그 친구가 쉬는 사이에 밤이 갈리지 않게. 머리 숫자는 보이는 판만
  const heads = new Map(sittings(seen).map((s) => s.filter((g) => games.includes(g))).filter((s) => s.length).map((s) => [s[0], sittingHead(s)]));
  const rows = games.map((g) => {
    const title = heads.get(g) ?? '';
    const has = g.r.some((r) => r.u.length), is = has && open === g.at;
    const people = g.r.map((r) => `<span style="${placeColor(r.p)}"><b>${r.p}등</b>${face(by.get(r.id))}<em>${esc(by.get(r.id).name)}</em></span>`).join('');
    const time = `<time>${hhmm(g.at)}${kindTag(g)}</time>`;
    return title + (has ? `<button type="button" class="h-ln" data-key="gm:${g.at}" aria-expanded="${is}">${time}${people}${DOWN}</button>` : `<div class="h-ln">${time}${people}</div>`) + (is ? `<div class="h-op">${board(g, x.champs, by)}</div>` : '');
  });
  const met = new Set(seen.flatMap((g) => g.r.map((r) => r.id)));
  const cell = (icon, say, v, n, cls = '') => `<span class="a-wa${cls}">${icon}<b>${v.toFixed(1)}</b><small>${say} ${n}판</small></span>`;
  const side = withAlone(list, whole, known).map((w) => { const d = w.avg.toFixed(1) - w.alone.toFixed(1); return `<div class="h-vs">${face(w.m)}<span>${esc(w.m.name)}</span>${cell(USERS, '같이', w.avg, w.n, d > 0 ? ' bad' : d < 0 ? ' good' : '')}${cell(USER, '혼자', w.alone, w.aloneN)}</div>`; }).join('');
  return inside(`<div class="a-sec${side ? ' h-duo' : ''}"><div>${head('같이한 판', `최근 ${seen.length}판`, deepHash('tft', on || list[0].id))}${picks(list.filter((m) => met.has(m.id)), on, 'pick', '모두')}${rows.length ? some(rows, FIRST.games, ui, 'games') : '<p class="h-say">아직 없음</p>'}</div>`
    + `${side ? `<div class="h-st">${head('같이 하면 누가 손해', '랭크 평균 등수', deepHash('tft', list[0].id, { q: 'rank' }))}${side}</div>` : ''}</div>`);
}

function tftVersus(room, list, ui, now) {
  const x = room.tft;
  if (list.length < 2) return say('맞대결', '친구 둘부터 나옴');
  const all = pairs(list, (a, b) => { const r = versus(x.together, a.id, [b])[0]; return [r[1], r[2]]; });
  const cur = all.find(([a, b]) => pairKey(a, b) === ui.pair) ?? all[0];
  const [a, b, w, l] = cur;
  const games = x.together.map((g) => ({ at: g.at, k: g.k, cut: g.cut, a: g.r.find((r) => r.id === a.id), b: g.r.find((r) => r.id === b.id) })).filter((g) => g.a && g.b);
  const art = (m, side) => { const src = x.people[m.id]?.art; return `<div class="a-side ${side}" style="--tc:${tierOf(m).color}">${src ? `<img src="${esc(src)}" alt="">` : ''}</div>`; };
  const solo = averaged(games, games.every((g) => (g.k ?? 'rank') === ui.kind) ? ui.kind : '');
  const avg = (k) => (solo.reduce((s, g) => s + g[k].p, 0) / solo.length).toFixed(1);
  const name = (m, k) => `<div class="${longName(m.name).trim()}"><h1>${named(m)}</h1>${solo.length ? `<p>평균 ${avg(k)}등</p>` : ''}</div>`;
  const hero = `<div class="a-duel">${art(a, 'l')}${art(b, 'r')}${inside(`${name(a, 'a')}<strong>${games.length ? `${w}<u>:</u>${l}` : '<small>아직 없음</small>'}</strong>${name(b, 'b')}`)}</div>`;
  const rows = games.map((g) => `<div class="a-vs"><div class="l">${usedUnits(g.a.u, x.champs, g.cut)}<strong class="${g.a.p < g.b.p ? 'win' : ''}" style="${placeColor(g.a.p)}">${g.a.p}<small>등</small></strong></div><time>${ago(g.at, now)}${kindTag(g)}</time>`
    + `<div class="r"><strong class="${g.b.p < g.a.p ? 'win' : ''}" style="${placeColor(g.b.p)}">${g.b.p}<small>등</small></strong>${usedUnits(g.b.u, x.champs, g.cut)}</div></div>`);
  return hero + inside(`<div class="h-sec">${head('만난 판', games.length ? `최근 ${games.length}판, 등수가 높으면 승` : '이번 시즌에는 아직 없음', deepHash('tft', a.id, { f: b.id }))}${some(rows, FIRST.duel, ui, 'duel')}</div>${all.length > 1 ? `<div class="h-sec">${pairList(all, cur, ui)}</div>` : ''}`);
}

// ---- 메이플 ----

const gainText = (v) => `${v > 0 ? '+' : ''}${eok(v)}`;
/** m = 그 레벨의 마을에 설 친구 */
const scene = (html, m, cls = '') => `<div class="h-stage a-stage${cls}"><img class="map" src="${townOf(lastPoint(m)?.lv)}" alt="">${html}</div>`;
const paces = (d) => new Map((d.hexagon?.members ?? []).map((h) => [h.memberId, h.raw?.pace]));
const lvOf = (m, d) => d.exp[m.id]?.lv ?? lastPoint(m)?.lv ?? '-';

function mapleRecent(list, d, ui) {
  const me = list.find((m) => m.id === ui.me) ?? list[0], all = dailyGains(d.race), mine = all.get(me.id) ?? [];
  const few = list.length <= 4;
  const cast = few ? list : [me];
  const stage = scene(`<div class="h-cast n${cast.length}">${cast.map((m) => `<button type="button" class="h-ch a-ch" data-key="me:${esc(m.id)}" aria-pressed="${m === me}">${body(m, ' hi')}<span class="tag">${esc(m.name)}</span></button>`).join('')}</div>`, me);
  const e = d.exp[me.id], pace = paces(d).get(me.id), line = d.race.lines.find((l) => l.memberId === me.id), best = mine.reduce((a, g) => (!a || g.gain > a.gain ? g : a), null);
  const top = `${few ? '' : picks(list, me.id, 'me')}<div class="a-who${longName(me.name)}"><div><h1>${named(me)}</h1><p>${jobOf(me)}${fails(me)}</p></div></div>`
    + sums([['레벨', `${lvOf(me, d)}${e?.rate != null ? `<small>${Number(e.rate).toFixed(1)}%</small>` : ''}`], ['이번 시즌', d.firstDay ? '-' : esc(line?.totalText ?? '-')], [`${WEEK_DAYS}일 평균`, pace == null ? '-' : eok(pace / 1e8)], ['가장 많이 얻은 날', best && best.gain > 0 ? `${eok(best.gain)}<small>${md(best.d)}</small>` : '-']]);
  const max = Math.max(0, ...[...all.entries()].filter(([id]) => list.some((m) => m.id === id)).flatMap(([, g]) => g.map((q) => q.gain)));
  const ids = new Set(list.map((m) => m.id));
  const rows = mine.map((g) => {
    const same = [...all.entries()].filter(([id]) => ids.has(id)).flatMap(([, q]) => q.filter((z) => z.d === g.d));
    const place = g.gain > 0 ? 1 + same.filter((z) => z.gain > g.gain).length : 0;
    const lv = me.series.find((s) => s.d === g.d)?.lv;
    return `<div class="a-dy"><time>${md(g.d)}</time><div class="bar"><i style="width:${(max > 0 && g.gain > 0 ? (g.gain / max) * 100 : 0).toFixed(1)}%"></i></div><b>${gainText(g.gain)}</b><span style="${placeColor(place || 8)}">${place && same.length > 1 ? `${place}등` : ''}</span><small>${lv ? `Lv.${lv}` : ''}</small></div>`;
  });
  return stage + inside(`<div class="a-top">${top}</div><div class="h-sec">${head('하루에 얻은 경험치', rows.length ? `등수는 그날 친구들 가운데${line?.filled ? ', 기록이 빠진 날은 뺌' : ''}` : '', deepHash('maple', me.id))}${rows.length ? some(rows, FIRST.days, ui, 'days') : `<p class="h-say">${d.firstDay || lastPoint(me) ? '기록 이틀째부터 나옴' : '이번 시즌 기록 없음'}</p>`}</div>${mapleNews(list, d, ui)}`);
}

function mapleBoard(list, d, ui) {
  const e = (f) => (m) => { const v = d.exp[m.id]; return v ? f(v) : null; };
  const pace = paces(d);
  const gold = new Map((d.medals?.counts ?? []).map((c) => [c.memberId, c.gold]));
  // 끝난 시즌은 다른 칸처럼 끝날까지의 값
  const power = (m) => (d.season?.over ? m.series.findLast((p) => p.d <= d.seasonEnd) : lastPoint(m))?.power ?? null;
  const cols = [
    { k: 'exp', name: '레벨', val: e((v) => Number(v.totalExp)), txt: e((v) => `${v.lv}<small>${Number(v.rate ?? 0).toFixed(1)}%</small>`) },
    { k: 'today', name: d.season?.over ? md(d.seasonEnd) : '오늘', val: e((v) => (d.firstDay || v.todayGain == null ? null : Number(v.todayGain))), txt: e((v) => esc(v.todayGainText ?? '-')) },
    { k: 'pace', name: `${WEEK_DAYS}일 평균`, val: (m) => pace.get(m.id) ?? null, txt: (m) => eok(pace.get(m.id) / 1e8) },
    { k: 'power', name: '전투력', val: power, txt: (m) => big(power(m)) },
    ...(ui.realm || ui.by ? [] : [{ k: 'gold', name: '하루 1등', val: (m) => gold.get(m.id) ?? 0, txt: (m) => `${gold.get(m.id) ?? 0}번` }]),
  ].map(watchers(d));
  const who = (m) => `${face(m)}<span><a href="${esc(`${viewHash()}/m/${m.id}/history`)}">${esc(m.name)}${m.mine ? ME : ''}</a><small>${m.note ? esc(m.note) : jobOf(m)}${fails(m)}</small></span>`;
  return inside(`<div class="a-sec">${head('순위표', seasonNote(d) || '이름을 누르면 캐릭터 상세', deepHash('maple', list[0].id))}${table(cols, list, ui.sort, who)}</div>${serverBoard(list, ui.acc, ui, d)}`);
}

/** 날마다 쪽 아래의 소식 (날짜로 묶음). 꾸준왕은 날마다 같은 줄이 되풀이돼 뺌 */
function mapleNews(list, d, ui) {
  const by = new Map(list.map((m) => [m.id, m]));
  const items = (d.news ?? []).flatMap((g) => g.items.map((it) => ({ ...it, day: g.d }))).filter((n) => by.has(n.memberId) && !/^title:steady/.test(n.kind));
  if (!items.length) return '';
  const rows = items.map((n, i) => { const first = n.day !== items[i - 1]?.day; return `${first ? `${i ? '</div></div>' : ''}<div class="a-nd"><h3 class="a-day">${md(n.day)}</h3><div>` : ''}<div class="h-nw">${face(by.get(n.memberId))}<span>${esc(newsText(n.text).replace(/^오늘 (?=가장 많이)/, '하루에 '))}</span></div>`; });
  return `<div class="h-sec">${head('모두의 소식')}${some(rows, FIRST.news, ui, 'news', '</div></div>')}</div>`;
}

function mapleVersus(list, d, ui) {
  if (list.length < 2) return say('비교', '친구 둘부터 나옴');
  const all = dailyGains(d.race);
  const total = (m) => (d.exp[m.id]?.totalExp == null ? null : Number(d.exp[m.id].totalExp) / 1e8);
  // 짝 = [a, b, 총 경험치 차이 (억, 기록이 없으면 null)]. 순위에서 가까운 둘부터
  const duos = list.flatMap((a, i) => list.slice(i + 1).map((b, k) => [a, b, total(a) == null || total(b) == null ? null : total(a) - total(b), k])).sort((x, y) => x[3] - y[3]);
  const [a, b, gap] = duos.find(([a, b]) => pairKey(a, b) === ui.pair) ?? duos[0], cur = [a, b];
  const games = (all.get(a.id) ?? []).flatMap((g) => { const o = (all.get(b.id) ?? []).find((q) => q.d === g.d); return o ? [{ d: g.d, a: g.gain, b: o.gain }] : []; });
  const stage = scene(`<div class="h-cast a-two"><div class="h-ch flip">${body(a, ' hi')}<span class="tag">${esc(a.name)}</span></div><div class="h-ch">${gap == null ? '' : `<div class="h-bub a-score m-gap"><b>${eok(Math.abs(gap))}</b><small>총 경험치 차이</small></div>`}</div><div class="h-ch">${body(b, ' hi')}<span class="tag">${esc(b.name)}</span></div></div>`, a);
  const [hi, lo] = gap < 0 ? [b, a] : [a, b], g = gapMove(d.race, hi, lo), when = passIn(d, a, b);
  const lead = gap ? `<p class="a-gap">${esc(josa(hi.name, '이', '가'))} 앞섬${g ? `, 최근 ${g.days}일 동안 ${g.move ? `<b>${eok(Math.abs(g.move))}</b> ` : ''}${moved(g.move)}` : ''}</p>` : '';
  const chase = when ? `<p class="h-say">최근 ${WEEK_DAYS}일 평균이면 ${when}일 뒤 역전</p>` : '';
  const max = Math.max(1, ...games.flatMap((g) => [g.a, g.b]));
  const pct = (v) => Math.max(0, (v / max) * 100).toFixed(1);
  const rows = games.map((g) => `<div class="a-bt"><b class="${g.a > g.b ? 'win' : ''}">${gainText(g.a)}</b><div class="bar l"><i class="${g.a > g.b ? 'win' : ''}" style="width:${pct(g.a)}%"></i></div><time>${md(g.d)}</time><div class="bar"><i class="${g.b > g.a ? 'win' : ''}" style="width:${pct(g.b)}%"></i></div><b class="${g.b > g.a ? 'win' : ''}">${gainText(g.b)}</b></div>`);
  return stage + inside(`<div class="a-top">${lead}${chase}</div><div class="h-sec">${head('하루에 얻은 경험치', rows.length ? '' : '기록 이틀째부터 나옴', deepHash('maple', a.id, { f: b.id }))}${some(rows, FIRST.duel, ui, 'duel')}</div>${duos.length > 1 ? `<div class="h-sec">${pairList(duos, cur, ui, '다른 둘', (v) => (v == null ? '-' : eok(Math.abs(v))))}</div>` : ''}`);
}

/** 전체 기록 한 쪽. d = 메이플 파생 묶음 (null = 계산 중, { error } = 실패) */
export function allPage(game, view, room, d, ui, now = Date.now()) {
  const page = pageOf(game, view), top = nav(game, page);
  if (game === 'tft') {
    const whose = byPerson({ ...room, tft: { together: [], champs: {}, people: {}, recent: {}, ...room.tft } }, tftOrder(visible()), ui);
    const { room: full, list } = whose, by = personSwitch(room, ui);
    if (!list.length) return top + emptyHome('tft');
    if (page === 'games' || page === 'versus') {
      const cut = scoped(full, list, '', ui.kind);
      const chips = kindSwitch(cut.kind, cut.shared);
      return top + modes(filters(ui, chips + by)) + { games: tftGames, versus: tftVersus }[page]({ ...full, tft: cut.x }, list, ui, now, full.tft, knownFrom(room));
    }
    // 최근과 순위표는 고른 모드의 판으로 셈
    const part = scoped(full, list, ui.mode, ui.kind);
    const chips = modeSwitch(ui.mode, list.length), kinds = kindSwitch(part.kind, part.shared);
    return top + modes(chips + filters(ui, kinds + by)) + { recent: tftRecent, board: tftBoard }[page]({ ...full, tft: part.x }, part.list, { ...ui, kind: part.kind }, now);
  }
  // 공략이라 친구가 없는 방과 계산 중에도 보임
  if (inGuide(page)) return top + challengersPage(visible(), now, page, ui);
  const { people: every, on, chips } = byRealm(visible().filter((m) => m.series.length), ui);
  const people = every.length ? byPerson(room, mapleOrder(every, d && !d.error ? d : null), ui).list : every;
  if (!people.length) return top + emptyHome('maple');
  const name = PAGES.maple.find(([k]) => k === page)[1];
  if (!d) return top + inside(`<div class="a-sec" aria-busy="true">${head(name, '계산 중')}${people.slice(0, ROOMY).map(() => '<div class="h-sk"></div>').join('')}</div>`);
  if (d.error) return top + inside(`<div class="a-sec">${head(name)}<p class="h-say">계산 결과 받기 실패</p><button type="button" class="h-btn" data-key="retry">다시 받기</button></div>`);
  return top + modes(filters(ui, chips + personSwitch(room, ui))) + { recent: mapleRecent, board: mapleBoard, versus: mapleVersus, gear: gearPage }[page](mapleOrder(people, d), d, { ...ui, realm: on, by: room.people?.length ? ui.by : '' });
}
