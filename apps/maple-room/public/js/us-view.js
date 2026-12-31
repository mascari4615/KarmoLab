// 「우리」 화면 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-us.test.ts). 받기와 누르기는 us.js, 모양은 css/us.css
// - 재료 = GET /api/rooms/:code/crew (src/crew.ts). 게임 점수는 섞지 않고 메달, 상, 소식으로만 게임을 가로지름
// - 기간 = 최근 7일, 한 달 (주소 ?p=YYYY-MM), 한 해 (?p=YYYY, 순서가 달라 year-view.js). 순서: 친구마다 가장 많이 한 것 (누르면 그 사람의 명장면), 이야깃거리, 큰 숫자 넷, 게임별 순위, 소식 (최근 7일만, 반응과 익명 댓글), 상
// - 게임별 순위에는 그 게임을 한 친구만. 다섯 게임을 열로 둔 친구 표는 안 함 (모두가 다섯 게임을 하지 않음)
import { townOf } from './towns.js';
import { deepHash, esc, roomHash, state } from './core.js';
import { faceAvatar, poseOf } from './face.js';
import { head, ME } from './home-view.js';
import { ago, eok, md, tidy } from './format.js';
import { dayCard } from './know-view.js';
import { TABLE } from './games.js';
import { hours } from './steam-view.js';
import { discordCard } from './discord-view.js';
import { monthIn, QUEUE, snapButton, stories, whenOf, whoHash, whoPage } from './story-view.js';
import { yearPage } from './year-view.js';
import { tftTier, tierName } from './tier.js';

const TROPHY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a4 4 0 0 0 3 4M17 6h3v1a4 4 0 0 1-3 4"/></svg>';
const TALK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z"/></svg>';
const SMILE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/></svg>';
const REACT_NAMES = ['최고', '웃김', '불탐', '박수', '놀람', '슬픔'];
const NEWS_SHOWN = 6;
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
const face = (p, d) => faceAvatar(figure(p, d));

const DAY = ['일', '월', '화', '수', '목', '금', '토'];
export const monthName = (m, now) => `${m.slice(0, 4) === new Date(now + 9 * 3600e3).toISOString().slice(0, 4) ? '' : `<small>${m.slice(0, 4)}년</small> `}${Number(m.slice(5))}월`;
export const step = (m, n) => { const [y, k] = m.split('-').map(Number); return new Date(Date.UTC(y, k - 1 + n, 1)).toISOString().slice(0, 7); };
const at = (m) => `${roomHash()}${m ? `?p=${m}` : ''}`;
/** 같은 사람 묶기 */
const groupButton = (d) => (d.canGroup ? `<button type="button" class="u-group" data-key="people" aria-label="같은 사람 묶기" title="같은 사람 묶기">${GROUP}</button>` : '');

/** 제목 줄: 기간, 앞뒤 달, 같이 논 날 */
function title(d, now) {
  const { month, year, first, last, was, partial } = d.when, met = d.period.met.length, asked = month ?? year;
  // 끝에 닿아도 자리는 그대로: 제목이 안 움직이고 키보드 초점이 남음
  const arrow = (m, name, sign, on) => `<a class="u-ar"${on ? ` href="${at(m)}"` : ' role="link" aria-disabled="true" tabindex="-1"'} data-key="us:go:${name}" aria-label="${name}" title="${name}">${sign}</a>`;
  const gap = was === undefined ? null : met - was, prev = month ? `${Number(step(month, -1).slice(5))}월` : year ? `${year - 1}년` : '', going = asked === last.slice(0, asked?.length);
  const sub = !asked ? `${md(d.from)}부터 ${md(d.to)}까지` : gap === null ? (going ? `${md(d.to)}까지` : '') : going ? `${prev}은 같은 날까지 ${was}일` : gap ? `${prev}보다 ${Math.abs(gap)}일 ${gap > 0 ? '많음' : '적음'}` : `${prev}와 같음`;
  const move = (n, name, sign) => (month ? arrow(step(month, n), `${name} 달`, sign, n < 0 ? month > first : month < last) : year ? arrow(String(Number(year) + n), `${name} 해`, sign, n < 0 ? year > first.slice(0, 4) : year < last.slice(0, 4)) : '');
  return `<div class="h-in u-hd">${move(-1, '앞', '‹')}<h1>${month ? monthName(month, now) : year ? `${year}년` : '최근 7일'}</h1>${move(1, '다음', '›')}`
    + `<p>${d.people.length > 1 && met ? `<b>${met}일을 같이 놀았음</b>` : ''}<small>${[sub, partial ? `${year ? '앞쪽' : '달 초'} 기록이 없는 친구가 있음` : ''].filter(Boolean).join('<br>')}</small></p>`
    + `<nav aria-label="기간"><a href="${at('')}" data-key="us:go:week"${asked ? '' : ' aria-current="page"'}>주</a><a href="${at(month ?? monthIn(year, first, last))}" data-key="us:go:month"${month ? ' aria-current="page"' : ''}>달</a><a href="${at(year ?? (month ?? last).slice(0, 4))}" data-key="us:go:year"${year ? ' aria-current="page"' : ''}>해</a></nav>${d.period.lineup.length ? snapButton : ''}${groupButton(d)}</div>`;
}

/** 칸의 큰 수와 설명 */
const PANEL = {
  maple: (x) => [eok(x.v), '메이플 경험치'],
  lol: (x) => [`${x.v}판`, x.of ? `롤, ${esc(x.of)} ${x.ofN}판` : '롤'],
  tft: (x) => [`${x.v}판`, `롤토체스${x.avg ? `, 평균 ${round1(x.avg)}등` : ''}`],
  steam: (x) => [hours(x.v), x.of ? `${esc(x.of)}${x.ofN < x.v ? ` ${hours(x.ofN)}` : ''}` : '스팀'],
  loa: (x) => [`+${x.v}`, '로아 레벨'],
};
/** 친구마다 가장 많이 한 것 한 칸. 메달이 혼자 가장 많은 사람만 넓고 강조색 */
function lineup(d, by, mine) {
  const list = d.period.lineup.filter((x) => by.has(x.id));
  if (!list.length) return `<p class="h-in u-none">${d.when.month ? '이 달' : '최근 7일'} 기록 없음</p>`;
  const [one, two] = list.map((x) => medals(by.get(x.id))), lead = list.length > 1 && one > two;
  const idle = d.people.filter((p) => !list.some((x) => x.id === p.id));
  const rows = list.length > 7 ? 2 : 1;
  return `<ul class="u-line${lead ? ' lead' : ''}${rows > 1 ? ' two' : ''}" style="--n:${Math.ceil(list.length / rows)}" aria-label="친구마다 가장 많이 한 게임">${list.map((x, i) => {
    const p = by.get(x.id), m = figure(p, d), [v, say] = PANEL[x.g](x), char = x.g === 'maple' && m.game === 'maple' && m.image;
    return `<li class="g-${x.g}"><a href="${whoHash(p.members[0], d.when.month)}" data-key="us:who:${p.members[0]}" aria-label="${esc(p.name)} 명장면 보기"></a>${x.g === 'maple' ? `<img class="bg" src="${townOf(state.room?.members.find((q) => q.id === m.id)?.series?.at(-1)?.lv)}" alt="">` : x.art ? `<img class="bg${x.g === 'steam' && list.length > 3 ? ' tall' : ''}" src="${esc(x.art)}" alt="">` : `<span class="fc">${face(p, d)}</span>`}${char ? `<img class="ch" src="${esc(m.image + poseOf(m))}" alt="">` : ''}`
      + `<div><b>${esc(p.name)}${p.members.some((id) => mine.has(id)) ? ME : ''}</b><strong>${v}</strong><small>${say}</small>${lead && !i ? `<small>메달 ${one}개로 1등</small>` : ''}</div></li>`;
  }).join('')}</ul>${idle.length ? `<p class="h-in u-idle">기록 없음: ${idle.map((p) => esc(p.name)).join(', ')}</p>` : ''}`;
}

/** 큰 숫자: [이름, 값, 설명] */
const BEST = {
  duo: (x, n) => ['같은 편일 때 롤 승률', `${Math.round(x.w / x.n * 100)}%`, `${n(x.ids)}, ${x.n}판`],
  rival: (x, n) => ['롤토체스 같은 판 맞대결', `${x.a} : ${x.b}`, `${n([x.ids[0]])} : ${n([x.ids[1]])}`],
  long: (x, n, far) => ['가장 오래 같이 논 날', hours(x.ms / 60e3), `${far ? `${Number(x.d.slice(5, 7))}월 ` : ''}${Number(x.d.slice(8))}일 ${DAY[new Date(`${x.d}T00:00:00Z`).getUTCDay()]}요일, ${x.ids.length > 2 ? `${COUNT[x.ids.length] ?? `${x.ids.length}명`}이` : n(x.ids)} ${x.of.map((g) => TABLE[g].short).join(', ')}`],
  kills: (x, n) => ['롤 한 판 최다 처치', `${x.v}킬`, `${n(x.ids)}${QUEUE[x.q] ? `, ${QUEUE[x.q]}` : ''}`],
  exp: (x, n) => ['번 경험치', eok(x.v), `${n(x.ids)}, 메이플`],
  steam: (x, n) => ['스팀 한 시간', hours(x.v), n(x.ids)],
  games: (x, n) => ['롤과 롤토체스', `${x.v}판`, n(x.ids)],
  loa: (x, n) => ['오른 아이템 레벨', `+${x.v}`, `${n(x.ids)}, 로아`],
};
/** 이 사람들의 그 게임 상세로. ids = 사람 id, 둘째는 같이 있던 (견줄) 친구 */
const deepOf = (d, by, g, ids) => {
  const at = ids.slice(0, 2).map((id) => by.get(id)?.members.find((m) => d.members[m]?.game === g));
  return at[0] ? deepHash(g, at[0], { t: whenOf(d) || 'w', f: at[1] }) : '';
};
const goTo = (to, html) => (to ? `<a class="dp-row" href="${esc(to)}" data-key="deep:open">${html}</a>` : html);
const GAME = { duo: 'lol', rival: 'tft', kills: 'lol', exp: 'maple', steam: 'steam', loa: 'loa' };
const namesOf = (by) => (ids) => ids.map((id) => esc(by.get(id)?.name ?? '')).join(', ');
function best(d, by) {
  const names = namesOf(by);
  return !d.period.best.length ? '' : `<dl class="u-best">${d.period.best.map((x) => { const [what, v, say] = BEST[x.k](x, names, d.when.year); return `<div><dt>${goTo(GAME[x.k] ? deepOf(d, by, GAME[x.k], x.k === 'duo' || x.k === 'rival' ? x.ids : x.ids.slice(0, 1)) : '', what)}</dt><dd><strong>${v}</strong><b>${say}</b></dd></div>`; }).join('')}</dl>`;
}

/** 게임마다 재는 것과 값 */
const RANK = {
  lol: ['승률', (x) => `${Math.round(x.v * 100)}%`], tft: ['평균 등수', (x) => `${round1(x.v)}등`], maple: ['경험치', (x) => eok(x.v)], steam: ['시간', (x) => hours(x.v)], loa: ['레벨', (x) => `+${x.v}`],
};
/** 게임마다 그 게임을 한 친구끼리의 순위 */
function ranks(d, by, mine) {
  return !d.period.ranks.length ? '' : `<div class="u-ranks">${d.period.ranks.map(({ g, list }) => {
    const few = list.some((x) => x.at === null) && list.some((x) => x.at !== null);
    return `<section><h2><img src="img/scene/icon-${g}" alt="">${TABLE[g].short}<small>${RANK[g][0]}${d.since?.[g] ? `, ${md(d.since[g])}부터` : ''}</small></h2><ol>${list.map((x) => {
      const p = by.get(x.id);
      return `<li${x.at === 1 ? ' class="top"' : x.at === null && few ? ' class="few"' : ''}><i>${x.at ?? ''}</i><span>${goTo(deepOf(d, by, g, [x.id]), esc(p.name))}${p.members.some((id) => mine.has(id)) ? ME : ''}${x.won ? `<em>달 1등 ${x.won}번</em>` : ''}</span>${x.n ? `<small>${x.n}판</small>` : ''}<b>${RANK[g][1](x)}</b></li>`;
    }).join('')}</ol></section>`;
  }).join('')}</div>`;
}

const AWARD = {
  exp: ['성장왕', (a) => `번 경험치 ${eok(a.v)}`],
  top4: ['순방왕', (a) => `${a.n ? `${a.n}판 중 ` : ''}4등 안 ${Math.round(a.v * 100)}%`],
  firsts: ['1등 사냥꾼', (a) => `1등 ${a.v}번`],
  streak: ['연속 순방', (a) => `${a.v}판 내리 4등 안`],
  games: ['판수왕', (a) => `라이엇 게임 ${a.v}판`],
  lolwin: ['승리왕', (a) => `롤 ${a.n ? `${a.n}판 중 ` : ''}${Math.round(a.v * 100)}% 승리`],
  kda: ['KDA왕', (a) => `롤 ${a.n ? `${a.n}판 ` : ''}KDA ${round1(a.v)}`],
  aram: ['칼바람 단골', (a) => `칼바람 ${a.v}판`],
  steam: ['스팀 붙박이', (a) => `스팀 ${hours(a.v)}`],
  active: ['개근', (a, days) => `${days}일 중 ${a.v}일`],
  night: ['새벽반', (a) => `자정부터 6시 사이 ${a.v}판`],
  duo: ['단짝', (a) => `같이 ${a.v}판`],
};
function awards(d, by) {
  if (!d.awards.length) return '';
  return `<section class="t-card u-aw">${head('상', d.when.month ? `${Number(d.when.month.slice(5))}월` : d.when.year ? `${d.when.year}년` : '최근 7일')}<ul>${d.awards.map((a) => {
    const [name, say] = AWARD[a.k], ps = a.ids.map((id) => by.get(id));
    return `<li><span class="u-faces">${ps.map((p) => face(p, d)).join('')}</span><div><em>${name}</em><b>${ps.map((p) => esc(p.name)).join(', ')}</b><small>${say(a, (Date.parse(d.to) - Date.parse(d.from)) / 86400e3 + 1)}</small></div></li>`;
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

const reactChip = (id, t, d, e) => `<button type="button" class="u-rx" data-key="us:rx:${id}:${e}" aria-pressed="${t.mine.includes(e)}" aria-label="${REACT_NAMES[e]}${t.reacts[e] ? ` ${t.reacts[e]}` : ''}">${d.emojis[e]}${t.reacts[e] ? `<span>${t.reacts[e]}</span>` : ''}</button>`;
/** 반응과 댓글 단추. always = 댓글이 늘 펼쳐져 있음 */
function talkBar(id, t, d, ui, always) {
  const open = ui.talk === id, pick = ui.react === id;
  const chip = (e) => reactChip(id, t, d, e);
  const used = d.emojis.map((_, e) => e).filter((e) => t.reacts[e]);
  return `${used.map(chip).join('')}<button type="button" class="u-rx add" data-key="us:pick:${id}" aria-expanded="${pick}" aria-label="반응 달기" title="반응 달기">${SMILE}</button>`
    + (always ? '' : `<button type="button" class="u-rx add" data-key="us:talk:${id}" aria-expanded="${open}" aria-label="댓글 ${t.comments.length}개" title="댓글">${TALK}${t.comments.length ? `<span>${t.comments.length}</span>` : ''}</button>`);
}
/** 반응 고르기와 실패한 까닭 */
const talkTail = (id, t, d, ui) => `${ui.react === id ? `<div class="u-pick" role="group" aria-label="반응 고르기">${d.emojis.map((_, e) => reactChip(id, t, d, e)).join('')}</div>` : ''}${ui.err?.id === id ? `<p class="u-err" role="alert">${esc(ui.err.text)}</p>` : ''}`;
const talkBox = (id, t, d, ui, now) => `<div class="u-talk">${t.comments.map((c) => `<p><span>${esc(c.text)}</span><time>${ago(c.at, now)}</time>${c.mine || d.canEdit ? `<button type="button" data-key="us:del:${c.id}">지우기</button>` : ''}</p>`).join('')}`
  + `<form data-us="${id}"><input data-key="us:text:${id}" maxlength="${d.commentMax}" placeholder="익명으로 한마디" aria-label="익명 댓글" autocomplete="off" value="${esc(ui.draft?.[id] ?? '')}"><button type="submit">달기</button></form></div>`;

function newsItem(n, d, by, ui, now) {
  const id = newsId(n), t = d.talk[n.key], [title, sub] = newsText(n, by);
  const icon = n.k === 'medal' ? `<span class="u-ic">${TROPHY}</span>` : `<span class="u-faces">${n.ids.slice(0, 3).map((x) => face(by.get(x), d)).join('')}</span>`;
  return `<li class="u-n">${icon}<div class="u-tx"><p>${title}</p>${sub ? `<small>${sub}</small>` : ''}`
    + `<div class="u-act">${talkBar(id, t, d, ui, false)}</div>${talkTail(id, t, d, ui)}${ui.talk === id ? talkBox(id, t, d, ui, now) : ''}</div><time>${ago(Math.min(n.at, now), now)}</time></li>`;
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

/** 지난 판들이 있던 시각 (KST). 판이 적으면 서버가 안 보냄 */
function clock(d) {
  if (!d.hours) return '';
  const most = Math.max(...d.hours), peak = d.hours.flatMap((n, h) => (n === most ? [`${h}시`] : [])).join(', ');
  const say = `롤토체스와 롤, ${peak}에 ${most}판으로 최다`;
  return `<section class="t-card u-clock">${head('몇 시에 하나')}<div role="img" aria-label="${say}">${d.hours.map((n, h) => `<i title="${h}시 ${n}판"${n === most ? ' class="top"' : ''} style="--v:${n ? round1(0.2 + 0.8 * n / most) : 0}"></i>`).join('')}</div>`
    + `<p aria-hidden="true"><span>0시</span><span>6시</span><span>12시</span><span>18시</span></p><small>${say}</small></section>`;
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

/** 이야깃거리 묶음. 게임 하나의 기간 화면 (when-view.js) 도 씀 */
const storyKit = (d, ui, now, by) => ({ ...kitOf(d, by), id: newsId, bar: (id, t, always) => talkBar(id, t, d, ui, always), tail: (id, t) => talkTail(id, t, d, ui), box: (id, t) => talkBox(id, t, d, ui, now) });
export const storyPart = (d, ui, now, by) => stories(d, ui, now, storyKit(d, ui, now, by));
/** 이야깃거리와 명장면에 주는 이름, 얼굴, 캐릭터 */
export function kitOf(d, by) {
  return { name: (id) => by.get(id)?.name ?? '', face: (id) => (by.has(id) ? face(by.get(id), d) : ''), char: (id) => { const m = by.has(id) ? figure(by.get(id), d) : null; return m?.game === 'maple' && m.image ? m.image + poseOf(m) : ''; } };
}
/** 한 사람의 명장면 (?who=) */
export function usWho(d, ui, mine = new Set()) {
  if (!d) return '<div class="h-in u-wait" role="status">불러오는 중</div>';
  if (d.error) return `<div class="h-in u-wait"><p>${d.gone ? '이 방에 없는 친구' : '불러오지 못함'}</p>${d.gone ? `<a class="h-less" href="${roomHash()}">우리로 돌아가기</a>` : '<button type="button" class="h-less" data-key="us:retry">다시 받기</button>'}</div>`;
  return whoPage(d, ui, mine, kitOf(d, new Map(d.people.map((p) => [p.id, p]))));
}

/** mine = 내가 고른 나의 멤버 id */
export function usHome(d, ui, now = Date.now(), mine = new Set()) {
  if (!d) return '<div class="h-in u-wait" role="status">불러오는 중</div>';
  if (d.error) return '<div class="h-in u-wait"><p>불러오지 못함</p><button type="button" class="h-less" data-key="us:retry">다시 받기</button></div>';
  const by = new Map(d.people.map((p) => [p.id, p]));
  const month = Boolean(whenOf(d));
  const right = awards(d, by) + clock(d) + discordCard(d.discord, (id) => (by.has(id) ? { name: by.get(id).name, face: face(by.get(id), d) } : null)) + across(d, by);
  // 혼자면 메달과 상이 없음
  const add = d.people.length === 1 && state.room?.canEdit ? '<div class="u-alone"><p>둘부터 메달과 상이 나옴</p><button type="button" class="h-btn" data-key="add">친구 추가</button></div>' : '';
  const below = month ? (right ? `<div class="u-wide">${right}</div>` : '') : `${dayCard(ui.know, ui.err)}<div class="t-grid${right ? '' : ' solo'}">${news(d, by, ui, now)}${right ? `<div class="l-side">${right}</div>` : ''}</div>`;
  if (d.when.year) {
    const kit = { ...storyKit(d, ui, now, by), person: (id) => by.get(id), amount: (x) => PANEL[x.g](x), big: (x) => BEST[x.k](x, namesOf(by), true) };
    return yearPage(d, ui, now, kit, mine, { title: title(d, now), best: best(d, by), ranks: ranks(d, by, mine), below: below + add });
  }
  return `${title(d, now)}${lineup(d, by, mine)}<div class="h-in">${storyPart(d, ui, now, by)}${best(d, by)}${ranks(d, by, mine)}${below}${add}</div>`;
}
