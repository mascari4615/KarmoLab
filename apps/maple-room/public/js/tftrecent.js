// 롤토체스 최근 판 등수 줄. 멤버의 최근 판 목록 (recent: 시각과 등수, 최신순, src/games/tft/recent.ts) 에서 최근 20판을 만듦
// DOM 없음. 시험 src/screen-tft-recent.test.ts 가 그대로 불러 확인
import { shiftDate, dayNo } from './dates.js';

export const RECENT_GAMES = 20;
export const WEEK_DAYS = 7;

/** epoch 밀리초 -> KST 날짜 (서버 kstDay 와 같음) */
export const kstToday = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 10);

const valid = (n) => Number.isInteger(n) && n >= 1 && n <= 8;

/**
 * 최근 판 목록 -> 요약. 판이 하나도 없으면 null. todo = 서버가 아직 못 받은 판 수
 * list 최근순 등수, avg 평균 (한 자리), top4Rate 4위 이내 비율, firsts 1등 수, todayGames 오늘 판 수,
 * last 마지막 판 { placement, at, daysAgo }, week 오늘 포함 7일 판 수, weekMore 7일 판이 받은 것보다 더 있을 수 있음
 */
export function recentOf(recent, today, todo = 0) {
  const games = (Array.isArray(recent) ? recent : []).filter((g) => g && valid(g.p) && Number.isFinite(g.at));
  if (!games.length) return null;
  const list = games.slice(0, RECENT_GAMES).map((g) => g.p);
  const days = games.map((g) => kstToday(g.at));
  const sum = list.reduce((a, b) => a + b, 0);
  const from = shiftDate(today, -(WEEK_DAYS - 1));
  const week = days.filter((d) => d >= from && d <= today).length;
  return {
    list,
    avg: Math.round((sum / list.length) * 10) / 10,
    top4Rate: list.filter((n) => n <= 4).length / list.length,
    firsts: list.filter((n) => n === 1).length,
    todayGames: days.filter((d) => d === today).length,
    last: { placement: games[0].p, at: games[0].at, daysAgo: Math.max(0, dayNo(today) - dayNo(days[0])) },
    week,
    weekMore: week === games.length && (games.length >= RECENT_GAMES || todo > 0),
  };
}

const when = (n) => (n === 1 ? '어제' : n === 2 ? '그제' : `${n}일 전`);

/**
 * 멤버 한 줄에 붙일 최근 판 줄. 데이터가 없으면 빈 글자
 * - 칸 = 등수 (색과 높이는 CSS .tp-c.p1~p8, title 에 몇 위). 최근 판이 왼쪽, 폭이 모자라면 오래된 칸이 잘림
 * - 흐린 빈 칸 (.p0) = 서버가 아직 못 받은 판. 20칸 안에서만, 채워지면 사라짐
 * - 숫자 셋 = 평균 등수, 4위 이내 %, 1등 수 (셋째는 1등 칸과 같은 금색 칸 안). 이름은 title 과 aria-label
 * - 오늘 0판인 날만 마지막 판 때 (어제, 그제, N일 전) 와 7일 판 수 글자가 붙음. 마지막 판 등수는 맨 앞 칸이 말함
 */
export function recentHtml(m, today = kstToday()) {
  const todo = Math.max(0, Number(m?.recentTodo) || 0);
  const x = recentOf(m?.recent, today, todo);
  const blanks = Math.min(todo, RECENT_GAMES - (x?.list.length ?? 0));
  if (!x && !blanks) return '';
  const wait = blanks ? `아직 못 받은 판 ${blanks}개` : '';
  const cells = (x?.list ?? []).map((n) => `<i class="tp-c p${n}" title="${n}위"></i>`).join('') + '<i class="tp-c p0"></i>'.repeat(blanks);
  const bars = `<span class="tp-bars" aria-hidden="true">${cells}</span>`;
  if (!x) return `<span class="tp" role="img" aria-label="${wait}">${bars}</span>`;
  const pct = Math.round(x.top4Rate * 100);
  const avg = x.avg.toFixed(1);
  const empty = x.todayGames === 0 && x.last.daysAgo > 0;
  const lastSay = empty ? `마지막 판 ${when(x.last.daysAgo)} ${x.last.placement}위` : '';
  const week = `${x.week}${x.weekMore ? '+' : ''}판`;
  const weekSay = `최근 ${WEEK_DAYS}일 ${week}`;
  const say = `최근 ${x.list.length}판 등수 ${x.list.join(', ')}, 평균 ${avg}등, 4위 이내 ${pct}%, 1등 ${x.firsts}번${empty ? `, ${lastSay}, ${weekSay}` : ''}${wait ? `, ${wait}` : ''}`;
  return `<span class="tp" role="img" aria-label="${say}">`
    + (empty ? `<span class="tp-when" title="${lastSay}">${when(x.last.daysAgo)}</span>` : '')
    + bars
    + `<b class="tp-a num" title="평균 ${avg}등">${avg}</b>`
    + `<span class="tp-t num" title="4위 이내 ${pct}%">${pct}%</span>`
    + `<span class="tp-c p1 tp-f num" title="1등 ${x.firsts}번">${x.firsts}</span>`
    + (empty ? `<span class="tp-wk num" title="${weekSay}">${WEEK_DAYS}일 ${week}</span>` : '')
    + '</span>';
}
