// 첫 화면 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-home.test.ts). 붙이기와 누르기는 home.js, 모양은 css/home.css
// - 롤토체스: 고른 친구가 자주 쓴 챔피언의 큰 그림 옆에 순위 (최근 10판 띠와 칭호), 아래에 같이한 판과 누가 위였나. 재료 = 방 응답의 tft (src/games/tft/together.ts), 지금 시즌만
// - 메이플: 마을에 순위대로 선 캐릭터, 아래에 시즌 달리기, 소식, 곧 추월. 재료 = 파생 묶음 (derived.js)
// - 자세한 값은 「기록 자세히」 펼침, 더 보려면 「전체 기록」 (주소 /all, all-view.js)
import { esc, prog, visible, lastPoint, isStale, state, allHash } from './core.js';
import { tftTier, tierName } from './tier.js';
import { recentOf, kstToday, RECENT_GAMES, WEEK_DAYS } from './tftrecent.js';
import { faceAvatar } from './face.js';
import { ago, big, eok, md, tidy } from './format.js';
import { addBlocked } from './games.js';

// Lucide chevron-down, arrow-right, user-plus (ISC)
export const DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
export const RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';
/** 처음 보이는 같이한 판 수 (맨 위 큰 판 하나 뒤), 소식 수, 마을에 서는 캐릭터 수 */
const GAMES_SHOWN = 3, NEWS_SHOWN = 3, NEWS_MAX = 12, CAST_MAX = 6;
/** 이보다 많으면 순위 줄을 낮게 */
export const ROOMY = 5;
/** 이보다 길면 이름을 작게 */
const LONG_NAME = 9;

const round = (cls, html) => `<div class="${cls}">${html}</div>`;
export const head = (title, note = '') => `<div class="h-hd"><h2>${title}</h2>${note ? `<span>${note}</span>` : ''}</div>`;
// 얼굴 옆에는 늘 이름 글자가 있어 (폰의 좁은 줄은 화면 읽기용으로만) 그림은 읽지 않음
export const face = (m) => faceAvatar(m, null);
export const longName = (n) => ([...n].length > LONG_NAME ? ' long' : '');
export const placeColor = (p) => `--pc:${p < 4 ? `var(--pl${p})` : 'var(--pl4)'}`;
export const fails = (m) => (isStale(m) ? '<em class="h-stale">갱신 실패</em>' : '');

/** 작은 순위표. rows = [이름, 값, 글자]. 값이 null 이면 맨 아래 「-」 */
export function board(title, rows) {
  const sorted = [...rows].sort((a, b) => (b[1] ?? -Infinity) - (a[1] ?? -Infinity));
  return `<div><h3>${title}</h3>${sorted.map(([n, v, s]) => `<p${v && v === sorted[0][1] ? ' class="top"' : ''}><span>${esc(n)}</span><span>${v == null ? '-' : esc(s)}</span></p>`).join('')}</div>`;
}

const allLink = () => `<a class="h-all" href="${esc(allHash())}" data-key="nav:all">전체 기록${RIGHT}</a>`;
const foot = (ui, body) => `<div class="h-more"><button type="button" class="h-fold" data-key="more" aria-expanded="${ui.more}">기록 자세히${DOWN}</button>`
  + `${allLink()}</div>${ui.more ? body() : ''}`;

/** 친구가 없는 방 */
export function emptyHome(game) {
  const rows = [1, 2, 3].map((i) => `<div class="h-fr ghost"><i>${i}</i><span class="h-ph"></span><span class="h-bars"><u></u><u></u></span></div>`).join('');
  return `<div class="h-hero none"><div class="h-in"><div class="h-rank" aria-hidden="true">${rows}</div>`
    + `<p class="h-say">${state.room.canEdit ? addBlocked(state.room, game) || `${game === 'tft' ? 'Riot ID' : '닉네임'}를 넣으면 순위 시작`.replace('닉네임를', '닉네임을') : '아직 친구 없음'}</p></div></div>`;
}

// ---- 롤토체스 ----

export const tierOf = (m) => { const p = lastPoint(m); return tftTier(p?.tierLabel, p?.lv); };
/** 점수 순, 배치 전은 뒤로 */
export const tftOrder = (members) => [...members].sort((a, b) => Number(tierOf(a).unranked) - Number(tierOf(b).unranked) || (lastPoint(b)?.lv ?? 0) - (lastPoint(a)?.lv ?? 0));

/** 같은 판에서 만난 두 사람마다 { n 만난 판, a, b, w a 가 위, l b 가 위 }. w >= l, 많이 만난 순 */
export function duels(games, members) {
  const out = [];
  members.forEach((a, k) => members.slice(k + 1).forEach((b) => {
    let w = 0, l = 0;
    for (const g of games) {
      const x = g.r.find((r) => r.id === a.id), y = g.r.find((r) => r.id === b.id);
      if (x && y) x.p < y.p ? w++ : l++;
    }
    if (w + l) out.push(w >= l ? { n: w + l, a, b, w, l } : { n: w + l, a: b, b: a, w: l, l: w });
  }));
  return out.sort((x, y) => y.n - x.n);
}

/** 고른 친구와 나머지의 맞대결 [멤버, 이긴 수, 진 수], 많이 만난 순 (전체 기록의 맞대결 쪽) */
export function versus(games, me, members) {
  return members.filter((m) => m.id !== me).map((m) => {
    let won = 0, lost = 0;
    for (const g of games) {
      const a = g.r.find((x) => x.id === me), b = g.r.find((x) => x.id === m.id);
      if (a && b) a.p < b.p ? won++ : lost++;
    }
    return [m, won, lost];
  }).sort((x, y) => y[1] + y[2] - x[1] - x[2]);
}

export function unit([id, star], champs) {
  const c = champs[id];
  const stars = star > 3 ? `${star}★` : star > 1 ? '★'.repeat(star) : '';
  const name = c?.name ?? '';
  return `<span class="h-un${star > 2 ? ' s3' : ''}" title="${esc(`${name} ${star}성`.trim())}">${c?.icon ? `<img src="${esc(c.icon)}" alt="${esc(`${name} ${star}성`)}" loading="lazy">` : `<b>${esc(name.slice(0, 2))}</b>`}${stars ? `<i aria-hidden="true">${stars}</i>` : ''}</span>`;
}
export const lineup = (g, by, champs) => g.r.filter((r) => by.has(r.id)).map((r) => `<div class="h-big" style="${placeColor(r.p)}"><strong>${r.p}<small>등</small></strong><div><b>${esc(by.get(r.id).name)}</b>`
  + `${r.u.length ? `<div class="h-us">${r.u.map((u) => unit(u, champs)).join('')}</div>` : ''}</div></div>`).join('');

/** 등수 칸 색은 셋: 1등, 4등 안, 그 밖 */
const place = (p) => `<i class="t-p ${p === 1 ? 'first' : p <= 4 ? 'top' : 'low'}">${p}</i>`;
/** 순위 줄의 띠에 담는 판 수, 칭호를 주는 최소 판 수, 이보다 적게 만난 둘은 흐리게, 처음 보이는 둘 수 */
const STRIP = 10, TITLE_MIN = 10, DUEL_FEW = 5, DUELS_SHOWN = 4;

/** 칭호는 한 사람에 하나, 판이 모자란 사람은 빼고. id -> [이름, 근거] */
export function titles(list, sum, people) {
  const given = new Map();
  for (const [label, count, say] of [
    ['1등 사냥꾼', (s) => s.firsts, (n, v) => `${n}판 중 1등 ${v}번`],
    ['순방 장인', (s) => s.list.filter((p) => p <= 4).length, (n, v) => `${n}판 중 4등 안 ${v}번`],
    ['3성 장인', (s, m) => people[m.id]?.stars ?? 0, (n, v) => `${n}판에서 3성 ${v}개`],
  ]) {
    const free = list.filter((m) => !given.has(m.id) && (sum.get(m)?.list.length ?? 0) >= TITLE_MIN);
    const rate = (m) => count(sum.get(m), m) / sum.get(m).list.length;
    const best = free.sort((a, b) => rate(b) - rate(a))[0];
    if (best && rate(best) > 0) given.set(best.id, [label, say(sum.get(best).list.length, count(sum.get(best), best))]);
  }
  return given;
}

const seats = (g, by, champs) => g.r.filter((r) => by.has(r.id)).sort((a, b) => a.p - b.p).map((r) => `<div class="t-seat">${place(r.p)}${face(by.get(r.id))}<div><b>${esc(by.get(r.id).name)}</b>`
  + `${r.u.length ? `<div class="h-us">${[...r.u].sort((a, b) => b[1] - a[1]).map((u) => unit(u, champs)).join('')}</div>` : ''}</div></div>`).join('');

export function tftHome(room, ui, now = Date.now()) {
  const list = tftOrder(visible());
  if (!list.length) return emptyHome('tft');
  const x = room.tft ?? { together: [], champs: {}, people: {} };
  const by = new Map(list.map((m) => [m.id, m]));
  const today = kstToday(now);
  const sum = new Map(list.map((m) => [m, recentOf(m.recent, today, m.recentTodo)]));
  const given = titles(list, sum, x.people);

  const me = by.get(ui.me) ?? list[0];
  const art = x.people[me.id]?.art;
  const rank = list.map((m, i) => {
    const t = tierOf(m), on = m === me, em = x.people[m.id]?.emblem;
    const tier = t.unranked ? '배치 전' : `${tierName(t)}${t.lp != null ? `, ${t.lp}LP` : ''}`;
    const [label, why] = given.get(m.id) ?? [];
    const strip = (sum.get(m)?.list ?? []).slice(0, STRIP).reverse().map(place).join('');
    return `<button type="button" class="h-fr${on ? ' on' : ''}${longName(m.name)}" data-key="me:${esc(m.id)}" data-art="${esc(x.people[m.id]?.art ?? '')}" aria-pressed="${on}" style="--tc:${t.color}"><i>${t.unranked ? '-' : i + 1}</i>`
      + `${em ? `<img src="${esc(em)}" alt="">` : '<span class="h-ph"></span>'}<span><b>${esc(m.name)}</b><small>${esc(tier)}${fails(m)}</small>`
      + `${label ? `<em title="${esc(why)}">${label}</em>` : ''}${strip ? `<span class="t-strip">${strip}</span>` : ''}${!strip || m.recentTodo ? `<small>${gamesNote(room, m, sum.get(m))}</small>` : ''}</span></button>`;
  }).join('');
  const key = `<p class="t-key"><span>최근 ${STRIP}판, 오른쪽이 최신</span><span><i class="t-p first"></i>1등</span><span><i class="t-p top"></i>4등 안</span></p>`;
  const hero = `<div class="h-hero${art ? '' : ' noart'}" style="--tc:${tierOf(me).color}">${art ? `<img class="h-art" src="${esc(art)}" alt="">` : ''}<div class="h-in"><div class="h-rank${list.length > ROOMY ? ' many' : ''}">${rank}${key}</div></div></div>`;

  // 숨긴 친구를 빼고 둘 이상 남는 판만
  const games = x.together.filter((g) => g.r.filter((r) => by.has(r.id)).length > 1);
  const wait = room.filling ? '판 받는 중' : '';
  let last = '', versus = '';
  if (games.length) {
    const best = games[0].r.filter((r) => by.has(r.id)).sort((a, b) => a.p - b.p)[0];
    const rest = games.slice(1, ui.all ? undefined : 1 + GAMES_SHOWN);
    const rows = rest.map((g) => {
      const open = ui.op === g.at;
      return `<button type="button" class="h-ln" data-key="op:${g.at}" aria-expanded="${open}"><time>${ago(g.at, now)}</time>${g.r.filter((r) => by.has(r.id)).map((r) => `<span style="${placeColor(r.p)}"><b>${r.p}등</b>${face(by.get(r.id))}<em>${esc(by.get(r.id).name)}</em></span>`).join('')}${DOWN}</button>`
        + (open ? round('h-op', seats(g, by, x.champs)) : '');
    }).join('');
    last = `<section class="t-card t-last">${head('마지막으로 같이한 판', ago(games[0].at, now) + (wait ? `, ${wait}` : ''))}`
      + `${best ? `<p class="t-lead">${esc(by.get(best.id).name)} ${best.p}등</p>` : ''}${seats(games[0], by, x.champs)}${rows}`
      + `${games.length > 1 + GAMES_SHOWN ? `<button type="button" class="h-less" data-key="all">${ui.all ? '접기' : `같이한 ${games.length}판 다 보기`}</button>` : ''}</section>`;

    const all = duels(games, list);
    const side = (m, n, cls) => `<div class="t-side${cls}">${face(m)}<div><span>${esc(m.name)}</span><b>${n}번 위</b></div></div>`;
    const lines = all.slice(0, ui.duos ? undefined : DUELS_SHOWN).map((d) => `<div class="t-duel${d.n < DUEL_FEW ? ' few' : ''}">${side(d.a, d.w, '')}`
      + `<small>${d.n}판${d.n < DUEL_FEW ? '<br>아직 적음' : ''}</small>${side(d.b, d.l, ' r')}</div>`).join('');
    const alone = list.filter((m) => !all.some((d) => d.a === m || d.b === m));
    versus = `<section class="t-card t-vs">${head('같은 판에서 누가 위였나', `같이한 ${games.length}판`)}${lines}`
      + `${all.length > DUELS_SHOWN ? `<button type="button" class="h-less" data-key="duos">${ui.duos ? '접기' : `${all.length}쌍 다 보기`}</button>` : ''}`
      + `${alone.length ? `<p class="t-alone">${alone.map((m) => esc(m.name)).join(', ')}: 같이한 판 없음</p>` : ''}</section>`;
  } else if (list.length > 1) last = `<section class="t-card t-last">${head('같이한 판', wait || '이번 시즌에는 아직 없음')}</section>`;

  const details = () => `<div class="h-det"><p class="h-cap">최근 ${RECENT_GAMES}판 등수, 왼쪽이 최신</p>${list.map((m) => {
    const s = sum.get(m);
    const note = gamesNote(room, m, s);
    return `<div class="h-rc"><div class="w">${face(m)}<span>${esc(m.name)}${note ? `<small>${note}</small>` : ''}</span></div><div class="sq">${(s?.list ?? []).map((p) => `<i class="p${p}">${p}</i>`).join('')}</div><strong>${s ? s.avg.toFixed(1) : '-'}<small>평균</small></strong></div>`;
  }).join('')}<div class="h-tb">${board('최근 1등', list.map((m) => [m.name, sum.get(m)?.firsts, `${sum.get(m)?.firsts}번`]))}`
    + `${board('최근 꼴찌', list.map((m) => { const n = sum.get(m)?.list.filter((p) => p === 8).length; return [m.name, n, `${n}번`]; }))}`
    + `${board('최근 3성', list.map((m) => { const n = sum.get(m) ? x.people[m.id]?.stars ?? 0 : null; return [m.name, n, `${n}번`]; }))}`
    + `${board(`최근 ${WEEK_DAYS}일`, list.map((m) => { const s = sum.get(m); return [m.name, s?.week, `${s?.week}${s?.weekMore ? '+' : ''}판`]; }))}</div></div>`;
  return hero + round('h-in', (last ? `<div class="t-grid${versus ? '' : ' solo'}">${last}${versus}</div>` : '') + foot(ui, details));
}

/** 20판이 안 될 때 이름 아래 글. 아직 못 받은 판이 있으면 시즌 판 수로 단정하지 않음 */
export const gamesNote = (room, m, s) => (!s ? (m.recentTodo && room.filling ? '판 받는 중' : '이번 시즌 기록 없음') : s.list.length >= RECENT_GAMES ? '' : m.recentTodo && room.filling ? '판 받는 중' : `${m.recentTodo ? '받은 기록' : '이번 시즌'} ${s.list.length}판`);

// ---- 메이플 ----

/** 받침에 따라 조사. 한글이 아닌 이름은 받침 없음으로 */
export const josa = (name, withFinal, without) => { const c = name.charCodeAt(name.length - 1) - 0xac00; return name + (c >= 0 && c < 11172 && c % 28 ? withFinal : without); };
export const body = (m, cls = '') => (/^\/img\/char\//.test(m.image || '') ? `<span class="h-spr${cls}" data-name="${esc(m.name)}"><img src="${esc(m.image)}" alt=""></span>` : `<span class="h-spr none${cls}">${faceAvatar(m, null)}</span>`);

/** 가장 먼저 일어날 추월 하나 { days, lo, hi }. 예상이 없으면 null */
export function nextPass(d, by) {
  let best = null;
  for (const [pair, r] of Object.entries(d.rivals ?? {})) {
    const days = Number(/(\d+)일 뒤/.exec(r.forecast ?? '')?.[1]);
    const ids = pair.split('|');
    const hi = by.get(r.higher), lo = by.get(ids.find((id) => id !== r.higher));
    if (Number.isFinite(days) && hi && lo && (!best || days < best.days)) best = { days, hi, lo };
  }
  return best;
}

/** 소식 글 다듬기: 칭호 머리, 덧붙은 괄호를 뺌 */
export const newsText = (s) => tidy(s.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*\(하루[^)]*\)/, '').replace(/도착 \(방 \d+착\)/, '달성'));

const lastValue = (line) => line?.values.findLast((n) => n != null) ?? null;
function lane(m, line, d, max) {
  if (lastValue(line) == null) return `<div class="h-lane none"><div class="w"><b>${esc(m.name)}</b><small>Lv.${lastPoint(m)?.lv ?? '-'}${fails(m)}</small></div><small>이번 시즌 기록 없음</small></div>`;
  const v = line?.values ?? [];
  // 오늘 값이 비면 마지막 값까지만 (오늘 몫 없음), 어제 값이 비면 오늘 몫을 모르니 안 나눔
  const now = lastValue(line) ?? 0, before = v.at(-1) == null ? now : v.at(-2) ?? now;
  const at = (n) => (max > 0 ? Math.min(100, Math.max(0, (n / max) * 100)) : 0).toFixed(1);
  const first = v.findIndex((n) => n != null);
  const late = first > 0 ? `, ${md(d.race.dates[first])}부터` : '';
  const w = at(now), y = at(Math.min(before, now));
  return `<div class="h-lane"><div class="w"><b>${esc(m.name)}</b><small>Lv.${d.exp[m.id]?.lv ?? lastPoint(m)?.lv ?? '-'}${late}${fails(m)}</small></div>`
    + `<div class="way"><i style="width:${w}%"></i><i style="left:${y}%;width:${(w - y).toFixed(1)}%"></i><span style="left:${w}%">${body(m)}</span></div><strong>${d.firstDay ? '' : esc(line?.totalText ?? '-')}</strong></div>`;
}

/** 총 경험치 순. 계산 전이면 레벨 순 */
export const mapleOrder = (people, d) => [...people].sort((a, b) => (d && !d.error ? (d.exp[a.id]?.rank ?? 99) - (d.exp[b.id]?.rank ?? 99) : 0) || prog(lastPoint(b)) - prog(lastPoint(a)));

export function mapleHome(room, d, ui) {
  const people = visible().filter((m) => m.series.length);
  if (!people.length) return emptyHome('maple');
  const ok = d && !d.error;
  const order = mapleOrder(people, d);
  const by = new Map(order.map((m) => [m.id, m]));
  const gain = (m) => (ok && !d.firstDay ? Number(d.exp[m.id]?.todayGain ?? 0) : 0);
  const top = order.reduce((a, b) => (gain(b) > gain(a) ? b : a));
  // 많으면 앞 순위만 마을에. 오늘 1등은 늘 있음
  const cast = order.slice(0, CAST_MAX);
  if (gain(top) > 0 && !cast.includes(top)) cast[cast.length - 1] = top;
  const stage = `<div class="h-stage"><img class="map" src="img/scene/maple" alt=""><div class="h-cast n${cast.length}">${cast.map((m) => `<div class="h-ch${m === top ? ' best' : ''}">`
    + `${m === top && gain(m) > 0 ? `<div class="h-bub"><b>${esc(d.exp[m.id].todayGainText)}</b><small>오늘 경험치 1등</small></div>` : ''}${body(m, ' hi')}<span class="tag">${esc(m.name)}</span></div>`).join('')}</div></div>`;
  if (!d) return `${stage}<div class="h-in"><div class="h-sec" aria-busy="true">${head('시즌 달리기', '계산 중')}${order.map(() => '<div class="h-sk"></div>').join('')}</div></div>`;
  if (!ok) return `${stage}<div class="h-in"><div class="h-sec">${head('시즌 달리기')}<p class="h-say">계산 결과 받기 실패</p><button type="button" class="h-btn" data-key="retry">다시 받기</button></div><div class="h-more">${allLink()}</div></div>`;

  const lines = new Map(d.race.lines.map((l) => [l.memberId, l]));
  const runners = [...order].sort((a, b) => (lastValue(lines.get(b.id)) ?? -1) - (lastValue(lines.get(a.id)) ?? -1));
  const max = Math.max(0, ...d.race.lines.map((l) => lastValue(l) ?? 0));
  const run = `<div class="h-sec">${head('시즌 달리기', max > 0 ? '얻은 경험치, 밝은 부분이 오늘' : '기록 첫날, 내일부터 출발')}${runners.map((m) => lane(m, lines.get(m.id), d, max)).join('')}</div>`;

  const news = (d.news ?? []).flatMap((g) => g.items.map((it) => ({ ...it, day: g.d }))).filter((n) => by.has(n.memberId) && !/^title:(mvp|steady|specUp)/.test(n.kind)).slice(0, NEWS_MAX);
  const feed = news.length ? `<div>${head('소식')}${news.slice(0, ui.news ? undefined : NEWS_SHOWN).map((n) => `<div class="h-nw">${face(by.get(n.memberId))}<span>${esc(newsText(n.text))}</span><time>${md(n.day)}</time></div>`).join('')}`
    + `${news.length > NEWS_SHOWN ? `<button type="button" class="h-less" data-key="news">${ui.news ? '접기' : '더 보기'}</button>` : ''}</div>` : '';
  const pass = nextPass(d, by);
  const gap = pass ? (Number(d.exp[pass.hi.id].totalExp) - Number(d.exp[pass.lo.id].totalExp)) / 1e8 : 0;
  const chase = pass ? `<div>${head('곧 추월')}<div class="h-chase">${body(pass.lo)}<div><strong>${pass.days}일 뒤</strong>${esc(josa(pass.lo.name, '이', '가'))} ${esc(josa(pass.hi.name, '을', '를'))}<br>총 경험치 ${eok(gap)} 차이<br>최근 7일 평균으로 셈</div></div></div>` : '';
  const pair = feed || chase ? `<div class="h-sec${feed && chase ? ' h-duo' : ''}">${feed}${chase}</div>` : '';

  const [yesterday, today] = d.race.dates.slice(-2);
  const power = (m, k) => m.series.at(k)?.power ?? null;
  const details = () => `<div class="h-det"><div class="h-tb">${board('전투력', order.map((m) => [m.name, power(m, -1), big(power(m, -1))]))}`
    + `${board('오늘 전투력', order.map((m) => { const a = power(m, -1), b = power(m, -2), x = a && b && m.series.at(-1).d === today && m.series.at(-2).d === yesterday ? (a / b - 1) * 100 : null; return [m.name, x, `${x > 0 ? '+' : ''}${x?.toFixed(1)}%`]; }))}`
    + `${board('오늘 경험치', order.map((m) => { const e = d.exp[m.id]; return [m.name, d.firstDay || e?.todayGain == null ? null : Number(e.todayGain), e?.todayGainText ?? '']; }))}`
    + `${board('하루 1등', order.map((m) => { const n = d.medals?.counts?.find((c) => c.memberId === m.id)?.gold ?? 0; return [m.name, n, `${n}번`]; }))}</div></div>`;
  return stage + round('h-in', run + pair + foot(ui, details));
}
