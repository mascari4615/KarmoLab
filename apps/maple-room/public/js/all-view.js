// 전체 기록 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-all.test.ts). 붙이기와 누르기는 home.js, 모양은 css/all.css
// - 한 쪽에 한 가지씩 네 쪽: 주소 /all/<쪽>. 롤토체스 = 최근 20판, 순위표, 같이한 판, 맞대결. 메이플 = 날마다 (아래에 소식), 순위표, 비교 (승패 없이 경험치 차이)
// - 나머지 구역 (관리, 응원, 놀이 등) 은 맨 아래 「그 밖의 기록」 (/all/more, 옛 구역 화면)
// - 롤토체스 값은 모두 지금 시즌만 (src/games/tft/together.ts)
import { esc, visible, lastPoint, state, allHash, gameHash, viewHash } from './core.js';
import { tierName } from './tier.js';
import { recentOf, kstToday, RECENT_GAMES, WEEK_DAYS } from './tftrecent.js';
import { ago, big, eok, md } from './format.js';
import { filters, DOWN, RIGHT, ROOMY, emptyHome, face, fails, gamesNote, head, josa, longName, ME, newsText, placeColor, body, tierOf, tftOrder, mapleOrder, unit, lineup, versus, scoped, modeSwitch, kindTag, kindSwitch, averaged, dailyGains, gapMove, moved, passIn, byRealm, jobOf, byPerson, personSwitch } from './home-view.js';
export { dailyGains };

export const PAGES = {
  tft: [['recent', '최근'], ['board', '순위표'], ['games', '같이한 판'], ['versus', '맞대결']],
  maple: [['recent', '날마다'], ['board', '순위표'], ['versus', '비교']],
};
/** 모르는 이름이면 첫 쪽 */
export const pageOf = (game, view) => (PAGES[game].some(([k]) => k === view) ? view : PAGES[game][0][0]);
/** 처음 보이는 줄 수와 「더 보기」 한 번에 늘어나는 줄 수 */
/** 평균, 4등 안, 꼴찌 순위에 드는 최소 판 수 */
const ENOUGH = 10;
const FIRST = { recent: 5, days: 7, games: 8, news: 12, pairs: 6, duel: 6 }, STEP = 20;

/** 방의 모든 화면에 붙는 탭 한 줄. page = 'home' | 쪽 이름. 옛 구역 화면 ('more') 은 방 아래 「방 설정과 옛 기록」 으로만 감 */
export const nav = (game, page) => `<nav class="h-in a-nav" aria-label="화면">${[['home', '홈', gameHash(game)], ...PAGES[game].map(([k, name]) => [k, name, allHash(k)])]
  .map(([k, name, href]) => `<a href="${esc(href)}" data-key="nav:${k}"${k === page ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav>`;
const inside = (html) => `<div class="h-in">${html}</div>`;
const modes = (html) => (html ? inside(`<div class="h-modes">${html}</div>`) : '');
const say = (title, text) => inside(`<div class="a-none"><h2>${title}</h2><p class="h-say">${text}</p></div>`);

/** 좁은 칸에서는 이름 끝 태그 앞에서 먼저 줄바꿈 */
const named = (m) => esc(m.name).replace('#', '<wbr>#');
/** 긴 목록을 조금씩. list 는 글 조각들 */
function some(list, first, ui, key, end = '') {
  const more = ui.n?.[key] ?? 0, n = first + more * STEP;
  // 새로 보인 줄 앞자리. 「더 보기」 가 사라질 때 초점이 갈 곳 (home.js)
  const mark = more ? `<span class="a-sr" tabindex="-1" data-from="${key}">새로 보인 줄</span>` : '';
  return list.slice(0, more ? n - STEP : n).join('') + (more ? mark + list.slice(n - STEP, n).join('') : '') + end + (list.length > n ? `<button type="button" class="h-less" data-key="n:${key}">${list.length - n}개 더 보기</button>` : '');
}
/** 친구 고르기 줄. key = 누르면 바뀌는 값, all 이 있으면 맨 앞에 「모두」 */
const picks = (list, on, key, all = '') => `<div class="a-pks" role="group" aria-label="친구 고르기">${all ? `<button type="button" class="a-pk all" data-key="${key}:" aria-pressed="${!on}"><span>${all}</span></button>` : ''}`
  + `${list.map((m) => `<button type="button" class="a-pk" data-key="${key}:${esc(m.id)}" aria-pressed="${m.id === on}" title="${esc(m.name)}">${face(m)}<span>${esc(m.name)}</span></button>`).join('')}</div>`;
/** 챔피언 그림 줄. 챔피언을 저장하기 전에 받은 옛 판은 글로, 오래돼 안 실은 판 (cut) 은 빈 칸 */
const usedUnits = (u, champs, cut) => `<div class="h-us">${u.map((c) => unit(c, champs)).join('') || (cut ? '' : '<small>챔피언 기록 없음</small>')}</div>`;
const sums = (rows) => `<dl class="a-sum">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

/**
 * 순위표. cols = [{ k, name, val(m), txt(m), low, out(m) }] (low = 작을수록 위, out = 값은 보이되 순위에서 뺌), who(m) = 친구 칸 글
 * 머리를 누르면 그 값 순서. 폰에서는 머리가 고르는 줄이 되고 고른 값만 보임 (css/all.css)
 */
export function table(cols, list, sort, who) {
  const c = cols.find((x) => x.k === sort) ?? cols[0];
  const num = (m, x = c) => { const v = x.val(m); return v == null || !Number.isFinite(v) || x.out?.(m) ? null : x.low ? -v : v; };
  const rows = [...list].sort((a, b) => (num(b) ?? -Infinity) - (num(a) ?? -Infinity) || 0);
  const best = new Map(cols.map((x) => [x, Math.max(...list.map((m) => num(m, x) ?? -Infinity))]));
  const place = (m) => (num(m) == null ? '-' : 1 + rows.filter((r) => (num(r) ?? -Infinity) > num(m)).length);
  return `<div class="a-scroll"><table class="a-tb" role="table" aria-colcount="${cols.length + 2}"><thead role="rowgroup"><tr role="row"><th role="columnheader" aria-colindex="1" class="r"><span class="a-sr">순위</span></th><th role="columnheader" aria-colindex="2" class="w"><span class="a-sr">친구</span></th>`
    + `${cols.map((x, i) => `<th role="columnheader" aria-colindex="${i + 3}" aria-sort="${x === c ? (x.low ? 'ascending' : 'descending') : 'none'}"><button type="button" data-key="sort:${x.k}">${x.name}</button></th>`).join('')}</tr></thead><tbody role="rowgroup">`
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

function tftRecent(room, list, ui, now) {
  const x = room.tft, me = list.find((m) => m.id === ui.me) ?? list[0], by = new Map(list.map((m) => [m.id, m]));
  const p = x.people[me.id], t = tierOf(me), s = recentOf(me.recent, kstToday(now), me.recentTodo);
  const games = x.recent?.[me.id] ?? [];
  const tier = t.unranked ? '배치 전' : `${tierName(t)}${t.lp != null ? `, ${t.lp}LP` : ''}`;
  const hero = `${inside(`<div class="a-pick">${picks(list, me.id, 'me')}</div>`)}<div class="a-hero${p?.art ? '' : ' noart'}" style="--tc:${t.color}">${p?.art ? `<img class="h-art" src="${esc(p.art)}" alt="">` : ''}${inside(`<div class="a-who${longName(me.name)}">${p?.emblem ? `<img src="${esc(p.emblem)}" alt="">` : ''}<div><h1>${named(me)}</h1><p>${esc(tier)}${fails(me)}</p></div></div>`
    + `${s ? sums([['평균 등수', s.avg.toFixed(1)], ['4등 안', `${Math.round(s.top4Rate * 100)}%`], ['1등', `${s.firsts}번`], ['3성', p?.stars === null ? '-' : `${p?.stars ?? 0}번`]]) : ''}`)}</div>`;
  if (!s && !games.length) return hero + say('최근 판', room.filling && me.recentTodo ? '판 받는 중' : '이번 시즌 기록 없음');
  const wait = s && me.recentTodo && s.list.length < RECENT_GAMES ? (room.filling ? ', 판 받는 중' : ', 아직 못 받은 판 있음') : '';
  const strip = !s ? '' : `<div class="h-sec">${head('등수 흐름', `${s.list.length}판, 왼쪽이 최신${wait}`)}<p class="a-sr">${s.list.map((n) => `${n}등`).join(', ')}</p><div class="a-strip" aria-hidden="true">${s.list.map((n) => `<i style="${placeColor(n)};--p:${n}"><b>${n}</b></i>`).join('')}</div></div>`;
  const met = new Map(x.together.map((g) => [`${g.at}`, g]));
  const rows = games.map((g) => {
    const others = (met.get(`${g.at}`)?.r ?? []).filter((r) => r.id !== me.id && by.has(r.id));
    const mate = others.length && met.get(`${g.at}`).r.some((r) => r.id === me.id) ? others : [];
    return `<div class="a-gm" style="${placeColor(g.p)}"><strong>${g.p}<small>등</small></strong><time>${ago(g.at, now)}${kindTag(g)}</time>`
      + usedUnits(g.u, x.champs)
      + `<div class="a-with">${mate.map((r) => `<span title="${esc(by.get(r.id).name)} ${r.p}등">${face(by.get(r.id))}<b style="${placeColor(r.p)}">${r.p}등</b><em class="a-sr">${esc(by.get(r.id).name)}</em></span>`).join('')}</div></div>`;
  });
  return hero + inside(`${strip}<div class="h-sec">${head('판마다 쓴 챔피언', rows.length && x.together.length ? '오른쪽은 같이한 친구' : '')}${some(rows, FIRST.recent, ui, 'recent')}</div>`);
}

function tftBoard(room, list, ui, now) {
  const x = room.tft, today = kstToday(now), sum = new Map(list.map((m) => [m, recentOf(m.recent, today, m.recentTodo)]));
  const s = (f) => (m) => (sum.get(m) ? f(sum.get(m), m) : null);
  // 몇 판 안 한 친구가 평균 1위가 되지 않게. 모두 적으면 (시즌 초) 그대로 줄 세움
  const few = (m) => (sum.get(m)?.list.length ?? 0) < ENOUGH, some10 = list.some((m) => !few(m)), out = some10 ? few : undefined;
  const cols = [
    { k: 'tier', name: '티어', val: (m) => (tierOf(m).unranked ? null : lastPoint(m).lv), txt: (m) => { const t = tierOf(m); return `${esc(tierName(t))}${t.lp != null ? `<small>${t.lp}LP</small>` : ''}`; } },
    { k: 'avg', name: '평균', low: true, out, val: s((r) => r.avg), txt: s((r) => r.avg.toFixed(1)) },
    { k: 'top4', name: '4등 안', out, val: s((r) => r.top4Rate), txt: s((r) => `${Math.round(r.top4Rate * 100)}%`) },
    { k: 'first', name: '1등', val: s((r) => r.firsts), txt: s((r) => `${r.firsts}번`) },
    { k: 'last', name: '꼴찌', low: true, out, val: s((r) => r.list.filter((n) => n === 8).length), txt: s((r) => `${r.list.filter((n) => n === 8).length}번`) },
    { k: 'star', name: '3성', val: s((r, m) => x.people[m.id]?.stars ?? 0), txt: (m) => (x.people[m.id]?.stars === null ? '-' : `${x.people[m.id]?.stars ?? 0}번`) },
    { k: 'week', name: `${WEEK_DAYS}일 판`, val: s((r) => r.week), txt: s((r) => `${r.week}${r.weekMore ? '+' : ''}판`) },
  ];
  const who = (m) => { const r = sum.get(m); return `${face(m)}<span><b>${esc(m.name)}${m.mine ? ME : ''}</b><small>${m.note ? `${esc(m.note)}, ` : ''}${gamesNote(room, m, r)}${fails(m)}</small></span>`; };
  return inside(`<div class="a-sec">${head('순위표', `최근 ${RECENT_GAMES}판 기준${some10 && list.some((m) => sum.get(m) && few(m)) ? `, 평균 순위는 ${ENOUGH}판부터` : ''}`)}${table(cols, list, ui.sort, who)}</div>`);
}

function tftGames(room, list, ui, now) {
  const x = room.tft, by = new Map(list.map((m) => [m.id, m]));
  const seen = x.together.map((g) => ({ at: g.at, k: g.k, r: g.r.filter((r) => by.has(r.id)) })).filter((g) => g.r.length > 1);
  if (!seen.length) return say('같이한 판', list.length < 2 ? '친구 둘부터 나옴' : room.filling ? '판 받는 중' : '이번 시즌에는 아직 없음');
  const on = by.has(ui.pick) ? ui.pick : '';
  const games = seen.filter((g) => !on || g.r.some((r) => r.id === on));
  // 처음에는 맨 위 판을 펼침. 0 = 모두 접음
  const open = ui.gm ?? games[0]?.at;
  let day = '';
  const rows = games.map((g) => {
    const d = kstToday(g.at), title = d === day ? '' : `<h3 class="a-day">${md(d)}</h3>`;
    day = d;
    const has = g.r.some((r) => r.u.length), is = has && open === g.at;
    const people = g.r.map((r) => `<span style="${placeColor(r.p)}"><b>${r.p}등</b>${face(by.get(r.id))}<em>${esc(by.get(r.id).name)}</em></span>`).join('');
    const time = `<time>${new Date(g.at + 9 * 3600e3).toISOString().slice(11, 16)}${kindTag(g)}</time>`;
    return title + (has ? `<button type="button" class="h-ln" data-key="gm:${g.at}" aria-expanded="${is}">${time}${people}${DOWN}</button>` : `<div class="h-ln">${time}${people}</div>`) + (is ? `<div class="h-op">${lineup(g, by, x.champs)}</div>` : '');
  });
  const tops = list.map((m) => { const r = averaged(seen, seen.every((g) => (g.k ?? 'rank') === ui.kind) ? ui.kind : '').flatMap((g) => g.r.filter((q) => q.id === m.id)); return [m, r.length, r.length ? r.reduce((a, q) => a + q.p, 0) / r.length : null]; }).filter(([, n]) => n).sort((a, b) => a[2] - b[2]);
  return inside(`<div class="a-sec h-duo"><div>${head('같이한 판', `최근 ${seen.length}판`)}${picks(list.filter((m) => tops.some(([t]) => t === m)), on, 'pick', '모두')}${rows.length ? some(rows, FIRST.games, ui, 'games') : '<p class="h-say">아직 없음</p>'}</div>`
    + `<div class="h-st">${head('같이할 때 평균')}${tops.map(([m, n, v]) => `<div class="h-vs">${face(m)}<span>${esc(m.name)}<small>${n}판</small></span><b>${v.toFixed(1)}</b></div>`).join('')}</div></div>`);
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
  return hero + inside(`<div class="h-sec">${head('만난 판', games.length ? `최근 ${games.length}판, 등수가 높으면 승` : '이번 시즌에는 아직 없음')}${some(rows, FIRST.duel, ui, 'duel')}</div>${all.length > 1 ? `<div class="h-sec">${pairList(all, cur, ui)}</div>` : ''}`);
}

// ---- 메이플 ----

const gainText = (v) => `${v > 0 ? '+' : ''}${eok(v)}`;
const scene = (html, cls = '') => `<div class="h-stage a-stage${cls}"><img class="map" src="img/scene/maple" alt="">${html}</div>`;
const paces = (d) => new Map((d.hexagon?.members ?? []).map((h) => [h.memberId, h.raw?.pace]));
const lvOf = (m, d) => d.exp[m.id]?.lv ?? lastPoint(m)?.lv ?? '-';

function mapleRecent(list, d, ui) {
  const me = list.find((m) => m.id === ui.me) ?? list[0], all = dailyGains(d.race), mine = all.get(me.id) ?? [];
  const few = list.length <= 4;
  const cast = few ? list : [me];
  const stage = scene(`<div class="h-cast n${cast.length}">${cast.map((m) => `<button type="button" class="h-ch a-ch" data-key="me:${esc(m.id)}" aria-pressed="${m === me}">${body(m, ' hi')}<span class="tag">${esc(m.name)}</span></button>`).join('')}</div>`);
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
  return stage + inside(`<div class="a-top">${top}</div><div class="h-sec">${head('하루에 얻은 경험치', rows.length ? `등수는 그날 친구들 가운데${line?.filled ? ', 기록이 빠진 날은 뺌' : ''}` : '')}${rows.length ? some(rows, FIRST.days, ui, 'days') : `<p class="h-say">${d.firstDay || lastPoint(me) ? '기록 이틀째부터 나옴' : '이번 시즌 기록 없음'}</p>`}</div>${mapleNews(list, d, ui)}`);
}

function mapleBoard(list, d, ui) {
  const e = (f) => (m) => { const v = d.exp[m.id]; return v ? f(v) : null; };
  const pace = paces(d);
  const gold = new Map((d.medals?.counts ?? []).map((c) => [c.memberId, c.gold]));
  const power = (m) => lastPoint(m)?.power ?? null;
  const cols = [
    { k: 'exp', name: '레벨', val: e((v) => Number(v.totalExp)), txt: e((v) => `${v.lv}<small>${Number(v.rate ?? 0).toFixed(1)}%</small>`) },
    { k: 'today', name: '오늘', val: e((v) => (d.firstDay || v.todayGain == null ? null : Number(v.todayGain))), txt: e((v) => esc(v.todayGainText ?? '-')) },
    { k: 'pace', name: `${WEEK_DAYS}일 평균`, val: (m) => pace.get(m.id) ?? null, txt: (m) => eok(pace.get(m.id) / 1e8) },
    { k: 'power', name: '전투력', val: power, txt: (m) => big(power(m)) },
    ...(ui.realm || ui.by ? [] : [{ k: 'gold', name: '하루 1등', val: (m) => gold.get(m.id) ?? 0, txt: (m) => `${gold.get(m.id) ?? 0}번` }]),
  ];
  const who = (m) => `${face(m)}<span><a href="${esc(`${viewHash()}/m/${m.id}/history`)}">${esc(m.name)}${m.mine ? ME : ''}</a><small>${m.note ? esc(m.note) : jobOf(m)}${fails(m)}</small></span>`;
  return inside(`<div class="a-sec">${head('순위표', '이름을 누르면 캐릭터 상세')}${table(cols, list, ui.sort, who)}</div>`);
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
  const stage = scene(`<div class="h-cast a-two"><div class="h-ch flip">${body(a, ' hi')}<span class="tag">${esc(a.name)}</span></div><div class="h-ch">${gap == null ? '' : `<div class="h-bub a-score m-gap"><b>${eok(Math.abs(gap))}</b><small>총 경험치 차이</small></div>`}</div><div class="h-ch">${body(b, ' hi')}<span class="tag">${esc(b.name)}</span></div></div>`);
  const [hi, lo] = gap < 0 ? [b, a] : [a, b], g = gapMove(d.race, hi, lo), when = passIn(d, a, b);
  const lead = gap ? `<p class="a-gap">${esc(josa(hi.name, '이', '가'))} 앞섬${g ? `, 최근 ${g.days}일 동안 ${g.move ? `<b>${eok(Math.abs(g.move))}</b> ` : ''}${moved(g.move)}` : ''}</p>` : '';
  const chase = when ? `<p class="h-say">최근 ${WEEK_DAYS}일 평균이면 ${when}일 뒤 역전</p>` : '';
  const max = Math.max(1, ...games.flatMap((g) => [g.a, g.b]));
  const pct = (v) => Math.max(0, (v / max) * 100).toFixed(1);
  const rows = games.map((g) => `<div class="a-bt"><b class="${g.a > g.b ? 'win' : ''}">${gainText(g.a)}</b><div class="bar l"><i class="${g.a > g.b ? 'win' : ''}" style="width:${pct(g.a)}%"></i></div><time>${md(g.d)}</time><div class="bar"><i class="${g.b > g.a ? 'win' : ''}" style="width:${pct(g.b)}%"></i></div><b class="${g.b > g.a ? 'win' : ''}">${gainText(g.b)}</b></div>`);
  return stage + inside(`<div class="a-top">${lead}${chase}</div><div class="h-sec">${head('하루에 얻은 경험치', rows.length ? '' : '기록 이틀째부터 나옴')}${some(rows, FIRST.duel, ui, 'duel')}</div>${duos.length > 1 ? `<div class="h-sec">${pairList(duos, cur, ui, '다른 둘', (v) => (v == null ? '-' : eok(Math.abs(v))))}</div>` : ''}`);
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
      return top + modes(filters(ui, chips + by)) + { games: tftGames, versus: tftVersus }[page]({ ...full, tft: cut.x }, list, ui, now);
    }
    // 최근과 순위표는 고른 모드의 판으로 셈
    const part = scoped(full, list, ui.mode, ui.kind);
    const chips = modeSwitch(ui.mode, list.length), kinds = kindSwitch(part.kind, part.shared);
    return top + modes(chips + filters(ui, kinds + by)) + { recent: tftRecent, board: tftBoard }[page]({ ...full, tft: part.x }, part.list, ui, now);
  }
  const { people: every, on, chips } = byRealm(visible().filter((m) => m.series.length), ui);
  const people = every.length ? byPerson(room, mapleOrder(every, d && !d.error ? d : null), ui).list : every;
  if (!people.length) return top + emptyHome('maple');
  const name = PAGES.maple.find(([k]) => k === page)[1];
  if (!d) return top + inside(`<div class="a-sec" aria-busy="true">${head(name, '계산 중')}${people.slice(0, ROOMY).map(() => '<div class="h-sk"></div>').join('')}</div>`);
  if (d.error) return top + inside(`<div class="a-sec">${head(name)}<p class="h-say">계산 결과 받기 실패</p><button type="button" class="h-btn" data-key="retry">다시 받기</button></div>`);
  return top + modes(filters(ui, chips + personSwitch(room, ui))) + { recent: mapleRecent, board: mapleBoard, versus: mapleVersus }[page](mapleOrder(people, d), d, { ...ui, realm: on, by: room.people?.length ? ui.by : '' });
}
