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
  placement: number;
  level: number;
  win?: boolean;
  traits?: unknown[];
  units?: unknown[];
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
}
