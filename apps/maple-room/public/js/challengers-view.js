// 메이플 「챌섭」 쪽 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-challengers.test.ts). 값은 challengers.js, 모양은 css/challengers.css (접두 c-)
// - 글보다 그림: 티어 계단, 주차 막대, 레벨 길 (친구 얼굴이 지금 레벨 자리에)
// - 안쪽 쪽들 (GUIDE_PAGES): 성장 순서, 친구 장비 (challengers-friends.js), 장비표, 받는 것, 메소 (challengers-tables.js)
import { esc, lastPoint, allHash } from './core.js';
import { face } from './home-view.js';
import { kstToday } from './tftrecent.js';
import { SEASON, GOALS, PLAN, ROAD, SOURCES, levelPoints } from './challengers.js';
import { friendTables } from './challengers-friends.js';
import { growTables, lootTables, mesoTables, sec, todoTables, wearTables } from './challengers-tables.js';

/** 안쪽 쪽들 [주소, 이름]. 첫째가 「챌섭」 탭의 주소 */
export const GUIDE_PAGES = [['guide', '성장 순서'], ['mates', '친구 장비'], ['wear', '장비표'], ['loot', '받는 것'], ['meso', '메소']];

const DAY = 86400e3, USER = '유저 공략';
const days = (d) => Math.round((Date.parse(d) - Date.parse(SEASON.start)) / DAY);
const n = (v) => v.toLocaleString('ko-KR');
const man = (v) => `${Number((v / 10000).toFixed(1))}만`;
/** 지금 몇 주차. 시즌 전 0, 끝난 뒤 weeks + 1 */
export const weekOf = (now) => Math.min(SEASON.weeks + 1, Math.max(0, Math.floor(days(kstToday(now)) / 7) + 1));

function season(now) {
  const total = SEASON.weeks * 7, week = weekOf(now), at = Math.min(100, Math.max(0, days(kstToday(now)) / total * 100));
  const say = week < 1 ? '시작 전' : week > SEASON.weeks ? '시즌 끝' : `${week}주차`;
  return `<header class="c-top"><h1>${SEASON.name}</h1><strong>${say}</strong><div class="c-time"><i style="width:${at.toFixed(1)}%"></i>`
    + `${SEASON.marks.map(([d, name]) => `<span style="left:${(days(d) / total * 100).toFixed(1)}%"><b>${name}</b>${Number(d.slice(5, 7))}/${Number(d.slice(8))}</span>`).join('')}</div></header>`;
}

/** 계단마다 [티어, 여기까지 모이는 점수]. 앞 계단 보스를 다 잡은 것으로 셈 */
export function totals() {
  let boss = 0;
  return GOALS.map((g) => { boss += g.boss.reduce((s, b) => s + b[2], 0); return [g, boss + levelPoints(g.lv)]; });
}
const stairs = () => `<ol class="c-stairs">${totals().map(([g, sum], i) => `<li class="c-g${i}"><h3>${g.name}</h3><p class="c-need">${man(g.need)}<small>점</small></p>`
  + `<p class="c-spec"><span>Lv.<b>${g.lv}</b></span><span>환산 <b>${g.hexa}</b></span></p>`
  + `<ul>${g.boss.map(([name, mode, p]) => `<li${name === '힐데' ? ' class="must"' : ''}><b>${name}</b><small>${mode}</small><em>+${n(p)}</em></li>`).join('')}</ul>`
  + `<p class="c-sum">${i ? '앞 계단까지 더해' : '레벨까지 더해'} <b>${n(sum)}</b></p><p class="c-gift">${g.gift}</p></li>`).join('')}</ol>`;

function plan(now) {
  const top = 120000, week = weekOf(now), by = new Map(PLAN.map((p) => [p[0], p]));
  const cols = Array.from({ length: 12 }, (_, i) => {
    const w = i + 1, p = by.get(w);
    const bar = p ? `<u style="height:${(p[1] / top * 100).toFixed(1)}%"><b>${man(p[1])}</b></u>` : '<u class="none"></u>';
    return `<li${w === week ? ' class="now" aria-current="step"' : ''}><div>${bar}</div><span>${w}<em>주</em></span><small>${p?.[3] ?? ''}</small><small>${p?.[2] ? `Lv.${p[2]}` : ''}</small></li>`;
  }).join('');
  const line = (g) => `<i style="--y:${g.need / top}"><span>${g.name}</span></i>`;
  return `<div class="c-plan"><div class="c-lines" aria-hidden="true">${GOALS.slice(0, 2).map(line).join('')}</div><ol>${cols}</ol></div>`;
}

/** 친구를 다음에 갈 칸에 세움. 마지막 칸을 넘긴 친구는 마지막 칸 */
export function spots(members) {
  const out = ROAD.map(() => []);
  for (const m of members) {
    const lv = lastPoint(m)?.lv;
    if (!Number.isFinite(lv)) continue;
    const i = ROAD.findIndex(([to]) => lv < to);
    out[i < 0 ? ROAD.length - 1 : i].push(m);
  }
  return out;
}
function road(members) {
  const at = spots(members), SHOWN = 4;
  return `<ol class="c-road">${ROAD.map(([to, how, tip], i) => `<li><strong><small>Lv.</small>${to}</strong><b>${how}</b><small>${tip}</small>`
    + `${at[i].length ? `<span class="c-who">${at[i].slice(0, SHOWN).map((m) => `<span title="${esc(m.name)} Lv.${lastPoint(m).lv}">${face(m)}<span class="a-sr">${esc(m.name)}</span></span>`).join('')}${at[i].length > SHOWN ? `<i>+${at[i].length - SHOWN}</i>` : ''}</span>` : ''}</li>`).join('')}</ol>`;
}

const sources = () => `<p class="c-src">${SOURCES.map(([name, url]) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>`).join('')}</p>`;

const tabs = (on) => `<nav class="c-tabs" aria-label="챌섭 공략">${GUIDE_PAGES.map(([k, name]) => `<a href="${esc(allHash(k))}" data-key="guide:${k}"${k === on ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav>`;

export function challengersPage(members, now = Date.now(), page = 'guide', ui = {}) {
  const body = { mates: () => friendTables(members, ui), wear: wearTables, loot: lootTables, meso: mesoTables }[page]
    ?? (() => sec('목표 티어', '환산은 유저 공략', stairs()) + growTables() + sec('레벨업 길', USER, road(members)) + sec('주차별 점수', '무과금 12주 영상 예시', plan(now)) + todoTables());
  return `<div class="h-in c-page">${season(now)}${tabs(page)}${body()}${sec('출처', '2026-12-28 확인', sources())}</div>`;
}
