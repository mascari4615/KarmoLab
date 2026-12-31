// 「우리」 의 이야깃거리와 한 사람의 명장면 글 (순수 함수, DOM 없음. 시험 src/screen-story.test.ts). 받기와 누르기는 us.js, 모양은 css/story.css
// - 재료 = GET /api/rooms/:code/crew 의 stories, GET /api/rooms/:code/crew/who (src/crew-stories.ts)
// - 이야깃거리 = 맨 앞 하나는 크게, 댓글을 펼친 채로. 나머지는 세 칸씩. 조용하면 있는 만큼만
// - 명장면 = 고른 것 하나가 큰 그림, 나머지는 아래 줄. 흑역사 끄기는 본인 확인한 사람에게만
import { code, deepHash, esc, roomHash, usAsk } from './core.js';
import { ago, eok, num } from './format.js';
import { TABLE } from './games.js';
import { josa, ME } from './home-view.js';
import { hours } from './steam-view.js';

const SEND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/></svg>';
export const QUEUE = { aram: '칼바람', solo: '솔로 랭크', flex: '자유 랭크', normal: '일반' };
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
const day = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
const long = (d) => `${day(d)} ${WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()]}요일`;
const gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);
const tenth = (n) => (Math.round(n * 10) / 10).toFixed(1);
const says = (...list) => list.filter(Boolean).join(', ');

/** 전 기록: 누구 것을 며칠 만에 */
const before = (x, name, say) => (!x.was.id ? `전 기록은 ${say(x.was.v)}` : `전 기록은 ${x.was.id === x.ids[0] ? '자기가 세운' : `${name(x.was.id)}의`} ${say(x.was.v)}, ${gap(x.was.d, x.d) ? `${gap(x.was.d, x.d)}일 만` : '같은 날'}`);
/** [큰 글자, 제목, 설명]. name = 사람 id 를 이름으로 */
const STORY = {
  kills: (x, name) => [`${x.v}킬`, `${josa(name(x.ids[0]), '이', '가')} 한 판 최고 기록을 갈아치움`, `${before(x, name, (v) => `${v}킬`)}. ${says(QUEUE[x.q], x.of)}`],
  deaths: (x, name) => [`${x.v}데스`, `${name(x.ids[0])}, 한 판 최다 데스를 새로 씀${x.won ? '. 그런데 이김' : ''}`, `${before(x, name, (v) => `${v}데스`)}. ${says(QUEUE[x.q], x.of)}`],
  ping: (x, name) => [`${x.v}번`, `${josa(name(x.ids[0]), '이', '가')} 한 판에 물음표 핑 ${x.v}번`, `평소에는 ${x.n ?? 0}번. ${before(x, name, (v) => `${v}번`)}`],
  exp: (x, name) => [eok(x.v), `${josa(name(x.ids[0]), '이', '가')} 하루 최고 경험치를 갈아치움`, `${before(x, name, eok)}. 메이플`],
  steam: (x, name) => [hours(x.v), `${josa(name(x.ids[0]), '이', '가')} 하루 스팀 최장 기록을 갈아치움`, `${before(x, name, hours)}. ${x.of ?? '스팀'}`],
  flip: (x, name) => [`${x.v} : ${x.to}`, `${josa(name(x.ids[0]), '이', '가')} ${josa(name(x.ids[1]), '을', '를')} 롤토체스 맞대결에서 뒤집음`, `${x.low[0]} : ${x.low[1]}로 밀리다 앞섬`],
  duo: (x, name) => [`${x.v}연승`, `${x.ids.map(name).join(', ')} 같은 편으로 ${x.v}연승`, says(x.was ? (x.v > x.was.v ? `이 방에서 가장 긴 연승, 전에는 ${x.was.v}연승` : `이 방 최장은 ${x.was.v}연승`) : '', '롤')],
  win: (x, name) => [`${x.v}연승`, `${josa(name(x.ids[0]), '이', '가')} 롤 ${x.v}연승`, x.of ? `가장 많이 쓴 챔피언은 ${x.of}` : ''],
  eighths: (x, name) => [`8등 ${x.v}번`, `${josa(name(x.ids[0]), '이', '가')} 롤토체스 8등을 ${x.v}번 연속`, ''],
  lose: (x, name) => [`${x.v}연패`, `${josa(name(x.ids[0]), '이', '가')} 롤 ${x.v}연패를 끊음`, x.n ? `그중 ${x.n}판은 같은 편 피해량 1등이었음` : ''],
  back: (x, name) => [`${x.v}일 만`, `${josa(name(x.ids[0]), '이', '가')} ${x.v}일 만에 다시 켬`, says(x.of, `그날 ${hours(x.n)}`)],
  pass: (x, name) => [x.g === 'maple' ? `Lv.${Math.floor(x.v)}` : num(x.v), `${josa(name(x.ids[0]), '이', '가')} ${josa(name(x.ids[1]), '을', '를')} ${TABLE[x.g].short} 레벨에서 앞지름`, x.ids.map((id, i) => { const v = i ? x.to : x.v; return `${name(id)} ${x.g === 'maple' ? (Math.floor(v * 100 + 1e-6) / 100).toFixed(2) : v}`; }).join(', ')],
};
export const storyText = (x, name) => STORY[x.s](x, name);
/** 보는 달이나 해. 최근 7일과 전체는 빈 글 */
export const whenOf = (d) => d.when.month ?? d.when.year ?? '';
/** 링크에는 편집 키를 안 넣음 */
export const storyLink = (id, d, x) => `${location.origin}${location.pathname}#${code()}?${whenOf(d) ? `p=${whenOf(d)}&` : ''}s=${id}&t=${x.d}`;
export const whoLink = (d) => `${location.origin}${location.pathname}#${code()}?who=${d.people.find((p) => p.id === d.id).members[0]}${whenOf(d) ? `&p=${whenOf(d)}` : d.when.week ? '&p=week' : ''}`;
/** 해에서 달로 옮길 때: 그해의 마지막 달, 기록 안에서 */
export const monthIn = (year, first, last) => (!year || `${year}-12` > last ? last : `${year}-12` < first ? first : `${year}-12`);
export const whoHash = (member, p) => `${roomHash()}?who=${member}${p ? `&p=${p}` : ''}`;

export const sendButton = (key, on) => `<button type="button" class="s-send" data-key="${key}">${SEND}${on ? '복사됨' : '보내기'}</button>`;
/** 보는 기간을 그림 한 장으로 (js/snap.js) */
export const snapButton = '<button type="button" class="s-send" data-key="snap"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m-5-4 5 5 5-5M5 20h14"/></svg>그림 저장</button>';
/** 그림: 챔피언이나 게임, 메이플은 그 캐릭터, 없으면 얼굴 */
export function artOf(x, ids, kit) {
  if (x.vsArt && x.art) return `<img src="${esc(x.art)}" alt=""><img class="vs" src="${esc(x.vsArt)}" alt="">`;
  if (x.art) return `<img src="${esc(x.art)}" alt="">`;
  const image = x.g === 'maple' ? kit.char(ids[0]) : '';
  return `${x.g === 'maple' ? '<img class="field" src="img/scene/town-hene" alt="">' : ''}${image ? `<img class="ch" src="${esc(image)}" alt="">` : `<span class="fc">${ids.slice(0, 3).map(kit.face).join('')}</span>`}`;
}

/** 이야깃거리 한 장. kit.dated = 며칠 전 대신 날짜 */
export function storyCard(x, d, ui, now, kit, cls = '') {
  const id = kit.id(x), t = d.talk[x.key], [big, title, sub] = storyText(x, kit.name).map(esc), send = sendButton(`us:send:${id}`, ui.sent === id), last = t.comments.at(-1), when = `<time>${kit.dated ? day(x.d) : ago(Math.min(x.at, now), now)}</time>`;
  return `<article class="s-card${cls ? ` ${cls}` : ''}"><div class="p${x.vsArt ? ' two' : ''}">${artOf(x, x.ids, kit)}<strong>${big}</strong></div><div class="x"><h3>${title}</h3><p>${sub} ${when}</p>${last && ui.talk !== id ? `<q>${esc(last.text)}</q>` : ''}<div class="s-act">${kit.bar(id, t, false)}${send}</div>${kit.tail(id, t)}${ui.talk === id ? kit.box(id, t) : ''}</div></article>`;
}
/** kit = { name, face, char, id, bar, box } (us-view.js 가 소식과 같은 반응과 댓글을 줌) */
export function stories(d, ui, now, kit) {
  if (!d.stories?.length) return '';
  // 흑역사는 링크로 받았을 때만 크게
  const [one] = d.stories, lead = !SHAME[one.s] || kit.id(one) === usAsk().s ? one : null, rest = d.stories.filter((x) => x !== lead);
  const card = (x) => {
    if (x !== lead) return storyCard(x, d, ui, now, kit);
    const id = kit.id(x), t = d.talk[x.key], [big, title, sub] = storyText(x, kit.name).map(esc), send = sendButton(`us:send:${id}`, ui.sent === id), when = `<time>${ago(Math.min(x.at, now), now)}</time>`;
    return `<article class="s-lead"><div class="p${x.vsArt ? ' two' : ''}">${artOf(x, x.ids, kit)}<div><strong>${big}</strong><h3>${title}</h3><p>${sub}</p></div></div><div class="s-talk">${t.comments.length ? '' : '<p class="s-none">아직 댓글 없음</p>'}${kit.box(id, t)}<div class="s-act">${kit.bar(id, t, true)}${send}${when}</div>${kit.tail(id, t)}</div></article>`;
  };
  return `<section class="s-all" aria-label="이야깃거리"><div class="s-hd"><h2>이야깃거리</h2><small>반응과 댓글은 익명</small></div>${lead ? card(lead) : ''}${rest.length ? `<div class="s-grid">${rest.map(card).join('')}</div>` : ''}</section>`;
}

/** [큰 글자, 제목, 설명] */
const SCENE = {
  kills: (x) => [`${x.v}킬`, '한 판 최다 처치', says(day(x.d), x.of)],
  damage: (x) => [num(x.v), '한 판 최다 피해', says(day(x.d), x.of, x.n ? `같은 편 ${x.n}등` : '')],
  win: (x) => [`${x.v}연승`, x.of ? (x.n === x.v ? `롤, ${x.of}로만` : `롤, ${x.of} ${x.n}판`) : '롤', x.d === x.to ? `${day(x.d)} 하루에` : `${day(x.d)}부터 ${day(x.to)}까지`],
  firsts: (x) => [`1등 ${x.v}번`, '롤토체스, 하루에', `${day(x.d)}, 그날 평균 ${tenth(x.n)}등`],
  sweep: (x, name) => [`${x.v} : 0`, `${name(x.with)} 상대로 하루 맞대결 완승`, `${day(x.d)}, 롤토체스`],
  exp: (x) => [eok(x.v), '하루 최고 경험치', `${long(x.d)}, 메이플`],
  steam: (x) => [hours(x.v), '하루 스팀 최장', says(long(x.d), x.of)],
  loa: (x) => [`+${x.v}`, '로아에서 올린 레벨', `${day(x.d)}부터 ${day(x.to)}까지`],
};
export const isShame = (x) => Boolean(SHAME[x.s]);
const SHAME = {
  deaths: (x) => [`${x.v}데스`, says('한 판에', day(x.d), x.of)], ping: (x) => [`물음표 핑 ${x.v}번`, says('한 판에', day(x.d), x.of)],
  eighths: (x) => [`8등 ${x.v}번 연속`, `롤토체스, ${day(x.d)}`], lose: (x) => [`${x.v}연패`, `롤, ${day(x.d)}까지`],
};
const clock = (at) => { const t = new Date(at + 9 * 3600e3); return `${t.getUTCHours()}시 ${t.getUTCMinutes()}분`; };

function board(x, d, kit) {
  const g = x.game;
  if (!g || g.list.length < 2) return '';
  const side = g.list[0].t;
  return `<ul class="s-seats" aria-label="같이 있던 친구">${g.list.map((p) => `<li${p.id === d.id ? ' class="me"' : ''}>${p.art ? `<img src="${esc(p.art)}" alt="${esc(p.of ?? '')}">` : kit.face(p.id)}<div><b>${esc(kit.name(p.id))}</b><span>${p.k} / ${p.d} / ${p.a}</span><small>${p.t === side ? `피해 ${p.dr}등` : '상대 편'}</small></div></li>`).join('')}</ul>`;
}

/** 한 사람. mine = 내가 고른 나의 멤버 id */
export function whoPage(d, ui, mine, kit) {
  const me = d.people.find((p) => p.id === d.id), at = me.members[0], own = me.members.some((id) => mine.has(id));
  const { month, year, week, last, first } = d.when, tab = (p, on, name) => `<a href="${whoHash(at, p)}" data-key="us:go:${p || 'all'}"${on ? ' aria-current="page"' : ''}>${name}</a>`;
  const titled = `<div class="h-in u-hd"><a class="u-ar" href="${roomHash()}${whenOf(d) ? `?p=${whenOf(d)}` : ''}" data-key="us:who:back" aria-label="우리로 돌아가기" title="우리로 돌아가기">‹</a><h1>${esc(me.name)}</h1>${own ? ME : ''}<p>${d.scenes.length ? `<b>명장면 ${d.scenes.length}개</b>` : ''}<small>${month ? `${Number(month.slice(5))}월` : year ? `${year}년` : week ? '최근 7일' : `기록이 시작된 ${Number(first.slice(0, 4)) === Number(last.slice(0, 4)) ? '' : `${first.slice(0, 4)}년 `}${Number(first.slice(5))}월부터`}</small></p>`
    + `<nav aria-label="기간">${tab('week', week, '주')}${tab(month ?? monthIn(year, first, last), month, '달')}${tab(year ?? (month ?? last).slice(0, 4), year, '해')}${tab('', !month && !year && !week, '전체')}</nav>${sendButton('us:send:who', ui.sent === 'who')}</div>`;
  const pick = d.scenes.find((x) => x.k === ui.scene) ?? d.scenes.find((x) => x.art || x.g === 'maple') ?? d.scenes[0], rest = d.scenes.filter((x) => x !== pick);
  const say = (x) => SCENE[x.k](x, kit.name).map(esc), top = '<i class="s-top">방 최고</i>';
  const hero = !pick ? '<p class="h-in u-none">이 기간 기록 없음</p>' : (() => {
    const [big, title, sub] = say(pick), g = pick.game, own1 = g?.list.find((p) => p.id === d.id);
    return `<div class="s-best" tabindex="-1">${artOf(pick, [d.id], kit)}<div class="h-in"><strong>${big}</strong><b>${title}${pick.top ? top : ''}</b><p>${g ? esc(says(`${day(pick.d)} ${clock(g.at)}`, QUEUE[g.q], pick.of, `${own1.k}킬 ${own1.d}데스 ${own1.a}어시`, `${Math.round(g.s / 60)}분`, g.won ? '이김' : '짐')) : sub}</p></div></div>`;
  })();
  const games = Object.keys(TABLE).flatMap((g) => { const m = me.members.find((id) => d.members[id]?.game === g), to = m && deepHash(g, m, { t: whenOf(d) || (week ? 'w' : '') }); return to ? [`<a class="h-btn" href="${esc(to)}" data-key="deep:open"><img src="img/scene/icon-${g}" alt="">${TABLE[g].short} 통계</a>`] : []; });
  const film = rest.length ? `<div class="s-hd"><h2>명장면</h2><small>누르면 위에 크게</small></div><ul class="s-film" style="--n:${Math.max(4, rest.length > 6 ? Math.ceil(rest.length / 2) : rest.length)}">${rest.map((x) => { const [big, title, sub] = say(x); return `<li><button type="button" data-key="us:scene:${x.k}">${artOf(x.tall ? { ...x, art: x.tall } : x, [d.id], kit)}<span><strong>${big}</strong><b>${title}${x.top ? top : ''}</b><small>${sub}</small></span></button></li>`; }).join('')}</ul>` : '';
  const score = (a, b) => (a === b ? '' : a > b ? '앞섬' : '밀림');
  const friends = d.friends.length ? `<section><div class="s-hd"><h2>친구와 ${own ? '나' : '사이'}</h2></div><table class="s-pals"><thead><tr><th scope="col"><span class="a-sr">친구</span></th><th scope="col">롤, 같은 편일 때 승률</th><th scope="col">롤토체스 맞대결</th></tr></thead><tbody>${d.friends.map((f) => {
    const p = d.people.find((y) => y.id === f.id);
    return `<tr><th scope="row"><a href="${whoHash(p.members[0], whenOf(d) || (week ? 'week' : ''))}" data-key="us:who:${p.members[0]}">${esc(p.name)}</a></th><td>${f.n ? `<b>${Math.round(f.w / f.n * 100)}%</b><small>${f.n}판</small>` : '<small>없음</small>'}</td><td>${f.a + f.b ? `<b${f.a > f.b ? ' class="up"' : ''}>${f.a} : ${f.b}</b><small>${score(f.a, f.b)}</small>` : '<small>없음</small>'}</td></tr>`;
  }).join('')}</tbody></table></section>` : '';
  const hint = d.sure ? '끄면 나만 봄' : own ? '<button type="button" class="s-link" data-key="claim">본인 확인하면 끌 수 있음</button>' : '';
  const shames = d.shames.length ? `<section><div class="s-hd"><h2>흑역사</h2><small>${hint}</small></div><ul class="s-bad">${d.shames.map((x) => {
    const [big, sub] = SHAME[x.s](x).map(esc);
    return `<li><b>${big}</b><small>${sub}</small>${d.sure ? `<button type="button" role="switch" aria-checked="${!x.quiet}" aria-label="${big} 보이기" data-key="us:quiet:${x.s}"></button>` : ''}</li>`;
  }).join('')}</ul>${ui.err?.id === 'quiet' ? `<p class="u-err" role="alert">${esc(ui.err.text)}</p>` : ''}</section>` : '';
  return `${titled}${hero}<div class="h-in">${pick ? board(pick, d, kit) : ''}${games.length ? `<div class="s-stat">${games.join('')}</div>` : ''}${film}${friends || shames ? `<div class="s-two">${friends}${shames}</div>` : ''}</div>`;
}
