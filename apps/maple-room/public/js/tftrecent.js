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
