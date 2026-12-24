/**
 * TFT 데이터 층 타입
 * - Riot 응답은 쓰는 필드만 부분 선언 (나머지는 무시)
 * - TftSnapshot = 하루 한 점
 */

export interface RiotAccountDto {
  puuid: string;
  gameName: string;
  tagLine: string;
}

export interface TftLeagueEntryDto {
  queueType: string;
  /** 'GOLD' 등. 미배치는 응답에 항목 자체가 없음 */
  tier: string;
  /** 'I'..'IV'. 마스터 이상은 'I' */
  rank: string;
  leaguePoints: number;
  /** 1등 횟수 */
  wins: number;
  /** 2~8등 횟수 */
  losses: number;
}

export interface TftParticipantDto {
  puuid: string;
  /** 그 판 때의 Riot ID. 옛 판에는 없을 수 있음 */
  riotIdGameName?: string;
  riotIdTagline?: string;
  placement: number;
  level: number;
  win?: boolean;
  gold_left?: number;
  players_eliminated?: number;
  total_damage_to_players?: number;
  traits?: unknown[];
  /** 끝났을 때의 챔피언. tier = 별 수 */
  units?: Array<{ character_id: string; tier: number }>;
}

export interface TftMatchDto {
  metadata?: { match_id: string };
  info: {
    /** epoch 밀리초 */
    game_datetime: number;
    queue_id: number;
    tft_set_number: number;
    participants: TftParticipantDto[];
  };
}

/** 랭크 솔로 (TFT) 큐 이름 */
export const RANKED_QUEUE_TYPE = 'RANKED_TFT';

export interface TftSnapshot {
  /** KST 날짜 YYYY-MM-DD */
  day: string;
  /** 미배치면 null */
  tier: string | null;
  rank: string | null;
  lp: number | null;
  wins: number | null;
  losses: number | null;
  /** 단조 증가 한 숫자. 미배치 null */
  rankScore: number | null;
  /** 아래 셋은 매치에서 계산 (그날 판 수, 0 이면 평균과 비율은 null) */
  games: number;
  avgPlacement: number | null;
  top4Rate: number | null;
  /**
   * 그날 판별 등수 (시간순, 1~8). 화면의 최근 20판 줄 재료. 옛 점에는 없음 (없다 = 모름, 빈 배열 = 그날 0판).
   * 닉네임이 아닌 등수만 저장
   */
  placements?: number[];
  /** 그날 마지막 판의 epoch 밀리초 (판이 있을 때만) */
  lastGameAt?: number;
}
