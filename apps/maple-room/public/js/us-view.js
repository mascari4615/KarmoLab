// 「우리」 화면 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-us.test.ts). 받기와 누르기는 us.js, 모양은 css/us.css
// - 재료 = GET /api/rooms/:code/crew (src/crew.ts). 게임 점수는 섞지 않고 메달, 상, 소식으로만 게임을 가로지름
// - 순서: 메달 시상대, 소식 (반응과 익명 댓글), 상, 지표 표
import { code, esc, state } from './core.js';
import { faceAvatar } from './face.js';
import { head, ME } from './home-view.js';
import { table } from './all-view.js';
import { ago, eok, md, tidy } from './format.js';
import { dayCard } from './know-view.js';
import { TABLE } from './games.js';
import { hours } from './steam-view.js';
import { discordCard } from './discord-view.js';
import { tftTier, tierName } from './tier.js';

const TROPHY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a4 4 0 0 0 3 4M17 6h3v1a4 4 0 0 1-3 4"/></svg>';
const TALK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z"/></svg>';
const SMILE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/></svg>';
const REACT_NAMES = ['최고', '웃김', '불탐', '박수', '놀람', '슬픔'];
const NEWS_SHOWN = 6;
/** 폰의 지표에 먼저 보이는 사람 수 (css/us.css 의 nth-child 와 같은 값) */
const PEOPLE_SHOWN = 5;
const GROUP = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3.5"/><circle cx="16" cy="8" r="3.5"/><path d="M2 20v-1a5 5 0 0 1 5-5h10a5 5 0 0 1 5 5v1"/></svg>';
const round1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
const medals = (p) => Object.values(p.medals).reduce((a, b) => a + b, 0);
/** 화면에서 소식 하나를 부르는 짧은 이름 (열쇠 안의 종류_해시) */
export const newsId = (n) => n.key.split('|')[1].replace('crew:', '');

/** 사람의 그림: 메이플 캐릭터가 있으면 그것, 없으면 롤토체스 프로필 */
function figure(p, d) {
  const mine = p.members.map((id) => ({ id, series: [], ...d.members[id] }));
  return mine.find((m) => m.game === 'maple' && m.image) ?? mine.find((m) => m.image) ?? { ...mine[0], name: p.name };
}
const face = (p, d) => faceAvatar(figure(p, d), null);
const medalLine = (p) => Object.keys(TABLE).filter((g) => p.medals[g]).map((g) => `${TABLE[g].short} ${p.medals[g]}`).join(', ');

function podium(d) {
  const got = d.people.filter((p) => medals(p) > 0);
  if (!got.length) return '';
  const place = (p) => 1 + got.filter((x) => medals(x) > medals(p)).length;
  const three = got.slice(0, 3);
  // 방 모두가 한 것
  const { games, lol, steam, meets, exp } = d.total ?? {};
  const week = [exp >= 1 ? `다 같이 번 경험치 ${eok(exp)}` : '', games ? `롤토체스 ${games}판` : '', lol ? `롤 ${lol}판` : '', steam ? `스팀 ${hours(steam)}` : '', meets ? `모인 자리 ${meets}번` : ''].filter(Boolean).join(', ');
  // 가운데가 1등
  const order = three.length === 3 ? [three[1], three[0], three[2]] : three;
  return `<section class="u-pod" aria-label="최근 7일 메달"><div class="u-steps">${order.map((p) => {
    const m = figure(p, d), n = place(p), big = m.game === 'maple' && m.image;
    return `<div class="u-step p${n}"><div class="u-fig${big ? ' char' : ''}">${big ? `<img src="${esc(m.image)}" alt="">` : face(p, d)}</div><b>${esc(p.name)}</b><small>${medalLine(p)}</small><div class="u-block"><i>${n}</i><span>메달 ${medals(p)}</span></div></div>`;
  }).join('')}</div><p class="u-how">${md(d.from)}부터 매일, 게임마다 가장 잘한 사람에게 메달 하나${week ? `<br>${week}` : ''}</p></section>`;
}

const AWARD = {
  exp: ['성장왕', (a) => `7일 동안 경험치 ${eok(a.v)}`],
  top4: ['순방왕', (a) => `${a.n ? `${a.n}판 중 ` : ''}4등 안 ${Math.round(a.v * 100)}%`],
  firsts: ['1등 사냥꾼', (a) => `1등 ${a.v}번`],
  streak: ['연속 순방', (a) => `${a.v}판 내리 4등 안`],
  games: ['판수왕', (a) => `라이엇 게임 ${a.v}판`],
  lolwin: ['승리왕', (a) => `롤 ${a.n ? `${a.n}판 중 ` : ''}${Math.round(a.v * 100)}% 승리`],
  kda: ['KDA왕', (a) => `롤 ${a.n ? `${a.n}판 ` : ''}KDA ${round1(a.v)}`],
  aram: ['칼바람 단골', (a) => `칼바람 ${a.v}판`],
  steam: ['스팀 붙박이', (a) => `스팀 ${hours(a.v)}`],
  active: ['개근', (a) => `7일 중 ${a.v}일`],
  night: ['새벽반', (a) => `자정부터 6시 사이 ${a.v}판`],
  duo: ['단짝', (a) => `같이 ${a.v}판`],
};
function awards(d, by) {
  if (!d.awards.length) return '';
  return `<section class="t-card u-aw">${head('이번 주 상', '최근 7일')}<ul>${d.awards.map((a) => {
    const [name, say] = AWARD[a.k], ps = a.ids.map((id) => by.get(id));
    return `<li><span class="u-faces">${ps.map((p) => face(p, d)).join('')}</span><div><em>${name}</em><b>${ps.map((p) => esc(p.name)).join(', ')}</b><small>${say(a)}</small></div></li>`;
  }).join('')}</ul></section>`;
}

const COUNT = ['', '', '', '셋', '넷', '다섯', '여섯', '일곱', '여덟'];
/** 소식 한 줄의 제목과 설명 */
function newsText(n, by) {
  const names = (ids) => ids.map((id) => `<b>${esc(by.get(id)?.name ?? '')}</b>`).join(', ');
  if (n.k === 'meet' && n.g === 'lol') return [`${names(n.ids)} 롤 ${n.n}판`, n.won == null ? '' : `같은 편으로 ${n.won}승 ${n.n - n.won}패`];
  if (n.k === 'play') return [`${names(n.ids)} 같은 날 <b>${esc(n.who)}</b>`, `합쳐서 ${hours(n.n)}`];
  if (n.k === 'start') return [`${names(n.ids)} <b>${esc(n.who)}</b> 시작`, `첫날 ${hours(n.n)}`];
  if (n.k === 'gear') return [`${n.who ? `<b>${esc(n.who)}</b>` : names(n.ids)} ${esc(tidy(n.lines[0]))}`, [...n.lines.slice(1).map((x) => esc(tidy(x))), n.n > n.lines.length ? `그 밖에 ${n.n - n.lines.length}개` : ''].filter(Boolean).join('<br>')];
  if (n.k === 'tier') return [`${names(n.ids)} ${n.tier.map((x) => esc(tierName(tftTier(x)))).join('에서 ')}`, `${TABLE[n.g].short} 승급`];
  if (n.k === 'meet') return [`${names(n.ids)} 롤토체스 ${n.n}판`, n.sweep ? `친구 ${COUNT[n.sweep.length]}이 ${n.sweep.join(', ')}등` : n.best ? `가장 여러 번 앞선 사람 ${names(n.best.ids)}, ${n.best.n}판` : ''];
  if (n.k === 'lv') return [`<b>${esc(n.who)}</b> ${n.n} 레벨 도착`, ''];
  if (n.k === 'firsts') return [`${names(n.ids)} 하루에 1등 ${n.n}번`, ''];
  return [`${md(n.d)} 메달`, [n.maple ? `메이플 ${names(n.maple.ids)} 경험치 ${eok(n.maple.v)}` : '', n.tft ? `롤토체스 ${names(n.tft.ids)} 평균 ${round1(n.tft.v)}등` : '', n.lol ? `롤 ${names(n.lol.ids)} KDA ${round1(n.lol.v)}` : '', n.steam ? `스팀 ${names(n.steam.ids)} ${hours(n.steam.v)}` : ''].filter(Boolean).join('<br>')];
}

function newsItem(n, d, by, ui, now) {
  const id = newsId(n), t = d.talk[n.key], [title, sub] = newsText(n, by);
  const open = ui.talk === id, pick = ui.react === id;
  const chip = (e) => `<button type="button" class="u-rx" data-key="us:rx:${id}:${e}" aria-pressed="${t.mine.includes(e)}" aria-label="${REACT_NAMES[e]}${t.reacts[e] ? ` ${t.reacts[e]}` : ''}">${d.emojis[e]}${t.reacts[e] ? `<span>${t.reacts[e]}</span>` : ''}</button>`;
  const used = d.emojis.map((_, e) => e).filter((e) => t.reacts[e]);
  const icon = n.k === 'medal' ? `<span class="u-ic">${TROPHY}</span>` : `<span class="u-faces">${n.ids.slice(0, 3).map((x) => face(by.get(x), d)).join('')}</span>`;
  return `<li class="u-n">${icon}<div class="u-tx"><p>${title}</p>${sub ? `<small>${sub}</small>` : ''}`
    + `<div class="u-act">${used.map(chip).join('')}<button type="button" class="u-rx add" data-key="us:pick:${id}" aria-expanded="${pick}" aria-label="반응 달기" title="반응 달기">${SMILE}</button>`
    + `<button type="button" class="u-rx add" data-key="us:talk:${id}" aria-expanded="${open}" aria-label="댓글 ${t.comments.length}개" title="댓글">${TALK}${t.comments.length ? `<span>${t.comments.length}</span>` : ''}</button></div>`
    + `${pick ? `<div class="u-pick" role="group" aria-label="반응 고르기">${d.emojis.map((_, e) => chip(e)).join('')}</div>` : ''}`
    + `${open ? `<div class="u-talk">${t.comments.map((c) => `<p><span>${esc(c.text)}</span><time>${ago(c.at, now)}</time>${c.mine || d.canEdit ? `<button type="button" data-key="us:del:${c.id}">지우기</button>` : ''}</p>`).join('')}`
      + `<form data-us="${id}"><input data-key="us:text:${id}" maxlength="${d.commentMax}" placeholder="익명으로 한마디" aria-label="익명 댓글" autocomplete="off" value="${esc(ui.draft?.[id] ?? '')}"><button type="submit">달기</button></form></div>` : ''}`
    + `${ui.err?.id === id ? `<p class="u-err" role="alert">${esc(ui.err.text)}</p>` : ''}</div><time>${ago(Math.min(n.at, now), now)}</time></li>`;
}

/** 접었을 때의 줄: 메달은 가장 새 날만 (지난 메달은 다 보기에). 밀려난 승급은 메달 자리로 (서버 crew.ts fitNews 와 같은 규칙) */
function firstNews(all) {
  const medal = all.find((n) => n.k === 'medal'), pool = all.filter((n) => n.k !== 'medal' || n === medal);
  const out = pool.slice(0, NEWS_SHOWN);
  for (const n of pool.slice(NEWS_SHOWN).filter((x) => x.k === 'tier')) {
    const i = out.findLastIndex((x) => x.k === 'medal');
    if (i < 0) break;
    out.splice(i, 1);
    out.push(n);
  }
  return out;
}

function news(d, by, ui, now) {
  if (!d.news.length) return `<section class="t-card">${head('소식')}<p class="u-how">최근 7일 소식 없음. 게임을 하면 자동으로 올라옴</p></section>`;
  const first = firstNews(d.news), list = ui.news ? d.news : first;
  return `<section class="t-card u-news">${head('소식', '반응과 댓글은 익명')}<ol>${list.map((n) => newsItem(n, d, by, ui, now)).join('')}</ol>`
    + `${d.news.length > first.length ? `<button type="button" class="h-less" data-key="news">${ui.news ? '접기' : `소식 ${d.news.length}개 다 보기`}</button>` : ''}</section>`;
}

const COLS = [
  { k: 'medal', name: '메달', val: medals, txt: (p) => `${medals(p)}` },
  { k: 'active', name: '한 날', val: (p) => p.active, txt: (p) => `${p.active}일` },
  { k: 'exp', name: '번 경험치', val: (p) => p.exp, txt: (p) => eok(p.exp) },
  { k: 'games', name: '롤체 판', val: (p) => p.tft?.games ?? null, txt: (p) => `${p.tft.games}판` },
  { k: 'avg', name: '평균 등수', low: true, val: (p) => p.tft?.avg ?? null, txt: (p) => `${round1(p.tft.avg)}등` },
  { k: 'top4', played: true, name: '4등 안', val: (p) => (p.tft?.avg ? p.tft.top4 : null), txt: (p) => `${p.tft.top4}번` },
  { k: 'firsts', played: true, name: '1등', val: (p) => (p.tft?.avg ? p.tft.firsts : null), txt: (p) => `${p.tft.firsts}번` },
  { k: 'lol', name: '롤 판', val: (p) => p.lol?.games ?? null, txt: (p) => `${p.lol.games}판` },
  { k: 'win', played: true, name: '롤 승', val: (p) => p.lol?.wins ?? null, txt: (p) => `${p.lol.wins}승` },
  { k: 'kda', name: 'KDA', val: (p) => p.lol?.kda ?? null, txt: (p) => round1(p.lol.kda) },
  { k: 'steam', name: '스팀', val: (p) => p.steam ?? null, txt: (p) => hours(p.steam) },
  { k: 'loa', name: '로아 레벨', val: (p) => p.loa ?? null, txt: (p) => (p.loa ? `+${p.loa}` : '0') },
];
const fill = (n, full) => (n ? round1(Math.min(1, 0.35 + n / full)) : 0);
/** 줄마다 [칸 모양, 이름, 0~1 값, 말] */
const LANES = {
  maple: ['m', (x) => (x.maple > 0 ? round1(0.35 + 0.65 * x.maple) : 0), () => '메이플'],
  tft: ['t', (x) => fill(x.tft, 10), (x) => `롤토체스 ${x.tft}판`],
  lol: ['l', (x) => fill(x.lol, 10), (x) => `롤 ${x.lol}판`],
  steam: ['s', (x) => fill(x.steam, 240), (x) => `스팀 ${hours(x.steam)}`],
  loa: ['o', (x) => fill(x.loa, 20), (x) => `로아 +${x.loa}`],
};
/** 방이 하는 게임만 줄로 */
const lanesOf = (d) => Object.keys(LANES).filter((g) => Object.values(d.members).some((m) => m.game === g));
/** 하루 한 칸, 그 사람이 한 게임마다 한 줄, 진할수록 많이 */
const strip = (p, all) => {
  const lanes = all.filter((g) => p.days.some((x) => x[g] > 0));
  return !lanes.length ? '' : `<span class="u-days" role="img" aria-label="7일 중 ${p.active}일 게임">${p.days.map((x) => `<i title="${[md(x.d), ...lanes.filter((g) => x[g] > 0).map((g) => LANES[g][2](x))].join(' ')}">${lanes.map((g) => `<u class="${LANES[g][0]}" style="--v:${LANES[g][1](x)}"></u>`).join('')}</i>`).join('')}</span>`;
};
/** 지난 판들이 있던 시각 (KST). 판이 적으면 서버가 안 보냄 */
function clock(d) {
  if (!d.hours) return '';
  const most = Math.max(...d.hours), peak = d.hours.flatMap((n, h) => (n === most ? [`${h}시`] : [])).join(', ');
  const say = `지난 7일 롤토체스와 롤, ${peak}에 ${most}판으로 최다`;
  return `<div class="u-clock"><div role="img" aria-label="${say}">${d.hours.map((n, h) => `<i title="${h}시 ${n}판"${n === most ? ' class="top"' : ''} style="--v:${n ? round1(0.2 + 0.8 * n / most) : 0}"></i>`).join('')}</div>`
    + `<p aria-hidden="true"><span>0시</span><span>6시</span><span>12시</span><span>18시</span></p><small>${say}</small></div>`;
}
/** 더 보기는 새로고침해도 그대로 (이 탭, 방마다) */
function openBoard(ui) {
  const key = `us:board:${code()}`;
  try {
    ui.board ??= sessionStorage.getItem(key) === '1';
    sessionStorage.setItem(key, ui.board ? '1' : '');
  } catch { /* 저장을 막은 브라우저: 이 화면 동안만 */ }
  return Boolean(ui.board);
}
function board(d, ui, mine) {
  // 아무도 값이 없거나 모두 0인 열은 뺌. 판을 했는데 0번, 0승인 것은 (played) 기록이라 둠
  const cols = COLS.filter((c) => d.people.some((p) => c.val(p) || (c.played && c.val(p) != null)));
  // 한 명만 남으면 접지 않음
  const lanes = lanesOf(d).filter((g) => d.people.some((p) => p.days.some((x) => x[g] > 0))), rest = d.people.length - PEOPLE_SHOWN, open = openBoard(ui) || rest === 1;
  return `<section class="u-board${open ? ' open' : ''}"><div class="h-hd"><h2>지표</h2><span>최근 7일${cols.length > 1 && d.people.length > 1 ? ', 머리를 누르면 그 순서' : ''}</span>${d.canGroup ? `<button type="button" class="u-group" data-key="people" aria-label="같은 사람 묶기" title="같은 사람 묶기">${GROUP}</button>` : ''}</div>${clock(d)}${!cols.length ? '<p class="h-say">게임을 하면 여기에 쌓임</p>' : table(cols, d.people, ui.sort, (p) => `${face(p, d)}<span>${esc(p.name)}${p.members.some((id) => mine.has(id)) ? ME : ''}${strip(p, lanes)}</span>`)}`
    + `${rest > 1 && cols.length ? `<button type="button" class="h-less u-more" data-key="board" aria-expanded="${open}">${open ? '접기' : `${rest}명 더 보기`}</button>` : ''}`
    + `${lanes.length ? `<p class="t-key">${lanes.map((g) => `<span><i class="u-dot ${LANES[g][0]}"></i>${TABLE[g].short}</span>`).join('')}<span>한 칸이 하루, 오른쪽이 오늘</span></p>` : ''}</section>`;
}

/** 게임이 바뀌어도 그대로인 버릇 (src/derive/across.ts). [높은 쪽, 낮은 쪽, 재는 것, 글] */
const part = (v) => `${Math.round(v * 100)}%`;
const ACROSS = {
  night: ['새벽까지 하는 사람', '새벽에는 안 하는 사람', '한 번 앉아 새벽 2시를 넘긴 비율', part],
  weekend: ['주말에 몰아 하는 사람', '평일에 더 하는 사람', '주말에 앉은 비율', part],
  long: ['오래 앉는 사람', '짧게 끊는 사람', '한 번 앉으면', (v) => `${round1(v)}판`],
  well: ['한 우물 파는 사람', '이것저것 하는 사람', '가장 많이 한 챔피언이나 게임의 몫', part],
};
function across(d, by) {
  const list = (d.across ?? []).filter((a) => by.has(a.id));
  if (!list.length) return '';
  return `<section class="t-card u-ac">${head('게임이 바뀌어도 그대로', '받은 기록 전체')}<ul>${list.map((a) => {
    const [up, down, what, say] = ACROSS[a.k], p = by.get(a.id);
    return `<li>${face(p, d)}<div><b>${esc(p.name)}</b><em>${a.up ? up : down}</em><small>${what}</small><p>${a.of.map((x) => `<span>${TABLE[x.g].short} <b>${say(x.v)}</b><small>친구 평균 ${say(x.avg)}</small></span>`).join('')}</p></div></li>`;
  }).join('')}</ul></section>`;
}

/** mine = 내가 고른 나의 멤버 id */
export function usHome(d, ui, now = Date.now(), mine = new Set()) {
  if (!d) return '<div class="h-in u-wait" role="status">불러오는 중</div>';
  if (d.error) return '<div class="h-in u-wait"><p>불러오지 못함</p><button type="button" class="h-less" data-key="us:retry">다시 받기</button></div>';
  const by = new Map(d.people.map((p) => [p.id, p]));
  const right = awards(d, by) + discordCard(d.discord, (id) => (by.has(id) ? { name: by.get(id).name, face: face(by.get(id), d) } : null)) + across(d, by);
  // 혼자면 메달과 상이 없음
  const add = d.people.length === 1 && state.room?.canEdit ? '<div class="u-alone"><p>둘부터 메달과 상이 나옴</p><button type="button" class="h-btn" data-key="add">친구 추가</button></div>' : '';
  return `<div class="u-top">${podium(d)}</div><div class="h-in">${dayCard(ui.know, ui.err)}<div class="t-grid${right ? '' : ' solo'}">${news(d, by, ui, now)}${right ? `<div class="l-side">${right}</div>` : ''}</div>${add}${board(d, ui, mine)}</div>`;
}
