// 「우리」 화면 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-us.test.ts). 받기와 누르기는 us.js, 모양은 css/us.css
// - 재료 = GET /api/rooms/:code/crew (src/crew.ts). 게임 점수는 섞지 않고 메달, 상, 소식으로만 게임을 가로지름
// - 순서: 메달 시상대, 소식 (반응과 익명 댓글), 상, 지표 표
import { esc } from './core.js';
import { faceAvatar } from './face.js';
import { head } from './home-view.js';
import { table } from './all-view.js';
import { ago, eok, md } from './format.js';

const TROPHY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a4 4 0 0 0 3 4M17 6h3v1a4 4 0 0 1-3 4"/></svg>';
const TALK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z"/></svg>';
const SMILE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/></svg>';
const REACT_NAMES = ['최고', '웃김', '불탐', '박수', '놀람', '슬픔'];
const NEWS_SHOWN = 6;
const round1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
const medals = (p) => p.medals.maple + p.medals.tft;
/** 화면에서 소식 하나를 부르는 짧은 이름 (열쇠 안의 종류_해시) */
export const newsId = (n) => n.key.split('|')[1].replace('crew:', '');

/** 사람의 그림: 메이플 캐릭터가 있으면 그것, 없으면 롤토체스 프로필 */
function figure(p, d) {
  const mine = p.members.map((id) => ({ id, series: [], ...d.members[id] }));
  return mine.find((m) => m.game === 'maple' && m.image) ?? mine.find((m) => m.image) ?? { ...mine[0], name: p.name };
}
const face = (p, d) => faceAvatar(figure(p, d), null);
const medalLine = (p) => [p.medals.maple ? `메이플 ${p.medals.maple}` : '', p.medals.tft ? `롤토체스 ${p.medals.tft}` : ''].filter(Boolean).join(', ');

function podium(d) {
  const got = d.people.filter((p) => medals(p) > 0);
  if (!got.length) return '';
  const place = (p) => 1 + got.filter((x) => medals(x) > medals(p)).length;
  const three = got.slice(0, 3);
  // 방 모두가 한 것
  const { games, meets, exp } = d.total ?? {};
  const week = [exp >= 1 ? `다 같이 번 경험치 ${eok(exp)}` : '', games ? `롤토체스 ${games}판` : '', meets ? `모인 자리 ${meets}번` : ''].filter(Boolean).join(', ');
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
  games: ['판수왕', (a) => `롤토체스 ${a.v}판`],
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

/** 소식 한 줄의 제목과 설명 */
function newsText(n, by) {
  const names = (ids) => ids.map((id) => `<b>${esc(by.get(id)?.name ?? '')}</b>`).join(', ');
  if (n.k === 'meet') return [`${names(n.ids)} 롤토체스 ${n.n}판`, n.best ? `가장 여러 번 앞선 사람 ${names(n.best.ids)}, ${n.best.n}판` : ''];
  if (n.k === 'lv') return [`<b>${esc(n.who)}</b> ${n.n} 레벨 도착`, ''];
  if (n.k === 'firsts') return [`${names(n.ids)} 하루에 1등 ${n.n}번`, ''];
  return [`${md(n.d)} 메달`, [n.maple ? `메이플 ${names(n.maple.ids)} 경험치 ${eok(n.maple.v)}` : '', n.tft ? `롤토체스 ${names(n.tft.ids)} 평균 ${round1(n.tft.v)}등` : ''].filter(Boolean).join('<br>')];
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

function news(d, by, ui, now) {
  if (!d.news.length) return `<section class="t-card">${head('소식')}<p class="u-how">최근 7일 소식 없음. 게임을 하면 자동으로 올라옴</p></section>`;
  const list = ui.news ? d.news : d.news.slice(0, NEWS_SHOWN);
  return `<section class="t-card u-news">${head('소식', '반응과 댓글은 익명')}<ol>${list.map((n) => newsItem(n, d, by, ui, now)).join('')}</ol>`
    + `${d.news.length > NEWS_SHOWN ? `<button type="button" class="h-less" data-key="news">${ui.news ? '접기' : `소식 ${d.news.length}개 다 보기`}</button>` : ''}</section>`;
}

const COLS = [
  { k: 'medal', name: '메달', val: medals, txt: (p) => `${medals(p)}` },
  { k: 'active', name: '한 날', val: (p) => p.active, txt: (p) => `${p.active}일` },
  { k: 'exp', name: '번 경험치', val: (p) => p.exp, txt: (p) => eok(p.exp) },
  { k: 'games', name: '롤체 판', val: (p) => p.tft?.games ?? null, txt: (p) => `${p.tft.games}판` },
  { k: 'avg', name: '평균 등수', low: true, val: (p) => p.tft?.avg ?? null, txt: (p) => `${round1(p.tft.avg)}등` },
  { k: 'top4', name: '4등 안', val: (p) => (p.tft?.avg ? p.tft.top4 : null), txt: (p) => `${p.tft.top4}번` },
  { k: 'firsts', name: '1등', val: (p) => (p.tft?.avg ? p.tft.firsts : null), txt: (p) => `${p.tft.firsts}번` },
];
/** 하루 한 칸: 위 = 메이플, 아래 = 롤토체스, 진할수록 많이 */
const strip = (p) => `<span class="u-days" role="img" aria-label="7일 중 ${p.active}일 게임">${p.days.map((x) => `<i title="${md(x.d)}${x.maple > 0 ? ' 메이플' : ''}${x.tft ? ` 롤토체스 ${x.tft}판` : ''}"><u class="m" style="--v:${x.maple > 0 ? round1(0.35 + 0.65 * x.maple) : 0}"></u><u class="t" style="--v:${x.tft ? round1(Math.min(1, 0.35 + x.tft / 10)) : 0}"></u></i>`).join('')}</span>`;
function board(d, ui) {
  // 아무도 값이 없는 열은 뺌
  const cols = COLS.filter((c) => d.people.some((p) => c.val(p) != null));
  return `<section class="u-board">${head('지표', '최근 7일, 머리를 누르면 그 순서')}${table(cols, d.people, ui.sort, (p) => `${face(p, d)}<span>${esc(p.name)}${strip(p)}</span>`)}`
    + '<p class="t-key"><span><i class="u-dot m"></i>메이플</span><span><i class="u-dot t"></i>롤토체스</span><span>한 칸이 하루, 오른쪽이 오늘</span></p></section>';
}

export function usHome(d, ui, now = Date.now()) {
  if (!d) return '<div class="h-in u-wait" role="status">불러오는 중</div>';
  if (d.error) return '<div class="h-in u-wait"><p>불러오지 못함</p><button type="button" class="h-less" data-key="us:retry">다시 받기</button></div>';
  const by = new Map(d.people.map((p) => [p.id, p]));
  const right = awards(d, by);
  return `<div class="u-top">${podium(d)}</div><div class="h-in"><div class="t-grid${right ? '' : ' solo'}">${news(d, by, ui, now)}${right}</div>${board(d, ui)}</div>`;
}
