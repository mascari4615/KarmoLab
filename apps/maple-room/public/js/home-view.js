// 첫 화면 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-home.test.ts). 붙이기와 누르기는 home.js, 모양은 css/home.css
// - 롤토체스: 고른 친구가 자주 쓴 챔피언의 큰 그림 옆에 순위 (최근 10판 띠와 칭호), 아래에 같이한 판과 누가 위였나. 재료 = 방 응답의 tft (src/games/tft/together.ts), 지금 시즌만
// - 메이플: 마을에 선 고른 친구 옆에 순위 (최근 5일 하루 등수 띠), 아래에 오늘 얻은 경험치, 바로 위와의 격차 변화, 목표 레벨 먼저 찍기, 시즌 달리기. 재료 = 파생 묶음 (derived.js)
// - 자세한 값은 「기록 자세히」 펼침, 더 보려면 「전체 기록」 (주소 /all, all-view.js)
import { esc, prog, visible, lastPoint, isStale, state, allHash, colorOf, deepHash } from './core.js';
import { tftTier, tierName } from './tier.js';
import { recentOf, kstToday, RECENT_GAMES, WEEK_DAYS } from './tftrecent.js';
import { faceAvatar, poseOf } from './face.js';
import { shiftDate } from './dates.js';
import { ago, eok, md, tidy } from './format.js';
import { addBlocked, ownerAdds, t } from './games.js';
import { deepButton, deepLink } from './deep-view.js';
import { funCards } from './fun-cards.js';
import { tftFun } from './fun-games.js';
import { mapleStyle, styleCards } from './style-view.js';
import { dayCard, gameLines, lineCount } from './know-view.js';
import { townOf } from './towns.js';
import { BOLT, CROWN, EYE, FLAG, FLAME, GAP, MEDAL, TREND } from './icons.js';

// Lucide chevron-down, arrow-right, user-plus (ISC)
export const DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
export const RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';
/** 처음 보이는 같이한 판 수 (맨 위 큰 판 하나 뒤), 메이플 순위 줄의 하루 등수 칸 수 */
const GAMES_SHOWN = 3, DAYS_SHOWN = 5;
/** 이보다 많으면 순위 줄을 낮게 */
export const ROOMY = 5;
/** 이보다 길면 이름을 작게 */
const LONG_NAME = 9;

const round = (cls, html) => `<div class="${cls}">${html}</div>`;
/** to = 누르면 가는 상세 (deepHash). 카드 전체가 눌림 */
export const head = (title, note = '', to = '') => `<div class="h-hd"><h2>${to ? `<a class="dp-card" href="${esc(to)}" data-key="deep:open">${title}${RIGHT}</a>` : title}</h2>${note ? `<span>${note}</span>` : ''}</div>`;
// 얼굴 옆에는 늘 이름 글자가 있어 (폰의 좁은 줄은 화면 읽기용으로만) 그림은 읽지 않음
export const face = (m) => faceAvatar(m);
/** 로그인한 내가 고른 나 (서버 src/me.ts). 내 화면에만 */
export const ME = '<i class="me-tag">나</i>';
export const longName = (n) => ([...n].length > LONG_NAME ? ' long' : '');
/** 접었을 때 보일 줄 수. 한 줄만 남으면 단추 대신 그 줄을 보임 */
export const folded = (list, n) => (list.length === n + 1 ? n + 1 : n);
export const placeColor = (p) => `--pc:${p < 4 ? `var(--pl${p})` : 'var(--pl4)'}`;
/** 갱신을 못 받는 친구. 이름이 다른 사람 것이 되어 멈췄으면 그 까닭 (할 일은 방 편집 창에) */
export const fails = (m) => (m.warning ? `<em class="h-stale" title="${esc(t('warnIdentity'))}">${esc(t('warnIdentity').split(' (')[0])}</em>` : isStale(m) ? `<em class="h-stale"${m.lastFetchedAt ? ` title="${ago(m.lastFetchedAt)} 받음"` : ''}>갱신 실패</em>` : '');
/** 끝날을 정한 시즌이면 남은 날이나 끝난 날 (서버 /derived season). 끝난 뒤 순위는 그날에 멈춤 */
export const seasonNote = (d) => (!d?.seasonEnd || !d.season ? '' : d.season.over ? `시즌 끝, ${md(d.seasonEnd)}까지의 순위` : d.season.left == null ? '' : d.season.left < 2 ? '시즌 마지막 날' : `시즌 ${d.season.left}일 남음`);

/** 혼자인 방은 겨룰 것이 없음: 편집하는 사람에게 친구 추가 단추 */
export const addAlone = (room, game) => (visible().length === 1 && room.canEdit && !ownerAdds(room, game) ? '<button type="button" class="h-btn" data-key="add">친구 추가</button>' : '');

/** 친구가 없는 방 */
export function emptyHome(game) {
  const rows = [1, 2, 3].map((i) => `<div class="h-fr ghost"><i>${i}</i><span class="h-ph"></span><span class="h-bars"><u></u><u></u></span></div>`).join('');
  return `<div class="h-hero none"><div class="h-in"><div class="h-rank" aria-hidden="true">${rows}</div>`
    + `<p class="h-say">${state.room.canEdit ? addBlocked(state.room, game) || `${game === 'steam' ? '스팀 프로필 주소를' : game === 'maple' ? '닉네임을' : game === 'loa' ? '캐릭터 이름을' : 'Riot ID를'} 넣으면 순위 시작` : '아직 친구 없음'}</p></div></div>`;
}

// ---- 롤토체스 ----

export const tierOf = (m) => { const p = lastPoint(m); return tftTier(p?.tierLabel, p?.lv); };
/** 오늘 바뀐 점수 (티어를 넘어도 이어지는 점수로 셈). 오늘과 어제 기록이 둘 다 있고 둘 다 배치 뒤일 때만, 없으면 0.
 *  어제 점은 낮에 받은 값일 수 있어, 그 뒤 늘어난 랭크 판 수가 오늘 끝난 판 수와 다르면 (어젯밤 판이 섞이면) 0. m.recent = 서버가 준 랭크 판 그대로 */
export function lpToday(m, today) {
  const at = (d) => m.series.find((p) => p.d === d), now = at(today), before = at(shiftDate(today, -1));
  if (![now, before].every((p) => p?.lv != null && !tftTier(p.tierLabel, p.lv).unranked)) return 0;
  const total = (p) => p.wins + p.losses, played = (m.recent ?? []).filter((g) => kstToday(g.at) === today).length;
  return played && total(now) - total(before) === played ? now.lv - before.lv : 0;
}
const lpMove = (n) => (n ? ` <span class="t-lp ${n > 0 ? 'up' : 'down'}" role="img" aria-label="오늘 ${n > 0 ? '+' : '-'}${Math.abs(n)}LP" title="오늘 ${n > 0 ? '+' : '-'}${Math.abs(n)}LP">${n > 0 ? '▲' : '▼'}${Math.abs(n)}</span>` : '');
/** 점수 순, 배치 전은 뒤로 */
/** 구경만 하는 친구는 맨 아래. 번호 없이 「구경 중」 */
export const watchLast = (list, of = (x) => x) => [...list.filter((x) => !of(x).watch), ...list.filter((x) => of(x).watch)];
export const WATCH = '<small class="gm">구경 중</small>';
export const tftOrder = (members) => watchLast([...members].sort((a, b) => Number(tierOf(a).unranked) - Number(tierOf(b).unranked) || (lastPoint(b)?.lv ?? 0) - (lastPoint(a)?.lv ?? 0)));

/** 같은 판에서 만난 두 사람마다 { n 만난 판, a, b, w a 가 위, l b 가 위 }. w >= l, 많이 만난 순 */
export function duels(games, members) {
  const out = [];
  members.forEach((a, k) => members.slice(k + 1).forEach((b) => {
    let w = 0, l = 0;
    for (const g of games) {
      const x = g.r.find((r) => r.id === a.id), y = g.r.find((r) => r.id === b.id);
      if (x && y) x.p === y.p ? 0 : x.p < y.p ? w++ : l++;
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
      if (a && b && a.p !== b.p) a.p < b.p ? won++ : lost++;
    }
    return [m, won, lost];
  }).sort((x, y) => y[1] + y[2] - x[1] - x[2]);
}

const KIND = { normal: '일반', double: '더블업', hyper: '초고속', other: '기타' };
/** 판 종류 거르기. '' = 모두, 'rank' = 랭크 */
export const ofKind = (games, kind) => (kind ? games.filter((g) => (g.k ?? 'rank') === kind) : games);
/** 덜 쓰는 고르기를 단추 하나 뒤로. 단추에는 기본이 아닌 지금 고른 것 */
export function filters(ui, html) {
  if (!html) return '';
  const on = [...html.matchAll(/data-key="[a-z]+:[^":]+" aria-pressed="true"[^>]*>([^<]+)</g)].map((m) => m[1]);
  return `<div class="h-mode"><button type="button" data-key="filt" aria-expanded="${Boolean(ui.filt)}">${on.length ? on.join(', ') : '더 고르기'}</button></div><div class="h-modes h-filts"${ui.filt ? '' : ' hidden'}>${html}</div>`;
}
/** 판에 종류가 둘 이상일 때만 나오는 고르기 */
export function kindSwitch(kind, games) {
  const have = ['rank', 'normal', 'double', 'hyper', 'other'].filter((k) => games.some((g) => (g.k ?? 'rank') === k));
  if (have.length < 2) return '';
  const on = have.includes(kind) ? kind : '';
  return `<div class="h-mode k" role="group" aria-label="판 종류">${[['', '모두'], ...have.map((k) => [k, k === 'rank' ? '랭크' : KIND[k]])]
    .map(([k, name]) => `<button type="button" data-key="kind:${k}" aria-pressed="${on === k}">${name}</button>`).join('')}</div>`;
}
export const kindTag = (g) => (KIND[g.k] ? `<i class="g-k">${KIND[g.k]}</i>` : '');

export function unit([id, star], champs) {
  const c = champs[id];
  const stars = star > 3 ? `${star}★` : star > 1 ? '★'.repeat(star) : '';
  const name = c?.name ?? '';
  // 4, 5코스트 3성은 3성 표시 위에 빛 (up4, up5)
  const up = star > 2 && c?.cost > 3 ? ` up${Math.min(c.cost, 5)}` : '';
  return `<span class="h-un${star > 2 ? ' s3' : ''}${up}" title="${esc(`${name} ${up ? `${c.cost}코스트 ` : ''}${star}성`.trim())}">${c?.icon ? `<img src="${esc(c.icon)}" alt="${esc(`${name} ${star}성`)}" loading="lazy">` : `<b>${esc(name.slice(0, 2))}</b>`}${stars ? `<i aria-hidden="true">${stars}</i>` : ''}</span>`;
}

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

/**
 * 「같이 한 판」 모드: 친구마다 최근 판 목록을 둘 이상 함께한 판의 등수로 바꿔 끼움.
 * 3성 수는 모든 판을 센 값이라 이 모드에서는 비움. 나머지 모드는 그대로
 */
/** 평균에 쓰는 판. 종류를 안 골랐으면 더블업, 기타 (등수 체계가 다름) 는 빼되, 그것뿐이면 그대로 */
export function averaged(games, kind) {
  const plain = games.filter((g) => g.k !== 'double' && g.k !== 'other');
  return kind || !plain.length ? games : plain;
}

/** 최근 20판의 3성 수 */
const tripled = (games) => games.slice(0, RECENT_GAMES).reduce((n, g) => n + (g.u ?? []).filter(([, star]) => star >= 3).length, 0);
export function scoped(room, list, mode, kind = '') {
  const x = room.tft ?? { together: [], champs: {}, people: {} };
  const ids = new Set(list.map((m) => m.id));
  const shared = x.together.filter((g) => g.r.filter((r) => ids.has(r.id)).length > 1).sort((a, b) => b.at - a.at);
  // 고른 종류의 판이 없으면 (방을 옮긴 뒤 등) 모두
  const every = mode === 'duo' ? shared : [...shared, ...list.flatMap((m) => x.recent?.[m.id] ?? [])];
  const on = every.some((g) => (g.k ?? 'rank') === kind) ? kind : '';
  const games = ofKind(shared, on);
  if (mode !== 'duo') {
    const recent = Object.fromEntries(list.filter((m) => x.recent?.[m.id] && (on || x.recent[m.id].some((g) => g.k))).map((m) => [m.id, ofKind(x.recent[m.id], on)]));
    const solo = list.map((m) => (recent[m.id] ? { ...m, recent: averaged(recent[m.id], on).map((g) => ({ at: g.at, p: g.p })) } : m));
    const people = Object.fromEntries(Object.entries(x.people).map(([id, p]) => [id, recent[id] && p.stars !== null ? { ...p, stars: tripled(recent[id]) } : p]));
    return { list: solo, x: { ...x, together: games, people, recent: { ...x.recent, ...recent } }, shared: every, kind: on };
  }
  // 더블업, 기타 등수는 8인 등수와 달라 그 종류만 고른 때만 평균에 씀
  const counted = averaged(games, on);
  const mine = list.map((m) => ({ ...m, together: true, recentTodo: 0, doubles: games.filter((g) => !counted.includes(g) && g.r.some((r) => r.id === m.id)).length,
    recent: counted.flatMap((g) => g.r.filter((r) => r.id === m.id).map((r) => ({ at: g.at, p: r.p }))) }));
  const people = Object.fromEntries(Object.entries(x.people).map(([id, p]) => [id, { ...p, stars: null }]));
  // 판마다 목록은 같이한 판 (비랭크 포함) 에서 만듦
  const recent = Object.fromEntries(mine.map((m) => [m.id, games.flatMap((g) => g.r.filter((r) => r.id === m.id).map((r) => ({ at: g.at, p: r.p, u: r.u, k: g.k })))]));
  return { list: mine, x: { ...x, together: games, people, recent }, shared: every, kind: on };
}

/** 전체 전적과 같이 한 판 사이 전환. 친구가 둘부터 */
export const modeSwitch = (mode, count) => (count < 2 ? '' : `<div class="h-mode" role="group" aria-label="셀 판">${[['', '전체 전적'], ['duo', '같이 한 판']]
  .map(([k, name]) => `<button type="button" data-key="mode:${k}" aria-pressed="${(mode || '') === k}">${name}</button>`).join('')}</div>`);

export function tftHome(full, ui, now = Date.now()) {
  const { room, list: all0 } = byPerson(full, tftOrder(visible()), ui);
  if (!all0.length) return emptyHome('tft');
  const { list, x, shared, kind } = scoped(room, all0, ui.mode, ui.kind);
  // list 의 recent 는 일반 판이 섞이거나 계정끼리 합쳐져 있어 점수 변화는 원본 멤버로 셈
  const by = new Map(list.map((m) => [m.id, m])), raw = new Map(visible().map((m) => [m.id, m]));
  const today = kstToday(now);
  const sum = new Map(list.map((m) => [m, recentOf(m.recent, today, m.recentTodo)]));
  const alone = list.length === 1, racers = list.filter((m) => !m.watch), given = racers.length < 2 ? new Map() : titles(racers, sum, x.people);

  const me = by.get(ui.me) ?? list[0];
  const art = x.people[me.id]?.art;
  const rank = list.map((m, i) => {
    const t = tierOf(m), on = m === me, em = x.people[m.id]?.emblem;
    const tier = t.unranked ? '배치 전' : `${tierName(t)}${t.lp != null ? `, ${t.lp}LP` : ''}`;
    const [label, why] = given.get(m.id) ?? [];
    const strip = (sum.get(m)?.list ?? []).slice(0, STRIP).reverse().map(place).join('');
    return `<button type="button" class="h-fr${on ? ' on' : ''}${longName(m.name)}" data-key="me:${esc(m.id)}" data-art="${esc(x.people[m.id]?.art ?? '')}" aria-pressed="${on}" style="--tc:${t.color}">${alone ? '' : `<i>${t.unranked || m.watch ? '-' : i + 1}</i>`}`
      + `${face(m)}<span><b>${esc(m.name)}${m.verified ? VERIFIED : ''}${m.mine ? ME : ''}</b>${m.note ? `<small class="note">${esc(m.note)}</small>` : ''}<small>${em ? `<img class="t-em" src="${esc(em)}" alt="">` : ''}${esc(tier)}${lpMove(lpToday(raw.get(m.id) ?? m, today))}${fails(m)}</small>${m.watch ? WATCH : ''}`
      + `${label ? `<em title="${esc(why)}">${label}</em>` : ''}${strip ? `<span class="t-strip">${strip}</span>` : ''}${!strip || m.recentTodo ? `<small class="gm">${gamesNote(room, m, sum.get(m))}</small>` : ''}</span></button>`;
  }).join('');
  const key = list.some((m) => sum.get(m)?.list.length) ? `<p class="t-key"><span>최근 ${STRIP}판, 오른쪽이 최신</span><span><i class="t-p first"></i>1등</span><span><i class="t-p top"></i>4등 안</span></p>` : '';
  const hero = `<div class="h-hero${art ? '' : ' noart'}" style="--tc:${tierOf(me).color}">${art ? `<img class="h-art" src="${esc(art)}" alt="">` : ''}<div class="h-in"><div class="h-rank${list.length > ROOMY ? ' many' : ''}"><div class="h-modes">${modeSwitch(ui.mode, list.length)}${filters(ui, `${kindSwitch(kind, shared)}${personSwitch(room, ui)}<div class="h-mode"><button type="button" data-key="claim">내 계정 확인</button></div>`)}</div>${rank}${key}${deepButton('tft', me)}${addAlone(room, 'tft')}</div></div></div>`;

  // 숨긴 친구를 빼고 둘 이상 남는 판만
  const games = x.together.filter((g) => g.r.filter((r) => by.has(r.id)).length > 1);
  const wait = room.filling ? '판 받는 중' : '';
  let last = '', versus = '';
  if (games.length) {
    const best = games[0].r.filter((r) => by.has(r.id)).sort((a, b) => a.p - b.p)[0];
    const rest = games.slice(1, ui.all ? undefined : 1 + GAMES_SHOWN);
    const rows = rest.map((g) => {
      const open = ui.op === g.at;
      return `<button type="button" class="h-ln" data-key="op:${g.at}" aria-expanded="${open}"><time>${ago(g.at, now)}${kindTag(g)}</time>${g.r.filter((r) => by.has(r.id)).map((r) => `<span style="${placeColor(r.p)}"><b>${r.p}등</b>${face(by.get(r.id))}<em>${esc(by.get(r.id).name)}</em></span>`).join('')}${lineCount('tft', g.at, ui)}${DOWN}</button>`
        + (open ? round('h-op', seats(g, by, x.champs) + gameLines('tft', g.at, ui)) : '');
    }).join('');
    last = `<section class="t-card t-last">${head('마지막으로 같이한 판', ago(games[0].at, now) + (games[0].k ? `, ${KIND[games[0].k]}` : '') + (wait ? `, ${wait}` : ''), deepHash('tft', me.id))}`
      + `${best ? `<p class="t-lead">${esc(by.get(best.id).name)} ${best.p}등</p>` : ''}${seats(games[0], by, x.champs)}${gameLines('tft', games[0].at, ui)}${rows}`
      + `${games.length > 1 + GAMES_SHOWN ? `<button type="button" class="h-less" data-key="all">${ui.all ? '접기' : `같이한 ${games.length}판 다 보기`}</button>` : ''}</section>`;

    const all = duels(games, list);
    const side = (m, n, cls) => `<div class="t-side${cls}">${face(m)}<div><span>${esc(m.name)}</span><b>${n}번 위</b></div></div>`;
    const lines = all.slice(0, ui.duos ? undefined : folded(all, DUELS_SHOWN)).map((d) => `<div class="t-duel${d.n < DUEL_FEW ? ' few' : ''}">${side(d.a, d.w, '')}`
      + `<small>${deepLink(`${d.n}판`, 'tft', d.a.id, { f: d.b.id })}${d.n < DUEL_FEW ? '<br>아직 적음' : ''}</small>${side(d.b, d.l, ' r')}</div>`).join('');
    const alone = list.filter((m) => !all.some((d) => d.a === m || d.b === m));
    versus = `<section class="t-card t-vs">${head('같은 판에서 누가 위였나', `같이한 ${games.length}판`, deepHash('tft', me.id))}${lines}`
      + `${all.length > folded(all, DUELS_SHOWN) ? `<button type="button" class="h-less" data-key="duos">${ui.duos ? '접기' : `${all.length}쌍 다 보기`}</button>` : ''}`
      + `${alone.length ? `<p class="t-alone">${alone.map((m) => esc(m.name)).join(', ')}: 같이한 판 없음</p>` : ''}</section>`;
  } else if (list.length > 1) last = `<section class="t-card t-last">${head('같이한 판', wait || '이번 시즌에는 아직 없음')}</section>`;

  return hero + round('h-in', dayCard(ui.know, ui.err) + (ui.mode === 'duo' ? '' : styleCards('tft', x, list, me, kind, ui.know, ui.err)) + tftFun(list, games, room.people, ui.fun, now, x.recent) + (last ? `<div class="t-grid${versus ? '' : ' solo'}">${last}${versus}</div>` : ''));
}

/** 20판이 안 될 때 이름 아래 글. 아직 못 받은 판이 있으면 시즌 판 수로 단정하지 않음 */
export const gamesNote = (room, m, s) => (m.together ? (!s ? (m.doubles ? `더블업 ${m.doubles}판` : '같이 한 판 없음') : s.list.length >= RECENT_GAMES ? '' : `같이 한 ${s.list.length}판`) : !s ? (m.recentTodo && room.filling ? '판 받는 중' : '이번 시즌 기록 없음') : s.list.length >= RECENT_GAMES ? '' : m.recentTodo && room.filling ? '판 받는 중' : `${m.recentTodo ? '받은 기록' : '이번 시즌'} ${s.list.length}판`);

// ---- 메이플 ----

/** 받침에 따라 조사. 한글이 아닌 이름은 받침 없음으로 */
export const josa = (name, withFinal, without) => { const c = name.charCodeAt(name.length - 1) - 0xac00; return name + (c >= 0 && c < 11172 && c % 28 ? withFinal : without); };
export const body = (m, cls = '', q = poseOf(m)) => (/^\/img\/char\//.test(m.image || '') ? `<span class="h-spr${cls}" data-name="${esc(m.name)}"><img src="${esc(m.image + q)}" alt=""></span>` : `<span class="h-spr none${cls}">${faceAvatar(m)}</span>`);

/** 소식 글 다듬기: 칭호 머리, 덧붙은 괄호를 뺌 */
export const newsText = (s) => tidy(s.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*\(하루[^)]*\)/, '').replace(/도착 \(방 \d+착\)/, '달성'));

/** 하루마다 얻은 경험치 (억). 멤버 id -> [{ d, gain }] 최신순. 전날 값이 비거나, 기록이 빠져 서버가 채운 날 (filled) 이 끼면 뺌 */
export function dailyGains(race) {
  return new Map(race.lines.map((l) => [l.memberId, race.dates.flatMap((d, i) => {
    if (l.filled?.includes(d) || l.filled?.includes(race.dates[i - 1])) return [];
    const now = l.values[i], before = l.values[i - 1];
    return i && now != null && before != null ? [{ d, gain: now - before }] : [];
  }).reverse()]));
}
/** 총 경험치 순. 계산 전이면 레벨 순 */
const watching = (d, m) => Number(d?.spectators?.includes(m.id) ?? false);
export const mapleOrder = (people, d) => [...people].sort((a, b) => watching(d, a) - watching(d, b) || (d && !d.error ? (d.exp[a.id]?.rank ?? 99) - (d.exp[b.id]?.rank ?? 99) : 0) || prog(lastPoint(b)) - prog(lastPoint(a)));

/** 그날 얻은 경험치 등수. 얻은 것이 없거나, 기록이 없거나, 겨루지 않으면 null */
const dayPlace = (gains, id, day) => {
  const of = (key) => gains.get(key)?.find((g) => g.d === day)?.gain;
  const mine = of(id);
  return mine > 0 ? 1 + [...gains.keys()].filter((key) => of(key) > mine).length : null;
};
/** 하루 1등을 가릴 날. 둘 이상이 겨루는 방에서 오늘 정오 전 (KST) 에 얻은 사람이 둘이 안 되면 다 끝난 전날. 전날에도 얻은 사람이 없으면 그대로 */
export function settledDay(gains, dates, now) {
  const end = dates.at(-1), before = dates.at(-2), early = end === kstToday(now) && new Date(now + 9 * 3600e3).getUTCHours() < 12;
  if (!early || gains.size < 2) return end;
  const grew = (day) => [...gains.values()].filter((list) => list.some((g) => g.d === day && g.gain > 0)).length;
  return grew(end) < 2 && grew(before) ? before : end;
}
const more = (view, text) => `<a class="h-less" href="${esc(allHash(view))}" data-key="nav:${view}">${text}</a>`;

/** 두 친구의 경험치 격차가 최근 며칠 (최대 7일) 새 바뀐 양 (억). 양수 = 벌어짐. RPG 는 판이 없어 승패로 안 셈 */
export function gapMove(race, hi, lo) {
  const row = (m) => race.lines.find((l) => l.memberId === m.id)?.values ?? [];
  const a = row(hi), b = row(lo), both = race.dates.flatMap((_, i) => (a[i] != null && b[i] != null ? [i] : []));
  const end = both.at(-1), from = both.find((i) => i >= end - WEEK_DAYS);
  if (end === undefined || from === end) return null;
  return { days: end - from, move: a[end] - a[from] - (b[end] - b[from]) };
}
export const moved = (v) => (v > 0 ? '벌어짐' : v < 0 ? '좁혀짐' : '그대로');
/** 이보다 먼 추월은 7일 속도로 말할 수 없음 */
const PASS_DAYS = 90;
/** 추월까지 남은 날 (최근 속도). 없거나 너무 멀면 undefined */
export const passIn = (d, a, b) => {
  // 끝난 시즌의 순위는 더 안 바뀜
  if (d.season?.over) return undefined;
  const days = /(\d+)일 뒤/.exec((d.rivals?.[`${a.id}|${b.id}`] ?? d.rivals?.[`${b.id}|${a.id}`])?.forecast ?? '')?.[1];
  return Number(days) <= PASS_DAYS ? days : undefined;
};

function runChart(order, d) {
  const lines = d.race.lines.filter((l) => order.some((m) => m.id === l.memberId)), dates = d.race.dates;
  const last = (l) => l.values.findLast((n) => n != null) ?? null;
  const max = Math.max(0, ...lines.flatMap((l) => l.values.filter((n) => n != null)));
  if (dates.length < 2 || !(max > 0)) return `<p class="h-say">${d.firstDay ? '기록 첫날, 내일부터 출발' : '아직 얻은 경험치 없음'}</p>`;
  const W = 360, H = 170, by = new Map(order.map((m) => [m.id, m]));
  const x = (i) => (8 + (i * (W - 16)) / (dates.length - 1)).toFixed(1), y = (v) => (H - 20 - (Math.max(0, v) / max) * (H - 38)).toFixed(1);
  const drawn = lines.filter((l) => last(l) != null).sort((a, b) => last(b) - last(a));
  const paths = drawn.map((l) => {
    const c = colorOf(by.get(l.memberId)), end = l.values.findLastIndex((n) => n != null);
    return `<polyline style="stroke:${c}" points="${l.values.flatMap((v, i) => (v == null ? [] : [`${x(i)},${y(v)}`])).join(' ')}"/><circle style="fill:${c}" cx="${x(end)}" cy="${y(l.values[end])}" r="3.5"/>`;
  }).join('');
  return `<svg class="m-chart" viewBox="0 0 ${W} ${H}" aria-hidden="true">${paths}<text x="8" y="12">${eok(max)}</text><text x="8" y="${H - 4}">${md(dates[0])}</text><text x="${W - 8}" y="${H - 4}" text-anchor="end">${md(dates.at(-1))}</text></svg>`
    + `<div class="m-legend">${drawn.map((l) => `<span style="--c:${colorOf(by.get(l.memberId))}"><i></i>${esc(by.get(l.memberId).name)} <b>${esc(l.totalText ?? eok(last(l)))}</b></span>`).join('')}</div>`;
}

/**
 * 사람별로 보기: 묶은 캐릭터 가운데 순서가 가장 앞선 하나가 그 사람 (이름은 묶음 이름, note = 캐릭터 이름과 나머지 수). order = 순위 순서
 * 롤토체스는 그 사람 계정들의 판을 합침 (같은 판에 둘이 있으면 높은 등수 하나)
 */
export function byPerson(room, order, ui) {
  const people = room.people ?? [], shown = new Set(order.map((m) => m.id));
  if (ui.by !== 'person' || !people.some((p) => p.members.filter((id) => shown.has(id)).length)) return { room, list: order };
  const of = new Map(people.flatMap((p) => p.members.map((id) => [id, p]))), reps = new Map(), repId = new Map();
  for (const m of order) {
    const p = of.get(m.id), key = p?.id ?? m.id;
    if (!reps.has(key)) reps.set(key, { m, p, all: [] });
    reps.get(key).all.push(m);
    repId.set(m.id, reps.get(key).m.id);
  }
  // 구경만인 계정의 판은 겨루는 계정이 있으면 안 섞음 (src/crew-stories.ts countedIn 과 같은 규칙)
  const out = new Set();
  for (const r of reps.values()) {
    const racing = r.all.filter((m) => !m.watch);
    r.used = racing.length ? racing : r.all;
    for (const m of r.all) if (!r.used.includes(m)) out.add(m.id);
  }
  // 두 계정이 같은 판에 있으면 (끝난 시각이 같음) 높은 등수 하나
  const merged = (games) => {
    const best = new Map();
    for (const g of games) if (!best.has(g.at) || g.p < best.get(g.at).p) best.set(g.at, g);
    return [...best.values()].sort((a, b) => b.at - a.at);
  };
  const list = [...reps.values()].map(({ m, p, all, used }) => (!p ? m : {
    ...m, name: p.name, note: `${m.name}${all.length > 1 ? ` 외 ${all.length - 1}` : ''}`,
    ...(used.some((x) => x.recent) ? { recent: merged(used.flatMap((x) => x.recent ?? [])), recentTodo: used.some((x) => x.recentTodo) } : {}),
  }));
  if (!room.tft) return { room, list };
  const x = room.tft;
  const together = (x.together ?? []).map((g) => {
    const best = new Map();
    for (const r of g.r) { if (out.has(r.id)) continue; const id = repId.get(r.id) ?? r.id; if (!best.has(id) || r.p < best.get(id).p) best.set(id, { ...r, id }); }
    return { ...g, r: [...best.values()] };
  }).filter((g) => g.r.length > 1);
  const recent = Object.fromEntries([...reps.values()].map(({ m, used }) => [m.id, merged(used.flatMap((q) => x.recent?.[q.id] ?? []))]));
  const crew = { ...x.people };
  for (const { m, used } of reps.values()) if (crew[m.id] && used.length > 1) crew[m.id] = { ...crew[m.id], stars: tripled(recent[m.id].filter((g) => !g.k)) };
  // 계정마다 잰 버릇은 합칠 수 없어, 여러 계정을 묶은 사람은 뺌
  const single = new Set([...reps.values()].filter((r) => r.used.length === 1).map((r) => r.m.id));
  const only = (box) => Object.fromEntries(Object.entries(box ?? {}).filter(([id]) => single.has(id)));
  return { room: { ...room, tft: { ...x, together, recent, people: crew, style: only(x.style), quits: only(x.quits), shift: only(x.shift), company: only(x.company) } }, list };
}
const VERIFIED = '<svg class="c-ok" viewBox="0 0 24 24" role="img" aria-label="본인 확인됨"><title>본인 확인됨</title><path d="M20 6 9 17l-5-5"/></svg>';
/** 캐릭터별과 사람별 전환. 묶음이 없으면 편집하는 사람에게 묶기 단추만 */
export function personSwitch(room, ui) {
  const any = room.people?.length > 0, edit = room.canEdit && (room.roster?.length ?? 0) > 1;
  if (!any && !edit) return '';
  const pick = any ? [['', '캐릭터별'], ['person', '사람별']].map(([k, name]) => `<button type="button" data-key="by:${k}" aria-pressed="${(ui.by || '') === k}">${name}</button>`).join('') : '';
  return `<div class="h-mode" role="group" aria-label="순위 묶기">${pick}${edit ? `<button type="button" data-key="people" title="같은 사람 묶기">${any ? '묶기' : '같은 사람 묶기'}</button>` : ''}</div>`;
}

/** 챌린저스 (시즌 서버) 와 본서버 나눠 보기. 방에 둘 다 있을 때만 단추. 서버 이름은 넥슨이 주는 값 (챌린저스, 챌린저스2 ...) */
const REALMS = [['', '전체'], ['season', '챌린저스'], ['main', '본서버']];
const realmOf = (m) => (/^챌린저스/.test(m.world ?? '') ? 'season' : 'main');
export function byRealm(people, ui) {
  if (new Set(people.map(realmOf)).size < 2) return { people, on: '', chips: '' };
  const on = REALMS.some(([k]) => k === ui.realm) ? ui.realm : '';
  return { people: people.filter((m) => !on || realmOf(m) === on), on, chips: `<div class="h-mode" role="group" aria-label="서버">${REALMS.map(([k, name]) => `<button type="button" data-key="realm:${k}" aria-pressed="${on === k}">${name}</button>`).join('')}</div>` };
}
/** 직업과 서버 */
export const jobOf = (m) => [m.cls, m.world].filter(Boolean).map(esc).join(', ');

export function mapleHome(room, d, ui, now = Date.now()) {
  const { people: all, chips } = byRealm(visible().filter((m) => m.series.length), ui);
  const people = all.length ? byPerson(room, mapleOrder(all, d), ui).list : all;
  if (!people.length) return emptyHome('maple');
  const ok = Boolean(d && !d.error);
  // 구경만 하는 친구는 겨루는 셈 (순위, 하루 등수, 하루 1등, 격차) 에서 빼고 맨 아래
  const watch = new Set(ok ? d.spectators ?? [] : []), sorted = mapleOrder(people, d);
  const racers = sorted.filter((m) => !watch.has(m.id)), order = [...racers, ...sorted.filter((m) => watch.has(m.id))], by = new Map(order.map((m) => [m.id, m]));
  const dates = ok ? d.race.dates : [], end = dates.at(-1);
  const gains = ok ? new Map([...dailyGains(d.race)].filter(([id]) => by.has(id))) : new Map();
  const rivals = new Map([...gains].filter(([id]) => !watch.has(id)));
  // 등수 막대, 얻은 경험치, 달리기는 모두 같은 날 (day). 오늘 = 기록의 마지막 날. 늦은 친구와, 전날이 비어 추정인 값은 셈에서 빠짐 (null)
  const day = settledDay(rivals, dates, now), over = ok && Boolean(d.season?.over), word = over ? md(day) : day === end ? '오늘' : '어제', season = ok ? seasonNote(d) : '';
  const today = (m) => gains.get(m.id)?.find((g) => g.d === day)?.gain ?? null;
  const todayText = (m) => { const e = d.exp[m.id]; return (day === end && e?.d === end && e.todayGainText) || `${today(m) > 0 ? '+' : ''}${eok(today(m))}`; };
  const me = by.get(ui.me) ?? order[0], alone = racers.length < 2;

  // 혼자면 하루 등수는 늘 1등이라 뺌
  const days = alone ? [] : dates.slice(1, dates.indexOf(day) + 1).slice(-DAYS_SHOWN);
  const total = (q) => (ok && d.exp[q?.id]?.totalExp != null ? Number(d.exp[q.id].totalExp) / 1e8 : null);
  const rows = order.map((m, i) => {
    const e = ok ? d.exp[m.id] : null, p = lastPoint(m), out = watch.has(m.id), up = racers[i - 1], lv = e?.lv ?? p?.lv, rate = e?.rate ?? p?.rate;
    const apart = out || !up || total(m) == null || total(up) == null ? null : Math.max(0, total(up) - total(m)), pass = apart == null || !d.rivals ? undefined : passIn(d, up, m);
    const far = apart == null ? '' : apart ? eok(apart) : '같음';
    const place = days.map((x) => dayPlace(rivals, m.id, x)), told = `최근 ${days.length}일 하루 등수: ${place.map((x) => x ?? '-').join(', ')}`;
    return `<button type="button" class="k-row m-row${order.length === 1 ? ' solo' : ''}${out ? ' out' : ''}${m === me ? ' on' : ''}${longName(m.name)}" style="--c:${colorOf(m)};--pic:url(${townOf(lv)})" data-key="me:${esc(m.id)}" aria-pressed="${m === me}">`
      + `${order.length === 1 ? '' : out ? `<i title="구경 중" role="img" aria-label="구경 중">${EYE}</i>` : `<i>${i + 1}</i>`}${face(m)}`
      + `<span class="m-nm${m.mine ? ' mine' : ''}"><b>${esc(m.name)}</b>${m.mine ? ME : ''}${m.note ? `<small>${esc(m.note)}</small>` : ''}${fails(m)}${days.length && !out ? `<span class="m-days" role="img" title="${told}" aria-label="${told}">${place.map((x) => `<u${x === 1 ? ' class="top"' : ''} style="--h:${x ? Math.max(1, 6 - x) : 0}"></u>`).join('')}</span>` : ''}</span>`
      + `<span class="m-lv"><b><em>Lv.</em>${lv ?? '-'}</b>${rate == null ? '' : `<small>${Math.floor(rate)}%</small>`}</span><span class="k-meter" style="--v:${Math.min(100, Math.max(0, rate ?? 0)).toFixed(1)}%"><i></i></span>`
      + `${far ? `<span class="k-badge m-far${pass ? ' k-hot' : ''}" title="${i}위와의 격차 ${far}">${pass ? `${BOLT}${pass}일 뒤 역전` : `${GAP}${far}`}</span>` : ''}</button>`;
  }).join('');

  const goal = ok ? d.reachForecast : null, goals = new Map((goal?.rows ?? []).filter((r) => by.has(r.memberId)).map((r) => [r.memberId, r]));
  const lines = ok ? d.race.lines.filter((l) => by.has(l.memberId)) : [], earned = new Map(lines.map((l) => [l.memberId, { v: l.values.findLast((n) => n != null) ?? null, text: l.totalText }]));
  const earnedText = (m) => { const l = earned.get(m.id); return l?.v == null ? '' : l.text ?? eok(l.v); };
  const goalText = (m, r) => (r.reached ? '도착' : r.days == null ? `${goal.target - (d.exp[m.id]?.lv ?? lastPoint(m).lv)}레벨 남음` : `${r.days}일`);
  const record = ok && day === end && (d.personalBest ?? []).some((p) => p.newToday && p.memberId === me.id && (gains.get(me.id)?.length ?? 0) > 2);
  const best = dayPlace(rivals, me.id, day) === 1 && !alone, badge = (icon, name) => `<span class="m-new" role="img" title="${name}" aria-label="${name}">${icon}</span>`;
  // 고른 친구의 기록 셋. 덧붙는 표시는 배지, 올리면 뜻
  const stats = !ok ? '' : [
    today(me) == null ? null : [TREND, `${word} 얻은 경험치`, esc(todayText(me)) + (best ? badge(CROWN, `${word} 1등`) : '') + (record ? badge(MEDAL, '하루 신기록') : '')],
    earnedText(me) ? [FLAME, '시즌에 얻은 경험치', esc(earnedText(me))] : null,
    !over && goals.has(me.id) ? [FLAG, `${goal.target}까지`, goalText(me, goals.get(me.id))] : null,
  ].filter(Boolean).map(([icon, name, v]) => `<div class="k-plate m-stat">${icon}<div><small>${name}</small><strong>${v}</strong></div></div>`).join('');

  // 달리기: 같은 자리에서 오늘, 시즌, 목표 레벨을 바꿔 봄. 달리는 친구를 누르면 그 친구로
  const most = Math.max(0, ...order.map((m) => today(m) ?? 0)), top = Math.max(0, ...[...earned.values()].map((x) => x.v ?? 0)), long = Math.max(1, ...[...goals.values()].map((r) => r.days ?? 0));
  const RUNS = alone || !ok ? [] : [
    ['day', `${word}`, TREND, most > 0, (m) => (today(m) == null ? null : [today(m) / most, todayText(m)])],
    ['sea', '시즌 달리기', FLAME, top > 0, (m) => (earned.get(m.id)?.v == null ? null : [earned.get(m.id).v / top, earnedText(m)])],
    ['go', goal ? `${goal.target} 먼저 찍기` : '', FLAG, !over && [...goals.values()].some((r) => !r.reached), (m) => { const r = goals.get(m.id); return r ? [r.reached ? 1 : r.days == null ? 0 : 1 - r.days / (long * 1.06), goalText(m, r) + (!r.reached && r.date ? `, ${md(r.date, end.slice(0, 4))}` : '')] : null; }],
  ].filter(([, , , on]) => on);
  const run = RUNS.find(([k]) => k === (ui.run || 'sea')) ?? RUNS[0];
  // 오늘은 하루치를 셀 수 없는 친구도 알림
  const late = run?.[0] === 'day' ? order.filter((m) => today(m) == null) : [];
  const race = !run ? (ok && !alone ? '<section class="k-plate m-race"><p class="m-say">기록 이틀째부터 나옴</p></section>' : '') : `<section class="k-plate m-race"><div class="m-tabs" role="group" aria-label="달리기">${RUNS.map(([k, name, icon]) => `<button type="button" class="k-sub" data-key="run:${k}" aria-pressed="${k === run[0]}">${icon}${name}</button>`).join('')}</div><div class="m-track"><i class="m-fin"></i>`
    + `${order.map((m) => [m, run[4](m)]).filter(([, x]) => x).sort((a, b) => (a[0] === me) - (b[0] === me) || a[1][0] - b[1][0]).map(([m, [share, text]]) => `<button type="button" class="m-run${m === me ? ' on' : ''}" style="--p:${(Math.min(1, Math.max(0, share)) * 100).toFixed(1)}%;--c:${colorOf(m)}" data-key="me:${esc(m.id)}" title="${esc(m.name)} ${esc(text)}" aria-label="${esc(m.name)} ${esc(text)}">${m === me ? `<u>${esc(text.split(', ')[0])}</u>` : ''}${body(m)}</button>`).join('')}${late.length ? `<small class="m-late">${late.map((m) => esc(m.name)).join(', ')}: 하루치를 셀 기록 없음</small>` : ''}</div></section>`;

  const lvMe = (ok ? d.exp[me.id]?.lv : null) ?? lastPoint(me)?.lv;
  const hero = `<div class="h-stage m-hero"><div class="m-sky"><img class="map" src="${townOf(lvMe)}" alt=""></div><div class="h-in">`
    + `<div class="m-board${order.length > ROOMY + 3 ? ' many' : ''}">${rows}<div class="m-under">${season ? `<span class="t-key">${season}</span>` : ''}${filters(ui, chips + personSwitch(room, ui))}${deepButton('maple', me)}${addAlone(room, 'maple')}</div></div>`
    + `<div class="m-me" title="${esc([me.name, me.cls, me.world].filter(Boolean).join(', '))}">${body(me, ' hi', best && !me.pose ? '?a=A05&e=E13' : undefined)}</div>${stats ? `<div class="m-side">${stats}</div>` : ''}${race}</div></div>`;
  if (!d) return hero + (alone ? '' : round('h-in', `<div class="t-grid m-grid" aria-busy="true"><section class="t-card">${head('바로 위와의 격차', '계산 중')}${order.slice(0, ROOMY).map(() => '<div class="h-sk"></div>').join('')}</section></div>`));
  if (!ok) return hero + round('h-in', `<div class="t-grid solo"><section class="t-card">${head('경험치 기록')}<p class="h-say">계산 결과 받기 실패</p><button type="button" class="h-btn" data-key="retry">다시 받기</button></section></div>`);

  const card = (title, note, html, ask = {}) => `<section class="t-card">${head(title, note, deepHash('maple', me.id, ask))}${html}</section>`;
  const pairs = d.firstDay ? [] : racers.slice(1).flatMap((lo, i) => { const g = gapMove(d.race, racers[i], lo); return g ? [{ hi: racers[i], lo, ...g }] : []; });
  const gapRows = (ui.duos ? pairs : pairs.slice(0, folded(pairs, DUELS_SHOWN))).map(({ hi, lo, days, move }) => {
    const side = (m, cls) => `<div class="t-side${cls}">${face(m)}<div><span>${esc(m.name)}</span></div></div>`, when = passIn(d, hi, lo);
    return `<div class="m-duel"><div>${side(hi, '')}<p><small>${deepLink(`${days}일 동안`, 'maple', hi.id, { t: 'w', f: lo.id })}</small>${move ? `<b>${eok(Math.abs(move))}</b>` : ''}<small${move < 0 ? ' class="hot"' : ''}>${moved(move)}</small></p>${side(lo, ' r')}</div>${when ? `<small class="hot">${when}일 뒤 역전</small>` : ''}</div>`;
  }).join('');
  const gapCard = pairs.length ? card('바로 위와의 격차', '', `${gapRows}${pairs.length > folded(pairs, DUELS_SHOWN) ? `<button type="button" class="h-less" data-key="duos">${ui.duos ? '접기' : `${pairs.length}쌍 다 보기`}</button>` : ''}${more('versus', '둘 골라 비교')}`) : '';

  const runCard = card('시즌 흐름', `${md(d.seasonStart ?? dates[0])}부터 얻은 경험치`, runChart(order, d));
  return hero + round('h-in', `${d.race && !watch.has(me.id) ? mapleStyle(d, racers, me, ui.know, ui.err) : ''}${funCards(d, by, room.people, ui.fun)}<div class="t-grid m-grid">${gapCard}${runCard}</div>`);
}
