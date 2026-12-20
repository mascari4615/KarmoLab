// 롤토체스 최근 판 등수 줄. 하루 점의 판별 등수 (placements, src/games/tft/snapshot.ts) 를 날짜순으로 이어 최근 20판을 만듦
// DOM 없음. 시험 src/screen-tft-recent.test.ts 가 그대로 불러 확인
import { shiftDate, dayNo } from './dates.js';

export const RECENT_GAMES = 20;
export const WEEK_DAYS = 7;

/** epoch 밀리초 -> KST 날짜 (서버 kstDay 와 같음) */
export const kstToday = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 10);

const valid = (n) => Number.isInteger(n) && n >= 1 && n <= 8;

/**
 * 하루 점 목록 -> 최근 판 요약. 등수 칸이 있는 점만 읽음 (옛 점은 건너뜀). 판이 하나도 없으면 null
 * list 최근순 등수, avg 평균 (한 자리), top4Rate 4위 이내 비율, firsts 1등 수, todayGames 오늘 판 수,
 * last 마지막 판 { d, placement, at, daysAgo } (가장 늦은 날의 마지막 등수), week 오늘 포함 7일 판 수
 */
export function recentOf(series, today) {
  const days = (Array.isArray(series) ? series : [])
    .filter((p) => p && Array.isArray(p.placements))
    .map((p) => ({ d: p.d, at: Number(p.lastGameAt) || 0, list: p.placements.filter(valid) }))
    .sort((a, b) => a.d.localeCompare(b.d));
  const flat = days.flatMap((x) => x.list);
  if (!flat.length) return null;
  const list = flat.slice(-RECENT_GAMES).reverse();
  const sum = list.reduce((a, b) => a + b, 0);
  const lastDay = [...days].reverse().find((x) => x.list.length);
  const from = shiftDate(today, -(WEEK_DAYS - 1));
  return {
    list,
    avg: Math.round((sum / list.length) * 10) / 10,
    top4Rate: list.filter((n) => n <= 4).length / list.length,
    firsts: list.filter((n) => n === 1).length,
    todayGames: days.find((x) => x.d === today)?.list.length ?? 0,
    last: { d: lastDay.d, placement: lastDay.list[lastDay.list.length - 1], at: lastDay.at, daysAgo: Math.max(0, dayNo(today) - dayNo(lastDay.d)) },
    week: days.filter((x) => x.d >= from && x.d <= today).reduce((a, x) => a + x.list.length, 0),
  };
}

const when = (n) => (n === 1 ? '어제' : n === 2 ? '그제' : `${n}일 전`);

/**
 * 멤버 한 줄에 붙일 최근 판 줄. 데이터가 없으면 빈 글자
 * - 칸 = 등수 (색과 높이는 CSS .tp-c.p1~p8, title 에 몇 위). 최근 판이 왼쪽, 폭이 모자라면 오래된 칸이 잘림
 * - 숫자 셋 = 평균 등수, 4위 이내 %, 1등 수 (셋째는 1등 칸과 같은 금색 칸 안). 이름은 title 과 aria-label
 * - 오늘 0판인 날만 마지막 판 때 (어제, 그제, N일 전) 와 7일 판 수 글자가 붙음. 마지막 판 등수는 맨 앞 칸이 말함
 */
export function recentHtml(m, today = kstToday()) {
  const x = recentOf(m?.series, today);
  if (!x) return '';
  const pct = Math.round(x.top4Rate * 100);
  const avg = x.avg.toFixed(1);
  const empty = x.todayGames === 0 && x.last.daysAgo > 0;
  const lastSay = empty ? `마지막 판 ${when(x.last.daysAgo)} ${x.last.placement}위` : '';
  const weekSay = `최근 ${WEEK_DAYS}일 ${x.week}판`;
  const say = `최근 ${x.list.length}판 등수 ${x.list.join(', ')}, 평균 ${avg}등, 4위 이내 ${pct}%, 1등 ${x.firsts}번${empty ? `, ${lastSay}, ${weekSay}` : ''}`;
  return `<span class="tp" role="img" aria-label="${say}">`
    + (empty ? `<span class="tp-when" title="${lastSay}">${when(x.last.daysAgo)}</span>` : '')
    + `<span class="tp-bars" aria-hidden="true">${x.list.map((n) => `<i class="tp-c p${n}" title="${n}위"></i>`).join('')}</span>`
    + `<b class="tp-a num" title="평균 ${avg}등">${avg}</b>`
    + `<span class="tp-t num" title="4위 이내 ${pct}%">${pct}%</span>`
    + `<span class="tp-c p1 tp-f num" title="1등 ${x.firsts}번">${x.firsts}</span>`
    + (empty ? `<span class="tp-wk num" title="${weekSay}">${WEEK_DAYS}일 ${x.week}판</span>` : '')
    + '</span>';
}
