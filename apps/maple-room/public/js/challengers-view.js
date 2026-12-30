// 메이플 「챌섭」 쪽 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-challengers.test.ts). 값은 challengers.js, 모양은 css/challengers.css (접두 c-)
// - 큰 묶음 다섯 (GROUPS) 안에 표마다 쪽 하나. 쪽마다 주소가 있어 나누고 되돌아옴. 표는 challengers-tables.js, challengers-friends.js
import { esc, lastPoint, allHash } from './core.js';
import { face } from './home-view.js';
import { kstToday } from './tftrecent.js';
import { SEASON, GOALS, PLAN, ROAD, SOURCES, levelPoints } from './challengers.js';
import { leftTable, partsTable, summaryTable } from './challengers-friends.js';
import { bar, costTable, dateTable, duo, earnTable, finalTable, firstTable, growTable, incomeTable, leapTable, levelTable, passTable, pathTable, pieceTable, sec, setTable, shopTables, spendTable, stepTable, table, tierTable, todoTable, weekTable } from './challengers-tables.js';

const USER = '유저 공략';
/** 묶음 [이름, 쪽들], 쪽 = [주소, 이름, 그리기 (members, now, ui)]. 묶음의 첫 쪽이 묶음 탭의 주소 */
const GROUPS = [
  ['성장 순서', [
    ['guide', '레벨 올리기', (members) => sec('레벨 구간마다 사냥터', USER, road(members)) + levelTable()], ['step', '장비 맞추기', stepTable], ['final', '그마 세팅', finalTable], ['spend', '이벤트 재화', spendTable],
    ['todo', '매일, 매주', todoTable], ['goal', '목표 점수', () => sec('목표 티어', '점수는 넥슨 공지, 환산은 유저 공략. 앞 티어 보스까지 더함', goals()) + sec('주차별 점수', '무과금 12주 영상 예시, 영상에 적힌 주만', plan())], ['date', '날짜, 조심', dateTable]]],
  ['친구 장비', [['mates', '한눈에', summaryTable], ['parts', '부위마다', partsTable], ['left', '남은 것', leftTable]]],
  ['장비표', [['wear', '갈아탈 장비', pathTable], ['acc', '보스 장신구', setTable('보스 장신구', '', 0)], ['dawn', '여명, 칠흑, 광휘', setTable('여명, 칠흑, 광휘', '', 1, 2, 3)], ['armor', '무기, 방어구', setTable('무기와 방어구', '', 4)], ['etc', '하트, 반지', setTable('하트, 반지, 그 밖', '', 5)]]],
  ['받는 것', [['loot', '티어 보상', tierTable], ['grow', '육성 보상', growTable], ['coin', '챌린저스 상점', shopTables(0)], ['adv', '상급 코인', shopTables(1)], ['trade', '교역 주화', shopTables(2)], ['sheriff', '보안관 뱃지', shopTables(3, 4, 5)], ['piece', '에르다 조각', pieceTable], ['pass', '유료 패스', passTable], ['leap', '월드 리프', leapTable]]],
  ['메소', [['meso', '보스 수입', incomeTable], ['earn', '버는 길', earnTable], ['cost', '드는 값', costTable], ['first', '보스 첫 격파', firstTable], ['weekly', '보스 매주', weekTable]]],
];
export const GUIDE_PAGES = GROUPS.flatMap(([, pages]) => pages);

const DAY = 86400e3;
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
const goals = () => table('목표 티어', [['티어', 'key'], ['레벨, 환산'], ['잡을 보스와 점수']], totals().map(([g, sum], i, all) => {
  const more = levelPoints(g.lv) - (i ? levelPoints(all[i - 1][0].lv) : 0);
  const line = (name, small, p) => `<span><span><b>${name}</b>${small ? ` ${small}` : ''}</span><em>+${n(p)}</em></span>`;
  return [duo(g.name, `${man(g.need)} 점<br>${g.gift}`), duo(`Lv.${g.lv}`, `환산 ${g.hexa}`),
    `<span class="c-sums">${g.boss.map(([name, mode, p]) => line(name, mode, p)).join('')}${more ? line(`${g.lv}레벨까지`, '', more) : ''}<span class="sum"><b>모두</b><em>${n(sum)}</em></span></span>`];
}));
const plan = () => table('주차별 점수', [['주차', 'key'], ['점수', 'cost'], ['티어'], ['레벨']], PLAN.map(([w, p, lv, tier]) => [`<b>${w}주</b>`, bar(p / PLAN.at(-1)[1], n(p)), tier, lv]));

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
  const pals = (list) => `<span class="c-pals">${list.slice(0, SHOWN).map((m) => `<span title="${esc(m.name)} Lv.${lastPoint(m).lv}">${face(m)}<span class="a-sr">${esc(m.name)}</span></span>`).join('')}${list.length > SHOWN ? `<i>+${list.length - SHOWN}</i>` : ''}</span>`;
  return table('레벨 구간마다 사냥터', [['레벨', 'key'], ['사냥터'], ['지금 여기']], ROAD.map(([to, how, tip], i) => [`<b>${i ? `${ROAD[i - 1][0]}~${to}` : `~${to}`}</b>`, duo(how, tip), at[i].length ? pals(at[i]) : '']));
}

const sources = () => `<p class="c-src">${SOURCES.map(([name, url]) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>`).join('')}</p>`;

const link = ([k, name], on, rel = '', tag = '') => `<a href="${esc(allHash(k))}" data-key="guide:${k}${tag}"${on ? ' aria-current="page"' : ''}${rel}>${name}</a>`;

export function challengersPage(members, now = Date.now(), page = 'guide', ui = {}) {
  const at = GUIDE_PAGES.findIndex(([k]) => k === page), [, pages] = GROUPS.find(([, list]) => list.some(([k]) => k === page)), next = GUIDE_PAGES[at + 1];
  return `<div class="h-in c-page">${season(now)}<nav class="c-tabs" aria-label="챌섭 공략">${GROUPS.map(([name, list]) => link([list[0][0], name], list === pages, '', ':tab')).join('')}</nav>`
    + `<div class="c-lay"><nav class="c-rail" aria-label="표 고르기">${pages.map((p) => link(p, p[0] === page)).join('')}</nav>`
    + `<div class="c-body">${GUIDE_PAGES[at][2](members, now, ui)}${next ? `<p class="c-next">${link([next[0], `<small>다음</small>${next[1]}`], false, ' rel="next"', ':next')}</p>` : ''}</div></div>${sec('출처', '2026-12-28 확인', sources())}</div>`;
}
