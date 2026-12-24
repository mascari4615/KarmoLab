// 메이플 「챌섭」 쪽 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-challengers.test.ts). 값은 challengers.js, 모양은 css/challengers.css (접두 c-)
// - 글보다 그림: 티어 계단, 주차 막대, 레벨 길 (친구 얼굴이 지금 레벨 자리에), 장비 계단
import { esc, lastPoint } from './core.js';
import { face, head } from './home-view.js';
import { kstToday } from './tftrecent.js';
import { SEASON, GOALS, PLAN, ROAD, GEAR, SPEND, WEEKLY, CARE, SOURCES, levelPoints } from './challengers.js';

const DAY = 86400e3, USER = '유저 공략', OFFICIAL = '넥슨 공지';
const days = (d) => Math.round((Date.parse(d) - Date.parse(SEASON.start)) / DAY);
const n = (v) => v.toLocaleString('ko-KR');
const man = (v) => `${Number((v / 10000).toFixed(1))}만`;
/** 지금 몇 주차. 시즌 전 0, 끝난 뒤 weeks + 1 */
export const weekOf = (now) => Math.min(SEASON.weeks + 1, Math.max(0, Math.floor(days(kstToday(now)) / 7) + 1));

// Lucide swords, ferris-wheel, package, gem, star, door-open, triangle-alert (ISC)
const ICON = {
  swords: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="m5 14 4 4"/><path d="m7 17-3 3"/>',
  park: '<circle cx="12" cy="12" r="2"/><path d="M12 2v4M6.8 15l-3.5 2M20.7 7l-3.5 2M6.8 9 3.3 7M20.7 17l-3.5-2M9 22l3-8 3 8M8 22h8"/><path d="M18 18.7a9 9 0 1 0-12 0"/>',
  box: '<path d="M21 8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  gem: '<path d="M6 3h12l4 6-10 13L2 9Z"/><path d="M11 3 8 9l4 13 4-13-3-6M2 9h20"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2L5.8 21 7 14.2 2 9.3l6.9-1z"/>',
  door: '<path d="M13 4h3a2 2 0 0 1 2 2v14M2 20h3M13 20h9M10 12v.01"/><path d="M13 4.6v16.2a1 1 0 0 1-1.2 1L5 20V5.6a2 2 0 0 1 1.5-2l4-1A2 2 0 0 1 13 4.6Z"/>',
  care: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const sec = (title, note, html) => `<div class="a-sec c-sec">${head(title, note)}${html}</div>`;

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

const gear = () => `<ol class="c-gear">${GEAR.map(([lv, boss, star]) => `<li style="--s:${star - 17}"><u><b>★${star}</b></u><span>${boss}</span><small>Lv.${lv}</small></li>`).join('')}</ol>`;
const spend = () => `<ol class="c-flow">${SPEND.map(([a, b]) => `<li><b>${a}</b><small>${b}</small></li>`).join('')}</ol>`;
const weekly = () => `<ul class="c-week">${WEEKLY.map(([k, name, much, get]) => `<li>${icon(k)}<div><span>${name}</span><b>${much}</b><small>${get}</small></div></li>`).join('')}</ul>`;
const care = () => `<ul class="c-care">${CARE.map(([a, b]) => `<li>${icon('care')}<div><b>${a}</b><small>${b}</small></div></li>`).join('')}</ul>`;
const sources = () => `<p class="c-src">${SOURCES.map(([name, url]) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>`).join('')}</p>`;

export function challengersPage(members, now = Date.now()) {
  return `<div class="h-in c-page">${season(now)}`
    + sec('목표 티어', '환산은 유저 공략', stairs())
    + sec('주차별 점수', '무과금 12주 영상 예시', plan(now))
    + sec('레벨업 길', USER, road(members))
    + sec('도전자 장비', OFFICIAL, gear())
    + sec('메소 쓰는 순서', USER, spend())
    + sec('매주 할 일', '목요일 0시 초기화', weekly())
    + sec('조심', '', care())
    + sec('출처', '2026-12-24 확인', sources()) + '</div>';
}
