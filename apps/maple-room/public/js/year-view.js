// 「우리」 의 한 해 화면 글 (순수 함수, DOM 없음. 시험 src/screen-year.test.ts). 받기와 누르기는 us.js, 모양은 css/year.css
// - 재료 = GET /api/rooms/:code/crew?p=YYYY 의 months, lines (src/crew-year.ts). 제목 줄, 큰 숫자, 순위, 상은 달 화면의 것 (us-view.js)
// - 순서: 올해의 장면 하나와 열두 달 (누르면 그달의 장면으로 바뀜), 이야깃거리, 큰 숫자 넷, 친구마다 한 해, 게임별 순위
// - 위에 크게 실린 일은 이야깃거리에 다시 안 나옴
import { esc, roomHash, usAsk } from './core.js';
import { TABLE } from './games.js';
import { ME } from './home-view.js';
import { artOf, isShame, sendButton, storyCard, storyText, whoHash } from './story-view.js';

const monthOf = (m) => `${Number(m.slice(5))}월`;
/** 카드가 몇 장이든 네 칸 줄이 꽉 차게: 장마다 차지하는 칸. 여덟 장을 넘으면 네 장씩 앞줄을 더함 */
const SPANS = [[], [4], [2, 2], [2, 1, 1], [1, 1, 1, 1], [2, 1, 1, 2, 2], [2, 1, 1, 1, 1, 2], [2, 1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1, 1, 1]];
const spansOf = (n) => (n < SPANS.length ? SPANS[n] : [1, 1, 1, 1, ...spansOf(n - 4)]);

/** 그달의 장면을 [큰 글자, 제목, 설명] 으로. big = 큰 숫자의 글 (us-view.js) */
function sceneText(x, kit) {
  if (x.story) { const [v, title, sub] = storyText(x.story, kit.name).map(esc); return [v, title, [`${Number(x.story.d.slice(5, 7))}월 ${Number(x.story.d.slice(8))}일`, sub].filter(Boolean).join(', ')]; }
  if (x.best) { const [what, v, say] = kit.big(x.best); return [v, what, say]; }
  if (x.most) { const [v] = kit.amount(x.most); return [v, `${esc(kit.name(x.most.id))}${x.most.alone ? ' 혼자' : ''} ${TABLE[x.most.g].short}`, '']; }
  return ['', '', ''];
}
const pictureOf = (x) => x.story?.tall ?? x.story?.art ?? x.top?.tall ?? x.top?.art ?? '';

/** 크게 실을 것: 고른 달, 링크로 받은 이야깃거리, 올해의 가장 큰 일, 가장 많이 모인 달 */
function pickScene(d, ui, kit) {
  const months = [...d.months], asked = usAsk().s && d.stories.find((x) => kit.id(x) === usAsk().s), lead = asked || d.stories.find((x) => !isShame(x));
  // 가장 큰 일이 있던 달은 그 일이 그달의 장면
  const at = lead ? months.findIndex((x) => x.m === lead.d.slice(0, 7)) : -1;
  if (at >= 0) months[at] = { ...months[at], story: lead };
  const full = months.filter((x) => sceneText(x, kit)[0]), most = full.reduce((a, b) => (b.met > a.met ? b : a), full[0]);
  return { months, now: full.find((x) => x.m === ui.ym) ?? months[at] ?? most };
}

function hero(x, d, ui, now, kit) {
  const [big, title, sub] = sceneText(x, kit), s = x.story, id = s && kit.id(s), t = s && d.talk[s.key];
  const image = s ? artOf(s, s.ids, kit) : x.top?.art ? `<img src="${esc(x.top.art)}" alt="">` : `<span class="fc">${(x.best?.ids ?? (x.most ? [x.most.id] : [])).slice(0, 3).map(kit.face).join('')}</span>`;
  return `<div class="s-best yr-best${s?.vsArt ? ' two' : ''}" tabindex="-1">${image}<div class="h-in"><strong>${big}</strong><b>${title}</b>${sub ? `<p>${sub}</p>` : ''}`
    + `<div class="yr-act">${t ? kit.bar(id, t, false) + sendButton(`us:send:${id}`, ui.sent === id) : ''}<a class="s-send" href="${roomHash()}?p=${x.m}" data-key="us:go:${x.m}">${monthOf(x.m)} 화면으로</a></div>${t ? kit.tail(id, t) : ''}</div></div>`
    + (t && ui.talk === id ? `<div class="h-in yr-talk">${kit.box(id, t)}</div>` : '');
}
function strip({ months, now }, d, kit) {
  const by = new Map(months.map((x) => [x.m, x]));
  return `<ul class="h-in yr-mon" aria-label="열두 달">${Array.from({ length: 12 }, (_, i) => {
    const m = `${d.when.year}-${String(i + 1).padStart(2, '0')}`, x = by.get(m), text = x && sceneText(x, kit)[0], src = x && pictureOf(x);
    if (!text) return `<li class="no"><div></div><b>${i + 1}월</b><span>${m > d.when.last || m < d.when.first ? '' : '기록 없음'}</span></li>`;
    return `<li><button type="button" data-key="us:ym:${m}" aria-pressed="${x === now}"><div>${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : `<span class="fc">${kit.face((x.story ?? x.best)?.ids[0] ?? x.most?.id)}</span>`}</div><b>${i + 1}월</b><span>${text}</span></button></li>`;
  }).join('')}</ul>`;
}

function talk(d, ui, now, kit, shown) {
  const list = d.stories.filter((x) => x.key !== shown.story?.key), spans = spansOf(list.length);
  if (!list.length) return '';
  return `<section class="s-all yr-all" aria-label="이야깃거리"><div class="s-hd"><h2>${d.when.year === d.when.last.slice(0, 4) ? '올해' : `${d.when.year}년`}의 이야깃거리</h2><small>반응과 댓글은 익명</small></div><div class="yr-grid">${list.map((x, i) => storyCard(x, d, ui, now, { ...kit, dated: true }, `yr-${spans[i]}`)).join('')}</div></section>`;
}

/** 친구마다 한 해: 가장 많이 한 것, 언제 시작해 언제 가장 많이 했나. 누르면 그 사람의 올해 */
function friends(d, kit, mine) {
  const list = d.period.lineup.filter((x) => kit.person(x.id));
  if (!list.length) return '';
  return `<section class="yr-sec"><div class="s-hd"><h2>친구마다 한 해</h2><small>누르면 그 친구의 ${d.when.year === d.when.last.slice(0, 4) ? '올해' : `${d.when.year}년`}</small></div><ul class="yr-fr">${list.map((x) => {
    const p = kit.person(x.id), [v, say] = kit.amount(x), { from, peak, peakV } = d.lines[x.id] ?? {}, char = x.g === 'maple' ? kit.char(x.id) : '';
    const when = [from ? `${monthOf(from)}부터` : '', peak ? (peak === from ? '그달에 가장 많이' : `${monthOf(peak)}에 가장 많이`) + ` ${kit.amount({ ...x, v: peakV })[0]}` : ''].filter(Boolean).join(', ');
    return `<li class="g-${x.g}"><a href="${whoHash(p.members[0], d.when.year)}" data-key="us:who:${p.members[0]}" aria-label="${esc(p.name)}의 ${d.when.year}년 보기"></a><div class="p">${x.g === 'maple' ? '<img class="bg" src="img/scene/town-hene" alt="">' : x.art ? `<img class="bg" src="${esc(x.art)}" alt="" loading="lazy">` : `<span class="fc">${kit.face(x.id)}</span>`}${char ? `<img class="ch" src="${esc(char)}" alt="">` : ''}`
      + `<div><b>${esc(p.name)}${p.members.some((id) => mine.has(id)) ? ME : ''}</b><strong>${v}</strong></div></div><div class="x"><small>${say}</small>${when ? `<small>${when}</small>` : ''}</div></li>`;
  }).join('')}</ul></section>`;
}

/** parts = 달 화면과 같이 쓰는 덩이 (us-view.js) */
export function yearPage(d, ui, now, kit, mine, parts) {
  if (!d.months.some((x) => sceneText(x, kit)[0])) return `${parts.title}<p class="h-in u-none">이 해 기록 없음</p>`;
  const shown = pickScene(d, ui, kit);
  return `${parts.title}${hero(shown.now, d, ui, now, kit)}${strip(shown, d, kit)}<div class="h-in">${talk(d, ui, now, kit, shown.now)}${parts.best}${friends(d, kit, mine)}${parts.ranks}${parts.below}</div>`;
}
