/**
 * 같이 한 사람 (순수 함수). 최근 판 참가자 중 MATES_MIN_GAMES 판 이상 같이 한 사람. 한 번 스친 사람은 안 냄
 * - 저장하지 않음: 요청 때마다 셈 (다른 참가자의 puuid 와 이름은 저장 파일에 안 남김)
 */
import type { TftMatchDto } from './tft/types.ts';

export const MATES_MIN_GAMES = 2;
export const MATES_MAX = 8;
/** 보는 최근 판 수 (큐 구분 없음. 더블업 짝이 여기서 잡힘) */
export const MATES_WINDOW = 20;

export interface MateCount {
  puuid: string;
  games: number;
  last: number;
  /** 판에 적힌 가장 최근 Riot ID. 안 적혔으면 없음 */
  riotId?: string;
}

export function countMates(self: string, matches: TftMatchDto[]): MateCount[] {
  const found = new Map<string, MateCount>();
  for (const { info } of matches) {
    for (const p of info.participants) {
      if (p.puuid === self) continue;
      const mate = found.get(p.puuid) ?? { puuid: p.puuid, games: 0, last: 0 };
      mate.games += 1;
      if (info.game_datetime >= mate.last) {
        mate.last = info.game_datetime;
        if (p.riotIdGameName && p.riotIdTagline) mate.riotId = `${p.riotIdGameName}#${p.riotIdTagline}`;
      }
      found.set(p.puuid, mate);
    }
  }
  return [...found.values()].filter((m) => m.games >= MATES_MIN_GAMES).sort((a, b) => b.games - a.games || b.last - a.last);
}
