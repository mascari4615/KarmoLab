// 게임 하나의 기간 화면 글: 최근 7일, 한 달, 한 해, 이번 시즌 (순수 함수, DOM 없음. 시험 src/screen-when.test.ts). 받기와 누르기는 us.js, 모양은 css/when.css
// - 재료 = GET /api/rooms/:code/crew?g=<게임>&p=<기간> (src/game-period.ts). 주소 #방/g/<게임>?p=, 게임을 옮겨도 고른 달은 그대로
// - 순서: 그 게임을 한 친구마다 한 칸, 이야깃거리, 부문별 1등, 순위와 날마다, 둘 사이. 이름을 누르면 같은 기간의 상세
import { deepHash, esc, gameHash, state } from './core.js';
import { tip } from './home-view.js';
import { townOf } from './towns.js';
import { monthIn, snapButton } from './story-view.js';
import { faceAvatar, poseOf } from './face.js';
import { eok, md, num } from './format.js';
import { TABLE } from './games.js';
import { kstToday } from './tftrecent.js';
import { monthName, step, storyPart } from './us-view.js';
import { hours } from './steam-view.js';

const one = (n) => (Math.round(n * 10) / 10).toFixed(1), pct = (v) => `${Math.round(v * 100)}%`, plays = (v) => `${v}판`, days = (v) => `${v}일`, level = (v) => `+${Math.round(v * 100) / 100}`;
/** 게임마다: 재는 것, 값, 날마다의 막대, 모두 합친 것, 둘 사이의 제목 */
const SPEC = {
  lol: { what: '승률', say: pct, bar: '하루 판 수', each: plays, pair: '같은 편일 때 이긴 비율' },
  tft: { what: '평균 등수', say: (v) => `${one(v)}등`, bar: '하루 판 수', each: plays, pair: '같은 판에서 누가 앞섰나' },
  maple: { what: '얻은 경험치', say: eok, bar: '하루 경험치', each: eok, pair: '하루마다 누가 더 벌었나' },
  steam: { what: '플레이 시간', say: hours, bar: '하루 시간', each: hours, pair: '' },
  loa: { what: '오른 레벨', say: level, bar: '하루에 오른 레벨', each: level, pair: '' },
};
const TOP = {
  kda: ['KDA', one], dm: ['판마다 피해', num], a: ['판마다 도움', one], d: ['가장 덜 죽음', (v) => `${one(v)}번`], up: ['최고 연승', plays], top4: ['4등 안', pct], dmg: ['판마다 준 피해', num], star3: ['판마다 3성', (v) => `${one(v)}개`],
  best: ['하루 최고', null], run: ['쉬지 않고 이어서', days], on: ['게임한 날', days], firsts: ['하루 1등', (v) => `${v}번`], kinds: ['해 본 게임', (v) => `${v}개`],
};
const topOf = (game, k) => (k === 'first' ? [game === 'lol' ? '같은 편 피해 1등' : '1등 한 비율', pct] : k === 'up' && game === 'tft' ? ['이어서 4등 안', plays] : k === 'on' && game === 'loa' ? ['레벨이 오른 날', days] : k === 'best' ? [TOP.best[0], SPEC[game].say] : TOP[k]);

/** 지금, 주, 달, 해, 시즌. now = 보는 기간 ('' = 지금 화면) */
export function whenNav(game, now, when, cls = 'w-nav') {
  const month = /^\d{4}-/.test(now) ? now : monthIn(/^\d{4}$/.test(now) ? now : '', when.first ?? '', when.last), at = (p) => `${gameHash(game)}${p ? `?p=${p}` : ''}`;
  const tab = (p, name, on) => `<a href="${at(p)}" data-key="when:${name}"${on ? ' aria-current="page"' : ''}>${name}</a>`;
  return `<nav class="${cls}" aria-label="기간">${tab('', '지금', !now)}${tab('week', '주', now === 'week')}${tab(month, '달', /^\d{4}-/.test(now))}${tab(now.length === 4 && !/^[sw]/.test(now) ? now : month.slice(0, 4), '해', /^\d{4}$/.test(now))}${when.seasons ? tab('s', '시즌', /^s/.test(now)) : ''}</nav>`;
}
function title(d, now) {
  const { month, year, first, last, season, partial, no, past = [], rest } = d.when, runs = [...past, ...(rest ? [] : [''])], at = runs.indexOf(no ?? ''), total = d.list.reduce((a, x) => a + (x.n ?? 0), 0), spent = d.list.reduce((a, x) => a + (x.n === undefined ? x.v : 0), 0);
  const arrow = (m, name, sign, on) => `<a class="u-ar"${on ? ` href="${gameHash(d.game)}?p=${m}"` : ' role="link" aria-disabled="true" tabindex="-1"'} data-key="when:${name}" aria-label="${name}" title="${name}">${sign}</a>`;
  const ago = (i, name, sign) => (season && past.length ? arrow(`s${runs[i]}`, name, sign, i >= 0 && i < runs.length) : '');
  const sum = !d.list.length ? '' : d.game === 'loa' ? `모두 ${level(spent)}` : total ? '' : `모두 ${SPEC[d.game].say(spent)}`;
  return `<div class="h-in u-hd">${month ? arrow(step(month, -1), '앞 달', '‹', month > first) : year ? arrow(year - 1, '앞 해', '‹', year > first.slice(0, 4)) : ago(at - 1, '앞 시즌', '‹')}<h1><span class="a-sr">${TABLE[d.game].short} </span>${month ? monthName(month, now) : year ? `${year}년` : season ? (no ? `시즌 ${no}` : '이번 시즌') : '최근 7일'}</h1>${month ? arrow(step(month, 1), '다음 달', '›', month < last) : year ? arrow(Number(year) + 1, '다음 해', '›', year < last.slice(0, 4)) : ago(at + 1, '다음 시즌', '›')}`
    + `<p>${sum ? `<b>${sum}</b>` : ''}<small>${[`${md(d.from)}부터 ${md(d.to)}까지`, partial ? `${year ? '앞쪽' : '달 초'} 기록이 없는 친구가 있음` : ''].filter(Boolean).join('<br>')}</small></p>${whenNav(d.game, month ?? year ?? (season ? `s${no ?? ''}` : 'week'), d.when)}${d.list.length ? snapButton : ''}</div>`;
}

/** 그 게임을 한 친구마다 한 칸, 순위대로. 혼자 1등이면 넓게 */
function lineup(d, deep) {
  const { list } = d, spec = SPEC[d.game], lead = list[0]?.at === 1 && list[1]?.at !== 1, rows = list.length > 7 ? 2 : 1, maple = d.game === 'maple';
  const town = (id) => townOf(state.room?.members.find((m) => m.id === id)?.series?.at(-1)?.lv);
  return `<ul class="u-line${lead ? ' lead' : ''}${rows > 1 ? ' two' : ''}${maple && rows < 2 ? ' w-field' : ''}" style="--n:${Math.ceil(list.length / rows)}${maple && rows < 2 ? `;--pic:url(${town(list[0]?.id)})" data-pic="${town(list[0]?.id)}` : ''}" aria-label="${TABLE[d.game].short} 한 친구">${list.map((x) => {
    const m = d.members[x.id], sub = [x.n === undefined ? '' : `${x.n}판`, x.of ? `${esc(x.of)} ${d.game === 'steam' ? hours(x.ofN) : plays(x.ofN)}` : ''].filter(Boolean).join(', ');
    return `<li class="g-${d.game}"><a href="${esc(deep(x.id))}" data-key="deep:open:${x.id}" aria-label="${esc(m.name)} 상세 보기"></a>${maple && rows > 1 ? `<img class="bg" src="${town(x.id)}" alt="">` : x.art && !maple ? `<img class="bg${d.game === 'steam' && list.length > 3 ? ' tall' : ''}" src="${esc(x.art)}" alt="">` : ''}`
      + `${maple && m.image ? `<img class="ch" src="${esc(m.image + poseOf(m))}" alt="">` : maple || !x.art ? `<span class="fc">${face(d, x.id)}</span>` : ''}`
      + `<div><b>${esc(m.name)}</b><strong>${x.v === undefined ? plays(x.n) : spec.say(x.v)}</strong>${sub && x.v !== undefined ? `<small>${sub}</small>` : x.v === undefined ? '<small>순위와 일반은 안 함</small>' : ''}</div></li>`;
  }).join('')}</ul>`;
}
const face = (d, id) => faceAvatar({ series: [], id, ...d.members[id] });
const section = (name, note, html) => `<section class="w-sec"><div class="s-hd"${tip(note)}><h2>${name}</h2></div>${html}</section>`;

/** 부문별 1등. 보이는 값이 둘째와 같으면 뺌 */
function tops(d, deep) {
  const list = d.tops.map((t) => ({ ...t, ...Object.fromEntries(['label', 'say'].map((k, i) => [k, topOf(d.game, t.k)[i]])) })).filter((t) => t.say(t.v) !== t.say(t.next.v));
  if (list.length < 2) return '';
  return section('부문별 1등', '', `<ul class="w-tops" style="--n:${list.length}">${list.map((t) => `<li${tip(`다음은 ${esc(d.members[t.next.id].name)} ${t.say(t.next.v)}`)}><small>${t.label}</small><strong>${t.say(t.v)}</strong><a href="${esc(deep(t.id))}" data-key="deep:open:${t.id}:${t.k}">${face(d, t.id)}<b>${esc(d.members[t.id].name)}</b></a></li>`).join('')}</ul>`);
}

/** 순위와 날마다의 막대, 앞 기간에서 바뀐 것 */
function board(d, deep) {
  const spec = SPEC[d.game], most = Math.max(1e-9, ...d.list.flatMap((x) => x.days.map((v) => v ?? 0))), was = d.when.until ? `${md(d.when.until)}까지` : d.when.month ? `${Number(step(d.when.month, -1).slice(5))}월` : d.when.year ? `${d.when.year - 1}년` : '그 전 7일';
  const some = d.list.some((x) => x.was !== undefined);
  const rows = d.list.map((x) => {
    const top = Math.max(...x.days.map((v) => v ?? 0)), best = x.days.indexOf(top);
    const bars = `<span class="w-bars" role="img" aria-label="${spec.bar}, ${d.step > 1 ? '한 주에 ' : ''}가장 많을 때 ${spec.each(top)}">${x.days.map((v, i) => `<i class="${v === null ? 'no' : i === best && top ? 'top' : ''}" style="--v:${v ? Math.max(0.08, v / most).toFixed(3) : 0}"></i>`).join('')}</span>`;
    const better = x.was === undefined || x.v === undefined || spec.say(x.v) === spec.say(x.was) ? '' : (d.game === 'tft' ? x.v < x.was : x.v > x.was) ? 'up' : 'down';
    return `<li${x.at === 1 ? ' class="top"' : ''}><i>${x.at ?? ''}</i>${face(d, x.id)}<div><a class="dp-row" href="${esc(deep(x.id))}" data-key="deep:open:${x.id}:row">${esc(d.members[x.id].name)}</a>${x.n === undefined ? '' : `<small>${x.n}판</small>`}</div>${bars}<b>${x.v === undefined ? '-' : spec.say(x.v)}</b>${some ? `<small class="was ${better}">${x.was === undefined ? '' : `${was} ${spec.say(x.was)}${better ? `<b role="img" aria-label="에서 ${better === 'up' ? '좋아짐' : '떨어짐'}">${better === 'up' ? '▲' : '▼'}</b>` : ''}`}</small>` : ''}</li>`;
  }).join('');
  return section(spec.what, `막대는 ${d.step > 1 ? spec.bar.replace('하루', '한 주') : spec.bar}, 오른쪽이 최근`, `<ol class="w-list${some ? '' : ' plain'}">${rows}</ol>`);
}

function pairs(d, deep) {
  if (!d.pairs.length) return '';
  const name = (id) => esc(d.members[id].name);
  return section('둘 사이', SPEC[d.game].pair, `<ul class="w-pairs">${d.pairs.map((p) => `<li><a href="${esc(deep(p.ids[0], p.ids[1]))}" data-key="deep:open:${p.ids.join(':')}" aria-label="${name(p.ids[0])}, ${name(p.ids[1])} 상세 보기"></a><span>${face(d, p.ids[0])}<b>${name(p.ids[0])}</b></span><strong>${d.game === 'lol' ? pct(p.a / p.n) : `${p.a} : ${p.b}`}<small>${d.game === 'maple' ? `${p.n}일` : `${p.n}판`}</small></strong><span>${face(d, p.ids[1])}<b>${name(p.ids[1])}</b></span></li>`).join('')}</ul>`);
}

/** 끝난 시즌을 얼려 둔 것: 그때의 순위, 칭호, 메달. 나중에 뺀 친구도 이름은 남음 */
function ended(d, deep) {
  const x = d.last;
  if (!x?.rows.length) return '';
  const medal = (m) => [['금', m.gold], ['은', m.silver], ['동', m.bronze]].filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(', ');
  return section('끝났을 때 순위', `레벨과 경험치 순${x.room.bestDay ? `, 하루 최고 ${esc(x.room.bestDay.name)} ${esc(x.room.bestDay.gainText)} (${md(x.room.bestDay.d)})` : ''}`, `<ol class="w-end">${x.rows.map((r) => {
    const here = r.memberId && d.members[r.memberId];
    return `<li${r.rank === 1 ? ' class="top"' : ''}><i>${r.rank ?? ''}</i>${faceAvatar({ series: [], id: r.memberId, name: r.name, cls: r.cls, ...(here || {}) })}<div>${here ? `<a class="dp-row" href="${esc(deep(r.memberId))}" data-key="deep:open:${r.memberId}:end">${esc(r.name)}</a>` : `<b>${esc(r.name)}</b>`}<small>${esc(r.title || r.cls)}</small></div><small>${medal(r.medals)}</small><span>${esc(r.gainText)}</span><b>${r.lv === null ? '-' : `${r.lv}레벨`}</b></li>`;
  }).join('')}</ol>`);
}

export function whenPage(g, d, when, ui, now = Date.now()) {
  // 받는 동안에도 고르기는 그 자리에 (누른 초점이 안 사라지게)
  const wait = `<div class="h-in u-hd">${whenNav(g, when, { last: /^\d{4}-/.test(when) ? when : kstToday(now).slice(0, 7), seasons: g === 'maple' || g === 'tft' })}</div>`;
  if (!d || d.error || d.game !== g || !d.list) return `${wait}<div class="h-in u-wait"${d?.error ? '' : ' role="status"'}>${d?.error ? '<p>불러오지 못함</p><button type="button" class="h-less" data-key="us:retry">다시 받기</button>' : '불러오는 중'}</div>`;
  const deep = (id, f) => deepHash(g, id, { t: d.when.month ?? d.when.year ?? (d.when.season ? `s${d.when.no ?? ''}` : 'w'), f });
  if (!d.list.length) return `${title(d, now)}<p class="h-in u-none">이 기간 기록 없음</p><div class="h-in">${ended(d, deep)}</div>`;
  return `${title(d, now)}${lineup(d, deep)}<div class="h-in">${storyPart(d, ui, now, new Map(d.people.map((p) => [p.id, p])))}${tops(d, deep)}${board(d, deep)}${ended(d, deep)}${pairs(d, deep)}</div>`;
}
