// 스팀 첫 화면 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-plays.test.ts). 붙이기와 누르기는 home.js, 모양은 css/plays.css
// - 순위 (최근 2주나 전체), 게임마다 겨루기, 업적, 고른 친구의 인생 게임, 여럿이 하는 게임, 날마다 한 시간, 같이 사 놓고 안 한 게임
// - 재료 = 방 응답의 steam (src/games/steam-home.ts). 하루 시간은 KarmoGG 가 받기 시작한 뒤부터만 앎
import { colorOf, deepHash, esc, visible } from './core.js';
import { deepButton, deepLink } from './deep-view.js';
import { kstToday } from './tftrecent.js';
import { steamFun } from './fun-games.js';
import { steamStyle } from './style-view.js';
import { ago, md } from './format.js';
import { addAlone, DOWN, emptyHome, face, fails, head, longName, ME, ROOMY, WATCH, watchLast } from './home-view.js';

const COMMON_SHOWN = 6, FEATS_SHOWN = 6, DAYS = 7, MONTH_MS = 30 * 86400e3;
/** 분 -> 글. 한 시간 미만은 분으로 */
export const hours = (min) => (min < 60 ? `${Math.round(min)}분` : `${min < 600 ? Math.round(min / 6) / 10 : Math.round(min / 60).toLocaleString('ko-KR')}시간`);
/** 원 -> 글. 만원부터는 만원으로 */
export const won = (n) => (n < 10_000 ? `${n.toLocaleString('ko-KR')}원` : `${Math.round(n / 10_000).toLocaleString('ko-KR')}만원`);
const two = (p) => (p?.two ?? []).reduce((n, [, m]) => n + m, 0);
const cover = (g) => (g?.image ? `<img src="${esc(g.image)}" alt="" loading="lazy">` : '');
const nameOf = (x, id) => esc(x.games[id]?.name ?? '');
/** 온 세상에서 딴 비율. 스팀은 0.1 아래를 0 으로 줌 */
export const rate = (p) => (p ? `${p}%` : '0.1% 미만');
const PRIVATE = '게임 목록 비공개', QUIET = '시간 비공개';
const modes = (key, on, label, list) => `<div class="h-mode k" role="group" aria-label="${label}">${list.map(([k, name]) => `<button type="button" data-key="${key}:${k}" aria-pressed="${on === k}">${name}</button>`).join('')}</div>`;

/** 게임 하나를 골라 친구끼리 겨루기 */
function board(x, by, ui, me) {
  const list = (x.board ?? []).map((g) => ({ ...g, of: g.of.filter(([id]) => by.has(id)) })).filter((g) => g.of.length > 1);
  if (!list.length) return '';
  const on = list.find((g) => g.id === ui.pick) ?? list[0], most = on.of[0][1];
  const picks = list.length > 1 ? `<div class="s-picks" role="group" aria-label="게임">${list.map((g) => `<button type="button" data-key="pick:${esc(g.id)}" aria-pressed="${g === on}" aria-label="${nameOf(x, g.id)}" title="${nameOf(x, g.id)}"><span>${nameOf(x, g.id)}</span>${cover(x.games[g.id])}</button>`).join('')}</div>` : '';
  const rows = watchLast(on.of, ([id]) => by.get(id)).map(([id, min, done, all], i) => { const m = by.get(id); return `<li><i>${m.watch ? '-' : i + 1}</i>${face(m)}<div><b>${deepLink(esc(m.name), 'steam', m.id, { c: on.id })}</b><span class="s-bar"><u style="width:${Math.max(1, (min / most) * 100).toFixed(1)}%;--c:${colorOf(m)}"></u></span></div><p><b>${hours(min)}</b>${all ? `<small>업적 ${done}/${all}</small>` : ''}</p></li>`; }).join('');
  return `<section class="t-card">${head('게임마다 순위', '플레이 시간', deepHash('steam', on.of.some(([id]) => id === me.id) ? me.id : on.of[0][0], { c: on.id }))}${picks}<h3 class="s-title">${nameOf(x, on.id)}</h3><ol class="s-board">${rows}</ol></section>`;
}

function feats(x, by, ui, now, me) {
  const all = { recent: (x.feats?.recent ?? []).filter((f) => by.has(f.id)), rare: (x.feats?.rare ?? []).filter((f) => by.has(f.id)) };
  if (!all.recent.length && !all.rare.length) return '';
  const kind = ui.kind === 'rare' || !all.recent.length ? 'rare' : 'recent', list = all[kind], shown = list.slice(0, ui.feats ? undefined : FEATS_SHOWN);
  const when = (t) => (!t ? '' : now - t < MONTH_MS ? ago(t, now) : md(kstToday(t), kstToday(now).slice(0, 4)));
  const row = (f) => `<li><span class="s-icon">${f.icon ? `<img src="${esc(f.icon)}" alt="" loading="lazy">` : ''}</span><div><b>${esc(f.n)}</b>${f.s ? `<small>${esc(f.s)}</small>` : ''}<span class="s-by">${face(by.get(f.id))}<span>${esc(by.get(f.id).name)}, ${nameOf(x, f.a)}${f.more ? ` <em>외 ${f.more}개</em>` : ''}</span></span></div><p>${f.p == null ? '' : `<b${f.p < 10 ? ' class="rare"' : ''}>${rate(f.p)}</b>`}<small>${when(f.t)}</small></p></li>`;
  return `<section class="t-card">${head('업적', '%는 온 세상에서 딴 사람', deepHash('steam', me.id))}${all.recent.length && all.rare.length ? modes('kind', kind, '업적 순서', [['recent', '최근'], ['rare', '드문 것']]) : ''}<ul class="s-feats">${shown.map(row).join('')}</ul>${list.length > FEATS_SHOWN ? `<button type="button" class="h-less" data-key="feats">${ui.feats ? '접기' : `${list.length}개 다 보기`}</button>` : ''}</section>`;
}

/** 고른 친구: 인생 게임 다섯, 취향, 안 켠 게임 */
function life(x, me) {
  const p = x.people[me.id];
  if (!p?.top?.length) return '';
  const most = p.top[0][1];
  const facts = [p.shut ? '업적 비공개' : '', p.level ? `레벨 <b>${p.level}</b>` : '', p.made ? `<b>${p.made.slice(0, 4)}년</b>부터` : '', p.feats ? `업적 <b>${p.feats.toLocaleString('ko-KR')}개</b>` : ''].filter(Boolean);
  const shelf = p.shelf ? `<p class="s-shelf">한 번도 안 켠 게임 <b>${p.shelf.n.toLocaleString('ko-KR')}개</b>${p.shelf.won ? `, 지금 정가로 <b>${won(p.shelf.won)}</b>` : ''}</p>` : '';
  return `<section class="t-card">${head(`${esc(me.name)}의 인생 게임`, '', deepHash('steam', me.id))}${facts.length ? `<p class="s-facts">${facts.map((f) => `<span>${f}</span>`).join('')}</p>` : ''}`
    + `<ol class="s-life">${p.top.map(([id, min]) => `<li><span class="s-cover">${cover(x.games[id])}</span><div><b>${deepLink(nameOf(x, id), 'steam', me.id, { c: id })}</b><span class="s-bar"><u style="width:${Math.max(1, (min / most) * 100).toFixed(1)}%;--c:${colorOf(me)}"></u></span></div><small>${hours(min)}</small></li>`).join('')}</ol>`
    + `${p.tags?.length ? `<p class="s-tags" aria-label="취향">${p.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</p>` : ''}${shelf}</section>`;
}

function common(x, by, ui, me) {
  const mine = x.common.map((c) => ({ ...c, of: c.of.filter(([id]) => by.has(id)).sort((a, b) => b[1] - a[1]) })).filter((c) => c.of.length > 1);
  const live = mine.filter((c) => !c.idle), idle = mine.filter((c) => c.idle);
  // 목록이 비공개인 사람은 없다고 말할 수 없음
  const open = [...by.values()].filter((m) => x.people[m.id] && !x.people[m.id].hidden);
  const buy = (c) => (c.free ? ', 무료' : c.won ? `, ${c.won.toLocaleString('ko-KR')}원${c.full > c.won ? ` <em>${Math.round((1 - c.won / c.full) * 100)}% 할인</em>` : ''}` : '');
  const who = (c) => c.of.map(([id]) => esc(by.get(id).name)).join(', ');
  const tile = (c) => {
    const [best, most] = c.of[0], lacks = open.filter((m) => !c.of.some(([id]) => id === m.id));
    const known = c.of.length + lacks.length === by.size;
    const say = c.of.length === by.size ? '모두 가짐' : c.idle || !lacks.length || lacks.length > 2 ? `${c.of.length}명 가짐` : `${lacks.map((m) => esc(m.name)).join(', ')}${known ? '만' : ''} 없음${buy(c)}`;
    return `<li class="s-game">${cover(x.games[c.id])}<div><b>${deepLink(nameOf(x, c.id), 'steam', c.of.some(([id]) => id === me.id) ? me.id : best, { c: c.id })}</b><small>${say}</small>${c.idle || !most ? '' : `<small>가장 오래: ${esc(by.get(best).name)} ${hours(most)}</small>`}<span class="l-who" role="img" aria-label="${who(c)}" title="${who(c)}">${c.of.map(([id]) => face(by.get(id))).join('')}</span></div></li>`;
  };
  const shown = live.slice(0, ui.all ? undefined : COMMON_SHOWN);
  return [(live.length ? `<section class="t-card">${head('같이 할 수 있는 게임', '여럿이 하는 게임, 많이 가진 순', deepHash('steam', me.id))}<ul class="s-games">${shown.map(tile).join('')}</ul>${live.length > COMMON_SHOWN ? `<button type="button" class="h-less" data-key="all">${ui.all ? '접기' : `${live.length}개 다 보기`}</button>` : ''}</section>` : ''),
    (idle.length ? `<section class="t-card">${head('같이 사 놓고 안 한 게임', [...by.values()].some((m) => x.people[m.id]?.quiet) ? '시간이 보이는 친구 기준' : '아무도 한 시간을 안 넘김', deepHash('steam', me.id))}<ul class="s-games">${idle.map(tile).join('')}</ul></section>` : '')];
}

/** 받기 시작한 뒤 늘어난 시간. 아직 아무도 안 늘었으면 칸이 없음 */
function daily(x, people, now, me) {
  const today = Date.parse(`${kstToday(now)}T00:00:00Z`);
  const dates = Array.from({ length: DAYS }, (_, i) => new Date(today - (DAYS - 1 - i) * 86400e3).toISOString().slice(0, 10));
  const rows = people.filter((m) => x.people[m.id] && !x.people[m.id].hidden).map((m) => ({ m, days: dates.map((d) => x.people[m.id].days.find((y) => y.d === d)?.m ?? 0) })).filter((r) => r.days.some(Boolean));
  if (!rows.length) return '';
  const max = Math.max(60, ...rows.flatMap((r) => r.days));
  return `<section class="t-card">${head('날마다 한 시간', '최근 7일, 오른쪽이 오늘', deepHash('steam', me.id, { t: 'w' }))}${rows.map(({ m, days }) => { const total = days.reduce((a, b) => a + b, 0); return `<div class="s-day">${face(m)}<div><b>${deepLink(esc(m.name), 'steam', m.id, { t: 'w' })}</b><small>${hours(total)}</small></div><span class="s-bars" role="img" aria-label="7일 동안 ${hours(total)}">${days.map((v, i) => `<i title="${dates[i].slice(5).replace('-', '/')} ${v ? hours(v) : '안 함'}"><u style="height:${v ? Math.max(8, (v / max) * 100).toFixed(0) : 0}%;--c:${colorOf(m)}"></u></i>`).join('')}</span></div>`; }).join('')}</section>`;
}

// Lucide external-link, eye-off (ISC)
const OUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';
const HIDDEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>';
/** 스팀이 로그인한 사람의 설정 화면으로 보내는 주소 */
const SETTINGS = 'https://steamcommunity.com/my/edit/settings';

/** 스팀 설정 때문에 안 보이는 것과 여는 법. 내 것이 막혔으면 펼친 채로 시작 */
function openHelp(people, closed, quiet, x, ui) {
  const shut = people.filter((m) => x.people[m.id]?.shut && !closed.includes(m)), all = people.filter((m) => [closed, quiet, shut].some((l) => l.includes(m)));
  if (!all.length) return '';
  const mine = all.find((m) => m.mine), open = Boolean(ui.help) !== Boolean(mine);
  const line = (what, list) => (list.length ? `<li><b>${what}</b><span>${list.map((m) => `<span>${face(m)}${esc(m.name)}</span>`).join('')}</span></li>` : '');
  const lost = mine && [closed.includes(mine) ? '게임 목록' : '', quiet.includes(mine) ? '시간' : '', shut.includes(mine) ? '업적' : ''].filter(Boolean).join(', ');
  const body = `<ul class="s-lost">${line(PRIVATE, closed)}${line(QUIET, quiet)}${line('업적 비공개', shut)}</ul><ol class="s-steps">`
    + `<li><a class="h-btn" href="${SETTINGS}" target="_blank" rel="noopener noreferrer">내 스팀 개인정보 설정${OUT}</a></li>`
    + `<li>"내 프로필"과 "게임 세부 정보"를 <b>공개</b>로</li>${quiet.length ? '<li>"총 플레이 시간을 항상 비공개로 유지" 끄기</li>' : ''}<li>여기로 돌아와 새로고침</li></ol><p>본인만 바꿀 수 있음. "친구만"이면 업적이 안 나옴</p>`;
  return `<section class="t-card s-help"><button type="button" data-key="help" aria-expanded="${open}">${HIDDEN}<span>${mine ? `내 ${lost}이 안 보임` : `스팀 설정 때문에 안 보이는 친구 ${all.length}명`}</span><b>여는 법</b>${DOWN}</button>${open ? `<div>${body}</div>` : ''}</section>`;
}

export function steamHome(room, ui, now = Date.now()) {
  const people = visible(), x = room.steam;
  if (!people.length || !x) return emptyHome('steam');
  const totalOf = (m) => x.people[m.id]?.total ?? 0, twoOf = (m) => two(x.people[m.id]);
  // 2주 동안 아무도 안 했으면 전체로 시작
  const all = ui.by === 'all' || (ui.by !== 'two' && !people.some(twoOf)), score = all ? totalOf : twoOf;
  const order = watchLast([...people].sort((a, b) => score(b) - score(a) || totalOf(b) - totalOf(a)));
  const me = people.find((m) => m.id === ui.me) ?? order[0], art = x.art[me.id];
  // 혼자면 겨룰 것이 없음: 번호, 순위 고르기, 재미 카드를 빼고 편집하는 사람에게 친구 추가만
  const alone = people.length === 1;
  const sayOf = (m) => { const p = x.people[m.id]; return p?.hidden && !p.owned ? PRIVATE : p?.quiet ? QUIET : all ? hours(totalOf(m)) : twoOf(m) ? hours(twoOf(m)) : `쉼, 모두 ${hours(totalOf(m))}`; };
  const row = (m) => {
    const p = x.people[m.id], on = m === me, n = score(m), games = (!all && n ? p.two : p?.top ?? []).filter(([id]) => id).slice(0, on ? 3 : 1);
    return `<button type="button" class="h-fr${on ? ' on' : ''}${longName(m.name)}" data-key="me:${esc(m.id)}" data-art="${esc(x.art[m.id] ?? '')}" aria-pressed="${on}" style="--tc:#66c0f4">${alone ? '' : `<i>${n && !m.watch ? order.indexOf(m) + 1 : '-'}</i>`}${face(m)}<span><b>${esc(m.name)}${m.mine ? ME : ''}</b><small>${sayOf(m)}${fails(m)}</small>${m.watch ? WATCH : ''}`
      + `${on && p?.owned ? `<small>게임 ${p.owned.toLocaleString('ko-KR')}개</small>` : ''}`
      + `${games.length ? `<span class="s-now">${games.map(([id, min]) => `<span>${cover(x.games[id])}<small>${nameOf(x, id)}</small> <small class="s-min">${hours(min)}</small></span>`).join('')}</span>` : ''}</span></button>`;
  };
  // 잰 시간이 없는 사람은 순위 아래에 얼굴과 이름만
  const line = order.filter((m) => m === me || score(m)).map(row).join(''), rest = order.filter((m) => m !== me && !score(m));
  const group = (say, list) => (list.length ? `<div class="s-rest"><small>${say}</small>${list.map((m) => `<button type="button" data-key="me:${esc(m.id)}" data-art="${esc(x.art[m.id] ?? '')}" title="${esc(sayOf(m))}">${face(m)}<span>${esc(m.name)}</span>${m.mine ? ME : ''}${fails(m)}</button>`).join('')}</div>` : '');
  const dark = (m) => !x.people[m.id] || x.people[m.id].hidden || x.people[m.id].quiet;
  const chips = group('2주 동안 쉼', rest.filter((m) => !all && !dark(m))) + group('시간이 안 보임', rest.filter((m) => all || dark(m)));
  const closed = people.filter((m) => x.people[m.id]?.hidden), quiet = people.filter((m) => x.people[m.id]?.quiet && !x.people[m.id].hidden);
  const span = alone ? '' : modes('by', all ? 'all' : 'two', '한 시간', [['two', '최근 2주'], ['all', '전체']]);
  const hero = `<div class="h-hero s-hero${art ? '' : ' noart'}" style="--tc:#66c0f4">${art ? `<img class="h-art" src="${esc(art)}" alt="">` : ''}<div class="h-in"><div class="h-rank${order.length > ROOMY ? ' many' : ''}">${span}${line}${chips}${x.people[me.id]?.hidden ? '' : deepButton('steam', me)}${addAlone(room, 'steam')}</div></div></div>`;
  const by = new Map(people.map((m) => [m.id, m])), [play, idle] = common(x, by, ui, me);
  const left = board(x, by, ui, me) + feats(x, by, ui, now, me) + idle, right = life(x, me) + daily(x, people, now, me) + play;
  return hero + `<div class="h-in">${openHelp(people, closed, quiet, x, ui)}${alone ? '' : steamStyle(x, people, me, ui.know, ui.err)}${alone ? '' : steamFun(people, x, room.people, ui.fun, now)}<div class="t-grid${left && right ? '' : ' solo'}">${left ? `<div class="l-side">${left}</div>` : ''}${right ? `<div class="l-side">${right}</div>` : ''}</div></div>`;
}
