/**
 * 하루 한 점 만들기 (순수 함수)
 * - 랭크 항목은 지금 값만 존재. 날짜가 지나면 못 받으므로 매일 저장
 * - 게임 수, 평균 순위, 상위 4 비율은 매치에서 그 KST 날짜 몫만 계산 (과거 날짜도 채울 수 있음)
 * - 판별 등수 (시간순) 와 마지막 판 시각도 같은 매치에서 (새 호출 없음). 화면이 며칠치를 이어 최근 20판을 만듦
 */
import { RANKED_QUEUE_TYPE, type TftLeagueEntryDto, type TftMatchDto, type TftSnapshot } from './types.ts';
import { rankScore } from './rank-score.ts';
import { matchesOnDay, placementStats, placementTimeline } from './stats.ts';

export function buildDailySnapshot(day: string, league: TftLeagueEntryDto[] | null, matches: TftMatchDto[], puuid: string): TftSnapshot {
  const entry = league?.find((e) => e.queueType === RANKED_QUEUE_TYPE) ?? null;
  const timeline = placementTimeline(puuid, matchesOnDay(day, matches));
  const placements = timeline.map((t) => t.placement);
  const st = placementStats(placements);
  return {
    day,
    tier: entry?.tier ?? null,
    rank: entry?.rank ?? null,
    lp: entry?.leaguePoints ?? null,
    wins: entry?.wins ?? null,
    losses: entry?.losses ?? null,
    rankScore: entry ? rankScore(entry.tier, entry.rank, entry.leaguePoints) : null,
    ...st,
    placements,
    ...(timeline.length ? { lastGameAt: timeline[timeline.length - 1].at } : {}),
  };
}
