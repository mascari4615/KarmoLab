/**
 * 하루 한 점 만들기 (순수 함수)
 * - 랭크 항목은 지금 값만 존재. 날짜가 지나면 못 받으므로 매일 저장
 * - 게임 수, 평균 순위, 상위 4 비율은 매치에서 그 KST 날짜 몫만 계산 (과거 날짜도 채울 수 있음)
 */
import { RANKED_QUEUE_TYPE, type TftLeagueEntryDto, type TftMatchDto, type TftSnapshot } from './types.ts';
import { rankScore } from './rank-score.ts';
import { matchesOnDay, placementStats, placementsOf } from './stats.ts';

export function buildDailySnapshot(day: string, league: TftLeagueEntryDto[] | null, matches: TftMatchDto[], puuid: string): TftSnapshot {
  const entry = league?.find((e) => e.queueType === RANKED_QUEUE_TYPE) ?? null;
  const st = placementStats(placementsOf(puuid, matchesOnDay(day, matches)));
  return {
    day,
    tier: entry?.tier ?? null,
    rank: entry?.rank ?? null,
    lp: entry?.leaguePoints ?? null,
    wins: entry?.wins ?? null,
    losses: entry?.losses ?? null,
    rankScore: entry ? rankScore(entry.tier, entry.rank, entry.leaguePoints) : null,
    ...st,
  };
}
